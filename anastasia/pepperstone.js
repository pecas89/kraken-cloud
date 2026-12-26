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
// Su etiqueta propia en cada orden. En la misma cuenta está la Anastasia v3.1 (otro servicio, etiqueta ANASTASIA_): lo que no lleve esta etiqueta no se toca
const { ETIQUETA, esSuya } = require('../functions/bloqueo_pepperstone');

const ON = () => process.env.ANASTASIA_PEP !== 'off';
const MAX = () => parseInt(process.env.ANASTASIA_PEP_MAX || '80', 10);
const WS_URL = process.env.ANASTASIA_CTRADER_WS || 'wss://demo.ctraderapi.com:5036';
const RIESGO_EUR_OBJ = () => Math.max(1, parseFloat(process.env.ANASTASIA_RIESGO_EUR || '10'));
const MAX_MARGEN_POS_EUR = () => Math.max(50, parseFloat(process.env.ANASTASIA_MAX_MARGEN_POS_EUR || '220'));
const MIN_MARGEN_LIBRE_EUR = () => Math.max(500, parseFloat(process.env.ANASTASIA_MIN_MARGEN_LIBRE_EUR || '1500'));

const CFG = () => ({
    clientId: pep.PEPPERSTONE_CONFIG.clientId,
    clientSecret: pep.PEPPERSTONE_CONFIG.clientSecret,
    accessToken: pep.PEPPERSTONE_CONFIG.accessToken,
    accountId: pep.PEPPERSTONE_CONFIG.accountId,
    accountNumber: pep.PEPPERSTONE_CONFIG.accountNumber
});

const TB_PERIOD = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '1H': 'H1', '4H': 'H4', '1D': 'D1' };
const specCache = new Map(); // symbolId -> { digits, pipPosition, lotSize, minVolume, stepVolume, maxVolume, schedule, scheduleTimeZone }

const FX_DEFECTO = {
    EUR: 1,
    USD: 1 / 1.0827,
    GBP: 1 / 0.8337,
    JPY: 1 / 174.0,
    AUD: 1 / 1.6444,
    HKD: 1 / (1.0827 * 7.8332),
    CHF: 1 / 0.935,
    CAD: 1 / 1.50
};
const FX_SIMBOLOS_CTRADER = [
    { par: 'EURUSD', id: 1, inv: 'USD' },
    { par: 'EURGBP', id: 9, inv: 'GBP' },
    { par: 'EURJPY', id: 3, inv: 'JPY' },
    { par: 'EURAUD', id: 14, inv: 'AUD' },
    { par: 'USDHKD', id: 48, usdhkd: true }
];
const fxCache = { ...FX_DEFECTO };
let fxCacheAt = 0;
let fxIntentoAt = 0;

function tasaDivisaAEur(divisa) {
    const code = String(divisa || 'USD').toUpperCase();
    return fxCache[code] || FX_DEFECTO[code] || FX_DEFECTO.USD;
}

function configRiesgo() {
    return {
        riesgoEurObjetivo: RIESGO_EUR_OBJ(),
        maxMargenPosEur: MAX_MARGEN_POS_EUR(),
        minMargenLibreEur: MIN_MARGEN_LIBRE_EUR(),
        fxActualizado: fxCacheAt ? new Date(fxCacheAt).toISOString() : null
    };
}

// --- Sesión WebSocket multiplexada con reconexión automática y backoff de mantenimiento ---
let wsActual = null;
let conectandoPromesa = null;
let hbTimer = null;
let msgSeq = 0;
let mantenimientoHastaMs = 0;
const pendientes = new Map();      // clientMsgId -> { resolve, timer }
const escuchasOrden = new Set();   // callbacks temporales para eventos 2126 / 2132

const esErrorMantenimiento = txt => /CANT_ROUTE_REQUEST|SERVER_IS_UNDER_MAINTENANCE|MAINTENANCE/i.test(String(txt || ''));
function enMantenimiento() {
    return {
        activo: Date.now() < mantenimientoHastaMs,
        hasta: mantenimientoHastaMs ? new Date(mantenimientoHastaMs).toISOString() : null
    };
}

