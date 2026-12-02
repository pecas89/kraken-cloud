/**
 * [CLAUDE v3.4] BACKTEST DEL TOP 10 EN PEPPERSTONE — noviembre 2026
 * Pregunta de Pedro (30-nov): "¿cómo habría ido nuestro Top 10 en Pepperstone desde el inicio del mes?"
 *
 * - Descarga velas reales de Alpaca (acciones: feed IEX; SOL: crypto US) desde el 15-oct (calentamiento) hasta hoy.
 * - Recorre vela a vela con EL MISMO código de estrategias del motor (evaluateStrategiesForBar).
 * - Ejecuta como Pepperstone con salida normal: entrada en la apertura de la vela siguiente, SL/TP/breakeven de la
 *   propia estrategia, una posición viva por combinación, cierre a las 15:55 NY si la estrategia lo pide,
 *   tiempo máximo igual que el laboratorio fantasma. Si en una vela se tocan SL y TP, cuenta el SL (pesimista).
 * - Tamaños de Pepperstone: 1 SOL, 0,1 acciones de TSLA/NVDA. Costes: COSTE_PB puntos básicos por lado (por defecto 5).
 * - Resultado por combinación y POR SEMANA (para ver si se mantiene fuera de la semana en que se eligió el Top 10).
 *
 * Uso (en el PC, con functions/.env):   node functions/backtest_top10.js
 *      opcional:  COSTE_PB=15 node functions/backtest_top10.js     (costes más duros)
 * Escribe functions/backtest_top10_resultado.json. No imprime claves. Solo LEE datos: no envía órdenes.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch (e) { }

const ti = require('./technical_indicators');
const { evaluateStrategiesForBar } = require('./strategy_signals');

const FROM = process.env.BT_DESDE || '2026-11-01T00:00:00Z';         // desde cuándo se mide
const WARMUP = process.env.BT_CALENTAMIENTO || new Date(Date.parse(FROM) - 45 * 864e5).toISOString(); // velas previas (indicadores y tendencia diaria)
// [v3.7] BT_MODO=fantasma: mismas reglas que el laboratorio fantasma (sin breakeven, mínimos de riesgo/premio en ATR,
// TP exacto) para comprobar que el backtest reproduce lo que vimos en vivo. Por defecto: reglas del motor real.
const MODO = (process.env.BT_MODO || 'real').toLowerCase();
const COST_BP = process.env.COSTE_PB ? parseFloat(process.env.COSTE_PB) : null;   // [v3.16] por activo si no se fija (antes 5 para todo)
const cbp = sym => COST_BP != null ? COST_BP : (sym === 'SOLUSD' ? 10 : 1);
const EUR_PER_USD = parseFloat(process.env.EUR_USD || '0.95');

// [v3.5] Equipo de Pedro (30-nov, con datos limpios): 4 titulares + aspirantes al 5º puesto + variantes de P6
const TEAM_SIZE = 4;
const COMBOS = [
    'p9_15m_SOLUSD', 'p6_5m_TSLA', 'p2_1H_SOLUSD', 'p5_1H_SOLUSD',                       // titulares
    'p3_15m_SOLUSD', 'p1_1H_SOLUSD', 'p3_1H_SOLUSD', 'p2_15m_SOLUSD',                     // aspirantes al 5º puesto
    'p6_5m_NVDA', 'p6m_5m_TSLA', 'p6m_5m_NVDA'                                            // P6 en NVDA y la variante P6M
];
const TF_API = { '5m': '5Min', '15m': '15Min', '1H': '1Hour' };
const TF_MS = { '5m': 3e5, '15m': 9e5, '1H': 36e5 };
const MAX_HOLD_MS = { '5m': 2 * 864e5, '15m': 3 * 864e5, '1H': 7 * 864e5 };
const QTY = { SOLUSD: 1, TSLA: 0.1, NVDA: 0.1 };

const HEADERS = { 'APCA-API-KEY-ID': process.env.ALPACA_API_KEY || '', 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY || '' };

function get(url) {
    return new Promise(res => {
        https.get(url, { headers: HEADERS }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res({ status: r.statusCode, data: JSON.parse(d) }); } catch (e) { res({ status: r.statusCode, raw: d.slice(0, 200) }); } }); })
            .on('error', e => res({ status: 0, error: e.message }));
    });
}

async function download(symbol, tf) {
    if (process.env.BT_FAKE) {   // solo para probar el script sin red (velas inventadas)
        const out = []; let px = symbol === 'SOLUSD' ? 70 : 400; const step = TF_MS[tf];
        for (let t = Date.parse(WARMUP); t < Date.now(); t += step) {
            if (symbol !== 'SOLUSD') { const n = nyMinutes(t); if (n.wd === 'Sat' || n.wd === 'Sun' || n.mins < 570 || n.mins >= 960) continue; }
            const o = px; px = px * (1 + (Math.random() - 0.495) * 0.006); const h = Math.max(o, px) * 1.001, l = Math.min(o, px) * 0.999;
            out.push({ t: new Date(t).toISOString(), o, h, l, c: px, v: 1000 + Math.random() * 3000 });
        }
        return out;
    }
    const isCrypto = symbol === 'SOLUSD';
    let out = [], token = null;
    for (let page = 0; page < 60; page++) {
        const base = isCrypto
            ? `https://data.alpaca.markets/v1beta3/crypto/us/bars?symbols=${encodeURIComponent('SOL/USD')}&timeframe=${TF_API[tf]}&limit=10000&start=${WARMUP}`
            : `https://data.alpaca.markets/v2/stocks/${symbol}/bars?timeframe=${TF_API[tf]}&limit=10000&start=${WARMUP}&feed=iex&adjustment=raw`;
        const r = await get(base + (token ? '&page_token=' + encodeURIComponent(token) : ''));
        if (r.status !== 200) throw new Error(`${symbol} ${tf}: HTTP ${r.status} ${r.error || r.raw || ''}`);
        const bars = isCrypto ? ((r.data.bars || {})['SOL/USD'] || []) : (r.data.bars || []);
        out = out.concat(bars.map(b => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
        token = r.data.next_page_token;
        if (!token) break;
    }
    return out;
}

function nyMinutes(ms) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {});
    return { mins: (+p.hour % 24) * 60 + (+p.minute), wd: p.weekday };
}
function entryWindow(sym, ms) {
    if (sym === 'SOLUSD') return true;
    const n = nyMinutes(ms);
    if (n.wd === 'Sat' || n.wd === 'Sun') return false;
    return n.mins >= 570 && n.mins < 930;   // 9:30-15:30 NY (sin la última media hora)
}
function weekOf(ms) { const d = new Date(ms); const day = (d.getUTCDay() + 6) % 7; const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)); return m.toISOString().slice(0, 10); }

// [v3.6] Señales compactas por vela (solo las COMPRAS), calculadas una vez y reutilizadas por todas las combinaciones
const EVAL_CACHE = new Map();
function signalsAt(sym, tf, bars, i, side) {
    const ck = side + sym + tf + i;
    let m = EVAL_CACHE.get(ck);
    if (m) return m;
    m = {};
    const lo = Math.max(0, i - 400);   // solo las velas hasta la actual: el pasado sin ver el futuro
    let st = [];
    try { st = evaluateStrategiesForBar(sym, bars.slice(lo, i + 1), i - lo) || []; } catch (e) { }
    st.forEach(a => { if (a.action === 'BUY') m[a.stratCode] = { sl: a.sl, tp: a.tp, be: a.breakevenTrigger || null, eod: !!a.closeAtSessionEnd, rvol: (a.indicators && a.indicators.rvol) || 0 }; });
    EVAL_CACHE.set(ck, m);
    return m;
}

// [v3.6] Tendencia diaria (solo días ya cerrados): cierre del día anterior por encima/debajo de su EMA20 diaria
function dailyTrend(sym, bars) {
    const dayKey = ms => sym === 'SOLUSD' ? new Date(ms).toISOString().slice(0, 10) : new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date(ms));
    const keys = bars.map(b => dayKey(Date.parse(b.t)));
    const closes = []; const idxOfDay = {};
    keys.forEach((k, i) => { if (i === keys.length - 1 || keys[i + 1] !== k) { idxOfDay[k] = closes.length; closes.push(bars[i].c); } });
    const ema = []; const kf = 2 / 21;
    closes.forEach((c, j) => ema.push(j === 0 ? c : c * kf + ema[j - 1] * (1 - kf)));
    return keys.map(k => { const j = idxOfDay[k] - 1; if (j < 20) return null; return closes[j] > ema[j] ? 'up' : 'down'; });
}

// opts: { side: 'L' | 'C', C (para cortos: precio real = C - precio espejo), allow(i) -> bool }
function simulate(code, tf, sym, bars, opts = {}) {
    const side = opts.side || 'L', C = opts.C || 0;
    const real = p => side === 'C' ? C - p : p;
    const fromMs = Date.parse(FROM);
    const trades = [];
    let pos = null;
    for (let i = 60; i < bars.length - 1; i++) {
        const b = bars[i], tMs = Date.parse(b.t);
        if (pos) {
            let exit = null, why = null;
            if (b.l <= pos.sl) { exit = Math.min(pos.sl, b.o); why = pos.be ? 'Breakeven' : 'SL'; }
            else if (b.h >= pos.tp) { exit = MODO === 'fantasma' ? pos.tp : Math.max(pos.tp, b.o >= pos.tp ? b.o : pos.tp); why = 'TP'; }
            else {
                if (!pos.be && pos.beTrig && b.h >= pos.beTrig) { pos.be = true; pos.sl = Math.max(pos.sl, pos.entry); }
                const n = nyMinutes(tMs + TF_MS[tf]);
                if (pos.eod && sym !== 'SOLUSD' && n.mins >= 955) { exit = b.c; why = 'Cierre 15:55 NY'; }
                else if (tMs + TF_MS[tf] - pos.t0 > MAX_HOLD_MS[tf]) { exit = b.c; why = 'Tiempo máximo'; }
            }
            if (exit != null) {
                const rE = real(pos.entry), rX = real(exit);              // precios reales (en cortos: venta en rE, recompra en rX)
                const gross = (exit - pos.entry) * QTY[sym];              // en espejo, subir = ganar con el corto
                const cost = (rE + rX) * QTY[sym] * cbp(sym) / 10000;
                const pnlUsd = gross - cost;
                trades.push({ side, openedAt: new Date(pos.t0).toISOString(), closedAt: new Date(tMs + TF_MS[tf]).toISOString(), entry: rE, exit: rX, why,
                    R: (exit - pos.entry) / pos.risk - (rE + rX) * cbp(sym) / 10000 / pos.risk, usd: pnlUsd, eur: pnlUsd * EUR_PER_USD, week: weekOf(pos.t0), notional: rE * QTY[sym] });
                pos = null;
            }
        }
        if (pos || tMs < fromMs - TF_MS[tf]) continue;
        if (opts.allow && !opts.allow(i)) continue;
        const a = signalsAt(sym, tf, bars, i, side)[code];
        if (!a) continue;
        if (sym === 'SOLUSD' && a.rvol < 1.5) continue;   // filtro anti-chop del motor
        const nb = bars[i + 1], entryMs = Date.parse(nb.t);
        if (entryMs < fromMs || !entryWindow(sym, entryMs)) continue;
        const entry = nb.o, refPx = b.c;
        let slDist = refPx - a.sl, tpDist = a.tp - refPx;            // SL/TP de la estrategia, misma distancia desde la entrada real
        if (MODO === 'fantasma') {                                   // como shadow_lab.onSignal
            const atr = Math.max(refPx * 0.0005, b.atr || refPx * 0.01);
            slDist = Math.max(atr * 0.5, slDist > 0 ? slDist : atr * 1.5);
            tpDist = Math.max(atr * 1.0, tpDist > 0 ? tpDist : atr * 3.0);
        }
        if (!(slDist > 0) || !(tpDist > 0)) continue;
        pos = { t0: entryMs, entry, sl: entry - slDist, tp: entry + tpDist, risk: slDist,
            beTrig: (MODO !== 'fantasma' && a.be) ? entry + (a.be - refPx) : null, be: false, eod: a.eod };
    }
    return trades;
}

function stats(tr) {
    const n = tr.length, w = tr.filter(t => t.R > 0).length;
    const R = tr.reduce((a, t) => a + t.R, 0), eur = tr.reduce((a, t) => a + t.eur, 0);
    let peak = 0, cum = 0, dd = 0; tr.slice().sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt)).forEach(t => { cum += t.eur; peak = Math.max(peak, cum); dd = Math.min(dd, cum - peak); });
    return { ops: n, ganadas: w, pctGanadas: n ? Math.round(w / n * 100) : 0, R: +R.toFixed(2), Rmedio: n ? +(R / n).toFixed(3) : null, eur: +eur.toFixed(2), maxCaidaEur: +dd.toFixed(2) };
}

(async () => {
    if (!HEADERS['APCA-API-KEY-ID'] && !process.env.BT_FAKE) { console.error('Falta ALPACA_API_KEY en functions/.env'); process.exit(1); }
    console.log(`Backtest (modo ${MODO}) desde ${FROM} (costes ${COST_BP} pb por lado)…`);
    const cache = {};
    const result = { modo: MODO, desde: FROM, hasta: new Date().toISOString(), costesPbPorLado: COST_BP, tamanos: QTY,
        variantes: { L: 'solo compras (como ahora)', C: 'solo ventas en corto (misma estrategia en el gráfico espejo)', LF: 'compras solo con tendencia diaria alcista', CF: 'cortos solo con tendencia diaria bajista', AMBOS: 'LF + CF: compra en días alcistas, vende en días bajistas' },
        combinaciones: {} };
    const all = [];
    const VARS = ['L', 'C', 'LF', 'CF'];
    for (const k of COMBOS) {
        const [code, tf, sym] = k.split('_');
        const ck = sym + tf;
        try {
            if (!cache[ck]) {
                process.stdout.write(`  descargando ${sym} ${tf}… `);
                const raw = await download(sym, tf);
                const Cm = 2 * Math.max(...raw.map(b => b.h));
                const mir = raw.map(b => ({ ...b, o: Cm - b.o, h: Cm - b.l, l: Cm - b.h, c: Cm - b.c }));
                cache[ck] = { L: ti.enrichBarsWithIndicators(raw), C: ti.enrichBarsWithIndicators(mir), Cm, trend: dailyTrend(sym, raw) };
                console.log(raw.length + ' velas');
            }
            const d = cache[ck];
            const res = {
                L: simulate(code, tf, sym, d.L, { side: 'L' }),
                C: simulate(code, tf, sym, d.C, { side: 'C', C: d.Cm }),
                LF: simulate(code, tf, sym, d.L, { side: 'L', allow: i => d.trend[i] === 'up' }),
                CF: simulate(code, tf, sym, d.C, { side: 'C', C: d.Cm, allow: i => d.trend[i] === 'down' })
            };
            res.AMBOS = res.LF.concat(res.CF);
            result.combinaciones[k] = {};
            Object.entries(res).forEach(([v, tr]) => {
                if (v !== 'AMBOS') tr.forEach(t => { t.combo = k; t.v = v; all.push(t); });
                const byWeek = {}; tr.forEach(t => (byWeek[t.week] = byWeek[t.week] || []).push(t));
                result.combinaciones[k][v] = { total: stats(tr), porSemana: Object.fromEntries(Object.entries(byWeek).sort().map(([wk, x]) => [wk, stats(x)])) };
            });
        } catch (e) { result.combinaciones[k] = { error: e.message }; console.log('ERROR ' + e.message); }
    }
    // equipo de los titulares en cada variante: resultado y margen máximo a la vez
    result.equipo = {};
    ['L', 'C', 'LF', 'CF', 'AMBOS'].forEach(v => {
        const team = all.filter(t => COMBOS.slice(0, TEAM_SIZE).includes(t.combo) && (v === 'AMBOS' ? (t.v === 'LF' || t.v === 'CF') : t.v === v));
        const ev = []; team.forEach(t => { const m = t.combo.endsWith('SOLUSD') ? t.notional * EUR_PER_USD / 2 : t.notional * EUR_PER_USD / 5; ev.push([Date.parse(t.openedAt), m]); ev.push([Date.parse(t.closedAt), -m]); });
        ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let cur = 0, maxM = 0; ev.forEach(e => { cur += e[1]; maxM = Math.max(maxM, cur); });
        const byWeek = {}; team.forEach(t => (byWeek[t.week] = byWeek[t.week] || []).push(t));
        result.equipo[v] = { total: stats(team), margenMaximoEur: +maxM.toFixed(2), porSemana: Object.fromEntries(Object.entries(byWeek).sort().map(([wk, x]) => [wk, stats(x)])) };
    });
    result.operaciones = all.map(t => ({ c: t.combo, v: t.v, a: t.openedAt, z: t.closedAt, e: +t.entry.toFixed(4), x: +t.exit.toFixed(4), R: +t.R.toFixed(2), eur: +t.eur.toFixed(2), por: t.why }));
    fs.writeFileSync(path.join(__dirname, 'backtest_top10_resultado.json'), JSON.stringify(result));
    console.log('\nCombinación               ' + ['L', 'C', 'LF', 'CF', 'AMBOS'].map(v => v.padStart(16)).join(''));
    Object.entries(result.combinaciones).forEach(([k, x]) => {
        if (x.error) return console.log(k.padEnd(24), 'ERROR', x.error);
        console.log(k.padEnd(24), ['L', 'C', 'LF', 'CF', 'AMBOS'].map(v => `${x[v].total.ops}op ${x[v].total.R}R`.padStart(16)).join(''));
    });
    Object.entries(result.equipo).forEach(([v, e]) => console.log(`EQUIPO ${v}: ${e.total.ops} ops, ${e.total.pctGanadas}% ganadas, ${e.total.R}R, ${e.total.eur} €, peor caída ${e.total.maxCaidaEur} €, margen máx ${e.margenMaximoEur} €`));
    console.log('Guardado en functions/backtest_top10_resultado.json');
})();
