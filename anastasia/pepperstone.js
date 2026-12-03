/**
 * ANASTASIA · PEPPERSTONE (demo 4285238, la que dejó el Kraken el 3-dic).
 * Pedro (3-dic): en Anastasia TODO es real y confirmado por el bróker. Nada de fantasma.
 *  - Las velas salen del gráfico de Pepperstone (motor.js).
 *  - Cada entrada se manda al bróker; si Pepperstone no la abre, la operación NO existe (se descarta).
 *  - El precio de entrada es el precio al que llenó Pepperstone; stop y objetivo se recolocan desde ese precio.
 *  - El resultado (R y euros) sale del historial de operaciones (deals) de Pepperstone, no de cálculos del motor.
 *  - Si Pepperstone cierra la posición por su cuenta (stop/objetivo del bróker), se detecta y se lee el resultado real.
 * Apagar con ANASTASIA_PEP=off. Tope de posiciones a la vez: ANASTASIA_PEP_MAX (por defecto 20).
 */
'use strict';
const pep = require('../functions/pepperstone_centinela');

const ON = () => process.env.ANASTASIA_PEP !== 'off';
const MAX = () => parseInt(process.env.ANASTASIA_PEP_MAX || '20', 10);

// Símbolos de Pepperstone verificados el 3-dic con /pep/simbolos (CFD de horario normal; "volumen" en centésimas de lote).
// GOOGL no existe en Pepperstone: se usa GOOG.US (Alphabet clase C, mismo negocio y casi el mismo precio).
const SIMBOLOS = {
    NVDA: { id: 338, nombre: 'NVDA.US', vol: 10 },
    TSLA: { id: 339, nombre: 'TSLA.US', vol: 10 },
    GOOGL: { id: 335, nombre: 'GOOG.US', vol: 10 },
    PLTR: { id: 416, nombre: 'PLTR.US', vol: 10 },
    TSM: { id: 7168, nombre: 'TSM.US', vol: 10 },
    AAPL: { id: 333, nombre: 'AAPL.US', vol: 10 },
    BABA: { id: 330, nombre: 'BABA.US', vol: 10 },
    AMZN: { id: 332, nombre: 'AMZN.US', vol: 10 },
    XAUUSD: { id: 41, nombre: 'XAUUSD', vol: 100 },     // 0,01 lotes = 1 onza
    SOLUSD: { id: 1614, nombre: 'SOLUSD', vol: 100 }    // 100 = 1 SOL (igual que el Kraken)
};

const enBroker = estado => estado.abiertas.filter(p => p.real && p.real.positionId).length;

// Abre en Pepperstone. Devuelve true si el bróker confirmó la posición; si no, el motor la descarta.
async function abrir(pos, estado, nota) {
    if (!ON()) { nota(`pepperstone apagado (ANASTASIA_PEP=off): ${pos.casilla} no se abre`); return false; }
    const sym = SIMBOLOS[pos.s];
    if (!sym) { nota(`${pos.s} no está en Pepperstone: ${pos.casilla} no se abre`); return false; }
    if (enBroker(estado) >= MAX()) { nota(`máximo ${MAX()} posiciones en Pepperstone: ${pos.casilla} no se abre`); return false; }
    const lado = pos.dir < 0 ? 'SELL' : 'BUY';
    const comentario = ('ANASTASIA_' + pos.casilla).slice(0, 40);
    let r; try { r = await pep.executeOrderViaOpenAPI(sym.id, lado, sym.vol, comentario); } catch (e) { r = { error: e.message }; }
    let position = (r && r.position) || {};
    let positionId = position.positionId || (r && r.order && r.order.positionId);
    let fill = +position.price || +((r && r.deal && r.deal.executionPrice) || 0);
    // 3-dic: la respuesta de cTrader a veces llega sin la posición aunque la orden SÍ se ejecutó.
    // Antes eso dejaba posiciones huérfanas en el bróker. Ahora se busca en las posiciones abiertas por su comentario.
    if (!positionId || !(fill > 0)) {
        for (let k = 0; k < 3 && (!positionId || !(fill > 0)); k++) {
            await new Promise(res => setTimeout(res, 1500));
            const vivas = await pep.getOpenPositionsViaOpenAPI().catch(() => null);
            const mia = vivas && Array.isArray(vivas.positions) && vivas.positions
                .filter(x => ((x.tradeData || {}).comment || '') === comentario && !estado.abiertas.some(p => p.real && String(p.real.positionId) === String(x.positionId)))
                .sort((a, b) => (+(b.tradeData || {}).openTimestamp || 0) - (+(a.tradeData || {}).openTimestamp || 0))[0];
            if (mia) { positionId = mia.positionId; fill = +mia.price || fill; }
        }
    }
    if (!positionId || !(fill > 0)) {
        nota(`pepperstone NO abrió ${pos.casilla}: ${(r && (r.errorCode || r.description || r.error)) || (r && r.timeout ? 'timeout' : 'sin respuesta')} → descartada`);
        // si hubo positionId pero sin precio, intentar cerrarla para no dejar nada suelto
        if (positionId) { try { await pep.closeOrderViaOpenAPI(positionId, sym.vol); } catch (e) { } }
        return false;
    }
    // Recolocar stop/objetivo/breakeven desde el precio real de Pepperstone (mismas distancias que la señal)
    const desp = fill - pos.entrada;
    pos.entradaSenal = pos.entrada; pos.entrada = fill; pos.mejor = fill;
    pos.sl += desp; if (pos.tp != null) pos.tp += desp; if (pos.be != null) pos.be += desp;
    pos.real = { positionId, symbolId: sym.id, simbolo: sym.nombre, volumen: sym.vol, lado, precio: fill, abierta: new Date().toISOString() };
    nota(`pepperstone abre ${pos.casilla} ${lado === 'SELL' ? 'venta' : 'compra'} ${sym.nombre} a ${fill} (pos ${positionId})`);
    try {
        const dec = sym.nombre === 'XAUUSD' ? 2 : 2;
        const a = await pep.amendPositionSLTPViaOpenAPI(positionId, +pos.sl.toFixed(dec), pos.tp != null ? +pos.tp.toFixed(dec) : undefined);
        if (a && a.errorCode) nota(`pepperstone no aceptó stop/objetivo de ${pos.casilla}: ${a.errorCode}`);
    } catch (e) { }
    return true;
}

