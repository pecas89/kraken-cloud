/**
 * ANASTASIA · PEPPERSTONE cTRADER OPEN API (Demo #4285238 · ctidTraderAccountId 49442058)
 *
 * Cliente multiplexado sobre un único WebSocket persistente con Spotware:
 *  - Cero tormenta de conexiones (un solo WS autenticado con latido cada 15 s y reconexión automática).
 *  - Cola con freno de 260 ms para velas históricas (2137), respetando el límite oficial de 5 req/s de Spotware.
 *  - Espera real al evento ORDER_FILLED (executionType 3) al enviar órdenes de mercado (2106), eliminando huérfanas de raíz.
 *  - Redondeo exacto a los decimales reales (digits de 2116) para que Pepperstone acepte siempre el SL/TP personal (2110).
 *  - Sincronización de breakeven/trailing SL directamente en el servidor de Pepperstone (cierre 100 % personal por positionId).
 */
'use strict';

const pep = require('../functions/pepperstone_centinela');
const catalogo = require('./catalogo');

const ON = () => process.env.ANASTASIA_PEP !== 'off';
const MAX = () => parseInt(process.env.ANASTASIA_PEP_MAX || '80', 10);
const WS_URL = process.env.ANASTASIA_CTRADER_WS || 'wss://demo.ctraderapi.com:5036';

const CFG = () => ({
    clientId: pep.PEPPERSTONE_CONFIG.clientId,
    clientSecret: pep.PEPPERSTONE_CONFIG.clientSecret,
    accessToken: pep.PEPPERSTONE_CONFIG.accessToken,
    accountId: pep.PEPPERSTONE_CONFIG.accountId,
    accountNumber: pep.PEPPERSTONE_CONFIG.accountNumber
});

const TB_PERIOD = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '1H': 'H1', '4H': 'H4', '1D': 'D1' };
const specCache = new Map(); // symbolId -> { digits, pipPosition, lotSize, minVolume, stepVolume, schedule, scheduleTimeZone }

// --- Sesión WebSocket multiplexada con reconexión automática ---
let wsActual = null;
let conectandoPromesa = null;
let hbTimer = null;
let msgSeq = 0;
const pendientes = new Map();      // clientMsgId -> { resolve, timer }
const escuchasOrden = new Set();   // callbacks temporales para eventos 2126 / 2132

function limpiarSesion(motivo = 'WS cerrado') {
    if (hbTimer) { clearInterval(hbTimer); hbTimer = null; }
    if (wsActual) {
        try { wsActual.onopen = null; wsActual.onmessage = null; wsActual.onerror = null; wsActual.onclose = null; wsActual.close(); } catch (e) { }
        wsActual = null;
    }
    conectandoPromesa = null;
    for (const [, p] of pendientes) {
        clearTimeout(p.timer);
        p.resolve({ error: motivo });
    }
    pendientes.clear();
}

function enviarRaw(ws, payloadType, payload, timeoutMs = 15000) {
    return new Promise(resolve => {
        if (!ws || ws.readyState !== 1) return resolve({ error: 'WS no conectado' });
        const id = 'ana_' + (++msgSeq);
        const timer = setTimeout(() => {
            pendientes.delete(id);
            resolve({ error: 'timeout' });
        }, timeoutMs);
        pendientes.set(id, { resolve, timer });
        try {
            ws.send(JSON.stringify({ clientMsgId: id, payloadType, payload }));
        } catch (e) {
            clearTimeout(timer);
            pendientes.delete(id);
            resolve({ error: e.message });
        }
    });
}

