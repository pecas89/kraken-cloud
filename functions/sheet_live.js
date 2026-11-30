/**
 * [CLAUDE v3.3] KRAKEN EN VIVO — copia del estado en una Hoja de Google de Pedro (solo escritura de informe).
 *
 * Para qué: que Pedro y Claude puedan ver el día en vivo desde cualquier sitio (Drive), sin abrir la web app.
 * Cada 5 minutos escribe:
 *   - pestaña "Ahora":      hora, precios, posiciones abiertas con ganancia/pérdida flotante, resumen de hoy por estrategia
 *   - pestaña "Hoy":        todas las operaciones cerradas hoy (hora de Roma)
 *   - pestaña "Historial":  cada operación cerrada se añade UNA vez (no se repite), para siempre
 *
 * Configuración (en la VM, variable de entorno):  KRAKEN_SHEET_ID=<id de la hoja>
 * La hoja es de Pedro y está compartida como Editor con el correo de la cuenta de servicio de Firebase.
 * Usa la misma credencial que Firestore. No envía órdenes ni toca brokers. Si falla, el motor sigue igual.
 */
'use strict';
const crypto = require('crypto');
const store = require('./firestore_store');

const SHEET_ID = (process.env.KRAKEN_SHEET_ID || '').trim();
const EVERY_MS = parseInt(process.env.KRAKEN_SHEET_EVERY_MS || '300000', 10);
let token = null, tokenExp = 0, lastRun = 0, tabsReady = false, lastError = null;

const b64u = x => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

async function getToken() {
    if (token && Date.now() < tokenExp - 60000) return token;
    const cred = store.loadCredentialJson();
    if (!cred || !cred.client_email || !cred.private_key) throw new Error('sin credencial de servicio');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({
        iss: cred.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets',
        aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(cred.private_key);
    const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + unsigned + '.' + b64u(sig) });
    const j = await res.json();
    if (!j.access_token) throw new Error('token: ' + (j.error_description || j.error || res.status));
    token = j.access_token; tokenExp = Date.now() + (j.expires_in || 3600) * 1000;
    return token;
}

async function api(method, pathAndQuery, body) {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}${pathAndQuery}`, {
        method, headers: { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Sheets ${res.status}: ${(j.error && j.error.message) || ''}`);
    return j;
}

async function ensureTabs() {
    if (tabsReady) return;
    const meta = await api('GET', '?fields=sheets.properties.title');
    const have = (meta.sheets || []).map(s => s.properties.title);
    const need = ['Ahora', 'Hoy', 'Historial'].filter(t => !have.includes(t));
    if (need.length) await api('POST', ':batchUpdate', { requests: need.map(title => ({ addSheet: { properties: { title } } })) });
    if (need.includes('Historial')) await writeRange('Historial!A1', [HIST_HEADER]);
    tabsReady = true;
}

async function writeRange(range, rows) {
    await api('PUT', `/values/${encodeURIComponent(range)}?valueInputOption=RAW`, { values: rows });
}
async function clearAndWrite(tab, rows) {
    await api('POST', `/values/${encodeURIComponent(tab)}:clear`, {});
    await writeRange(`${tab}!A1`, rows);
}

const romeDay = ms => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date(ms));
const romeTime = iso => iso ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(iso)) : '';
const num = (x, d = 2) => (x == null || isNaN(x)) ? '' : +(+x).toFixed(d);
const code = p => (p.stratCode || p.strategy || '').toString().toUpperCase();
const money = p => p.broker === 'Pepperstone' ? 'EUR' : 'USD';

const HIST_HEADER = ['id', 'abierta (Roma)', 'cerrada (Roma)', 'activo', 'estrategia', 'TF', 'broker', 'cantidad', 'entrada', 'salida', 'resultado', 'moneda', 'R', 'motivo', 'verificada broker', 'sucia (no cuenta)'];
const tradeRow = t => [String(t.positionId || t.id || ''), romeTime(t.openedAt), romeTime(t.closedAt), t.symbol || t.ticker, code(t), t.timeframe || '', t.broker || '',
    num(t.qty, 4), num(t.entryPrice, 4), num(t.exitPrice, 4), num(t.pnl, 2), money(t), num(t.rMultiple, 2), t.closeReason || '', t.pnlVerifiedByBroker ? 'sí' : 'no', (t.sucia || []).join(', ')];