// Tras un mantenimiento, cTrader deja el canal abierto pero cierra la sesión de la cuenta: todo contesta «not authorized» hasta volver a entrar
const sinSesion = (codigo, texto) => /not authorized|NOT_AUTHENTICATED|ACCOUNT_NOT_AUTHORIZED|OA_AUTH/i.test(`${codigo || ''} ${texto || ''}`), CIERRAN = [2147, 2148, 2164];
let ultimaEntrada = 0;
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
    if (Date.now() < mantenimientoHastaMs) throw new Error('CTRADER_MANTENIMIENTO');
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
            if (CIERRAN.includes(msg.payloadType) && ws === wsActual && (msg.payloadType !== 2164 || +msg.payload?.ctidTraderAccountId === +cfg.accountId)) return limpiarSesion('cierre WS: Pepperstone ha cerrado la sesión');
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
            if (esErrorMantenimiento(ec)) mantenimientoHastaMs = Date.now() + 4 * 60000;
            limpiarSesion(ec);
            throw new Error((esErrorMantenimiento(ec) ? 'CTRADER_MANTENIMIENTO: ' : 'AppAuth cTrader: ') + ec);
        }
        const rAcc = await enviarRaw(ws, 2102, { ctidTraderAccountId: cfg.accountId, accessToken: cfg.accessToken }, 10000);
        if (rAcc.error || (rAcc.payload && rAcc.payload.errorCode)) {
            const ec = rAcc.error || rAcc.payload.errorCode;
            if (esErrorMantenimiento(ec)) mantenimientoHastaMs = Date.now() + 4 * 60000;
            limpiarSesion(ec);
            throw new Error((esErrorMantenimiento(ec) ? 'CTRADER_MANTENIMIENTO: ' : 'AccountAuth cTrader: ') + ec);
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
    if (Date.now() < mantenimientoHastaMs) return { error: 'CTRADER_MANTENIMIENTO', mantenimiento: true };
    const cfg = CFG();
    for (let intento = 0; intento < 2; intento++) {
        try {
            const ws = await asegurarConexion();
            const msg = await enviarRaw(ws, payloadType, { ctidTraderAccountId: cfg.accountId, ...payload }, timeoutMs);
            const ecRaw = (msg.payload && msg.payload.errorCode) || msg.error;
            if (esErrorMantenimiento(ecRaw) || esErrorMantenimiento(msg.payload && msg.payload.description)) {
                mantenimientoHastaMs = Date.now() + 4 * 60000;
                limpiarSesion(ecRaw);
                return { error: 'CTRADER_MANTENIMIENTO', errorCode: ecRaw, mantenimiento: true };
            }
            if (msg.error && intento === 0 && /WS|timeout/i.test(msg.error)) {
                if (ws === wsActual) limpiarSesion(msg.error);      // si otra consulta ya la ha cerrado, se espera a la nueva en vez de abrir otra más
                continue;
            }
            if (msg.error) return { error: msg.error };
            // Vuelve a entrar y repite: si no estaba autorizada, no se hizo nada. Por aquí no pasa abrir una operación (2106), que nunca se repite; mover un stop
            // o cerrar van atados a su posición. Una entrada cada 20 segundos como mucho; si coinciden varias consultas, las demás se repiten por la nueva
            if (msg.payload && sinSesion(msg.payload.errorCode, msg.payload.description)) {
                if (Date.now() - ultimaEntrada > 20000) { ultimaEntrada = Date.now(); limpiarSesion('cierre WS: sesión de la cuenta cerrada'); if (intento === 0) continue; }
                else if (intento === 0 && ws !== wsActual) continue;
            }
            if (msg.payload && msg.payload.errorCode) {
                return { error: msg.payload.errorCode, errorCode: msg.payload.errorCode, description: msg.payload.description };
            }
            return { payload: msg.payload || {}, payloadType: msg.payloadType };
        } catch (e) {
            if (esErrorMantenimiento(e.message)) {
                if (Date.now() >= mantenimientoHastaMs) mantenimientoHastaMs = Date.now() + 4 * 60000;
                limpiarSesion(e.message);
                return { error: 'CTRADER_MANTENIMIENTO', mantenimiento: true };
            }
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

// --- Solo lectura, para que Anastasia mire gráficos (mercado.js). El motor no usa nada de esto ---------------------------
// Las últimas n velas, de atrás hacia delante. Si cTrader recorta un tramo largo, se queda con lo más reciente: por eso se sigue desde la primera que llegó.
const TRAMO_DIAS = { '1m': 3, '5m': 14, '15m': 45, '1H': 120, '4H': 360, '1D': 360 };
async function historia(symbolId, tf, n = 400, paginas = 12) {
    const period = TB_PERIOD[tf], tramo = (TRAMO_DIAS[tf] || 30) * 864e5, todas = new Map();
    if (!period) return { error: 'marco no válido: ' + tf };
    for (let p = 0, hasta = Date.now(), vacios = 0; p < paginas && todas.size < n && vacios < 2; p++) {
        const r = await encolarHistorico(() => pedir(2137, { symbolId: +symbolId, period, fromTimestamp: Math.floor(hasta - tramo), toTimestamp: Math.floor(hasta) }, 25000));
        if (r.error) { if (todas.size) break; return r; }
        const b = r.payload.trendbar || [];
        for (const x of b) { const lo = +x.low, t = (x.utcTimestampInMinutes || 0) * 60000; todas.set(t, { t, o: (lo + (+x.deltaOpen || 0)) / 1e5, h: (lo + (+x.deltaHigh || 0)) / 1e5, l: lo / 1e5, c: (lo + (+x.deltaClose || 0)) / 1e5, v: +x.volume || 0 }); }
        vacios = b.length ? 0 : vacios + 1;
        hasta = b.length ? Math.min(...b.map(x => (x.utcTimestampInMinutes || 0) * 60000)) - 1 : hasta - tramo;
    }
    return { bars: [...todas.values()].sort((a, b) => a.t - b.t).slice(-n) };
}

// Precio de compra y de venta de este momento. Con el mercado cerrado puede no llegar nada.
// Si dos miran el mismo precio a la vez, comparten la consulta: si no, el que acaba antes le corta los precios al otro
const mirando = new Map();
function diferencial(symbolId, plazoMs = 4000) {
    const k = +symbolId; if (!mirando.has(k)) { mirando.set(k, pedirDiferencial(k, plazoMs)); }
    return mirando.get(k);
}
async function pedirDiferencial(symbolId, plazoMs) {
    let bid = 0, ask = 0, avisa;
    const llega = new Promise(ok => { avisa = ok; });
    const oye = m => {
        if (m.payloadType !== 2131 || !m.payload || +m.payload.symbolId !== +symbolId) return;
        bid = +m.payload.bid || bid; ask = +m.payload.ask || ask;
        if (bid && ask) avisa();
    };
    escuchasOrden.add(oye);
    try {
        const r = await pedir(2127, { symbolId: [+symbolId] }, plazoMs);
        if (r.error && !/ALREADY/i.test(r.error)) return null;
        await Promise.race([llega, new Promise(ok => setTimeout(ok, plazoMs))]);
        return bid && ask ? { venta: bid / 1e5, compra: ask / 1e5 } : null;
    } finally { escuchasOrden.delete(oye); pedir(2129, { symbolId: [+symbolId] }, plazoMs).catch(() => { }).finally(() => mirando.delete(+symbolId)); }
}

// Todo lo que ofrece Pepperstone, para analizar empresas que no están en el laboratorio
let simbolos = null;
async function listaSimbolos() {
    if (simbolos && Date.now() - simbolos.a < 864e5) return simbolos.lista;
    const r = await pedir(2114, { includeArchivedSymbols: false }, 25000);
    if (r.error || !Array.isArray(r.payload.symbol)) return simbolos ? simbolos.lista : [];
    simbolos = { a: Date.now(), lista: r.payload.symbol.filter(x => x.enabled !== false).map(x => ({ id: +x.symbolId, nombre: String(x.symbolName || ''), desc: String(x.description || '') })) };
    return simbolos.lista;
}

// Carga y cachea especificaciones exactas (digits, minVolume, maxVolume, schedule) desde cTrader (2116)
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
                maxVolume: +s.maxVolume || 0,
                slDistance: +s.slDistance || 0,
                tpDistance: +s.tpDistance || 0,
                costes: { comisionTipo: s.commissionType, comision: s.preciseTradingCommissionRate, swapCompra: s.swapLong, swapVenta: s.swapShort, swapTipo: s.swapCalculationType, swapTriple: s.swapRollover3Days },   // tal como los da cTrader: los explica mercado.js
                scheduleTimeZone: s.scheduleTimeZone || null,
                schedule: Array.isArray(s.schedule) ? s.schedule : [],
                festivos: Array.isArray(s.holiday) ? s.holiday : []
            });
        }
    }
    return specCache;
}

