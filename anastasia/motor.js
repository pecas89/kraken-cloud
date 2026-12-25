/**
 * ANASTASIA · MOTOR 24 H ("SIGUE AL SOL") — 100 % PEPPERSTONE cTRADER DEMO #4285238 + FIREBASE FIRESTORE
 *
 * Reglas acordadas con Pedro (3-dic):
 *  - Una sola fuente real de verdad: Pepperstone cTrader (velas del gráfico, apertura/cierre de órdenes, SL/TP en servidor y PnL en € y R).
 *  - Las 4 estrategias activas en COMPRA (C) y VENTA (V) sobre todos los activos del catálogo global 24 h (sin censura previa):
 *      • P9  (26 Hermanas) en 15m y 1H · salida STD (SL 1,5 ATR · TP 3,0 ATR)
 *      • P9T (26 Hermanas + filtro de tendencia x4) en 15m y 1H · salida STD
 *      • P6  (RSI-2 + Bollinger con EMA200) en 5m · salida P6X (SL 1 ATR · TP media EMA20/VWAP o 1,5 ATR · BE +0,7 ATR · tope 12 velas)
 *      • P6M (P6 anti-desplome: objetivo <= 3R) en 5m · salida P6M (mismo SL/TP/BE, sin corte por 12 velas)
 *  - Cierre 100 % PERSONAL por operación (cuenta Hedging): cada casilla tiene su propio positionId, su propio SL/TP en Pepperstone
 *    y su propia salida (nunca se cierran posiciones en grupo).
 *  - Sigue al sol las 24 h: Australia/Japón/Hong Kong de noche, Europa por la mañana, EE. UU. por la tarde, Oro 23 h y Cripto 24/7.
 *    Las bolsas con horario de sesión cierran sus posiciones 5 min antes de su campana de cierre local.
 *  - Archivo permanente en Firebase Firestore: estado vivo en `anastasia_v1/estado` y cada operación cerrada en `anastasia_operaciones`.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const ti = require('../functions/technical_indicators');
const { hermanas, trendX4 } = require('../functions/strategy_signals_v2');
const store = require('../functions/firestore_store');
const pepCentinela = require('../functions/pepperstone_centinela');
const catalogo = require('./catalogo');
const limites = require('./limites');
const calendario = require('./calendario');
const { costes } = require('./estrategias');
const turnos = require('./turnos');
const vertex = require('./vertex');
const broker = require('./pepperstone');

const TF = {
    '5m':  { api: '5Min',  ms: 3e5 },
    '15m': { api: '15Min', ms: 9e5 },
    '1H':  { api: '1Hour', ms: 36e5 }
};

function diasPara(symCfg, tf) {
    const continuo = !!(symCfg && (symCfg.siempre || symCfg.es23h));
    if (tf === '5m') return continuo ? 4 : 10;
    if (tf === '15m') return continuo ? 14 : 32;
    return continuo ? 45 : 110;
}

const SALIDAS = {
    STD: { sl: 1.5, tp: 3 },
    T2:  { sl: 1.5, tp: 2 },
    PE:  { sl: 1,   tp: null },
    P6X: { sl: 1,   tp: null },
    P6M: { sl: 1,   tp: null }
};

const FILE = process.env.ANASTASIA_ESTADO || path.join(__dirname, '..', 'functions', 'anastasia_estado.json');
const HEADERS_ALPACA = () => ({
    'APCA-API-KEY-ID': process.env.ALPACA_API_KEY || '',
    'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY || ''
});

let estado = {
    version: 1,
    inicio: new Date().toISOString(),
    abiertas: [],
    cerradas: [],
    ultimaVela: {},
    ultimaBajada: {},
    precios: {},
    revisiones: {},
    activosExtra: {},
    activosPausados: [],
    mando: 'ella',          // 'ella': la cuenta la lleva Anastasia y las cuatro estrategias solo avisan · 'todos': las cuatro también abren
    sombras: [],            // lo que habrían abierto las cuatro, seguido sin dinero
    sombrasCerradas: [],
    chatHistorial: [],
    log: [],
    errores: 0
};

let localCargado = false;
try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (j && j.version === 1) {
        estado = { ...estado, ...j };
        localCargado = true;
    }
} catch (e) { }

function construirCasillas(est = estado) {
    const mapa = catalogo.mapaActivos(est);
    return Object.keys(mapa).filter(s => !mapa[s].soloElla).flatMap(s => {
        const sym = mapa[s];
        const niv = sym.pausado ? 'pausada' : 'activa';
        return ['C', 'V'].flatMap(lado => [
            { est: 'p9',  s, tf: '15m', lado, salida: 'STD', nivel: niv, turno: sym.turno, pausado: !!sym.pausado },
            { est: 'p9',  s, tf: '1H',  lado, salida: 'STD', nivel: niv, turno: sym.turno, pausado: !!sym.pausado },
            { est: 'p9t', s, tf: '15m', lado, salida: 'STD', nivel: niv, turno: sym.turno, pausado: !!sym.pausado },
            { est: 'p9t', s, tf: '1H',  lado, salida: 'STD', nivel: niv, turno: sym.turno, pausado: !!sym.pausado },
            { est: 'p6',  s, tf: '5m',  lado, salida: 'P6X', nivel: niv, turno: sym.turno, pausado: !!sym.pausado },
            { est: 'p6m', s, tf: '5m',  lado, salida: 'P6M', nivel: niv, turno: sym.turno, pausado: !!sym.pausado }
        ]);
    }).map(c => ({ ...c, id: `${c.est}_${c.tf}_${c.s}_${c.lado}` }));
}

const guardar = (forceCloud = false) => {
    try {
        const tmp = FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(estado));
        fs.renameSync(tmp, FILE);
    } catch (e) { }
    estado.gastoVertex = vertex.estadoGasto();
    store.syncAnastasiaState(estado, forceCloud).catch(() => { });
};

const nota = t => {
    estado.log.unshift(`${new Date().toISOString().slice(11, 19)} ${t}`);
    if (estado.log.length > 160) estado.log.length = 160;
};

const MAX_PERDIDA_DIA_EUR = Math.max(25, parseFloat(process.env.ANASTASIA_MAX_PERDIDA_DIA_EUR || '225'));
const EPOCA_LIMPIA = process.env.ANASTASIA_EPOCA_LIMPIA || '2026-12-04T06:00:00.000Z';
const EPOCA_LIMPIA_MS = Date.parse(EPOCA_LIMPIA) || 0;
function esOperacionLimpia(x) {
    if (!x) return false;
    const tAb = Date.parse(x.abierta || (x.real && x.real.abierta) || x.cerrada || 0);
    return !EPOCA_LIMPIA_MS || (Number.isFinite(tAb) && tAb >= EPOCA_LIMPIA_MS);
}
const romaFechaFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' });
function estadoFrenoDiario() {
    const dia = romaFechaFmt.format(new Date());
    const pnl = (estado.cerradas || [])
        .filter(x => x && x.confirmada && !x.sinDato && x.euros != null && x.cerrada && !isNaN(Date.parse(x.cerrada)) && romaFechaFmt.format(new Date(x.cerrada)) === dia && esOperacionLimpia(x))
        .reduce((a, x) => a + (+x.euros || 0), 0);
    return { dia, pnlDiaEur: +pnl.toFixed(2), limiteEur: MAX_PERDIDA_DIA_EUR, activo: pnl <= -MAX_PERDIDA_DIA_EUR };
}

// Reloj opcional de festivos/cierres anticipados de EE. UU. (solo informativo de calendario; precios y órdenes son 100 % Pepperstone)
const relojUS = { open: null, nextCloseMs: 0, checkedAt: 0 };
function getJson(url, headers = {}) {
    return new Promise(res => {
        https.get(url, { headers }, r => {
            let d = '';
            r.on('data', c => (d += c));
            r.on('end', () => {
                try { res({ status: r.statusCode, data: JSON.parse(d) }); }
                catch (e) { res({ status: r.statusCode }); }
            });
        })
            .on('error', e => res({ status: 0, error: e.message }))
            .setTimeout(12000, function () { this.destroy(new Error('timeout 12 s')); });
    });
}

async function refrescarRelojUS() {
    if (Date.now() - relojUS.checkedAt < 5 * 60000 || !HEADERS_ALPACA()['APCA-API-KEY-ID']) return;
    const base = (process.env.ALPACA_BASE_URL || 'https://paper-api.alpaca.markets').replace(/\/v2\/?$/, '');
    const r = await getJson(`${base}/v2/clock`, HEADERS_ALPACA());
    relojUS.checkedAt = Date.now();
    if (r.status === 200 && r.data && typeof r.data.is_open === 'boolean') {
        relojUS.open = r.data.is_open;
        relojUS.nextCloseMs = Date.parse(r.data.next_close || 0) || 0;
    }
}

async function velas(symKey, tf, mapa) {
    const sym = (mapa || catalogo.mapaActivos(estado))[symKey];
    if (!sym || !sym.id) throw new Error(`${symKey} no está en el catálogo de Pepperstone`);
    const r = await broker.velasPorId(sym.id, tf, diasPara(sym, tf));
    if (!r || r.error || !r.bars) {
        throw new Error(`velas Pepperstone ${symKey} ${tf}: ${(r && (r.error || r.description)) || 'sin respuesta'}`);
    }
    return r.bars.filter(b => Date.parse(b.t) + TF[tf].ms <= Date.now());
}

let huboCambioCiclo = false;

// Gestiona una posición abierta de forma PERSONAL (breakeven en servidor cTrader, 12 velas P6X, cierre de sesión y respaldo SL/TP)
async function gestionar(pos, b, symCfg) {
    const d = pos.dir;
    const adv = d > 0 ? b.l : b.h, fav = d > 0 ? b.h : b.l;
    const pasa = (precio, nivel) => (d > 0 ? precio <= nivel : precio >= nivel);
    const llega = (precio, nivel) => (d > 0 ? precio >= nivel : precio <= nivel);
    pos.velas = (pos.velas || 0) + 1;

    const slEnBroker = !!(pos.real && pos.real.positionId && pos.real.slServidor != null);
    const tpEnBroker = !!(pos.real && pos.real.positionId && pos.real.tpServidor != null);

    // Solo aplica SL/TP local por vela cuando no están confirmados en el servidor de Pepperstone (evita cierres prematuros por mecha BID)
    if (!slEnBroker && pos.sl != null && pasa(adv, pos.sl)) {
        await cerrar(pos, d > 0 ? Math.min(pos.sl, b.o) : Math.max(pos.sl, b.o), pos.armada ? 'protegida (breakeven)' : 'stop personal', b.t);
        return true;
    }
    if (!tpEnBroker && pos.tp != null && llega(fav, pos.tp)) {
        await cerrar(pos, pos.tp, 'objetivo personal', b.t);
        return true;
    }
    pos.mejor = d > 0 ? Math.max(pos.mejor ?? pos.entrada, b.h) : Math.min(pos.mejor ?? pos.entrada, b.l);

    let slMovido = false;
    if (pos.be != null && !pos.armada && llega(fav, pos.be)) {
        pos.armada = true;
        const nuevoSl = d > 0 ? Math.max(pos.sl, pos.entrada) : Math.min(pos.sl, pos.entrada);
        if (nuevoSl !== pos.sl) { pos.sl = nuevoSl; slMovido = true; }
    }
    if (pos.salida === 'P6X' && pos.velas >= 12) {
        await cerrar(pos, b.c, 'tiempo (12 velas P6)', b.t);
        return true;
    }
    if (pos.salida === 'PE') {
        const ganado = (pos.mejor - pos.entrada) * d;
        if (!pos.armada && ganado >= pos.riesgo) { pos.armada = true; pos.sl = pos.entrada + d * 0.2 * pos.riesgo; slMovido = true; }
        if (pos.armada) {
            const tr = pos.mejor - d * pos.atr * 1.5;
            const nuevoSl = d > 0 ? Math.max(pos.sl, tr) : Math.min(pos.sl, tr);
            if (nuevoSl !== pos.sl) { pos.sl = nuevoSl; slMovido = true; }
        }
        if (!pos.armada && pos.velas >= 3 && ganado < 0.5 * pos.riesgo) {
            await cerrar(pos, b.c, 'no picó (PE)', b.t);
            return true;
        }
    }

    if (slMovido && pos.real && pos.real.positionId) {
        huboCambioCiclo = true;
        await broker.actualizarSLTP(pos, symCfg, nota).catch(() => { });
    }

    const fin = Date.parse(b.t) + TF[pos.tf].ms;
    if (catalogo.cercaCierreActivo(symCfg, fin, relojUS)) {
        await cerrar(pos, b.c, `cierre de sesión (${(symCfg && symCfg.turno) || pos.s})`, b.t);
        return true;
    }
    const maxDias = pos.tf === '1H' ? 7 : pos.tf === '15m' ? 3 : 2;
    if (fin - Date.parse(pos.abierta) > maxDias * 864e5) {
        await cerrar(pos, b.c, 'tiempo máximo', b.t);
        return true;
    }
    return false;
}

// Cache por ciclo: cada serie (activo, marco, lado) se enriquece una sola vez aunque la compartan P9 y P9T o P6 y P6M
const memo = new Map();
function serieEnriquecida(c, bars, lado) {
    const k = `${c.s}|${c.tf}|${lado}|${bars.length}|${bars[bars.length - 1].t}`;
    if (memo.has(k)) return memo.get(k);
    const K = lado === 'V' ? 2 * Math.max(...bars.map(b => b.h)) : 0;
    const serie = K ? bars.map(b => ({ ...b, o: K - b.o, h: K - b.l, l: K - b.h, c: K - b.c })) : bars;
    const r = { K, serie, en: ti.enrichBarsWithIndicators(serie) };
    memo.set(k, r);
    return r;
}

// Evaluación exacta de P6 y P6M sin truncado prematuro a 2 decimales (soporta activos de 1, 2, 4 y 5 decimales)
function evaluarP6(serieEn, idx, estCode, lado) {
    const cur = serieEn[idx];
    if (!cur) return null;
    const price = cur.c;
    const atr = Math.max(price * 0.0004, cur.atr || price * 0.01);
    const emaMacro = cur.ema200 || cur.ema50 || price;
    const sobreEma200 = price >= emaMacro;
    const rsi2Mirror = Number.isFinite(cur.rsi2) ? cur.rsi2 : 50;
    const rsi2Real = lado === 'V' ? (100 - rsi2Mirror) : rsi2Mirror;
    const bbLower = cur.bollinger ? cur.bollinger.lower : null;
    const fueraBB = bbLower != null && price < bbLower;

    const tpMedia = Math.max(cur.ema20 || cur.ema21 || price, cur.vwap || price);
    const tpUsado = tpMedia > price ? tpMedia : (price + atr * 1.5);
    const slUsado = price - atr * 1.0;
    const beUsado = price + atr * 0.7;
    const riesgo = price - slUsado;
    const rrObj = riesgo > 0 ? (tpUsado - price) / riesgo : Infinity;

    if (!sobreEma200) {
        return {
            action: 'HOLD',
            score: 25,
            atr,
            rsi2Real: +rsi2Real.toFixed(1),
            reason: lado === 'V' ? 'Sobre EMA200 (tendencia alcista: no vende contra tendencia)' : 'Bajo EMA200 (tendencia bajista: filtro anti-cuchillos)'
        };
    }
    if (rsi2Mirror < 5 && fueraBB) {
        const score = Math.min(98, Math.max(65, Math.round(60 + (5 - rsi2Mirror) * 6 + ((bbLower - price) / atr) * 15)));
        if (estCode === 'p6m' && !(rrObj <= 3)) {
            return {
                action: 'HOLD',
                score,
                atr,
                rsi2Real: +rsi2Real.toFixed(1),
                reason: `Objetivo a ${rrObj.toFixed(1)}R (> 3R: desplome/euforia rota, bloquea P6M)`
            };
        }
        return {
            action: 'BUY',
            score,
            atr,
            sl: slUsado,
            tp: tpUsado,
            breakevenTrigger: beUsado,
            rsi2Real: +rsi2Real.toFixed(1),
            reason: `${lado === 'V' ? 'Euforia extrema' : 'Pánico extremo'} RSI(2)=${rsi2Real.toFixed(1)} fuera de Bollinger${estCode === 'p6m' ? ` (obj ${rrObj.toFixed(1)}R)` : ''}`
        };
    }
    return {
        action: 'HOLD',
        score: 40,
        atr,
        rsi2Real: +rsi2Real.toFixed(1),
        reason: `RSI(2)=${rsi2Real.toFixed(1)} (${lado === 'V' ? 'pide > 95 y sobre Bollinger sup.' : 'pide < 5 y bajo Bollinger inf.'})`
    };
}

function apuntar(c, t, info) {
    (estado.revisiones = estado.revisiones || {})[c.id] = {
        vela: t,
        ...(typeof info === 'string' ? { que: info } : info),
        a: new Date().toISOString()
    };
}

// Con Anastasia al mando, las cuatro estrategias no envían órdenes: lo que habrían abierto se sigue vela a vela y se apunta aparte, con costes.
const mandaElla = () => estado.mando !== 'todos';
function aLaSombra(pos) {
    pos.sombra = true; pos.slInicial = pos.sl; estado.sombras = [...(estado.sombras || []), pos].slice(-150); huboCambioCiclo = true;
    nota(`aviso para Anastasia: ${pos.casilla} ${pos.dir < 0 ? 'venta' : 'compra'} a ${pos.entrada}`);
}
function cerrarSombra(pos, salida, motivo, t) {
    estado.sombras = estado.sombras.filter(x => x !== pos); huboCambioCiclo = true;
    const cfg = catalogo.mapaActivos(estado)[pos.s]; if (cfg && calendario.impide(cfg, Date.parse(pos.abierta))) return true;      // apuntada con la bolsa cerrada: no enseña nada, no cuenta
    const gasto = 2 * costes(catalogo.mapaActivos(estado)[pos.s]).lado * pos.entrada, R = salida == null || !(pos.riesgo > 0) ? null : +(((salida - pos.entrada) * pos.dir - gasto) / pos.riesgo).toFixed(2);
    if (R != null) estado.sombrasCerradas = [{ casilla: pos.casilla, est: pos.est, s: pos.s, tf: pos.tf, dir: pos.dir, R, motivo, abierta: pos.abierta, cerrada: new Date(t ? Date.parse(t) + TF[pos.tf].ms : Date.now()).toISOString() }, ...(estado.sombrasCerradas || [])].slice(0, 1500);
    return true;
}

async function cerrar(pos, salida, motivo, t, yaCerradaEnBroker = false) {
    if (pos.sombra) return cerrarSombra(pos, salida, motivo, t);
    estado.abiertas = estado.abiertas.filter(x => x !== pos);
    const itemCerrado = {
        ...pos,
        motivo,
        cerrada: new Date(t ? Date.parse(t) + (TF[pos.tf] ? TF[pos.tf].ms : 0) : Date.now()).toISOString(),
        R: null,
        euros: null,
        confirmada: false
    };
    estado.cerradas.unshift(itemCerrado);
    if (estado.cerradas.length > 2000) estado.cerradas.length = 2000;
    huboCambioCiclo = true;
    nota(`cierra ${pos.casilla} (${motivo}); esperando liquidación oficial de Pepperstone`);
    if (!yaCerradaEnBroker) {
        await broker.cerrar(pos, nota).catch(() => { });
        guardar(true);
    }
    return true;
}

// Elimina duplicados por dealId conservando siempre la operación original más antigua
function deduplicarCerradas() {
    const lista = Array.isArray(estado.cerradas) ? estado.cerradas : [];
    if (lista.length < 2) return 0;
    const mejorPorDeal = new Map();
    for (const x of lista) {
        if (!x || !x.dealId) continue;
        const k = String(x.dealId);
        const prev = mejorPorDeal.get(k);
        if (!prev) {
            mejorPorDeal.set(k, x);
        } else {
            const tx = Date.parse(x.abierta || x.cerrada || 0) || Infinity;
            const tp = Date.parse(prev.abierta || prev.cerrada || 0) || Infinity;
            if (tx < tp) mejorPorDeal.set(k, x);
        }
    }
    const usados = new Set();
    const limpia = [];
    for (const x of lista) {
        if (!x) continue;
        if (x.dealId) {
            const k = String(x.dealId);
            const elegida = mejorPorDeal.get(k);
            if (x !== elegida || usados.has(k)) continue;
            usados.add(k);
        }
        limpia.push(x);
    }
    const eliminados = lista.length - limpia.length;
    if (eliminados > 0) estado.cerradas = limpia;
    return eliminados;
}

// Concilia cierres pendientes contra el libro de deals (2133) de Pepperstone y archiva cada operación en Firestore
async function conciliar() {
    const pendientes = estado.cerradas.filter(x => !x.confirmada && x.real && x.real.positionId).slice(0, 15);
    let huboConfirmacion = false;
    for (const x of pendientes) {
        let r = null;
        try { r = await broker.resultado(x); } catch (e) { }
        if (!r) {
            if (Date.now() - Date.parse(x.cerrada) > 6 * 3600e3) {
                x.confirmada = true;
                x.sinDato = true;
                huboCambioCiclo = true;
                nota(`sin resultado de Pepperstone para ${x.casilla} tras 6 h`);
                store.saveAnastasiaClosedTrade(x).catch(() => { });
            }
            continue;
        }
        Object.assign(x, {
            entrada: r.entrada,
            salidaPrecio: r.salida,
            R: r.R,
            euros: r.euros,
            cerradaBroker: r.cerradaBroker,
            dealId: r.dealId,
            confirmada: true
        });
        huboCambioCiclo = true;
        huboConfirmacion = true;
        nota(`pepperstone confirma ${x.casilla}: ${r.R == null ? 'sin R' : (r.R >= 0 ? '+' : '') + r.R + 'R'} (${r.euros >= 0 ? '+' : ''}${r.euros} €)`);
        store.saveAnastasiaClosedTrade(x).catch(() => { });
    }
    if (huboConfirmacion && deduplicarCerradas() > 0) huboCambioCiclo = true;
}

async function revisarCasilla(c, bars, symCfg) {
    const i = bars.length - 1;
    if (i < 170) return;
    const ult = bars[i], tUlt = ult.t;

    // 1. Gestionar posición abierta de esta casilla con todas las velas cerradas nuevas
    let cerroEnEsteCiclo = false;
    for (const pos of [...estado.abiertas, ...(estado.sombras || [])].filter(p => p.casilla === c.id)) {
        for (const b of bars.filter(b => b.t > (pos.ultVela || pos.abierta))) {
            pos.ultVela = b.t;
            if (await gestionar(pos, b, symCfg)) {
                cerroEnEsteCiclo = true;
                break;
            }
        }
    }
    if (c.retirada) return;
    const yaEvaluada = estado.ultimaVela[c.id] === tUlt;
    if (yaEvaluada && estado.revisiones && estado.revisiones[c.id]) return;
    estado.ultimaVela[c.id] = tUlt;

    const yaAbierta = estado.abiertas.some(p => p.casilla === c.id) || mandaElla() && (estado.sombras || []).some(p => p.casilla === c.id);
    const msCierreVela = Date.parse(tUlt) + TF[c.tf].ms;
    // Usar el instante actual si la vela acaba de cerrar (< 20 min), o el cierre de la vela
    const msEval = Math.abs(Date.now() - msCierreVela) < 20 * 60000 ? Date.now() : msCierreVela;
    const enSesion = catalogo.enSesionActivo(symCfg, msEval, relojUS);
    const freno = estadoFrenoDiario();
    // El reloj no sabe de fiestas: el 25 de diciembre daban por abierto Wall Street y apuntaban compras con la última vela de la víspera
    const enEntrada = !c.pausado && !estado.pausaGeneral && !freno.activo && catalogo.enVentanaEntrada(symCfg, msEval, relojUS) && !calendario.impide(symCfg);

    // --- Estrategias P6 y P6M (5m) ---
    if (c.est === 'p6' || c.est === 'p6m') {
        const { K: K6, serie: serie6, en } = serieEnriquecida(c, bars, c.lado);
        const m = x => (K6 ? K6 - x : x);
        const sg = evaluarP6(en, i, c.est, c.lado);
        if (!sg) return;
        const estadoTxt = c.pausado || estado.pausaGeneral ? `${c.pausado ? 'Activo' : 'Laboratorio'} en pausa · ${sg.reason}`
            : freno.activo ? `🛡️ Freno diario activo (${freno.pnlDiaEur} € / -${freno.limiteEur} €) · ${sg.reason}`
            : !enSesion ? `Mercado cerrado (${symCfg.turno}) · ${sg.reason}`
            : !enEntrada ? `Cerca de cierre (${symCfg.turno}) · ${sg.reason}`
            : sg.action === 'BUY' ? `SEÑAL${mandaElla() ? ' para Anastasia' : ''}: ${sg.reason}` : sg.reason;

        apuntar(c, tUlt, { que: estadoTxt, precio: ult.c, score: sg.score, rsi2: sg.rsi2Real, enTurno: enSesion });
        if (yaEvaluada || yaAbierta || cerroEnEsteCiclo || !enEntrada || sg.action !== 'BUY') return;

        const mEntrada = serie6[i].c, riesgo = mEntrada - sg.sl;
        if (!(riesgo > 0) || !(sg.tp > mEntrada)) return;
        const dir = K6 ? -1 : 1, entrada = ult.c;
        const pos = {
            est: c.est, casilla: c.id, s: c.s, tf: c.tf, lado: c.lado, dir, salida: c.salida, turno: symCfg.turno,
            abierta: new Date().toISOString(),
            entrada, atr: sg.atr, riesgo, sl: m(sg.sl), tp: m(sg.tp), be: m(sg.breakevenTrigger),
            mejor: entrada, armada: false, velas: 0, ultVela: tUlt,
            score: sg.score, nivelFamilias: '-', motivoP9: (sg.reason || '').slice(0, 160)
        };
        if (mandaElla()) return aLaSombra(pos);
        estado.abiertas.push(pos);
        huboCambioCiclo = true;
        nota(`señal ${c.id} ${dir < 0 ? 'venta' : 'compra'} a ${entrada} (score ${sg.score})`);
        if (!(await broker.abrir(pos, estado, nota, symCfg))) {
            estado.abiertas = estado.abiertas.filter(x => x !== pos);
            return;
        }
        pos.slInicial = pos.sl;
        return;
    }

    // --- Estrategias P9 y P9T (15m y 1H) ---
    const { serie, en } = serieEnriquecida(c, bars, c.lado);
    const lo = Math.max(0, i - 400), win = en.slice(lo, i + 1), j = i - lo;
    let p;
    try { p = hermanas(c.s, win, j, { tz: symCfg.zona }); } catch (e) { return; }
    if (!p) return;

    let accion = p.action === 'BUY' ? 'BUY' : 'HOLD';
    let detalle = p.reason || '';
    let tx4 = null;

    if (c.est === 'p9t') {
        tx4 = trendX4(serie, i);
        const okTx4 = !!(tx4 && tx4.up);
        if (accion === 'BUY' && !okTx4) {
            accion = 'HOLD';
            detalle = tx4 ? `P9 da señal (${p.score}), bloqueada: tendencia x4 en contra` : `Sin bloques suficientes para tendencia x4`;
        } else if (accion === 'BUY' && okTx4) {
            detalle = `${p.reason}, tendencia x4 a favor`;
        } else if (tx4) {
            detalle = `${p.reason} · tend. x4 ${okTx4 ? 'a favor' : 'en contra'}`;
        }
    }

    const estadoTxt = c.pausado || estado.pausaGeneral ? `${c.pausado ? 'Activo' : 'Laboratorio'} en pausa · ${detalle}`
        : freno.activo ? `🛡️ Freno diario activo (${freno.pnlDiaEur} € / -${freno.limiteEur} €) · Score ${p.score}`
        : !enSesion ? `Mercado cerrado (${symCfg.turno}) · Score ${p.score} (${p.nivel || 0}/6)`
        : !enEntrada ? `Cerca de cierre (${symCfg.turno}) · Score ${p.score}`
        : accion === 'BUY' ? `SEÑAL${mandaElla() ? ' para Anastasia' : ''}: ${detalle}` : detalle;

    apuntar(c, tUlt, { que: estadoTxt.slice(0, 150), precio: ult.c, score: p.score, familias: p.nivel || 0, tx4: tx4 ? !!tx4.up : null, enTurno: enSesion });
    if (yaEvaluada || yaAbierta || cerroEnEsteCiclo || !enEntrada || accion !== 'BUY') return;

    const b = en[i];
    const atr = Math.max(ult.c * 0.0005, b.atr || ult.c * 0.01);
    const sp = SALIDAS[c.salida], dir = c.lado === 'V' ? -1 : 1, entrada = ult.c, riesgo = atr * sp.sl;
    const pos = {
        est: c.est, casilla: c.id, s: c.s, tf: c.tf, lado: c.lado, dir, salida: c.salida, turno: symCfg.turno,
        abierta: new Date().toISOString(),
        entrada, atr, riesgo, sl: entrada - dir * riesgo, tp: sp.tp ? entrada + dir * atr * sp.tp : null,
        mejor: entrada, armada: false, velas: 0, ultVela: tUlt,
        score: p.score, nivelFamilias: p.nivel, motivoP9: detalle.slice(0, 160)
    };
    if (mandaElla()) return aLaSombra(pos);
    estado.abiertas.push(pos);
    huboCambioCiclo = true;
    nota(`señal ${c.id} ${dir < 0 ? 'venta' : 'compra'} a ${entrada} (score ${p.score}, ${p.nivel}/6 familias)`);
    if (!(await broker.abrir(pos, estado, nota, symCfg))) {
        estado.abiertas = estado.abiertas.filter(x => x !== pos);
        return;
    }
    pos.slInicial = pos.sl;
}

let corriendo = false;
let especificacionesCargadas = false;
let mantenimientoNotificado = false;

async function ciclo() {
    if (corriendo) return;
    corriendo = true;
    huboCambioCiclo = false;
    memo.clear();
    estado.latido = new Date().toISOString();

    try {
        const mant = broker.enMantenimiento();
        if (mant.activo) {
            if (!mantenimientoNotificado) {
                nota(`cTrader en mantenimiento temporal (pausa hasta ${mant.hasta ? mant.hasta.slice(11, 19) : '4 min'})`);
                mantenimientoNotificado = true;
                huboCambioCiclo = true;
                guardar(true);
            }
            return;
        }
        mantenimientoNotificado = false;

        await sumarLosSuyos().catch(e => nota(`mercados de Anastasia: ${e.message}`));
        const ahora = Date.now();
        const mapa = catalogo.mapaActivos(estado);
        const casillas = construirCasillas(estado);

        if (!especificacionesCargadas) {
            const spMap = await broker.cargarEspecificaciones(Object.values(mapa).map(x => x.id)).catch(() => null);
            Object.values(mapa).forEach(sym => broker.obtenerSpec(sym));
            if (spMap && spMap.size > 0) especificacionesCargadas = true;
        }

        await Promise.all([
            refrescarRelojUS().catch(() => { }),
            broker.refrescarTasasFX().catch(() => { }),
            broker.estadoCuenta().catch(() => { })
        ]);

        // 1. Barrer posibles posiciones ANASTASIA_ huérfanas y detectar cierres por SL/TP del servidor Pepperstone
        try {
            for (const h of await broker.barrerHuerfanas(estado, nota)) {
                estado.cerradas.unshift({ ...h, motivo: 'huérfana cerrada', cerrada: new Date().toISOString(), R: null, euros: null, confirmada: false });
                huboCambioCiclo = true;
            }
        } catch (e) { }

        try {
            for (const p of await broker.cerradasPorBroker(estado)) {
                await cerrar(p, null, 'cerrada por Pepperstone (SL/TP personal del servidor)', null, true);
            }
        } catch (e) { }

        // 2. Cierre preventivo 5 min antes del fin de sesión de cada bolsa (incluso en marcos 15m/1H antes de que termine la vela)
        for (const p of [...estado.abiertas]) {
            const symCfg = mapa[p.s];
            if (symCfg && catalogo.cercaCierreActivo(symCfg, ahora, relojUS)) {
                const px = (estado.precios && estado.precios[p.s] && estado.precios[p.s].precio) || p.entrada;
                await cerrar(p, px, `cierre de sesión (${symCfg.turno})`, null);
            }
        }

        // 3. Agrupar casillas por (activo | marco)
        const pares = {};
        casillas.forEach(c => (pares[c.s + '|' + c.tf] = pares[c.s + '|' + c.tf] || []).push(c));
        const idsActivas = new Set(casillas.map(c => c.id));
        estado.abiertas.forEach(p => {
            if (!idsActivas.has(p.casilla) && TF[p.tf]) {
                const k = p.s + '|' + p.tf;
                pares[k] = pares[k] || [];
                if (!pares[k].some(x => x.id === p.casilla)) pares[k].push({ id: p.casilla, s: p.s, tf: p.tf, retirada: true });
            }
        });

        // 4. Sigue al sol: evaluar activos cuyo turno está abierto (o cerró hace < 20 min, o tiene posición abierta, o aún no tiene lectura inicial)
        for (const [k, cs] of Object.entries(pares)) {
            const [sym, tf] = k.split('|');
            const symCfg = mapa[sym];
            if (!symCfg) continue;

            const tieneAbierta = estado.abiertas.some(p => p.s === sym) || (estado.sombras || []).some(p => p.s === sym);
            const activoEnTurno = catalogo.enSesionActivo(symCfg, ahora, relojUS) || catalogo.enSesionActivo(symCfg, ahora - 20 * 60000, relojUS);
            const faltaFotoInicial = !(estado.precios && estado.precios[sym]) || cs.some(c => !c.retirada && !(estado.revisiones && estado.revisiones[c.id]));

            if (!tieneAbierta && !activoEnTurno && !faltaFotoInicial) continue;

            const vela = Math.floor(ahora / TF[tf].ms) * TF[tf].ms;
            if (estado.ultimaBajada && estado.ultimaBajada[k] === vela && !estado.abiertas.some(p => p.s === sym && p.tf === tf) && !faltaFotoInicial) {
                continue;
            }

            try {
                const bars = await velas(sym, tf, mapa);
                if (bars.length) {
                    const ultB = bars[bars.length - 1];
                    const spec = broker.obtenerSpec(symCfg);
                    (estado.precios = estado.precios || {})[sym] = { precio: ultB.c, t: ultB.t, digits: spec.digits };
                    if (!activoEnTurno || Date.parse(ultB.t) + TF[tf].ms >= vela) {
                        (estado.ultimaBajada = estado.ultimaBajada || {})[k] = vela;
                    }
                    for (const c of cs) await revisarCasilla(c, bars, symCfg);
                }
            } catch (e) {
                if (/CANT_ROUTE_REQUEST|CTRADER_MANTENIMIENTO|MAINTENANCE/i.test(e.message)) {
                    if (!mantenimientoNotificado) {
                        nota('cTrader en mantenimiento temporal (pausa 4 min)');
                        mantenimientoNotificado = true;
                        huboCambioCiclo = true;
                    }
                } else {
                    estado.errores++;
                    nota(`error ${k}: ${e.message}`);
                }
            }
        }

        await conciliar().catch(() => { });
        guardar(huboCambioCiclo);
    } finally {
        corriendo = false;
    }
}

// Mercados que opera Anastasia y no las cuatro estrategias. Su número en Pepperstone se busca por el nombre y se guarda.
const SOLO_ELLA = ['ETHUSD'];
let buscadosElla = 0;
async function sumarLosSuyos() {
    const mapa = catalogo.mapaActivos(estado), faltan = SOLO_ELLA.filter(k => !mapa[k]);
    if (!faltan.length || Date.now() - buscadosElla < 3600e3) return;
    buscadosElla = Date.now();
    const lista = await broker.listaSimbolos().catch(() => []) || [];
    for (const k of faltan) {
        const s = lista.find(x => x.nombre.toUpperCase() === k); if (!s) { nota(`Pepperstone no ofrece ${k}: Anastasia no puede operarlo`); continue; }
        await broker.cargarEspecificaciones([s.id]).catch(() => { });
        const spec = broker.obtenerSpec({ id: s.id, digits: 2, vol: 10 }), { cfg } = catalogo.inferirConfigSimbolo({ id: s.id, nombre: s.nombre, desc: s.desc, digits: spec.digits, minVol: spec.minVolume || spec.vol });
        estado.activosExtra = { ...estado.activosExtra, [k]: { ...cfg, soloElla: true } }; huboCambioCiclo = true;
        nota(`${k} añadido para Anastasia (id ${s.id}); las cuatro estrategias no lo operan`);
    }
}

// --- Gestión dinámica del catálogo (agregar / pausar acciones de Pepperstone desde el panel) ---
async function agregarActivo(datos = {}) {
    const id = parseInt(datos.id, 10);
    if (!(id > 0)) return { ok: false, error: 'Falta el symbolId de Pepperstone' };

    const symsRes = await pepCentinela.getSymbolsViaOpenAPI();
    if (symsRes.error) return { ok: false, error: 'Error consultando símbolos de Pepperstone: ' + symsRes.error };
    const meta = (symsRes.symbols || []).find(s => +s.id === id);
    if (!meta) return { ok: false, error: `El symbolId ${id} no existe en la cuenta Pepperstone` };

    await broker.cargarEspecificaciones([id]);
    const spec = broker.obtenerSpec({ id, digits: 2, vol: 10 });
    const inf = catalogo.inferirConfigSimbolo({
        id,
        nombre: meta.name,
        desc: meta.desc,
        digits: spec.digits,
        minVol: spec.minVolume || spec.vol
    });

    const clave = String(datos.clave || inf.clave).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const actual = catalogo.mapaActivos(estado);
    const suyo = Object.keys(actual).find(k => actual[k].soloElla && +actual[k].id === id);
    if (suyo) { delete estado.activosExtra[suyo].soloElla; nota(`${suyo} pasa también a las cuatro estrategias`); guardar(true); return { ok: true, clave: suyo, activo: estado.activosExtra[suyo] }; }
    if (actual[clave] || Object.values(actual).some(x => +x.id === id)) {
        return { ok: false, error: `Ese activo (${meta.name}) ya está en el catálogo de Anastasia` };
    }

    const cfg = {
        ...inf.cfg,
        ...(datos.turno ? { turno: String(datos.turno).toUpperCase() } : {}),
        ...(datos.zona ? { zona: String(datos.zona) } : {}),
        ...(datos.abre ? { abre: String(datos.abre) } : {}),
        ...(datos.cierra ? { cierra: String(datos.cierra) } : {}),
        ...(datos.vol > 0 ? { vol: Math.max(spec.minVolume || 1, +datos.vol) } : {})
    };

    estado.activosExtra = estado.activosExtra || {};
    estado.activosExtra[clave] = cfg;
    especificacionesCargadas = false;
    nota(`activo agregado al catálogo: ${clave} (${cfg.nombre}, id ${id}, turno ${cfg.turno}, vol ${cfg.vol})`);
    guardar(true);
    setTimeout(() => ciclo().catch(() => { }), 500);
    return { ok: true, clave, activo: cfg };
}

function alternarPausaActivo(claveRaw, pausar) {
    const clave = String(claveRaw || '').toUpperCase().trim();
    const mapa = catalogo.mapaActivos(estado);
    if (!mapa[clave]) return { ok: false, error: `Activo ${clave} no encontrado` };
    const set = new Set(Array.isArray(estado.activosPausados) ? estado.activosPausados : []);
    const nuevoEstado = typeof pausar === 'boolean' ? pausar : !set.has(clave);
    if (nuevoEstado) set.add(clave); else set.delete(clave);
    estado.activosPausados = [...set];
    nota(`activo ${clave} (${mapa[clave].nombre}): ${nuevoEstado ? 'PAUSADO (sin nuevas entradas)' : 'ACTIVO'}`);
    guardar(true);
    return { ok: true, clave, pausado: nuevoEstado };
}

// Pausa todas las entradas nuevas sin tocar las pausas por activo. Lo abierto se sigue gestionando igual.
function pausarTodo(pausar) {
    estado.pausaGeneral = pausar ? new Date().toISOString() : null;
    nota(pausar ? 'LABORATORIO EN PAUSA: sin nuevas entradas (orden de Pedro)' : 'laboratorio reanudado (orden de Pedro)');
    guardar(true);
    return { ok: true };
}

// Cierre pedido por Pedro. Espera a que termine la revisión en curso para no cerrar dos veces la misma posición, y solo
// la da por cerrada si Pepperstone lo confirma.
async function cerrarAMano(casilla, motivo = 'cerrada a mano por Pedro') {
    for (let i = 0; corriendo && i < 100; i++) await new Promise(r => setTimeout(r, 200));
    if (corriendo) return { ok: false, error: 'El laboratorio está ocupado. Prueba otra vez en un momento.' };
    const pos = estado.abiertas.find(p => p.casilla === casilla);
    if (!pos) return { ok: false, error: 'Esa operación ya no está abierta.' };
    corriendo = true;
    try {
        let hecho;
        try { hecho = await broker.cerrar(pos, nota); }
        catch (e) {
            nota(`cierre de ${casilla} sin respuesta: ${e.message}`);
            return { ok: false, error: 'Pepperstone no ha contestado y no sé si se ha cerrado. Míralo en el panel en un minuto.' };
        }
        if (!hecho) return { ok: false, error: 'Pepperstone no ha aceptado el cierre. Sigue abierta.' };
        await cerrar(pos, null, motivo, null, true);
        guardar(true);
        return { ok: true };
    } finally { corriendo = false; }
}

// --- Las operaciones que decide Anastasia (operadora.js) --------------------------------------------------------------
// Van a la misma demo, con su etiqueta «ana» y aparte en las cuentas, para no ensuciar la prueba de las cuatro estrategias.
const ocupar = async () => { for (let i = 0; corriendo && i < 200; i++) await new Promise(r => setTimeout(r, 200)); return corriendo ? false : (corriendo = true); };      // espera su turno y se lo queda, sin hueco entre medias
const cuentaElla = () => limites.cuentaDelDia(estado.abiertas, estado.cerradas.slice(0, 300));
/** Lo que arriesga ella en cada una. Se gana subiéndolo con resultados que no sean suerte, y se baja solo cuando va mal. */
const suRiesgo = () => limites.riesgo(estado.cerradas.filter(x => limites.sola(x) && x.confirmada && !x.sinDato), broker.configRiesgo().riesgoEurObjetivo);
function puedeElla(pedro = false, auto = false) {
    if (!broker.esDemo()) return 'esta cuenta no es la demo';
    if (process.env.ANASTASIA_OFF === '1') return 'el motor de trading está apagado en el ordenador';
    if (estado.latido && Date.now() - Date.parse(estado.latido) > 10 * 60e3) return `el motor de trading está parado desde el ${new Date(estado.latido).toLocaleString('es-ES', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`;
    if (estado.pausaGeneral) return 'Pedro tiene el laboratorio en pausa';
    if (estadoFrenoDiario().activo) return 'ha saltado el freno diario del laboratorio';
    return limites.puede(cuentaElla(), { pedro, auto, riesgo: suRiesgo().eur * (auto ? .5 : 1) });
}
/** p: { activo, lado, stop, objetivo, atr15, atr4h, razon, plan, pedro, ensayo }. Con «ensayo» solo dice si se podría. Vuelve a mirar el precio y todos los límites justo antes de enviar. */
async function abrirElla(p) {
    const no = error => ({ ok: false, error }), sym = catalogo.mapaActivos(estado)[p.activo];
    if (!sym) return no(`${p.activo} no está en el laboratorio`);
    if (!await ocupar()) return no('el laboratorio está ocupado');
    try {
        const motivo = puedeElla(p.pedro, p.auto); if (motivo) return no(motivo);
        if (sym.pausado) return no(`${p.activo} está en pausa`);
        if (!catalogo.enVentanaEntrada(sym, Date.now(), relojUS)) return no(`el mercado de ${p.activo} está cerrado o a punto de cerrar`);
        const fiesta = calendario.impide(sym, Date.now(), p.auto ? 15 : 0); if (fiesta) return no(fiesta);
        const d = await broker.diferencial(sym.id).catch(() => null), dir = p.lado === 'compra' ? 1 : p.lado === 'venta' ? -1 : 0;
        const v = limites.revisar({ activo: p.activo, turno: sym.turno, dir, stop: p.stop, objetivo: p.objetivo, pedro: p.pedro, auto: p.auto }, { ...(d || {}), atr15: p.atr15, atr4h: p.atr4h }, cuentaElla());
        if (!v.ok) return no(v.error);
        const pos = {
            est: 'ana', de: p.pedro ? 'pedro' : p.auto ? 'auto' : 'ella', casilla: `ana_1H_${p.activo}_${dir > 0 ? 'C' : 'V'}`, s: p.activo, tf: '1H', lado: dir > 0 ? 'C' : 'V', dir, salida: 'ANA', turno: sym.turno,
            abierta: new Date().toISOString(), entrada: v.entrada, atr: p.atr15, riesgo: v.riesgo, sl: +p.stop, tp: +p.objetivo, mejor: v.entrada, armada: false, velas: 0, ultVela: null,
            riesgoEur: suRiesgo().eur * (p.auto ? .5 : 1), score: null, nivelFamilias: '-', motivoP9: String(p.razon || '').slice(0, 160), plan: p.plan || null
        };
        await broker.cargarEspecificaciones([sym.id]).catch(() => { });
        const t = broker.calcularVolumenRiesgo(sym, pos);
        if (!t.ok) return no(`no hay garantía libre bastante: ${t.motivo}`);
        const topeEur = Math.max(limites.LIMITES.riesgoEur, 1.5 * pos.riesgoEur); if (t.riesgoEstimadoEur > topeEur) return no(`con el tamaño mínimo ya arriesga ${t.riesgoEstimadoEur} €, y el tope es de ${topeEur} €`);
        if (p.ensayo) return { ok: true, ensayo: true, gana: v.gana, riesgoEur: t.riesgoEstimadoEur, entrada: v.entrada };
        let dicho = ''; const oir = x => { dicho = x; nota(x); };
        estado.abiertas.push(pos);
        let hecho = false; try { hecho = await broker.abrir(pos, estado, oir, sym); } catch (e) { dicho = e.message; }
        if (!hecho) { estado.abiertas = estado.abiertas.filter(x => x !== pos); return no(`Pepperstone no la ha abierto${dicho ? `: ${dicho}` : ''}`); }
        pos.slInicial = pos.sl;
        // Sin stop puesto en el servidor no se queda abierta
        if (pos.real.slServidor == null) await broker.actualizarSLTP(pos, sym, nota).catch(() => { });
        if (pos.real.slServidor == null) {
            await cerrar(pos, null, 'sin stop en el servidor: cerrada al momento', null); guardar(true);
            return no('Pepperstone no ha aceptado el stop, así que la he cerrado al momento');
        }
        huboCambioCiclo = true; guardar(true);
        return { ok: true, casilla: pos.casilla, activo: pos.s, lado: p.lado, entrada: pos.entrada, stop: pos.sl, objetivo: pos.tp, gana: v.gana, riesgoEur: pos.real.riesgoEstimadoEur };
    } finally { corriendo = false; }
}
/** Lo que le diría un compañero prudente sobre esa idea. No obliga. */
function consejosElla(p) {
    const sym = catalogo.mapaActivos(estado)[p.activo]; if (!sym) return []; const dir = p.lado === 'venta' ? -1 : 1;
    return limites.consejos({ activo: p.activo, turno: sym.turno, dir, stop: +p.stop, objetivo: +p.objetivo }, { precio: p.precio, coste: p.coste, atr15: p.atr15, atr4h: p.atr4h }, cuentaElla());
}
/** Mover el stop de una suya, siempre hacia el lado que protege. Nunca se aleja. */
async function ajustarElla(casilla, stop) {
    const no = error => ({ ok: false, error });
    if (!await ocupar()) return no('el laboratorio está ocupado');
    try {
        const pos = estado.abiertas.find(p => p.casilla === casilla && limites.suya(p)); if (!pos) return no('esa operación ya no está abierta');
        const sym = catalogo.mapaActivos(estado)[pos.s], d = await broker.diferencial(sym.id).catch(() => null), px = d && (pos.dir > 0 ? d.venta : d.compra), antes = pos.sl, colchon = .3 * (pos.atr || pos.riesgo);
        if (!(+stop > 0) || (stop - pos.sl) * pos.dir <= 0) return no('el stop solo se mueve para proteger, nunca para dar más aire');
        if (!px) return no('Pepperstone no da el precio de ahora');
        if ((px - stop) * pos.dir < colchon) return no('ese stop está pegado al precio: para eso, ciérrala');
        pos.sl = +stop;
        if (!await broker.actualizarSLTP(pos, sym, nota).catch(() => false)) { pos.sl = antes; return no('Pepperstone no ha aceptado el cambio de stop'); }
        nota(`anastasia mueve el stop de ${casilla} a ${pos.sl}`); huboCambioCiclo = true; guardar(true);
        return { ok: true, stop: pos.sl };
    } finally { corriendo = false; }
}
/** El precio de ahora de una suya, y hasta dónde llegó a ganar y a perder. Sirve para cuidarla y, al cerrarse, para aprender. */
async function medirElla(casilla) {
    const pos = estado.abiertas.find(p => p.casilla === casilla && limites.suya(p)); if (!pos || !(pos.riesgo > 0)) return null;
    const sym = catalogo.mapaActivos(estado)[pos.s], d = sym && await broker.diferencial(sym.id).catch(() => null), px = d && (pos.dir > 0 ? d.venta : d.compra); if (!px) return null;
    const R = (px - pos.entrada) * pos.dir / pos.riesgo; pos.maxR = +Math.max(pos.maxR || 0, R).toFixed(2); pos.minR = +Math.min(pos.minR || 0, R).toFixed(2);
    return { precio: px, R: +R.toFixed(2), maxR: pos.maxR, minR: pos.minR };
}
/** Para saber si todo va: cuándo dio la última señal el motor y si Pepperstone contesta. */
async function vida() { const c = await broker.estadoCuenta().catch(() => null); return { latido: Date.parse(estado.latido) || 0, broker: c && c.ok ? Date.parse(c.actualizado) || 0 : 0, saldoEur: c && c.ok ? c.balanceEur : null, mantenimiento: !!broker.enMantenimiento().activo }; }
/** Todo lo suyo, para ella y para la pantalla. Las que ordena Pedro van marcadas y no cuentan en su nota. */
function deElla() {
    const c = cuentaElla(), px = s => estado.precios && estado.precios[s] && estado.precios[s].precio, R = x => x == null ? null : +x.toFixed(2);
    return {
        demo: broker.esDemo(), mando: mandaElla() ? 'ella' : 'todos', riesgo: suRiesgo(), hoy: { aperturas: c.aperturas, eur: c.eur, racha: c.racha, enRiesgo: c.enRiesgo }, impide: puedeElla(),
        abiertas: c.abiertas.map(p => ({ casilla: p.casilla, activo: p.s, de: p.de, lado: p.dir < 0 ? 'venta' : 'compra', entrada: p.entrada, stop: p.sl, objetivo: p.tp, precio: px(p.s) || null, R: px(p.s) && p.riesgo > 0 ? R((px(p.s) - p.entrada) * p.dir / p.riesgo) : null, eur: p.real && p.real.riesgoEstimadoEur, abierta: p.abierta, razon: p.motivoP9, plan: p.plan, dir: p.dir, riesgo: p.riesgo, atr: p.atr, maxR: p.maxR || 0, minR: p.minR || 0, conStop: !!(p.real && p.real.slServidor != null) })),
        cerradas: estado.cerradas.filter(x => limites.suya(x) && x.confirmada && !x.sinDato).slice(0, 400).map(x => ({ id: String(x.dealId), activo: x.s, de: x.de, lado: x.dir < 0 ? 'venta' : 'compra', R: x.R, eur: x.euros, motivo: x.motivo, abierta: x.abierta, cerrada: x.cerradaBroker || x.cerrada, entrada: x.entrada, salida: x.salidaPrecio, plan: x.plan, razon: x.motivoP9, maxR: x.maxR == null ? null : x.maxR, riesgo: x.riesgo, tp: x.tp }))
    };
}