async function asegurarConexion() {
    if (wsActual && wsActual.readyState === 1) return wsActual;
    if (conectandoPromesa) return conectandoPromesa;

    conectandoPromesa = (async () => {
        const cfg = CFG();
        if (!cfg.clientId || !cfg.accessToken) throw new Error('credenciales Pepperstone no configuradas');
        const ws = new WebSocket(WS_URL);
        await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('timeout abriendo WS cTrader')), 12000);
            ws.onopen = () => { clearTimeout(t); resolve(); };
            ws.onerror = err => { clearTimeout(t); reject(new Error((err && err.message) || 'error WS cTrader')); };
        });

        ws.onmessage = ev => {
            let msg;
            try { msg = JSON.parse(ev.data); } catch (e) { return; }
            for (const fn of escuchasOrden) {
                try { fn(msg); } catch (e) { }
            }
            if (msg.clientMsgId && pendientes.has(msg.clientMsgId)) {
                const p = pendientes.get(msg.clientMsgId);
                pendientes.delete(msg.clientMsgId);
                clearTimeout(p.timer);
                p.resolve(msg);
            }
        };
        ws.onerror = () => limpiarSesion('error WS');
        ws.onclose = () => limpiarSesion('cierre WS');

        const rApp = await enviarRaw(ws, 2100, { clientId: cfg.clientId, clientSecret: cfg.clientSecret }, 10000);
        if (rApp.error || (rApp.payload && rApp.payload.errorCode)) {
            const ec = rApp.error || rApp.payload.errorCode;
            limpiarSesion(ec);
            throw new Error('AppAuth cTrader: ' + ec);
        }
        const rAcc = await enviarRaw(ws, 2102, { ctidTraderAccountId: cfg.accountId, accessToken: cfg.accessToken }, 10000);
        if (rAcc.error || (rAcc.payload && rAcc.payload.errorCode)) {
            const ec = rAcc.error || rAcc.payload.errorCode;
            limpiarSesion(ec);
            throw new Error('AccountAuth cTrader: ' + ec);
        }

        wsActual = ws;
        if (hbTimer) clearInterval(hbTimer);
        hbTimer = setInterval(() => {
            if (wsActual && wsActual.readyState === 1) {
                try { wsActual.send(JSON.stringify({ payloadType: 51, payload: {} })); } catch (e) { }
            }
        }, 15000);
        if (hbTimer.unref) hbTimer.unref();
        conectandoPromesa = null;
        return ws;
    })().catch(e => {
        conectandoPromesa = null;
        throw e;
    });

    return conectandoPromesa;
}

async function pedir(payloadType, payload = {}, timeoutMs = 15000) {
    const cfg = CFG();
    for (let intento = 0; intento < 2; intento++) {
        try {
            const ws = await asegurarConexion();
            const msg = await enviarRaw(ws, payloadType, { ctidTraderAccountId: cfg.accountId, ...payload }, timeoutMs);
            if (msg.error && intento === 0 && /WS|timeout/i.test(msg.error)) {
                limpiarSesion(msg.error);
                continue;
            }
            if (msg.error) return { error: msg.error };
            if (msg.payload && msg.payload.errorCode) {
                return { error: msg.payload.errorCode, errorCode: msg.payload.errorCode, description: msg.payload.description };
            }
            return { payload: msg.payload || {}, payloadType: msg.payloadType };
        } catch (e) {
            if (intento === 0) { limpiarSesion(e.message); continue; }
            return { error: e.message };
        }
    }
    return { error: 'sin conexión cTrader' };
}

// --- Freno de 260 ms para peticiones históricas 2137 (máx. oficial Spotware: 5 req/s) ---
let colaVelas = Promise.resolve();
let ultimaVelaReqMs = 0;

function encolarHistorico(fn) {
    const tarea = colaVelas.then(async () => {
        const espera = Math.max(0, 260 - (Date.now() - ultimaVelaReqMs));
        if (espera > 0) await new Promise(r => setTimeout(r, espera));
        ultimaVelaReqMs = Date.now();
        return fn();
    });
    colaVelas = tarea.catch(() => { });
    return tarea;
}