function obtenerSpec(sym) {
    if (!sym) return { digits: 2, vol: 10, minVolume: 10, stepVolume: 10, maxVolume: 0, divisa: 'USD', apalancamiento: 5 };
    const sp = specCache.get(+sym.id);
    if (!sp) {
        const minV = +sym.vol || 10;
        return {
            digits: Number.isFinite(+sym.digits) ? +sym.digits : 2,
            vol: minV,
            minVolume: minV,
            stepVolume: minV,
            maxVolume: 0,
            divisa: sym.divisa || 'USD',
            apalancamiento: +sym.apalancamiento || 5
        };
    }
    // Enriquecer schedule en el objeto sym en memoria para que catalogo.enVentanaEntrada respete subastas intradía
    if (sp.schedule && sp.schedule.length) {
        sym.schedule = sp.schedule;
        sym.scheduleTimeZone = sp.scheduleTimeZone || sym.zona;
    }
    const digits = Number.isFinite(+sp.digits) ? +sp.digits : (+sym.digits || 2);
    const rawVol = Math.max(+sp.minVolume || 1, +sym.vol || +sp.minVolume || 10);
    const step = +sp.stepVolume || 1;
    const vol = Math.max(+sp.minVolume || 1, Math.round(rawVol / step) * step);
    return {
        digits,
        vol,
        minVolume: sp.minVolume,
        stepVolume: sp.stepVolume,
        maxVolume: sp.maxVolume || 0,
        lotSize: sp.lotSize,
        costes: sp.costes,
        divisa: sym.divisa || 'USD',
        apalancamiento: +sym.apalancamiento || 5
    };
}