/** Los avisos frescos de las cuatro estrategias: los de la última vela y media. */
const avisosLab = () => (estado.sombras || []).filter(p => Date.now() - Date.parse(p.abierta) < 1.5 * TF[p.tf].ms).map(p => ({ casilla: p.casilla, est: p.est, tf: p.tf, activo: p.s, lado: p.dir < 0 ? 'venta' : 'compra', entrada: p.entrada, stop: p.sl, objetivo: p.tp, abierta: p.abierta }));
/** Lo que ha hecho la Anastasia v3.1 (el otro servicio, en la misma máquina): está a la vista en su panel y ella también aprende de eso. */
let v31 = { a: 0, cerradas: [], sombras: [] };
async function traerV31() {
    if (Date.now() - v31.a < 6 * 3600e3) return v31;
    const r = await fetch(process.env.ANASTASIA_V31_ESTADO || 'https://anastasia.34-24-255-179.sslip.io/anastasia/estado', { signal: AbortSignal.timeout(20000) }), d = await r.json(), corta = l => (Array.isArray(l) ? l : []).filter(x => x && Number.isFinite(x.R) && x.est && x.s).map(x => ({ est: 'v31-' + x.est, tf: x.tf, s: x.s, dir: x.dir < 0 ? -1 : 1, R: x.R, euros: +x.euros || 0, abierta: x.abierta, cerrada: x.cerrada }));
    return v31 = { a: Date.now(), cerradas: corta(d.cerradas), sombras: corta(d.sombraCerradas) };
}
/** Todo lo operado, para que saque sus conclusiones. */
const paraMetodo = () => ({ cerradas: estado.cerradas.filter(x => x.confirmada && !x.sinDato && x.R != null && esOperacionLimpia(x)), sombras: estado.sombrasCerradas || [], v31: { cerradas: v31.cerradas, sombras: v31.sombras } });
function mandar(quien) { estado.mando = quien === 'todos' ? 'todos' : 'ella'; nota(mandaElla() ? 'ANASTASIA AL MANDO: las cuatro estrategias solo avisan' : 'las cuatro estrategias también abren'); guardar(true); return { ok: true }; }

