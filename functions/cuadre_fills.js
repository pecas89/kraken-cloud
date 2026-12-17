// [CLAUDE v3.23] 17-dic (Pedro y la Mesa): cuadre diario de fills Alpaca ↔ libreta.
// Cada fill del bróker debe pertenecer a una orden que la libreta conoce (entrada, cierre o stop de emergencia).
// Lo que no, se cuenta como «fill sin apuntar». Solo lectura: no compra, no vende, no cancela.
'use strict';

const EMERG_PREFIX = 'kraken_emerg_';

function create({ alpacaRequest }) {
    async function fillsDesde(sinceMs) {
        let fills = [], pageToken = null;
        for (let page = 0; page < 20; page++) {
            let url = `/account/activities/FILL?page_size=100&direction=asc&after=${encodeURIComponent(new Date(sinceMs).toISOString())}`;
            if (pageToken) url += '&page_token=' + encodeURIComponent(pageToken);
            const res = await alpacaRequest(url, 'GET');
            if (!res || !res.ok || !Array.isArray(res.data)) throw new Error('Alpaca activities no responde');
            fills = fills.concat(res.data);
            if (res.data.length < 100) break;
            pageToken = res.data[res.data.length - 1].id;
        }
        return fills.filter(f => new Date(f.transaction_time).getTime() >= sinceMs);
    }

    // knownIds: Set con los order_id que la libreta conoce
    async function run({ sinceMs, knownIds }) {
        const fills = await fillsDesde(sinceMs);
        const sinApuntar = [], emergencia = [];
        const cidCache = {};
        for (const f of fills) {
            if (knownIds.has(f.order_id)) continue;
            if (!(f.order_id in cidCache)) {
                const r = await alpacaRequest(`/orders/${encodeURIComponent(f.order_id)}`, 'GET').catch(() => null);
                cidCache[f.order_id] = r && r.ok && r.data ? String(r.data.client_order_id || '') : '';
            }
            const item = { order_id: f.order_id, client_order_id: cidCache[f.order_id], symbol: f.symbol, side: f.side,
                qty: parseFloat(f.qty), price: parseFloat(f.price), time: f.transaction_time };
            (item.client_order_id.startsWith(EMERG_PREFIX) ? emergencia : sinApuntar).push(item);
        }
        return { fills: fills.length, sinApuntar, emergencia };
    }

    return { run, fillsDesde };
}

// Ids de orden que la libreta conoce: entradas (id), cierres (brokerCloseInfo.orderId) y posiciones abiertas.
function idsConocidos(engineState) {
    const s = new Set();
    const add = t => {
        if (!t) return;
        if (t.id) s.add(String(t.id));
        if (t.brokerCloseInfo && t.brokerCloseInfo.orderId) s.add(String(t.brokerCloseInfo.orderId));
    };
    (engineState.closedTradesHistory || []).forEach(add);
    (engineState.openPositions || []).forEach(add);
    (engineState.notFilledLog || []).forEach(add);
    return s;
}

module.exports = { create, idsConocidos, EMERG_PREFIX };