// Cierra en Pepperstone (cuando el motor decide salir).
async function cerrar(pos, nota) {
    if (!pos.real || !pos.real.positionId) return;
    let r; try { r = await pep.closeOrderViaOpenAPI(pos.real.positionId, pos.real.volumen); } catch (e) { r = { error: e.message }; }
    const err = r && (r.errorCode || r.error || (r.timeout ? 'timeout' : null));
    // POSITION_NOT_FOUND = el bróker ya la había cerrado (stop/objetivo puesto en Pepperstone)
    nota(err ? `pepperstone cerrar ${pos.casilla} → ${err}` : `pepperstone cierra ${pos.casilla} (pos ${pos.real.positionId})`);
}

// Resultado REAL de una posición según el historial de Pepperstone. null si aún no aparece.
async function resultado(pos) {
    const desde = Date.parse(pos.real.abierta) - 5 * 60000;
    const d = await pep.getDealListViaOpenAPI(desde, Date.now() + 60000, 1000);
    if (!d || d.error) return null;
    const deals = (d.deals || []).filter(x => String(x.positionId) === String(pos.real.positionId));
    const cierre = deals.find(x => x.closePositionDetail);
    if (!cierre) return null;
    const apertura = deals.find(x => !x.closePositionDetail);
    const cp = cierre.closePositionDetail, md = Math.pow(10, cp.moneyDigits || cierre.moneyDigits || 2);
    const entrada = +cp.entryPrice || (apertura && +apertura.executionPrice) || pos.real.precio;
    const salida = +cierre.executionPrice;
    const slRef = pos.slInicial != null ? pos.slInicial : pos.sl;
    const riesgo = slRef != null ? Math.abs(entrada - slRef) : (pos.riesgo || null);
    const neto = ((+cp.grossProfit || 0) + (+cp.swap || 0) + (+cp.commission || 0) + (apertura ? (+apertura.commission || 0) : 0)) / md;
    const Rbruto = riesgo ? (salida - entrada) * pos.dir / riesgo : null;
    return { entrada, salida, R: Rbruto == null ? null : +Rbruto.toFixed(2), euros: +neto.toFixed(2), cerradaBroker: new Date(+cierre.executionTimestamp).toISOString(), dealId: cierre.dealId };
}

// ¿Qué posiciones de Anastasia ya no están abiertas en Pepperstone? (las cerró el bróker por su stop/objetivo)
async function cerradasPorBroker(estado) {
    const mias = estado.abiertas.filter(p => p.real && p.real.positionId);
    if (!mias.length) return [];
    const r = await pep.getOpenPositionsViaOpenAPI();
    if (!r || r.error || !Array.isArray(r.positions)) return [];
    const vivas = new Set(r.positions.map(x => String(x.positionId)));
    return mias.filter(p => !vivas.has(String(p.real.positionId)));
}

// Posiciones ANASTASIA_ abiertas en Pepperstone que el motor no tiene registradas (huérfanas): se cierran
// y se devuelven para apuntarlas en el libro con su resultado real.
async function barrerHuerfanas(estado, nota) {
    const r = await pep.getOpenPositionsViaOpenAPI().catch(() => null);
    if (!r || !Array.isArray(r.positions)) return [];
    const conocidas = new Set(estado.abiertas.filter(p => p.real).map(p => String(p.real.positionId)));
    const huer = r.positions.filter(x => String(((x.tradeData || {}).comment) || '').startsWith('ANASTASIA_') && !conocidas.has(String(x.positionId)));
    const out = [];
    for (const x of huer) {
        const td = x.tradeData || {}, casilla = String(td.comment).slice('ANASTASIA_'.length);
        const s = Object.keys(SIMBOLOS).find(k => SIMBOLOS[k].id === +td.symbolId) || String(td.symbolId);
        const vol = +td.volume || (SIMBOLOS[s] || {}).vol || 10;
        let c; try { c = await pep.closeOrderViaOpenAPI(x.positionId, vol); } catch (e) { c = { error: e.message }; }
        const err = c && (c.errorCode || c.error || (c.timeout ? 'timeout' : null));
        nota(err ? `huérfana ${casilla} (pos ${x.positionId}): no se pudo cerrar → ${err}` : `huérfana ${casilla} (pos ${x.positionId}) cerrada en Pepperstone`);
        if (!err) out.push({ casilla, s, tf: casilla.split('_')[1] || '?', est: casilla.split('_')[0], lado: (td.tradeSide === 2 || td.tradeSide === 'SELL') ? 'V' : 'C',
            dir: (td.tradeSide === 2 || td.tradeSide === 'SELL') ? -1 : 1, entrada: +x.price || null, sl: null, riesgo: null, huerfana: true,
            abierta: new Date(+td.openTimestamp || Date.now()).toISOString(), real: { positionId: x.positionId, volumen: vol, simbolo: (SIMBOLOS[s] || {}).nombre || s, precio: +x.price || null, abierta: new Date(+td.openTimestamp || Date.now()).toISOString() } });
    }
    return out;
}

module.exports = { abrir, cerrar, resultado, cerradasPorBroker, barrerHuerfanas, SIMBOLOS, ON };