// Lo mínimo para saber si ha pasado algo importante, sin calcular el resumen entero
const novedades = () => ({
    freno: estadoFrenoDiario(),
    cerradas: (estado.cerradas || []).filter(x => x.confirmada && !x.sinDato && x.dealId && esOperacionLimpia(x)).slice(0, 15)
        .map(x => ({ id: String(x.dealId), activo: x.s, lado: x.dir < 0 ? 'venta' : 'compra', R: x.R, eur: x.euros }))
});

function guardarMensajeChat(rol, texto, modelo = null) {
    estado.chatHistorial = Array.isArray(estado.chatHistorial) ? estado.chatHistorial : [];
    estado.chatHistorial.push({ rol, texto: String(texto || '').slice(0, 4000), modelo, a: new Date().toISOString() });
    if (estado.chatHistorial.length > 40) estado.chatHistorial = estado.chatHistorial.slice(-40);
    guardar(true);
}

// --- Libro: historial previo del Kraken en Pepperstone (separado, nunca sumado a Anastasia) ---
let histCache = null, histAt = 0;
function historialKraken() {
    if (histCache && Date.now() - histAt < 10 * 60000) return histCache;
    try {
        const st = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'trading_state.json'), 'utf8'));
        const ops = (st.closedTradesHistory || []).filter(x => /pepper/i.test(x.broker || '') && /Pista (6M|6|9T|9):/.test(x.strategy || '')
            && !/Custodia/i.test(x.strategy || '') && !(Array.isArray(x.sucia) && x.sucia.length)).map(x => ({
            est: 'P' + /Pista (6M|6|9T|9):/.exec(x.strategy)[1], tf: x.timeframe, s: x.symbol, lado: x.side === 'SELL' ? 'V' : 'C',
            entrada: x.entryPrice, salida: +x.exitPrice || null, R: +(+x.rMultiple || 0).toFixed(2), verificada: !!x.pnlVerifiedByBroker,
            abierta: x.openedAt, cerrada: x.closedAt, motivo: x.closeReason
        }));
        const g = {};
        ops.forEach(o => {
            const k = `${o.est} ${o.tf} ${o.s} ${o.lado}`;
            const a = (g[k] = g[k] || { grupo: k, ops: 0, ganadas: 0, R: 0 });
            a.ops++; a.R += o.R; if (o.R > 0) a.ganadas++;
        });
        histCache = {
            nota: 'Archivo histórico del Kraken en Pepperstone (22-nov → 3-dic), separado de Anastasia.',
            grupos: Object.values(g).map(a => ({ ...a, R: +a.R.toFixed(2) })).sort((a, b) => b.R - a.R),
            ops: ops.sort((a, b) => (b.cerrada || '').localeCompare(a.cerrada || '')).slice(0, 150)
        };
        histAt = Date.now();
    } catch (e) { histCache = { error: e.message, grupos: [], ops: [] }; }
    return histCache;
}