function priceOf(state, sym) {
    const s = (state.latestScores || {})[sym] || (state.latestScores || {})[sym === 'XAUUSD' ? 'GLD' : sym];
    return s && s.price ? +s.price : null;
}

async function tick(state) {
    if (!SHEET_ID) return { ok: false, error: 'KRAKEN_SHEET_ID no configurado' };
    if (Date.now() - lastRun < EVERY_MS) return null;
    lastRun = Date.now();
    try {
        await ensureTabs();
        const today = romeDay(Date.now());
        const open = state.openPositions || [];
        const closed = state.closedTradesHistory || [];
        const closedToday = closed.filter(t => t.closedAt && romeDay(Date.parse(t.closedAt)) === today);

        // --- Ahora
        const rows = [['KRAKEN EN VIVO', 'actualizado (Roma)', romeTime(new Date().toISOString()), 'motor', state.emergencyStop ? 'PARADA DE EMERGENCIA' : 'en marcha'], [],
            ['PRECIOS', 'SOLUSD', 'TSLA', 'NVDA', 'XAUUSD/GLD'],
            ['', priceOf(state, 'SOLUSD'), priceOf(state, 'TSLA'), priceOf(state, 'NVDA'), priceOf(state, 'XAUUSD')], [],
            ['ABIERTAS', open.length], ['activo', 'estrategia', 'TF', 'broker', 'cantidad', 'entrada', 'precio ahora', 'flotante', 'moneda', 'R flotante', 'SL', 'TP', 'abierta (Roma)']];
        open.forEach(p => {
            const sym = p.symbol || p.ticker; let px = priceOf(state, sym);
            if (px && p.priceScale) px = px * p.priceScale;
            const fl = px ? (px - p.entryPrice) * (p.qty || 0) : null;
            const r = px && p.initialRiskPerUnit > 0 ? (px - p.entryPrice) / p.initialRiskPerUnit : null;
            rows.push([sym, code(p), p.timeframe || '', p.broker || '', num(p.qty, 4), num(p.entryPrice, 4), num(px, 4), num(fl, 2), 'USD aprox', num(r, 2), num(p.sl, 4), num(p.tp, 4), romeTime(p.openedAt)]);
        });
        rows.push([], ['HOY POR ESTRATEGIA (cerradas)', 'ops', 'ganadas', 'R total', 'USD (Alpaca)', 'EUR (Pepperstone)']);
        const agg = {};
        closedToday.forEach(t => { const k = `${code(t)} ${t.timeframe || ''} ${t.symbol || t.ticker}`; const a = agg[k] = agg[k] || { n: 0, w: 0, R: 0, usd: 0, eur: 0 };
            a.n++; if ((t.pnl || 0) > 0) a.w++; a.R += t.rMultiple || 0; if (money(t) === 'EUR') a.eur += t.pnl || 0; else a.usd += t.pnl || 0; });
        Object.entries(agg).sort((x, y) => y[1].R - x[1].R).forEach(([k, a]) => rows.push([k, a.n, a.w, num(a.R), num(a.usd), num(a.eur)]));
        await clearAndWrite('Ahora', rows);

        // --- Hoy
        await clearAndWrite('Hoy', [HIST_HEADER, ...closedToday.map(tradeRow)]);

        // --- Historial (solo las que faltan)
        state.sheetLive = state.sheetLive || { written: [] };
        const done = new Set(state.sheetLive.written);
        const fresh = closed.filter(t => t.closedAt && !done.has(String(t.positionId || t.id || t.closedAt))).reverse();
        if (fresh.length) {
            await api('POST', `/values/${encodeURIComponent('Historial!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: fresh.map(tradeRow) });
            fresh.forEach(t => done.add(String(t.positionId || t.id || t.closedAt)));
            state.sheetLive.written = [...done].slice(-3000);
        }
        lastError = null;
        state.sheetLive.lastOkAt = new Date().toISOString(); state.sheetLive.lastError = null;
        return { ok: true, open: open.length, today: closedToday.length, appended: fresh.length };
    } catch (e) {
        lastError = e.message; state.sheetLive = state.sheetLive || { written: [] }; state.sheetLive.lastError = e.message;
        return { ok: false, error: e.message };
    }
}

module.exports = { tick };