// Refresca tasas FX reales desde cTrader cada 6 h para convertir cualquier divisa a EUR con precisión
async function refrescarTasasFX(forzar = false) {
    if (enMantenimiento().activo) return fxCache;
    if (!forzar && fxCacheAt && (Date.now() - fxCacheAt) < 6 * 3600000) return fxCache;
    if (!forzar && fxIntentoAt && (Date.now() - fxIntentoAt) < 10 * 60000) return fxCache;
    fxIntentoAt = Date.now();
    try {
        let usdRate = null;
        for (const f of FX_SIMBOLOS_CTRADER) {
            const r = await velasPorId(f.id, '1H', 5);
            const bars = r && Array.isArray(r.bars) ? r.bars : [];
            const ult = bars[bars.length - 1];
            const px = ult && +ult.c;
            if (!(px > 0)) continue;
            if (f.inv) {
                fxCache[f.inv] = 1 / px;
                if (f.inv === 'USD') usdRate = px;
            } else if (f.usdhkd) {
                const eurusd = usdRate || (1 / (fxCache.USD || FX_DEFECTO.USD));
                if (eurusd > 0) fxCache.HKD = 1 / (eurusd * px);
            }
        }
        if (usdRate > 0) fxCacheAt = Date.now();
    } catch (e) { }
    return fxCache;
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
            const anaOpen = posList.filter(p => String(((p.tradeData || {}).comment) || '').startsWith(ETIQUETA)).length;
            const balanceEur = +(+(t.balance || 0) / md).toFixed(2);
            const margenUsadoEur = +(posList.reduce((acc, p) => {
                const pmd = Math.pow(10, p.moneyDigits || t.moneyDigits || 2);
                return acc + ((+p.usedMargin || 0) / pmd);
            }, 0)).toFixed(2);
            const margenLibreAproxEur = +(balanceEur - margenUsadoEur).toFixed(2);
            cacheCuenta = {
                ok: true,
                accountNumber: cfg.accountNumber,
                accountId: cfg.accountId,
                balanceEur,
                margenUsadoEur,
                margenLibreAproxEur,
                riesgoObjetivoEur: RIESGO_EUR_OBJ(),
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
    return cacheCuenta || { ok: false, accountNumber: cfg.accountNumber, accountId: cfg.accountId, balanceEur: null, margenUsadoEur: null, margenLibreAproxEur: null, riesgoObjetivoEur: RIESGO_EUR_OBJ(), currency: 'EUR', modoCuenta: 'Hedging (cierre personal)' };
}

// Dimensionamiento por riesgo constante en EUR (por defecto 10 €/R) con tope de margen por posición y colchón libre de cuenta
function calcularVolumenRiesgo(sym, pos, cuenta = cacheCuenta) {
    const spec = obtenerSpec(sym);
    const divisa = spec.divisa || (sym && sym.divisa) || 'USD';
    const tasaEur = tasaDivisaAEur(divisa);
    const lev = Math.max(1, +(sym && sym.apalancamiento) || spec.apalancamiento || 5);
    const minVol = Math.max(1, +spec.minVolume || +(sym && sym.vol) || 10);
    const step = Math.max(1, +spec.stepVolume || minVol);
    const maxVolBroker = +spec.maxVolume > 0 ? +spec.maxVolume : 1e9;

    const riesgoPts = Math.abs(+(pos && pos.riesgo) || 0);
    const precioRef = Math.abs(+(pos && pos.entrada) || 0);
    const riesgoPorVol1 = (riesgoPts * tasaEur) / 100;
    const margenPorVol1 = ((precioRef * tasaEur) / 100) / lev;
    const riesgoObj = +(pos && pos.riesgoEur) > 0 ? +pos.riesgoEur : RIESGO_EUR_OBJ();
    const maxMargenPos = MAX_MARGEN_POS_EUR();

    let rawVol = riesgoPorVol1 > 0 ? (riesgoObj / riesgoPorVol1) : minVol;
    let topeMargen = false;
    if (margenPorVol1 > 0 && rawVol * margenPorVol1 > maxMargenPos) {
        rawVol = maxMargenPos / margenPorVol1;
        topeMargen = true;
    }

    let disponibleCuenta = Infinity;
    if (cuenta && cuenta.ok && cuenta.balanceEur > 0 && cuenta.margenLibreAproxEur != null && margenPorVol1 > 0) {
        const colchon = Math.max(MIN_MARGEN_LIBRE_EUR(), cuenta.balanceEur * 0.25);
        disponibleCuenta = cuenta.margenLibreAproxEur - colchon;
        const margenMin = minVol * margenPorVol1;
        if (disponibleCuenta < margenMin) {
            return {
                ok: false,
                motivo: `margen libre ${cuenta.margenLibreAproxEur.toFixed(0)} € en colchón de seguridad ${colchon.toFixed(0)} €`,
                margenLibreAproxEur: cuenta.margenLibreAproxEur,
                margenMinEur: +margenMin.toFixed(2)
            };
        }
        if (rawVol * margenPorVol1 > disponibleCuenta) {
            rawVol = disponibleCuenta / margenPorVol1;
            topeMargen = true;
        }
    }

    let vol = Math.round(rawVol / step) * step;
    if (vol > minVol && margenPorVol1 > 0 && (vol * margenPorVol1 > maxMargenPos * 1.15 || vol * margenPorVol1 > disponibleCuenta)) {
        vol = Math.max(minVol, Math.floor(rawVol / step) * step);
    }
    vol = Math.max(minVol, Math.min(maxVolBroker, vol));

    return {
        ok: true,
        vol,
        digits: spec.digits,
        divisa,
        tasaEur,
        lev,
        riesgoObjetivoEur: riesgoObj,
        riesgoEstimadoEur: +(vol * riesgoPorVol1).toFixed(2),
        margenEstimadoEur: +(vol * margenPorVol1).toFixed(2),
        topeMargen,
        pisoMinVol: vol === minVol && rawVol < minVol
    };
}

async function posicionesAbiertasBroker() {
    const r = await pedir(2124, {}, 12000);
    if (r.error) return { error: r.error, positions: null };
    return { positions: (r.payload && r.payload.position) || [] };
}

// Envía orden MARKET (2106) y espera específicamente a ORDER_FILLED (executionType 3 / 'ORDER_FILLED'), ignorando cierres o positionIds previos
async function ejecutarOrdenMercado(symbolId, lado, volumen, comentario, posIdsIgnorar = new Set()) {
    const ws = await asegurarConexion();
    const cfg = CFG();
    const reqId = 'ord_' + (++msgSeq);

    return new Promise(resolve => {
        let resuelta = false;
        let acceptedPosId = null;
        let myOrderId = null;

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
            const posId = (p.position && p.position.positionId) || (p.deal && p.deal.positionId) || (p.order && p.order.positionId);
            const orderId = (p.order && p.order.orderId) || (p.deal && p.deal.orderId);
            const esCierre = !!(
                (p.deal && p.deal.closePositionDetail) ||
                (p.order && p.order.closingOrder) ||
                (p.position && (p.position.positionStatus === 2 || p.position.positionStatus === 'POSITION_STATUS_CLOSED'))
            );

            if (msg.clientMsgId === reqId && orderId) myOrderId = orderId;

            const esPorId = msg.clientMsgId === reqId || (myOrderId && orderId === myOrderId);
            const esPorComentario = !msg.clientMsgId && !esCierre && !(posId && posIdsIgnorar.has(String(posId))) && (orderComment === comentario || posComment === comentario);
            if (!esPorId && !esPorComentario) return;

            if (msg.payloadType === 2142 || msg.payloadType === 2132 || p.errorCode) {
                return fin({ rejected: true, errorCode: p.errorCode || 'ORDER_ERROR', description: p.description || '' });
            }
            if (msg.payloadType === 2126) {
                if (esCierre || (posId && posIdsIgnorar.has(String(posId)))) return;
                const et = p.executionType;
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
    if (!esSuya(pos.real.positionId, pos.etiqueta)) { if (nota) nota(`${pos.casilla} no lleva mi etiqueta: no la toco`); return false; }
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

// Abre una posición INDEPENDIENTE en Pepperstone dimensionada a 10 €/R, con su positionId y su SL/TP personal
async function abrir(pos, estado, nota, symOverride = null) {
    if (process.env.RENDER && process.env.ALLOW_RENDER_TRADING !== 'true') {
        if (nota) nota(`bloqueado en Render (solo Google Cloud): ${pos.casilla} no se abre`);
        return false;
    }
    if (!ON()) { nota(`pepperstone apagado (ANASTASIA_PEP=off): ${pos.casilla} no se abre`); return false; }
    if (enMantenimiento().activo) { nota(`cTrader en mantenimiento: ${pos.casilla} pospuesta`); return false; }
    const mapa = catalogo.mapaActivos(estado);
    const sym = symOverride || mapa[pos.s];
    if (!sym || !sym.id) { nota(`${pos.s} no está en el catálogo de Pepperstone: ${pos.casilla} no se abre`); return false; }
    if (enBroker(estado) >= MAX()) { nota(`máximo ${MAX()} posiciones en Pepperstone: ${pos.casilla} no se abre`); return false; }

    await cargarEspecificaciones([sym.id]).catch(() => { });
    const sizing = calcularVolumenRiesgo(sym, pos, cacheCuenta);
    if (!sizing.ok) {
        nota(`margen insuficiente para ${pos.casilla}: ${sizing.motivo} → descartada`);
        return false;
    }
    const { digits, vol } = sizing;
    const lado = pos.dir < 0 ? 'SELL' : 'BUY';
    const comentario = (ETIQUETA + pos.casilla).slice(0, 40);
    pos.etiqueta = ETIQUETA;

    const posIdsIgnorar = new Set();
    for (const item of [...(estado.abiertas || []), ...((estado.cerradas || []).slice(0, 80))]) {
        if (item && item.real && item.real.positionId) posIdsIgnorar.add(String(item.real.positionId));
    }

    let r;
    try { r = await ejecutarOrdenMercado(sym.id, lado, vol, comentario, posIdsIgnorar); } catch (e) { r = { error: e.message }; }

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
                .filter(x => ((x.tradeData || {}).comment || '') === comentario && !posIdsIgnorar.has(String(x.positionId)))
                .sort((a, b) => (+(b.tradeData || {}).openTimestamp || 0) - (+(a.tradeData || {}).openTimestamp || 0))[0];
            if (mia) { positionId = mia.positionId; fill = +mia.price || fill; }
        }
    }

    if (!positionId || !(fill > 0)) {
        nota(`pepperstone NO abrió ${pos.casilla}: ${(r && (r.errorCode || r.error)) || (r && r.timeout ? 'timeout' : 'sin respuesta')} → descartada`);
        if (positionId && esSuya(positionId, comentario)) { try { await pedir(2111, { positionId, volume: vol }, 10000); } catch (e) { } }
        return false;
    }

    // Recolocar SL, TP y Breakeven exactamente desde el precio de llenado real de Pepperstone
    const desp = fill - pos.entrada;
    pos.entradaSenal = pos.entrada;
    pos.slippageR = (pos.riesgo > 0) ? +((desp * pos.dir) / pos.riesgo).toFixed(3) : null;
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
        riesgoObjetivoEur: sizing.riesgoObjetivoEur,
        riesgoEstimadoEur: sizing.riesgoEstimadoEur,
        margenEstimadoEur: sizing.margenEstimadoEur,
        divisa: sizing.divisa,
        topeMargen: sizing.topeMargen,
        pisoMinVol: sizing.pisoMinVol,
        abierta: new Date().toISOString()
    };
    if (cacheCuenta && cacheCuenta.ok && cacheCuenta.margenLibreAproxEur != null) {
        cacheCuenta.margenLibreAproxEur = +(cacheCuenta.margenLibreAproxEur - sizing.margenEstimadoEur).toFixed(2);
    }
    cacheCuentaMs = 0;
    const tagMargen = sizing.topeMargen ? ' [tope margen]' : (sizing.pisoMinVol ? ' [lote mín.]' : '');
    nota(`pepperstone abre ${pos.casilla} ${lado === 'SELL' ? 'venta' : 'compra'} ${sym.nombre} a ${fill} (vol ${vol} · ~${sizing.riesgoEstimadoEur} €/R${tagMargen} · pos #${positionId})`);
    if (pos.slippageR != null && pos.slippageR >= 0.25) {
        nota(`⚠️ slippage alto en ${pos.casilla}: +${pos.slippageR}R (señal ${pos.entradaSenal} → fill ${fill})`);
    }
    await actualizarSLTP(pos, sym, nota).catch(() => { });
    return true;
}

// Cierre PERSONAL de una posición concreta por su positionId (nunca afecta a otras posiciones del mismo activo)
// Devuelve true si la posición queda cerrada en el broker.
async function cerrar(pos, nota) {
    if (!pos || !pos.real || !pos.real.positionId) return false;
    if (!esSuya(pos.real.positionId, pos.etiqueta)) { nota(`${pos.casilla} no lleva mi etiqueta: no la toco`); return false; }
    const r = await pedir(2111, { positionId: pos.real.positionId, volume: pos.real.volumen }, 12000);
    cacheCuentaMs = 0;
    const err = r && (r.errorCode || r.error);
    if (err && /POSITION_NOT_FOUND/i.test(String(err))) {
        nota(`pepperstone: ${pos.casilla} (#${pos.real.positionId}) ya estaba cerrada en el servidor`);
        return true;
    }
    nota(err ? `pepperstone cerrar ${pos.casilla} → ${err}` : `pepperstone cierra ${pos.casilla} (pos #${pos.real.positionId})`);
    return !err;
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

// Barre posiciones con su etiqueta abiertas en Pepperstone que no estén en el estado del motor
async function barrerHuerfanas(estado, nota) {
    const r = await posicionesAbiertasBroker().catch(() => null);
    if (!r || r.error || !Array.isArray(r.positions)) return [];
    const mapa = catalogo.mapaActivos(estado);
    const conocidas = new Set((estado.abiertas || []).filter(p => p.real).map(p => String(p.real.positionId)));
    const huer = r.positions.filter(x => {
        const td = x.tradeData || {};
        const com = String(td.comment || '');
        const edadMs = td.openTimestamp ? (Date.now() - (+td.openTimestamp)) : 999999;
        return com.startsWith(ETIQUETA) && !conocidas.has(String(x.positionId)) && edadMs > 120000;
    });
    const out = [];
    for (const x of huer) {
        const td = x.tradeData || {};
        if (!esSuya(x.positionId, String(td.comment))) continue;
        const casilla = String(td.comment).slice(ETIQUETA.length);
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
    historia,
    diferencial,
    listaSimbolos,
    cargarEspecificaciones,
    obtenerSpec,
    festivos: id => (specCache.get(+id) || {}).festivos || [],
    calcularVolumenRiesgo,
    refrescarTasasFX,
    tasaDivisaAEur,
    configRiesgo,
    enMantenimiento,
    estadoCuenta,
    SIMBOLOS: catalogo.BASE_ACTIVOS,
    ON,
    MAX,
    esDemo: () => /^wss:\/\/demo\./.test(WS_URL)      // las cuentas reales están en otro servidor: aquí no se llega a ellas
};