const TXT_SALIDA = {
    STD: 'stop personal 1,5 ATR · objetivo personal 3,0 ATR',
    T2:  'stop personal 1,5 ATR · objetivo personal 2,0 ATR',
    PE:  'pescador: stop 1 ATR, fuera si no da +0,5R en 3 velas, protege +0,2R al +1R y sigue a 1,5 ATR',
    P6X: 'stop personal 1,0 ATR · objetivo media (EMA20/VWAP) o 1,5 ATR · breakeven en servidor a +0,7 ATR · tope 12 velas',
    P6M: 'como P6 pero filtra desplomes (objetivo <= 3R) · breakeven en servidor a +0,7 ATR · sin corte por 12 velas'
};

function tarjetas(casillas, mapa) {
    const orden = ['p9|15m', 'p9|1H', 'p9t|15m', 'p9t|1H', 'p6|5m', 'p6m|5m'];
    const g = {};
    casillas.forEach(c => { const k = c.est + '|' + c.tf; (g[k] = g[k] || []).push(c); });
    const keys = [...orden.filter(k => g[k]), ...Object.keys(g).filter(k => !orden.includes(k))];
    const cerradasLimpias = (estado.cerradas || []).filter(esOperacionLimpia);

    return keys.map(k => {
        const cs = g[k];
        const [est, tf] = k.split('|');
        const ids = new Set(cs.map(c => c.id));
        const cer = cerradasLimpias.filter(x => ids.has(x.casilla) && x.confirmada && !x.sinDato);
        const activosUnicos = [...new Set(cs.map(c => (mapa[c.s] && mapa[c.s].nombre) || c.s))];
        return {
            estrategia: est.toUpperCase(),
            marco: tf,
            broker: 'Pepperstone cTrader #4285238 · compra y venta con cierre personal',
            horario: '24 h sigue al sol (Asia · Europa · EE. UU. · Oro 23 h · Cripto 24/7)',
            activosCount: activosUnicos.length,
            activosResumen: activosUnicos.join(' · '),
            casillasCount: cs.length,
            salidas: [...new Set(cs.map(c => c.salida))].map(x => x + ': ' + (TXT_SALIDA[x] || '')),
            pepperstone: {
                ops: cer.length,
                ganadas: cer.filter(x => x.R > 0).length,
                R: +cer.reduce((a, x) => a + (x.R || 0), 0).toFixed(2),
                euros: +cer.reduce((a, x) => a + (x.euros || 0), 0).toFixed(2)
            },
            abiertas: estado.abiertas.filter(p => ids.has(p.casilla)).length
        };
    });
}