async function velasPorId(symbolId, tf, dias = 10) {
    const period = TB_PERIOD[tf];
    if (!period) return { error: 'marco no válido: ' + tf };
    const toMs = Date.now(), fromMs = toMs - dias * 864e5;
    return encolarHistorico(async () => {
        let r = await pedir(2137, { symbolId: +symbolId, period, fromTimestamp: Math.floor(fromMs), toTimestamp: Math.floor(toMs) }, 25000);
        if (r.error === 'BLOCKED_PAYLOAD_TYPE') {
            await new Promise(res => setTimeout(res, 1200));
            ultimaVelaReqMs = Date.now();
            r = await pedir(2137, { symbolId: +symbolId, period, fromTimestamp: Math.floor(fromMs), toTimestamp: Math.floor(toMs) }, 25000);
        }
        if (r.error) return r;
        const bars = (r.payload.trendbar || []).map(b => {
            const lo = +b.low;
            return {
                t: new Date((b.utcTimestampInMinutes || 0) * 60000).toISOString(),
                o: (lo + (+b.deltaOpen || 0)) / 1e5,
                h: (lo + (+b.deltaHigh || 0)) / 1e5,
                l: lo / 1e5,
                c: (lo + (+b.deltaClose || 0)) / 1e5,
                v: +b.volume || 0
            };
        });
        bars.sort((a, b) => (a.t < b.t ? -1 : 1));
        return { bars };
    });
}

// Carga y cachea especificaciones exactas (digits, minVolume, schedule) desde cTrader (2116)
async function cargarEspecificaciones(symbolIds = []) {
    const faltan = [...new Set(symbolIds.map(Number).filter(id => id > 0 && !specCache.has(id)))];
    if (!faltan.length) return specCache;
    const r = await pedir(2116, { symbolId: faltan }, 20000);
    if (!r.error && r.payload && Array.isArray(r.payload.symbol)) {
        for (const s of r.payload.symbol) {
            specCache.set(+s.symbolId, {
                digits: Number.isFinite(+s.digits) ? +s.digits : 2,
                pipPosition: Number.isFinite(+s.pipPosition) ? +s.pipPosition : 1,
                lotSize: +s.lotSize || 100,
                minVolume: +s.minVolume || 10,
                stepVolume: +s.stepVolume || 10,
                slDistance: +s.slDistance || 0,
                tpDistance: +s.tpDistance || 0,
                scheduleTimeZone: s.scheduleTimeZone || null,
                schedule: Array.isArray(s.schedule) ? s.schedule : []
            });
        }
    }
    return specCache;
}

function obtenerSpec(sym) {
    if (!sym) return { digits: 2, vol: 10 };
    const sp = specCache.get(+sym.id);
    if (!sp) return { digits: Number.isFinite(+sym.digits) ? +sym.digits : 2, vol: +sym.vol || 10 };
    // Enriquecer schedule en el objeto sym en memoria para que catalogo.enVentanaEntrada respete subastas intradía
    if (sp.schedule && sp.schedule.length) {
        sym.schedule = sp.schedule;
        sym.scheduleTimeZone = sp.scheduleTimeZone || sym.zona;
    }
    const digits = Number.isFinite(+sp.digits) ? +sp.digits : (+sym.digits || 2);
    const rawVol = Math.max(+sp.minVolume || 1, +sym.vol || +sp.minVolume || 10);
    const step = +sp.stepVolume || 1;
    const vol = Math.max(+sp.minVolume || 1, Math.round(rawVol / step) * step);
    return { digits, vol, minVolume: sp.minVolume, stepVolume: sp.stepVolume, lotSize: sp.lotSize };
}

function redondearPrecio(val, digits = 2) {
    if (val == null || !Number.isFinite(+val)) return undefined;
    return +(+val).toFixed(Math.max(0, Math.min(8, +digits || 2)));
}

