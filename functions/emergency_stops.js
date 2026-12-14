// [CLAUDE v3.22] 15-dic (Pedro): STOP DE EMERGENCIA EN EL BRÓKER (Alpaca, solo acciones).
// Desde el 18-nov las salidas las lleva solo el motor (sin bracket), así que si la VM o el proceso caen
// las posiciones quedan sin stop. Este módulo deja en Alpaca UNA orden stop GTC por símbolo, por la cantidad
// que el motor tiene abierta, 1 ATR por DEBAJO del stop más bajo del motor: en marcha normal salta antes el
// stop del motor; la del bróker solo actúa si el motor no está.
// Para que no choquen: Alpaca reserva las acciones de una orden abierta, así que el motor la CANCELA antes de
// vender (cancelFor) y la vuelve a poner en el siguiente sync con la cantidad nueva.
// Las órdenes se reconocen por el client_order_id «kraken_emerg_<SIMBOLO>_…». Nunca toca otras órdenes.
'use strict';

const PREFIX = 'kraken_emerg_';
const BUFFER_ATR = parseFloat(process.env.KRAKEN_EMERG_ATR || '1.0');
const REPLACE_PCT = 0.003; // solo se rehace si el stop cambia más de un 0,3 % o cambia la cantidad

function create({ alpacaRequest, log = console.log, warn = console.warn }) {
    const isStock = s => !!s && !String(s).includes('/') && !/USD$/.test(String(s).replace('/', ''));
    const norm = s => String(s || '').replace('/', '').toUpperCase();

    async function listOpen(sym) {
        const q = sym ? `&symbols=${encodeURIComponent(norm(sym))}` : '';
        const r = await alpacaRequest(`/orders?status=open&limit=500${q}`, 'GET');
        if (!r.ok || !Array.isArray(r.data)) throw new Error(`no pude leer órdenes abiertas (HTTP ${r.status})`);
        return r.data.filter(o => String(o.client_order_id || '').startsWith(PREFIX) && (!sym || norm(o.symbol) === norm(sym)));
    }

    // Cancela las órdenes de emergencia de un símbolo y espera a que Alpaca las suelte (máx. ~5 s).
    async function cancelFor(sym) {
        if (!isStock(sym)) return 0;
        let open = await listOpen(sym);
        if (!open.length) return 0;
        for (const o of open) {
            const r = await alpacaRequest(`/orders/${encodeURIComponent(o.id)}`, 'DELETE');
            if (!r.ok && r.status !== 404 && r.status !== 422) throw new Error(`no pude cancelar el stop de emergencia ${o.id} (HTTP ${r.status})`);
        }
        for (let i = 0; i < 17; i++) {
            await new Promise(res => setTimeout(res, 300));
            open = await listOpen(sym);
            if (!open.length) { log(`🧯 [STOP EMERGENCIA] ${norm(sym)}: cancelado antes de vender.`); return 1; }
        }
        throw new Error(`el stop de emergencia de ${norm(sym)} sigue abierto tras cancelarlo`);
    }

    async function place(sym, qty, stop) {
        const body = { symbol: norm(sym), qty: String(qty), side: 'sell', type: 'stop', stop_price: stop.toFixed(2),
            time_in_force: 'gtc', client_order_id: `${PREFIX}${norm(sym)}_${Date.now()}` };
        const r = await alpacaRequest('/orders', 'POST', body);
        if (!r.ok) throw new Error((r.data && r.data.message) || `HTTP ${r.status}`);
        return r.data;
    }

    // positions: libreta del motor; brokerPositions: getPositions(); atrFor(ticker, ref); externalQty: {SYM: n}
    async function sync({ positions, brokerPositions, atrFor, externalQty = {} }) {
        const result = {};
        if (!Array.isArray(brokerPositions)) return result; // Alpaca no respondió: no se toca nada
        const book = {};
        (positions || []).filter(p => (p.broker || '').includes('Alpaca') && !p.pendingClose).forEach(p => {
            const s = norm(p.orderSymbol || p.symbol);
            if (!isStock(s)) return;
            (book[s] = book[s] || { qty: 0, minSl: Infinity, ticker: p.symbol }).qty += parseFloat(p.qty) || 0;
            if (parseFloat(p.sl) > 0) book[s].minSl = Math.min(book[s].minSl, parseFloat(p.sl));
        });
        const allOpen = await listOpen(null);
        const syms = new Set([...Object.keys(book), ...allOpen.map(o => norm(o.symbol))]);
        for (const s of syms) {
            try {
                const bp = brokerPositions.find(p => norm(p.symbol) === s);
                const brokerQty = bp ? Math.max(0, (parseFloat(bp.qty) || 0) - (parseFloat(externalQty[s]) || 0)) : 0;
                const b = book[s];
                const qty = b ? Math.floor(Math.min(b.qty, brokerQty) + 1e-9) : 0;
                const mine = allOpen.filter(o => norm(o.symbol) === s);
                if (qty <= 0 || !b || !isFinite(b.minSl)) {
                    if (mine.length) await cancelFor(s);
                    result[s] = { qty: 0 };
                    continue;
                }
                const px = bp && parseFloat(bp.currentPrice) > 0 ? parseFloat(bp.currentPrice) : b.minSl;
                // el colchón nunca pasa del 2 % (p. ej. GLD con el ATR del oro spot daría un stop absurdo)
                const atr = Math.min(atrFor(b.ticker, px) || px * 0.01, b.minSl * 0.02 / Math.max(BUFFER_ATR, 0.01));
                let stop = b.minSl - BUFFER_ATR * atr;
                stop = Math.min(stop, px * 0.99); // una orden stop de venta debe quedar por debajo del precio
                stop = Math.max(0.01, Math.round(stop * 100) / 100);
                const same = mine.length === 1 && parseFloat(mine[0].qty) === qty
                    && Math.abs(parseFloat(mine[0].stop_price) - stop) / stop <= REPLACE_PCT;
                if (same) { result[s] = { id: mine[0].id, qty, stop: parseFloat(mine[0].stop_price), kept: true }; continue; }
                if (mine.length) await cancelFor(s);
                const o = await place(s, qty, stop);
                log(`🧯 [STOP EMERGENCIA] ${s}: ${qty} ud a ${stop} (stop del motor ${b.minSl}, −${BUFFER_ATR} ATR) → orden ${o.id}`);
                result[s] = { id: o.id, qty, stop, placedAt: new Date().toISOString() };
            } catch (e) {
                warn(`⚠️ [STOP EMERGENCIA] ${s}: ${e.message}`);
                result[s] = { error: e.message, at: new Date().toISOString() };
            }
        }
        return result;
    }

    return { sync, cancelFor, listOpen, PREFIX };
}

module.exports = { create, PREFIX };