function resumen() {
    const ahora = Date.now();
    const mapa = catalogo.mapaActivos(estado);
    const casillas = construirCasillas(estado);
    const idsActivas = new Set(casillas.map(c => c.id));
    const cerradasLimpias = (estado.cerradas || []).filter(esOperacionLimpia);

    const porCasilla = casillas.map(c => {
        const cs = cerradasLimpias.filter(x => x.casilla === c.id && x.confirmada && !x.sinDato);
        const R = cs.reduce((a, x) => a + (x.R || 0), 0);
        const eur = cs.reduce((a, x) => a + (x.euros || 0), 0);
        const rev = (estado.revisiones && estado.revisiones[c.id]) || null;
        return {
            ...c,
            simboloBroker: (mapa[c.s] && mapa[c.s].nombre) || c.s,
            digits: (mapa[c.s] && mapa[c.s].digits) ?? 2,
            ops: cs.length,
            ganadas: cs.filter(x => x.R > 0).length,
            R: +R.toFixed(2),
            euros: +eur.toFixed(2),
            abierta: estado.abiertas.find(x => x.casilla === c.id) || null,
            revision: rev
        };
    });

    const abiertasEnriquecidas = estado.abiertas.map(p => {
        const pxObj = estado.precios && estado.precios[p.s];
        const precioActual = pxObj ? pxObj.precio : p.entrada;
        const flotanteR = (p.riesgo && p.riesgo > 0 && precioActual != null)
            ? +(((precioActual - p.entrada) * p.dir / p.riesgo).toFixed(2))
            : null;
        return {
            ...p,
            simboloBroker: (p.real && p.real.simbolo) || (mapa[p.s] && mapa[p.s].nombre) || p.s,
            digits: p.digits ?? (mapa[p.s] && mapa[p.s].digits) ?? 2,
            precioActual,
            flotanteR
        };
    });

    const activosLista = Object.entries(mapa).map(([clave, cfg]) => {
        const px = estado.precios && estado.precios[clave];
        return {
            clave,
            id: cfg.id,
            nombre: cfg.nombre,
            desc: cfg.desc,
            turno: cfg.turno,
            zona: cfg.zona,
            digits: cfg.digits,
            vol: cfg.vol,
            extra: !!cfg.extra,
            soloElla: !!cfg.soloElla,
            pausado: !!cfg.pausado,
            enSesion: catalogo.enSesionActivo(cfg, ahora, relojUS),
            enEntrada: catalogo.enVentanaEntrada(cfg, ahora, relojUS),
            precio: px ? px.precio : null,
            ultimaVela: px ? px.t : null,
            abiertas: estado.abiertas.filter(p => p.s === clave).length
        };
    });

    const cerradasEquipo = cerradasLimpias.filter(x => idsActivas.has(x.casilla));
    const cerradasRetiradas = cerradasLimpias.filter(x => !idsActivas.has(x.casilla) && !limites.suya(x));
    const conf = cerradasEquipo.filter(x => x.confirmada && !x.sinDato);
    const R = conf.reduce((a, x) => a + (x.R || 0), 0);
    const eur = conf.reduce((a, x) => a + (x.euros || 0), 0);
    const Rret = cerradasRetiradas.reduce((a, x) => a + (x.R || 0), 0);

    return {
        motor: 'Anastasia 24 h (P9 · P9T · P6 · P6M · compra y venta · 100 % Pepperstone + Firestore)',
        ahora: new Date().toISOString(),
        inicio: estado.inicio,
        epocaLimpia: estado.epocaLimpia || EPOCA_LIMPIA,
        archivoRender: estado.archivoRender || null,
        firestoreActivo: store.isConfigured(),
        cuentaPepperstone: null, // se rellena en caliente desde cache de broker en /anastasia/estado
        riesgoConfig: broker.configRiesgo(),
        turnos: turnos.horarioItalia(),
        abiertosAhora: turnos.abiertos(),
        activos: activosLista,
        totales: {
            ops: conf.length,
            ganadas: conf.filter(x => x.R > 0).length,
            R: +R.toFixed(2),
            eurosPepperstone: +eur.toFixed(2),
            pendientes: cerradasEquipo.filter(x => !x.confirmada).length,
            fuente: 'deals oficiales de Pepperstone cTrader (#4285238)'
        },
        archivoFantasma: estado.archivoFantasma || null,
        historicoRetiradas: { ops: cerradasRetiradas.length, ganadas: cerradasRetiradas.filter(x => x.R > 0).length, R: +Rret.toFixed(2) },
        frenoDiario: estadoFrenoDiario(),
        pausaGeneral: estado.pausaGeneral || null,
        mando: estado.mando,
        sombra: { abiertas: (estado.sombras || []).length, cerradas: (estado.sombrasCerradas || []).length },
        gastoVertex: vertex.estadoGasto(),
        latido: estado.latido || null,
        revisiones: estado.revisiones || {},
        tarjetas: tarjetas(casillas, mapa),
        historialKraken: historialKraken(),
        casillas: porCasilla,
        abiertas: abiertasEnriquecidas,
        cerradas: cerradasEquipo.slice(0, 250),
        cerradasRetiradas: cerradasRetiradas.slice(0, 60),
        chatHistorial: (estado.chatHistorial || []).slice(-30),
        log: estado.log.slice(0, 80),
        errores: estado.errores
    };
}