// --- Resumen en vivo de la cuenta Pepperstone #4285238 (cacheado 45 s) ---
let cacheCuenta = null, cacheCuentaMs = 0;
async function estadoCuenta(forzar = false) {
    if (!forzar && cacheCuenta && (Date.now() - cacheCuentaMs) < 45000) return cacheCuenta;
    const cfg = CFG();
    try {
        const [tr, rec] = await Promise.all([
            pedir(2121, {}, 10000),
            pedir(2124, {}, 10000)
        ]);
        if (!tr.error && tr.payload && tr.payload.trader) {
            const t = tr.payload.trader;
            const md = Math.pow(10, t.moneyDigits || 2);
            const posList = (!rec.error && rec.payload && Array.isArray(rec.payload.position)) ? rec.payload.position : [];
            const anaOpen = posList.filter(p => String(((p.tradeData || {}).comment) || '').startsWith('ANASTASIA_')).length;
            cacheCuenta = {
                ok: true,
                accountNumber: cfg.accountNumber,
                accountId: cfg.accountId,
                balanceEur: +(+(t.balance || 0) / md).toFixed(2),
                currency: 'EUR',
                leverage: t.leverageInCents ? `1:${Math.round(t.leverageInCents / 100)}` : '1:30',
                modoCuenta: t.accountType === 0 ? 'Hedging (cierre personal por operación)' : 'Netting',
                posicionesAbiertasBroker: posList.length,
                posicionesAnastasiaBroker: anaOpen,
                actualizado: new Date().toISOString()
            };
            cacheCuentaMs = Date.now();
            return cacheCuenta;
        }
    } catch (e) { }
    return cacheCuenta || { ok: false, accountNumber: cfg.accountNumber, accountId: cfg.accountId, balanceEur: null, currency: 'EUR', modoCuenta: 'Hedging (cierre personal)' };
}

async function posicionesAbiertasBroker() {
    const r = await pedir(2124, {}, 12000);
    if (r.error) return { error: r.error, positions: null };
    return { positions: (r.payload && r.payload.position) || [] };
}

// Envía orden MARKET (2106) y espera específicamente a ORDER_FILLED (executionType 3 / 'ORDER_FILLED')
async function ejecutarOrdenMercado(symbolId, lado, volumen, comentario) {
    const ws = await asegurarConexion();
    const cfg = CFG();
    const reqId = 'ord_' + (++msgSeq);

    return new Promise(resolve => {
        let resuelta = false;
        let acceptedPosId = null;

        const fin = res => {
            if (resuelta) return;
            resuelta = true;
            escuchasOrden.delete(onMsg);
            clearTimeout(timer);
            resolve(res);
        };

        const onMsg = msg => {
            const p = msg.payload || {};
            const orderComment = p.order && p.order.tradeData && p.order.tradeData.comment;
            const posComment = p.position && p.position.tradeData && p.position.tradeData.comment;
            const esMia = msg.clientMsgId === reqId || orderComment === comentario || posComment === comentario;
            if (!esMia) return;

            if (msg.payloadType === 2142 || msg.payloadType === 2132 || p.errorCode) {
                return fin({ rejected: true, errorCode: p.errorCode || 'ORDER_ERROR', description: p.description || '' });
            }
            if (msg.payloadType === 2126) {
                const et = p.executionType;
                const posId = (p.position && p.position.positionId) || (p.deal && p.deal.positionId) || (p.order && p.order.positionId);
                const fill = +(p.deal && p.deal.executionPrice) || +(p.position && p.position.price) || +(p.order && p.order.executionPrice) || 0;
                if (posId) acceptedPosId = posId;

                // Rechazada / cancelada / expirada
                if (et === 7 || et === 'ORDER_REJECTED' || et === 5 || et === 'ORDER_CANCELLED' || et === 6 || et === 'ORDER_EXPIRED') {
                    return fin({ rejected: true, errorCode: p.errorCode || String(et), description: p.description || '' });
                }
                // Llenada (ORDER_FILLED = 3 o ORDER_PARTIAL_FILL = 11) o cualquier evento que ya traiga positionId + precio > 0
                if (et === 3 || et === 'ORDER_FILLED' || et === 11 || et === 'ORDER_PARTIAL_FILL' || (acceptedPosId && fill > 0)) {
                    return fin({ filled: true, positionId: acceptedPosId, fillPrice: fill, payload: p });
                }
                // Si es ORDER_ACCEPTED (2), seguimos esperando ~50 ms al evento ORDER_FILLED
            }
        };

        const timer = setTimeout(() => fin({ timeout: true, positionId: acceptedPosId }), 8000);
        escuchasOrden.add(onMsg);

        try {
            ws.send(JSON.stringify({
                clientMsgId: reqId,
                payloadType: 2106,
                payload: {
                    ctidTraderAccountId: cfg.accountId,
                    symbolId: +symbolId,
                    orderType: 'MARKET',
                    tradeSide: lado === 'SELL' ? 'SELL' : 'BUY',
                    volume: +volumen,
                    comment: comentario
                }
            }));
        } catch (e) {
            fin({ error: e.message });
        }
    });
}

