/**
 * ANASTASIA · MOTOR (versión 1, FANTASMA): opera en papel las casillas de P9 que pasaron el examen.
 *
 * - Cada minuto mira qué casillas tienen una vela NUEVA ya cerrada (5m, 15m o 1H) y solo entonces baja velas de Alpaca
 *   (las mismas que usó el examen) y evalúa P9 (26 Hermanas) en la última vela cerrada.
 * - Ventas: P9 sobre el gráfico espejo, exactamente como en el examen.
 * - Si P9 da la señal oficial (BUY en su lado) y el mercado de EE. UU. está en horario de entrada (9:30-15:30 NY),
 *   abre una posición FANTASMA al precio de cierre de esa vela, con la salida de la casilla:
 *     STD stop 1,5 ATR / objetivo 3 ATR · T2 stop 1,5 / objetivo 2 · PE (pescador) stop 1 ATR, si en 3 velas no
 *     llega a +0,5R sale, al +1R protege +0,2R y luego sigue a 1,5 ATR del mejor precio.
 *   Todas (5m, 15m y 1H) se cierran al cierre de NY: nada abierto de un día para otro (pedido de Pedro). Costes: 1 pb por lado (acciones EE. UU. en Pepperstone).
 * - Desde el 3-dic copia cada posición en la demo de Pepperstone (anastasia/pepperstone.js; ANASTASIA_PEP=off para apagar). Guarda su estado en anastasia_estado.json y lo sirve en /anastasia/estado.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
const ti = require('../functions/technical_indicators');
const { hermanas } = require('../functions/strategy_signals_v2');
const { evaluateStrategiesForBar } = require('../functions/strategy_signals');
const store = require('../functions/firestore_store');
const turnos = require('./turnos');
const vertex = require('./vertex');
const broker = require('./pepperstone');
const pep = require('../functions/pepperstone_centinela');

// Equipo v1 (examen sep–nov con costes reales). titular = gana los 3 meses con varias salidas; observacion = 3 meses con una.
// 3-dic (Pedro): análisis real de DOS estrategias en varios activos, simétricas (compra y venta), con sus marcos fijos:
//   P9 (26 Hermanas) en 15m y 1H, salida STD · P6 y P6M (reversión a la media) en 5m, con su salida propia.
// Solo cambian los activos. Todo en Pepperstone (gráfico, órdenes y resultados).
const ACTIVOS = ['NVDA', 'TSLA', 'GOOGL', 'AMZN', 'PLTR', 'TSM', 'AAPL', 'BABA', 'XAUUSD', 'SOLUSD'];
const CASILLAS = ACTIVOS.flatMap(s => ['C', 'V'].flatMap(lado => [
    { est: 'p9', s, tf: '15m', lado, salida: 'STD', nivel: 'prueba' },
    { est: 'p9', s, tf: '1H', lado, salida: 'STD', nivel: 'prueba' },
    { est: 'p6', s, tf: '5m', lado, salida: 'P6X', nivel: 'prueba' },
    { est: 'p6m', s, tf: '5m', lado, salida: 'P6M', nivel: 'prueba' }
])).map(c => ({ ...c, id: `${c.est}_${c.tf}_${c.s}_${c.lado}` }));

const TF = { '5m': { api: '5Min', ms: 3e5, dias: 12 }, '15m': { api: '15Min', ms: 9e5, dias: 35 }, '1H': { api: '1Hour', ms: 36e5, dias: 120 } };
const SALIDAS = { STD: { sl: 1.5, tp: 3 }, T2: { sl: 1.5, tp: 2 }, PE: { sl: 1, tp: null }, P6X: { sl: 1, tp: null }, P6M: { sl: 1, tp: null } };
const COSTE_PB = 1;
const FILE = path.join(__dirname, '..', 'functions', 'anastasia_estado.json');
const HEADERS = () => ({ 'APCA-API-KEY-ID': process.env.ALPACA_API_KEY || '', 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY || '' });

let estado = { version: 1, inicio: new Date().toISOString(), abiertas: [], cerradas: [], ultimaVela: {}, ultimaBajada: {}, log: [], errores: 0 };
let localCargado = false;
try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (j && j.version === 1) { estado = { ...estado, ...j }; localCargado = true; } } catch (e) { }
const guardar = (forceCloud = false) => {
    try { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(estado)); fs.renameSync(tmp, FILE); } catch (e) { }
    estado.gastoVertex = vertex.estadoGasto();
    store.syncAnastasiaState(estado, forceCloud).catch(() => { });
};
const nota = t => { estado.log.unshift(`${new Date().toISOString().slice(11, 19)} ${t}`); if (estado.log.length > 120) estado.log.length = 120; };

const relojUS = { open: null, nextCloseMs: 0, checkedAt: 0 };
async function refrescarRelojUS() {
    if (Date.now() - relojUS.checkedAt < 5 * 60000 || !HEADERS()['APCA-API-KEY-ID']) return;
    const base = (process.env.ALPACA_BASE_URL || 'https://paper-api.alpaca.markets').replace(/\/v2\/?$/, '');
    const r = await get(`${base}/v2/clock`);
    relojUS.checkedAt = Date.now();
    if (r.status === 200 && r.data && typeof r.data.is_open === 'boolean') {
        relojUS.open = r.data.is_open;
        relojUS.nextCloseMs = Date.parse(r.data.next_close || 0) || 0;
    }
}

const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short' });
function ny(ms) { const p = nyFmt.formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {}); return { mins: (+p.hour % 24) * 60 + (+p.minute), wd: p.weekday }; }
const laborable = ms => { const w = ny(ms).wd; return w !== 'Sat' && w !== 'Sun'; };
const cercaCierreNY = ms => ny(ms).mins >= 955 || !!(relojUS.open && relojUS.nextCloseMs && relojUS.nextCloseMs - ms <= 5 * 60000 && ms <= relojUS.nextCloseMs + 15 * 60000);
const enEntrada = ms => {
    if (relojUS.open === false && Math.abs(Date.now() - ms) < 20 * 60000) return false;
    if (relojUS.open && relojUS.nextCloseMs && relojUS.nextCloseMs - ms <= 30 * 60000) return false;
    return laborable(ms) && ny(ms).mins >= 570 && ny(ms).mins < 930;   // 9:30-15:30 NY (y respeta festivos / cierres anticipados)
};
const enSesion = ms => laborable(ms) && ny(ms).mins >= 570 && ny(ms).mins < 960;

function get(url) {
    return new Promise(res => {
        https.get(url, { headers: HEADERS() }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res({ status: r.statusCode, data: JSON.parse(d) }); } catch (e) { res({ status: r.statusCode }); } }); })
            .on('error', e => res({ status: 0, error: e.message }))
            .setTimeout(15000, function () { this.destroy(new Error('timeout 15 s')); });
    });
}
// 3-dic (Pedro): TODO sale de Pepperstone. Las velas son las del gráfico de Pepperstone (cTrader), no de Alpaca.
async function velas(sym, tf) {
    const id = broker.SIMBOLOS[sym] && broker.SIMBOLOS[sym].id;
    if (!id) throw new Error(`${sym} no está en Pepperstone`);
    const r = await pep.getTrendbarsViaOpenAPI(id, tf, Date.now() - TF[tf].dias * 864e5, Date.now());
    if (!r || r.error || !r.bars) throw new Error(`velas Pepperstone ${sym} ${tf}: ${(r && (r.error || r.description)) || 'sin respuesta'}`);
    // solo velas cerradas
    return r.bars.filter(b => Date.parse(b.t) + TF[tf].ms <= Date.now());
}

// gestiona una posición abierta con una vela real (precios reales); lado +1 compra, -1 venta
function gestionar(pos, b) {
    const d = pos.dir, sp = SALIDAS[pos.salida];
    const adv = d > 0 ? b.l : b.h, fav = d > 0 ? b.h : b.l;      // peor y mejor precio de la vela para la posición
    const pasa = (precio, nivel) => d > 0 ? precio <= nivel : precio >= nivel;   // ¿tocó el stop?
    const llega = (precio, nivel) => d > 0 ? precio >= nivel : precio <= nivel; // ¿tocó el objetivo?
    pos.velas = (pos.velas || 0) + 1;
    if (pasa(adv, pos.sl)) return cerrar(pos, d > 0 ? Math.min(pos.sl, b.o) : Math.max(pos.sl, b.o), pos.armada ? 'protegida' : 'stop', b.t);
    if (pos.tp != null && llega(fav, pos.tp)) return cerrar(pos, pos.tp, 'objetivo', b.t);
    pos.mejor = d > 0 ? Math.max(pos.mejor, b.h) : Math.min(pos.mejor, b.l);
    if (pos.be != null && !pos.armada && llega(fav, pos.be)) { pos.armada = true; pos.sl = d > 0 ? Math.max(pos.sl, pos.entrada) : Math.min(pos.sl, pos.entrada); }
    if (pos.salida === 'P6X' && pos.velas >= 12) return cerrar(pos, b.c, 'tiempo (12 velas)', b.t);
    if (pos.salida === 'PE') {
        const ganado = (pos.mejor - pos.entrada) * d;
        if (!pos.armada && ganado >= pos.riesgo) { pos.armada = true; pos.sl = pos.entrada + d * 0.2 * pos.riesgo; }
        if (pos.armada) { const tr = pos.mejor - d * pos.atr * 1.5; pos.sl = d > 0 ? Math.max(pos.sl, tr) : Math.min(pos.sl, tr); }
        if (!pos.armada && pos.velas >= 3 && ganado < 0.5 * pos.riesgo) return cerrar(pos, b.c, 'no picó', b.t);
    }
    const fin = Date.parse(b.t) + TF[pos.tf].ms;
    if (cercaCierreNY(fin)) return cerrar(pos, b.c, 'cierre NY', b.t);
    if (fin - Date.parse(pos.abierta) > (pos.tf === '1H' ? 7 : pos.tf === '15m' ? 3 : 2) * 864e5) return cerrar(pos, b.c, 'tiempo', b.t);
    return false;
}
let huboCambioCiclo = false;
// Cache por ciclo: la misma serie (activo, marco, lado) se enriquece una sola vez aunque la usen varias casillas
const memo = new Map();
function serieEnriquecida(c, bars, lado) {
    const k = `${c.s}|${c.tf}|${lado}|${bars.length}|${bars[bars.length - 1].t}`;
    if (memo.has(k)) return memo.get(k);
    const K = lado === 'V' ? 2 * Math.max(...bars.map(b => b.h)) : 0;
    const serie = K ? bars.map(b => ({ ...b, o: K - b.o, h: K - b.l, l: K - b.h, c: K - b.c })) : bars;
    const r = { K, serie, en: ti.enrichBarsWithIndicators(serie) };
    memo.set(k, r); return r;
}
// Latido: última vela revisada por casilla y qué dijo la estrategia (para saber si el motor trabaja aunque no opere)
function apuntar(c, t, que) { (estado.revisiones = estado.revisiones || {})[c.id] = { vela: t, que, a: new Date().toISOString() }; }
// Cierre: el motor decide salir y lo ejecuta en Pepperstone. El resultado NO lo calcula el motor:
// queda "pendiente" hasta leerlo del historial de Pepperstone (conciliar()).
function cerrar(pos, salida, motivo, t, yaCerradaEnBroker = false) {
    estado.abiertas = estado.abiertas.filter(x => x !== pos);
    estado.cerradas.unshift({ ...pos, motivo, cerrada: new Date(t ? Date.parse(t) + TF[pos.tf].ms : Date.now()).toISOString(), R: null, euros: null, confirmada: false });
    if (estado.cerradas.length > 2000) estado.cerradas.length = 2000;
    huboCambioCiclo = true;
    nota(`cierra ${pos.casilla} (${motivo}); resultado pendiente de Pepperstone`);
    if (!yaCerradaEnBroker) broker.cerrar(pos, nota).then(() => guardar(true)).catch(() => { });
    return true;
}

// Lee de Pepperstone el resultado real de cada cierre pendiente
async function conciliar() {
    for (const x of estado.cerradas.filter(x => !x.confirmada && x.real && x.real.positionId).slice(0, 10)) {
        let r = null; try { r = await broker.resultado(x); } catch (e) { }
        if (!r) { if (Date.now() - Date.parse(x.cerrada) > 6 * 3600e3) { x.confirmada = true; x.sinDato = true; nota(`sin resultado de Pepperstone para ${x.casilla} tras 6 h`); } continue; }
        Object.assign(x, { entrada: r.entrada, salidaPrecio: r.salida, R: r.R, euros: r.euros, cerradaBroker: r.cerradaBroker, dealId: r.dealId, confirmada: true });
        huboCambioCiclo = true;
        nota(`pepperstone confirma ${x.casilla}: ${r.R == null ? 'sin R (huérfana)' : (r.R >= 0 ? '+' : '') + r.R + 'R'} (${r.euros >= 0 ? '+' : ''}${r.euros} €)`);
    }
}

async function revisarCasilla(c, bars) {
    const i = bars.length - 1; if (i < 200) return;
    const ult = bars[i], tUlt = ult.t;
    // gestionar posición abierta de la casilla con las velas nuevas
    for (const pos of estado.abiertas.filter(p => p.casilla === c.id)) {
        for (const b of bars.filter(b => b.t > (pos.ultVela || pos.abierta))) { pos.ultVela = b.t; if (gestionar(pos, b)) break; }
    }
    if (c.retirada) return;
    if (estado.ultimaVela[c.id] === tUlt) return;        // esta vela ya se evaluó
    estado.ultimaVela[c.id] = tUlt;
    if (estado.abiertas.some(p => p.casilla === c.id)) return;  // una posición por casilla
    if (!enEntrada(Date.parse(tUlt) + TF[c.tf].ms)) return;
    if (c.est !== 'p9') {   // P6 / P6M con la señal del Kraken; ventas = la misma señal sobre el gráfico espejo
        const { K: K6, serie: serie6, en } = serieEnriquecida(c, bars, c.lado);
        const m = x => K6 ? K6 - x : x;                       // precio espejo <-> real
        const lo = Math.max(0, i - 400), win = en.slice(lo, i + 1), j = i - lo;
        // P6 en el Kraken solo se habilitó para NVDA/TSLA/oro: aquí la misma lógica se aplica a todos los activos (alias de activo habilitado)
        let sg; try { sg = (evaluateStrategiesForBar(c.s === 'XAUUSD' ? 'XAUUSD' : 'NVDA', win, j) || []).find(x => x.stratCode === c.est); } catch (e) { return; }
        apuntar(c, tUlt, sg ? (sg.action === 'BUY' ? 'señal' : 'sin señal: ' + String(sg.blockedReason || '').slice(0, 90)) : 'sin señal');
        if (!sg || sg.action !== 'BUY') return;
        const mEntrada = serie6[i].c, riesgo = mEntrada - sg.sl;           // en el espejo todo es una compra
        if (!(riesgo > 0) || !(sg.tp > mEntrada)) return;
        const dir = K6 ? -1 : 1, entrada = ult.c;
        const pos = { est: c.est, casilla: c.id, s: c.s, tf: c.tf, lado: c.lado, dir, salida: c.salida, nivel: c.nivel, abierta: new Date(Date.parse(tUlt) + TF[c.tf].ms).toISOString(),
            entrada, atr: sg.atr, riesgo, sl: m(sg.sl), tp: m(sg.tp), be: m(sg.breakevenTrigger), mejor: entrada, armada: false, velas: 0, ultVela: tUlt,
            score: sg.score, nivelFamilias: '-', motivoP9: (sg.signalReason || '').slice(0, 160) };
        estado.abiertas.push(pos);
        huboCambioCiclo = true;
        nota(`señal ${c.id} ${dir < 0 ? 'venta' : 'compra'} a ${entrada} (score ${sg.score}, objetivo ${+pos.tp.toFixed(2)})`);
        if (!(await broker.abrir(pos, estado, nota))) { estado.abiertas = estado.abiertas.filter(x => x !== pos); return; }
        pos.slInicial = pos.sl;
        return;
    }
    // P9 en su lado (ventas = gráfico espejo)
    const { en } = serieEnriquecida(c, bars, c.lado);
    const lo = Math.max(0, i - 400), win = en.slice(lo, i + 1), j = i - lo;
    let p; try { p = hermanas(c.s, win, j); } catch (e) { return; }
    apuntar(c, tUlt, p && p.action === 'BUY' ? 'señal' : 'sin señal');
    if (!p || p.action !== 'BUY') return;
    const b = en[i]; const atr = Math.max(ult.c * 0.0005, b.atr || ult.c * 0.01);
    const sp = SALIDAS[c.salida], dir = c.lado === 'V' ? -1 : 1, entrada = ult.c, riesgo = atr * sp.sl;
    const pos = { est: 'p9', casilla: c.id, s: c.s, tf: c.tf, lado: c.lado, dir, salida: c.salida, nivel: c.nivel, abierta: new Date(Date.parse(tUlt) + TF[c.tf].ms).toISOString(),
        entrada, atr, riesgo, sl: entrada - dir * riesgo, tp: sp.tp ? entrada + dir * atr * sp.tp : null, mejor: entrada, armada: false, velas: 0, ultVela: tUlt,
        score: p.score, nivelFamilias: p.nivel, motivoP9: (p.reason || '').slice(0, 160) };
    estado.abiertas.push(pos);
    huboCambioCiclo = true;
    nota(`señal ${c.id} ${c.lado === 'V' ? 'venta' : 'compra'} a ${entrada} (score ${p.score}, ${p.nivel}/6 familias)`);
    if (!(await broker.abrir(pos, estado, nota))) { estado.abiertas = estado.abiertas.filter(x => x !== pos); return; }
    pos.slInicial = pos.sl;
}

let corriendo = false;
async function ciclo() {
    if (corriendo) return; corriendo = true;
    huboCambioCiclo = false;
    memo.clear();
    estado.latido = new Date().toISOString();
    try {
        const ahora = Date.now();
        if (!enSesion(ahora) && !enSesion(ahora - 15 * 60000) && !estado.abiertas.length) { if (estado.cerradas.some(x => !x.confirmada)) { await conciliar().catch(() => { }); guardar(huboCambioCiclo); } return; }      // fuera de la sesión de EE. UU. (salvo posiciones abiertas)
        await refrescarRelojUS().catch(() => { });
        // Huérfanas: posiciones ANASTASIA_ en el bróker que el motor no tiene (se cierran y se apuntan con su resultado real)
        try { for (const h of await broker.barrerHuerfanas(estado, nota)) { estado.cerradas.unshift({ ...h, motivo: 'huérfana cerrada (fallo de registro al abrir)', cerrada: new Date().toISOString(), R: null, euros: null, confirmada: false }); huboCambioCiclo = true; } } catch (e) { }
        // Posiciones que Pepperstone cerró por su cuenta (su stop/objetivo)
        try { for (const p of await broker.cerradasPorBroker(estado)) cerrar(p, null, 'cerrada por Pepperstone (stop/objetivo del bróker)', null, true); } catch (e) { }
        const pares = {};
        CASILLAS.forEach(c => (pares[c.s + '|' + c.tf] = pares[c.s + '|' + c.tf] || []).push(c));
        const idsActivas = new Set(CASILLAS.map(c => c.id));
        estado.abiertas.forEach(p => {
            if (!idsActivas.has(p.casilla) && TF[p.tf]) {
                const k = p.s + '|' + p.tf;
                pares[k] = pares[k] || [];
                if (!pares[k].some(x => x.id === p.casilla)) pares[k].push({ id: p.casilla, s: p.s, tf: p.tf, retirada: true });
            }
        });
        for (const [k, cs] of Object.entries(pares)) {
            const [sym, tf] = k.split('|');
            const vela = Math.floor(ahora / TF[tf].ms) * TF[tf].ms;              // inicio de la vela en curso
            if (estado.ultimaBajada && estado.ultimaBajada[k] === vela && !estado.abiertas.some(p => p.s === sym && p.tf === tf)) continue;
            try {
                const bars = await velas(sym, tf);
                // Solo sellar ultimaBajada si Alpaca IEX ya entregó la vela recién cerrada (evita perder señales en :00:01)
                if (bars.length && Date.parse(bars[bars.length - 1].t) + TF[tf].ms >= vela) {
                    (estado.ultimaBajada = estado.ultimaBajada || {})[k] = vela;
                }
                for (const c of cs) await revisarCasilla(c, bars);
            } catch (e) { estado.errores++; nota(`error ${k}: ${e.message}`); }
        }
        await conciliar().catch(() => { });
        guardar(huboCambioCiclo);
    } finally { corriendo = false; }
}

// Libro: historial del Kraken en Pepperstone para las estrategias que pasaron a Anastasia (P6, P6M, P9, P9T).
// Solo operaciones limpias: sin Custodia, sin marca "sucia". Se guardan aparte, nunca mezcladas con las de Anastasia.
let histCache = null, histAt = 0;
function historialKraken() {
    if (histCache && Date.now() - histAt < 10 * 60000) return histCache;
    try {
        const st = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'trading_state.json'), 'utf8'));
        const ops = (st.closedTradesHistory || []).filter(x => /pepper/i.test(x.broker || '') && /Pista (6M|6|9T|9):/.test(x.strategy || '')
            && !/Custodia/i.test(x.strategy || '') && !(Array.isArray(x.sucia) && x.sucia.length)).map(x => ({
            est: 'P' + /Pista (6M|6|9T|9):/.exec(x.strategy)[1], tf: x.timeframe, s: x.symbol, lado: x.side === 'SELL' ? 'V' : 'C',
            entrada: x.entryPrice, salida: +x.exitPrice || null, R: +(+x.rMultiple || 0).toFixed(2), verificada: !!x.pnlVerifiedByBroker,
            abierta: x.openedAt, cerrada: x.closedAt, motivo: x.closeReason }));
        const g = {};
        ops.forEach(o => { const k = `${o.est} ${o.tf} ${o.s} ${o.lado}`; const a = g[k] = g[k] || { grupo: k, ops: 0, ganadas: 0, R: 0 }; a.ops++; a.R += o.R; if (o.R > 0) a.ganadas++; });
        histCache = { nota: 'Kraken en Pepperstone (22-nov → 3-dic), sin Custodia ni sucias. R calculada por el Kraken: SIN VERIFICAR con el bróker. Nunca se suma a Anastasia.',
            grupos: Object.values(g).map(a => ({ ...a, R: +a.R.toFixed(2) })).sort((a, b) => b.R - a.R), ops: ops.sort((a, b) => (b.cerrada || '').localeCompare(a.cerrada || '')).slice(0, 150) };
        histAt = Date.now();
    } catch (e) { histCache = { error: e.message, grupos: [], ops: [] }; }
    return histCache;
}

// Tarjetas: una por estrategia y marco, con dónde opera, cómo sale y cómo va (fantasma y Pepperstone)
const TXT_SALIDA = { STD: 'stop 1,5 ATR · objetivo 3 ATR', T2: 'stop 1,5 ATR · objetivo 2 ATR', PE: 'pescador: stop 1 ATR, fuera si no da +0,5R en 3 velas, protege +0,2R al +1R y sigue a 1,5 ATR',
    P6X: 'stop 1 ATR · objetivo volver a la media (EMA20/VWAP) o 1,5 ATR · breakeven a +0,7 ATR · fuera a las 12 velas', P6M: 'como P6 pero no entra si el objetivo queda a más de 3R (desplome) · sin salida por tiempo' };
function tarjetas() {
    const g = {};
    CASILLAS.forEach(c => { const k = c.est + '|' + c.tf; (g[k] = g[k] || []).push(c); });
    return Object.entries(g).map(([k, cs]) => {
        const [est, tf] = k.split('|'); const ids = new Set(cs.map(c => c.id));
        const cer = estado.cerradas.filter(x => ids.has(x.casilla) && x.confirmada && !x.sinDato);
        return { estrategia: est.toUpperCase(), marco: tf, broker: 'Pepperstone demo 4285238 · gráfico y resultados de Pepperstone', horario: 'sesión de Nueva York 15:30–22:00 (Roma); todo se cierra al cierre',
            casillas: cs.map(c => ({ id: c.id, activo: (broker.SIMBOLOS[c.s] || {}).nombre || c.s, lado: c.lado === 'V' ? 'venta' : 'compra', salida: c.salida, nivel: c.nivel })),
            salidas: [...new Set(cs.map(c => c.salida))].map(x => x + ': ' + (TXT_SALIDA[x] || '')),
            pepperstone: { ops: cer.length, ganadas: cer.filter(x => x.R > 0).length, R: +cer.reduce((a, x) => a + x.R, 0).toFixed(2), euros: +cer.reduce((a, x) => a + (x.euros || 0), 0).toFixed(2) },
            abiertas: estado.abiertas.filter(p => ids.has(p.casilla)).length };
    });
}

function resumen() {
    const idsActivas = new Set(CASILLAS.map(c => c.id));
    const porCasilla = CASILLAS.map(c => {
        const cs = estado.cerradas.filter(x => x.casilla === c.id && x.confirmada && !x.sinDato);
        const R = cs.reduce((a, x) => a + x.R, 0);
        return { ...c, ops: cs.length, ganadas: cs.filter(x => x.R > 0).length, R: +R.toFixed(2), abierta: estado.abiertas.find(x => x.casilla === c.id) || null };
    });
    const cerradasEquipo = estado.cerradas.filter(x => idsActivas.has(x.casilla));
    const cerradasRetiradas = estado.cerradas.filter(x => !idsActivas.has(x.casilla));
    const conf = cerradasEquipo.filter(x => x.confirmada && !x.sinDato);
    const R = conf.reduce((a, x) => a + (x.R || 0), 0), eur = conf.reduce((a, x) => a + (x.euros || 0), 0);
    const Rret = cerradasRetiradas.reduce((a, x) => a + x.R, 0);
    return { motor: 'Anastasia v1 (P9 + P6/P6M · solo Pepperstone: gráfico, órdenes y resultados)', ahora: new Date().toISOString(), inicio: estado.inicio, turnos: turnos.horarioItalia(), abiertosAhora: turnos.abiertos(),
        totales: { ops: conf.length, ganadas: conf.filter(x => x.R > 0).length, R: +R.toFixed(2), eurosPepperstone: +eur.toFixed(2), pendientes: cerradasEquipo.filter(x => !x.confirmada).length, fuente: 'historial de operaciones de Pepperstone (demo 4285238)' }, archivoFantasma: estado.archivoFantasma || null,
        historicoRetiradas: { ops: cerradasRetiradas.length, ganadas: cerradasRetiradas.filter(x => x.R > 0).length, R: +Rret.toFixed(2) },
        gastoVertex: vertex.estadoGasto(), latido: estado.latido || null, revisiones: estado.revisiones || {}, tarjetas: tarjetas(), historialKraken: historialKraken(),
        casillas: porCasilla, abiertas: estado.abiertas, cerradas: cerradasEquipo.slice(0, 200), cerradasRetiradas: cerradasRetiradas.slice(0, 60), log: estado.log.slice(0, 60), errores: estado.errores };
}

async function start() {
    try {
        const nube = await store.loadAnastasiaState();
        if (nube && nube.version === 1) {
            if (!localCargado || ((nube.cerradas || []).length > (estado.cerradas || []).length)) {
                estado = { ...estado, ...nube, abiertas: nube.abiertas || [], cerradas: nube.cerradas || [], ultimaVela: nube.ultimaVela || {}, ultimaBajada: nube.ultimaBajada || {}, log: nube.log || [] };
                if (nube.gastoVertex) vertex.cargarGasto(nube.gastoVertex);
                console.log(`🔥 [ANASTASIA] Estado hidratado desde Firestore (${estado.cerradas.length} cerradas, ${estado.abiertas.length} abiertas).`);
            }
        } else if (localCargado) {
            guardar(true);
        }
    } catch (e) { }
    // 3-dic (Pedro): desde ahora solo cuenta lo real. Lo fantasma de antes se archiva (solo el recuento) y se borra del libro.
    if (!estado.soloReal) {
        const fa = estado.abiertas.filter(p => !(p.real && p.real.positionId)), fc = estado.cerradas.filter(x => !(x.real && x.real.positionId));
        estado.archivoFantasma = { hasta: new Date().toISOString(), cerradas: fc.length, R: +fc.reduce((a, x) => a + (+x.R || 0), 0).toFixed(2), abiertasDescartadas: fa.length };
        estado.abiertas = estado.abiertas.filter(p => p.real && p.real.positionId);
        estado.cerradas = estado.cerradas.filter(x => x.real && x.real.positionId);
        estado.soloReal = new Date().toISOString(); estado.inicio = estado.soloReal;
        nota(`solo real: se archivan ${fc.length} cerradas y ${fa.length} abiertas fantasma; desde ahora todo sale de Pepperstone`);
        guardar(true);
    }
    setTimeout(ciclo, 20000);
    setInterval(ciclo, 60000);
    const nP9 = CASILLAS.filter(c => c.est === 'p9').length, nP6 = CASILLAS.length - nP9;
    console.log(`🟣 [ANASTASIA] Motor fantasma v1 en marcha: ${CASILLAS.length} casillas (${nP9} P9 + ${nP6} P6/P6M).`);
}

module.exports = { start, resumen, CASILLAS, _test: { revisarCasilla, gestionar, conciliar, cerrar, estado: () => estado } };