async function resumenConCuenta() {
    const cuenta = await broker.estadoCuenta().catch(() => null);
    const base = resumen();
    base.cuentaPepperstone = cuenta;
    return base;
}

async function start() {
    if (process.env.RENDER && process.env.ALLOW_RENDER_TRADING !== 'true') {
        console.warn('🛑 [ANASTASIA] Arranque desactivado en contenedor Render por seguridad (motor activo solo en Google Cloud).');
        return;
    }
    try {
        const [nube, opsNube] = await Promise.all([
            store.loadAnastasiaState().catch(() => null),
            store.queryAnastasiaClosedTrades(400).catch(() => [])
        ]);
        if (nube && nube.version === 1) {
            if (!localCargado || ((nube.cerradas || []).length > (estado.cerradas || []).length)) {
                estado = {
                    ...estado,
                    ...nube,
                    abiertas: nube.abiertas || [],
                    cerradas: nube.cerradas || [],
                    ultimaVela: nube.ultimaVela || {},
                    ultimaBajada: nube.ultimaBajada || {},
                    activosExtra: nube.activosExtra || estado.activosExtra || {},
                    activosPausados: nube.activosPausados || estado.activosPausados || [],
                    chatHistorial: nube.chatHistorial || estado.chatHistorial || [],
                    log: nube.log || []
                };
                if (nube.gastoVertex) vertex.cargarGasto(nube.gastoVertex);
                console.log(`🔥 [ANASTASIA] Estado hidratado desde Firestore (${estado.cerradas.length} cerradas, ${estado.abiertas.length} abiertas).`);
            }
        }
        if (Array.isArray(opsNube) && opsNube.length > 0) {
            const ya = new Set(estado.cerradas.map(x => String((x.real && x.real.positionId) || x.dealId || `${x.casilla}_${x.cerrada}`)));
            let rec = 0;
            for (const op of opsNube) {
                if (!esOperacionLimpia(op)) continue;
                const k = String((op.real && op.real.positionId) || op.dealId || `${op.casilla}_${op.cerrada}`);
                if (op && op.casilla && !ya.has(k)) {
                    estado.cerradas.push(op);
                    ya.add(k);
                    rec++;
                }
            }
            if (rec > 0) {
                estado.cerradas.sort((a, b) => String(b.cerrada || '').localeCompare(String(a.cerrada || '')));
                console.log(`🔥 [ANASTASIA] +${rec} operaciones históricas recuperadas de anastasia_operaciones.`);
            }
        }
        if (localCargado && !nube) guardar(true);
    } catch (e) { }

    if (!estado.soloReal) {
        const fa = estado.abiertas.filter(p => !(p.real && p.real.positionId));
        const fc = estado.cerradas.filter(x => !(x.real && x.real.positionId));
        estado.archivoFantasma = {
            hasta: new Date().toISOString(),
            cerradas: fc.length,
            R: +fc.reduce((a, x) => a + (+x.R || 0), 0).toFixed(2),
            abiertasDescartadas: fa.length
        };
        estado.abiertas = estado.abiertas.filter(p => p.real && p.real.positionId);
        estado.cerradas = estado.cerradas.filter(x => x.real && x.real.positionId);
        estado.soloReal = new Date().toISOString();
        estado.inicio = estado.soloReal;
        nota(`modo 100 % Pepperstone activo: archivadas ${fc.length} cerradas y ${fa.length} abiertas fantasma`);
        guardar(true);
    }

    if (estado.epocaLimpia !== EPOCA_LIMPIA) {
        const sucias = (estado.cerradas || []).filter(x => !esOperacionLimpia(x));
        const limpias = (estado.cerradas || []).filter(esOperacionLimpia);
        const suciasConf = sucias.filter(x => x.confirmada && !x.sinDato);
        estado.archivoRender = {
            desde: estado.inicio || null,
            hasta: EPOCA_LIMPIA,
            ops: sucias.length,
            R: +suciasConf.reduce((a, x) => a + (+x.R || 0), 0).toFixed(2),
            euros: +suciasConf.reduce((a, x) => a + (+x.euros || 0), 0).toFixed(2),
            motivo: 'Archivadas por choque de doble servidor (Render vs Google Cloud); conservadas íntegramente en Firestore anastasia_operaciones.'
        };
        estado.cerradas = limpias;
        estado.inicio = EPOCA_LIMPIA;
        estado.epocaLimpia = EPOCA_LIMPIA;
        estado.errores = 0;
        estado.log = [];
        nota(`inicio limpio desde 04/12 07:00 Roma (archivadas ${sucias.length} ops contaminadas por Render; ${limpias.length} cerradas y ${(estado.abiertas || []).length} abiertas limpias conservadas)`);
        guardar(true);
    }

    if (!estado.parche20261206) {
        const dupElim = deduplicarCerradas();
        const errPrev = estado.errores || 0;
        estado.errores = 0;
        estado.parche20261206 = new Date().toISOString();
        nota(`parche 06/12 aplicado: riesgo 10 €/R · SL/TP servidor · ${dupElim} duplicado(s) limpiados · contador errores reiniciado (prev ${errPrev})`);
        guardar(true);
    } else if (deduplicarCerradas() > 0) {
        guardar(true);
    }

    setTimeout(ciclo, 8000);
    setInterval(ciclo, 60000);
    const cas = construirCasillas(estado);
    console.log(`🟣 [ANASTASIA] Motor 24 h en marcha sobre Pepperstone #4285238: ${Object.keys(catalogo.mapaActivos(estado)).length} activos · ${cas.length} casillas (P9 · P9T · P6 · P6M en Compra y Venta).`);
}

module.exports = {
    start,
    resumen,
    resumenConCuenta,
    construirCasillas,
    agregarActivo,
    alternarPausaActivo,
    pausarTodo,
    cerrarAMano,
    abrirElla,
    ajustarElla,
    consejosElla,
    puedeElla,
    deElla,
    medirElla,
    vida,
    avisosLab,
    paraMetodo,
    traerV31,
    mandar,
    novedades,
    paraMirar: () => ({ activosExtra: estado.activosExtra || {}, activosPausados: estado.activosPausados || [] }),   // solo lectura, para mercado.js
    guardarMensajeChat,
    get CASILLAS() { return construirCasillas(estado); },
    _test: { sumarLosSuyos: () => { buscadosElla = 0; return sumarLosSuyos(); }, revisarCasilla, gestionar, conciliar, cerrar, deduplicarCerradas, ciclo, estado: () => estado }
};