// Vincula o actualiza el Stop Loss y Take Profit PERSONALES de esa posición en el servidor de Pepperstone (2110)
async function actualizarSLTP(pos, sym, nota) {
    if (!pos || !pos.real || !pos.real.positionId) return false;
    const { digits } = obtenerSpec(sym || { id: pos.real.symbolId, digits: 2 });
    const payload = { positionId: pos.real.positionId };
    const slRed = redondearPrecio(pos.sl, digits);
    const tpRed = pos.tp != null ? redondearPrecio(pos.tp, digits) : undefined;
    if (slRed !== undefined) payload.stopLoss = slRed;
    if (tpRed !== undefined) payload.takeProfit = tpRed;
    const r = await pedir(2110, payload, 10000);
    if (r.error || r.errorCode) {
        if (nota) nota(`pepperstone no aceptó SL/TP personal de ${pos.casilla} (sl=${slRed}, tp=${tpRed ?? '-'}): ${r.errorCode || r.error}`);
        return false;
    }
    pos.real.slServidor = slRed;
    pos.real.tpServidor = tpRed ?? null;
    return true;
}

const enBroker = estado => (estado.abiertas || []).filter(p => p.real && p.real.positionId).length;

// Abre una posición INDEPENDIENTE en Pepperstone con su comentario, su positionId y su SL/TP personal
async function abrir(pos, estado, nota, symOverride = null) {
    if (process.env.RENDER && process.env.ALLOW_RENDER_TRADING !== 'true') {
        if (nota) nota(`bloqueado en Render (solo Google Cloud): ${pos.casilla} no se abre`);
        return false;
    }
    if (!ON()) { nota(`pepperstone apagado (ANASTASIA_PEP=off): ${pos.casilla} no se abre`); return false; }
    const mapa = catalogo.mapaActivos(estado);
    const sym = symOverride || mapa[pos.s];
    if (!sym || !sym.id) { nota(`${pos.s} no está en el catálogo de Pepperstone: ${pos.casilla} no se abre`); return false; }
    if (enBroker(estado) >= MAX()) { nota(`máximo ${MAX()} posiciones en Pepperstone: ${pos.casilla} no se abre`); return false; }

    await cargarEspecificaciones([sym.id]).catch(() => { });
    const { digits, vol } = obtenerSpec(sym);
    const lado = pos.dir < 0 ? 'SELL' : 'BUY';
    const comentario = ('ANASTASIA_' + pos.casilla).slice(0, 40);

    let r;
    try { r = await ejecutarOrdenMercado(sym.id, lado, vol, comentario); } catch (e) { r = { error: e.message }; }

    if (r && r.rejected) {
        nota(`pepperstone rechazó ${pos.casilla}: ${r.errorCode}${r.description ? ' (' + r.description + ')' : ''} → descartada`);
        return false;
    }

    let positionId = r && r.positionId;
    let fill = +(r && r.fillPrice) || 0;

    // Respaldo por si hubo corte de red justo tras enviar la orden (sin rechazo explícito)
    if (!positionId || !(fill > 0)) {
        for (let k = 0; k < 2 && (!positionId || !(fill > 0)); k++) {
            await new Promise(res => setTimeout(res, 1200));
            const vivas = await posicionesAbiertasBroker().catch(() => null);
            const mia = vivas && Array.isArray(vivas.positions) && vivas.positions
                .filter(x => ((x.tradeData || {}).comment || '') === comentario && !(estado.abiertas || []).some(p => p.real && String(p.real.positionId) === String(x.positionId)))
                .sort((a, b) => (+(b.tradeData || {}).openTimestamp || 0) - (+(a.tradeData || {}).openTimestamp || 0))[0];
            if (mia) { positionId = mia.positionId; fill = +mia.price || fill; }
        }
    }

    if (!positionId || !(fill > 0)) {
        nota(`pepperstone NO abrió ${pos.casilla}: ${(r && (r.errorCode || r.error)) || (r && r.timeout ? 'timeout' : 'sin respuesta')} → descartada`);
        if (positionId) { try { await pedir(2111, { positionId, volume: vol }, 10000); } catch (e) { } }
        return false;
    }

    // Recolocar SL, TP y Breakeven exactamente desde el precio de llenado real de Pepperstone
    const desp = fill - pos.entrada;
    pos.entradaSenal = pos.entrada;
    pos.entrada = fill;
    pos.mejor = fill;
    pos.sl = redondearPrecio(pos.sl + desp, digits);
    if (pos.tp != null) pos.tp = redondearPrecio(pos.tp + desp, digits);
    if (pos.be != null) pos.be = redondearPrecio(pos.be + desp, digits);
    pos.digits = digits;
    pos.real = {
        positionId,
        symbolId: sym.id,
        simbolo: sym.nombre,
        volumen: vol,
        digits,
        lado,
        precio: fill,
        abierta: new Date().toISOString()
    };
    cacheCuentaMs = 0;
    nota(`pepperstone abre ${pos.casilla} ${lado === 'SELL' ? 'venta' : 'compra'} ${sym.nombre} a ${fill} (pos #${positionId})`);
    await actualizarSLTP(pos, sym, nota).catch(() => { });
    return true;
}

// Cierre PERSONAL de una posición concreta por su positionId (nunca afecta a otras posiciones del mismo activo)
async function cerrar(pos, nota) {
    if (!pos || !pos.real || !pos.real.positionId) return;
    const r = await pedir(2111, { positionId: pos.real.positionId, volume: pos.real.volumen }, 12000);
    cacheCuentaMs = 0;
    const err = r && (r.errorCode || r.error);
    if (err && /POSITION_NOT_FOUND/i.test(String(err))) {
        nota(`pepperstone: ${pos.casilla} (#${pos.real.positionId}) ya estaba cerrada en el servidor`);
        return;
    }
    nota(err ? `pepperstone cerrar ${pos.casilla} → ${err}` : `pepperstone cierra ${pos.casilla} (pos #${pos.real.positionId})`);
}

// Lee el resultado real (deals 2133) de una posición cerrada en Pepperstone (soporta tramos de hasta 6 días por petición)
async function resultado(pos) {
    if (!pos || !pos.real || !pos.real.positionId) return null;
    const inicioMs = Math.max(0, (Date.parse(pos.real.abierta || pos.abierta) || Date.now()) - 10 * 60000);
    const finMs = Date.now() + 60000;
    const TRAMO = 6 * 864e5;
    const dealsPos = [];

    for (let cursor = inicioMs; cursor < finMs; cursor += TRAMO) {
        const hasta = Math.min(finMs, cursor + TRAMO);
        const r = await pedir(2133, { fromTimestamp: Math.floor(cursor), toTimestamp: Math.floor(hasta), maxRows: 1000 }, 15000);
        if (r.error) return null;
        for (const x of (r.payload.deal || [])) {
            if (String(x.positionId) === String(pos.real.positionId)) dealsPos.push(x);
        }
    }

    const cierre = dealsPos.find(x => x.closePositionDetail);
    if (!cierre) return null;
    const apertura = dealsPos.find(x => !x.closePositionDetail);
    const cp = cierre.closePositionDetail;
    const md = Math.pow(10, cp.moneyDigits || cierre.moneyDigits || 2);
    const entrada = +cp.entryPrice || (apertura && +apertura.executionPrice) || pos.real.precio;
    const salida = +cierre.executionPrice;
    const slRef = pos.slInicial != null ? pos.slInicial : pos.sl;
    const riesgo = slRef != null ? Math.abs(entrada - slRef) : (pos.riesgo || null);
    const neto = ((+cp.grossProfit || 0) + (+cp.swap || 0) + (+cp.commission || 0) + (apertura ? (+apertura.commission || 0) : 0)) / md;
    const Rbruto = (riesgo && riesgo > 0) ? ((salida - entrada) * pos.dir / riesgo) : null;
    return {
        entrada,
        salida,
        R: Rbruto == null ? null : +Rbruto.toFixed(2),
        euros: +neto.toFixed(2),
        cerradaBroker: new Date(+cierre.executionTimestamp).toISOString(),
        dealId: cierre.dealId
    };
}

// Detecta posiciones que el propio servidor de Pepperstone cerró al tocar su SL o TP personal
async function cerradasPorBroker(estado) {
    const mias = (estado.abiertas || []).filter(p => p.real && p.real.positionId);
    if (!mias.length) return [];
    const r = await posicionesAbiertasBroker();
    if (r.error || !Array.isArray(r.positions)) return [];
    const vivas = new Set(r.positions.map(x => String(x.positionId)));
    return mias.filter(p => !vivas.has(String(p.real.positionId)));
}

// Barre posiciones ANASTASIA_ abiertas en Pepperstone que no estén en el estado del motor
async function barrerHuerfanas(estado, nota) {
    const r = await posicionesAbiertasBroker().catch(() => null);
    if (!r || r.error || !Array.isArray(r.positions)) return [];
    const mapa = catalogo.mapaActivos(estado);
    const conocidas = new Set((estado.abiertas || []).filter(p => p.real).map(p => String(p.real.positionId)));
    const huer = r.positions.filter(x => {
        const td = x.tradeData || {};
        const com = String(td.comment || '');
        const edadMs = td.openTimestamp ? (Date.now() - (+td.openTimestamp)) : 999999;
        return com.startsWith('ANASTASIA_') && !conocidas.has(String(x.positionId)) && edadMs > 120000;
    });
    const out = [];
    for (const x of huer) {
        const td = x.tradeData || {};
        const casilla = String(td.comment).slice('ANASTASIA_'.length);
        const s = Object.keys(mapa).find(k => mapa[k].id === +td.symbolId) || casilla.split('_')[2] || String(td.symbolId);
        const vol = +td.volume || (mapa[s] || {}).vol || 10;
        const c = await pedir(2111, { positionId: x.positionId, volume: vol }, 12000).catch(e => ({ error: e.message }));
        const err = c && (c.errorCode || c.error);
        nota(err ? `huérfana ${casilla} (pos #${x.positionId}): no se pudo cerrar → ${err}` : `huérfana ${casilla} (pos #${x.positionId}) cerrada en Pepperstone`);
        if (!err) {
            out.push({
                casilla,
                s,
                tf: casilla.split('_')[1] || '?',
                est: casilla.split('_')[0] || 'p9',
                lado: (td.tradeSide === 2 || td.tradeSide === 'SELL') ? 'V' : 'C',
                dir: (td.tradeSide === 2 || td.tradeSide === 'SELL') ? -1 : 1,
                entrada: +x.price || null,
                sl: null,
                riesgo: null,
                huerfana: true,
                abierta: new Date(+td.openTimestamp || Date.now()).toISOString(),
                real: {
                    positionId: x.positionId,
                    symbolId: +td.symbolId,
                    volumen: vol,
                    simbolo: (mapa[s] || {}).nombre || s,
                    precio: +x.price || null,
                    abierta: new Date(+td.openTimestamp || Date.now()).toISOString()
                }
            });
        }
    }
    return out;
}

module.exports = {
    abrir,
    cerrar,
    actualizarSLTP,
    resultado,
    cerradasPorBroker,
    barrerHuerfanas,
    velasPorId,
    cargarEspecificaciones,
    obtenerSpec,
    estadoCuenta,
    SIMBOLOS: catalogo.BASE_ACTIVOS,
    ON,
    MAX
};
