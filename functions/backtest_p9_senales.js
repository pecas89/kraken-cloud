/**
 * [CLAUDE v3.8] LABORATORIO DE P9 POR MARCO — guarda la "foto" de cada señal candidata de P9 (26 Hermanas) y su resultado.
 *
 * Para qué: encontrar la mejor configuración de P9 para CADA marco (5m, 15m, 1H, 4H) probando muchas reglas
 * (nivel de familias, score mínimo, familias concretas, RSI, EMA200, tendencia diaria/x4, hora…) y varias salidas.
 * Las reglas se eligen con septiembre-octubre y se examinan con noviembre (mes que no se usó para elegir).
 *
 * - Velas reales de Alpaca (SOL crypto, TSLA/NVDA IEX). Solo mira velas cerradas: el pasado sin ver el futuro.
 * - Candidata = P9 con lado comprador (precio sobre la mitad del rango) y score >= 35 (más bajo que el mínimo real,
 *   para poder probar umbrales distintos). Cada candidata se simula sola, entrando en la apertura de la vela siguiente.
 * - Salidas simuladas a la vez:
 *     STD   stop 1,5 ATR / objetivo 3 ATR (la de hoy)
 *     T2    stop 1,5 ATR / objetivo 2 ATR
 *     PESCA stop 1 ATR; si en 3 velas no llega a +0,5R, fuera; al llegar a +1R el stop sube a +0,2R y luego sigue al
 *           precio a 1,5 ATR del máximo; objetivo libre (tope de tiempo del marco)
 *   Costes: COSTE_PB puntos básicos por lado (5 por defecto), restados en R.
 * Solo lee datos: no envía órdenes. Uso: GET /backtest?run=1&script=p9&desde=2026-09-01T00:00:00Z
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch (e) { }
const ti = require('./technical_indicators');
const { hermanas, trendX4 } = require('./strategy_signals_v2');

const FROM = process.env.BT_DESDE || '2026-09-01T00:00:00Z';
// [v3.15] Costes por activo, parecidos a los de Pepperstone (puntos básicos por lado, comisión + medio spread):
//   acciones de EE. UU. ~1 pb (0,02 $ por acción + spread de 1 céntimo), oro ~2 pb, SOL ~10 pb (spread ancho del CFD).
//   COSTE_PB fija un valor único para todos (como antes, 5 pb, que era 5-10 veces lo real en acciones de EE. UU.).
const COST_BP = process.env.COSTE_PB ? parseFloat(process.env.COSTE_PB) : null;
const costBp = sym => COST_BP != null ? COST_BP : (sym === 'SOLUSD' ? 10 : sym === 'GLD' ? 2 : 1);
const TFS = { '5m': { api: '5Min', ms: 3e5, warm: 35, hold: 2 * 864e5 }, '15m': { api: '15Min', ms: 9e5, warm: 35, hold: 3 * 864e5 },
    '1H': { api: '1Hour', ms: 36e5, warm: 60, hold: 7 * 864e5 }, '4H': { api: '4Hour', ms: 144e5, warm: 160, hold: 20 * 864e5 } };
const SYMS = (process.env.BT_ACTIVOS || 'SOLUSD,TSLA,NVDA').split(',');
const HEADERS = { 'APCA-API-KEY-ID': process.env.ALPACA_API_KEY || '', 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY || '' };
// [v3.14] BT_ESTRATEGIA: p9 (26 Hermanas, por defecto) o p6 (RSI-2 + Bollinger: compra el pánico / vende la euforia en espejo)
const ESTRATEGIA = (process.env.BT_ESTRATEGIA || 'p9').toLowerCase() === 'p6' ? 'p6' : 'p9';
const OUT = path.join(__dirname, ESTRATEGIA === 'p6' ? 'backtest_p6_resultado.json' : 'backtest_p9_resultado.json');
// [v3.9] LADO: C = compras (como hasta ahora), V = ventas en corto (P9 sobre el gráfico espejo: precio' = K - precio), CV = los dos
const LADO = (process.env.BT_LADO || 'C').toUpperCase();

function get(url) {
    return new Promise(res => {
        https.get(url, { headers: HEADERS }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res({ status: r.statusCode, data: JSON.parse(d) }); } catch (e) { res({ status: r.statusCode, raw: d.slice(0, 200) }); } }); })
            .on('error', e => res({ status: 0, error: e.message }));
    });
}
async function download(sym, tf) {
    const start = new Date(Date.parse(FROM) - TFS[tf].warm * 864e5).toISOString();
    if (process.env.BT_FAKE) {   // solo para probar sin red (velas inventadas)
        const out = []; let px = sym === 'SOLUSD' ? 70 : 400;
        for (let t = Date.parse(start); t < Date.now(); t += TFS[tf].ms) {
            if (sym !== 'SOLUSD') { const n = ny(t); if (n.wd === 'Sat' || n.wd === 'Sun' || n.mins < 570 || n.mins >= 960) continue; }
            const o = px; px *= 1 + (Math.random() - 0.495) * 0.006;
            out.push({ t: new Date(t).toISOString(), o, h: Math.max(o, px) * 1.001, l: Math.min(o, px) * 0.999, c: px, v: 1000 + Math.random() * 3000 });
        }
        return out;
    }
    const isCrypto = sym === 'SOLUSD';
    let out = [], token = null;
    for (let page = 0; page < 80; page++) {
        const base = isCrypto
            ? `https://data.alpaca.markets/v1beta3/crypto/us/bars?symbols=${encodeURIComponent('SOL/USD')}&timeframe=${TFS[tf].api}&limit=10000&start=${start}`
            : `https://data.alpaca.markets/v2/stocks/${sym}/bars?timeframe=${TFS[tf].api}&limit=10000&start=${start}&feed=iex&adjustment=raw`;
        const r = await get(base + (token ? '&page_token=' + encodeURIComponent(token) : ''));
        if (r.status !== 200) throw new Error(`${sym} ${tf}: HTTP ${r.status} ${r.error || r.raw || ''}`);
        const bars = isCrypto ? ((r.data.bars || {})['SOL/USD'] || []) : (r.data.bars || []);
        out = out.concat(bars.map(b => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
        token = r.data.next_page_token; if (!token) break;
    }
    return out;
}

const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short' });
function ny(ms) { const p = nyFmt.formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {}); return { mins: (+p.hour % 24) * 60 + (+p.minute), wd: p.weekday }; }
function entryOk(sym, ms) { if (sym === 'SOLUSD') return true; const n = ny(ms); return n.wd !== 'Sat' && n.wd !== 'Sun' && n.mins >= 570 && n.mins < 930; }

// tendencia diaria con días ya cerrados (cierre de ayer vs su EMA20 diaria)
function dailyTrend(sym, bars) {
    const dk = ms => sym === 'SOLUSD' ? new Date(ms).toISOString().slice(0, 10) : new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date(ms));
    const keys = bars.map(b => dk(Date.parse(b.t))); const closes = [], idx = {};
    keys.forEach((k, i) => { if (i === keys.length - 1 || keys[i + 1] !== k) { idx[k] = closes.length; closes.push(bars[i].c); } });
    const e = []; const a = 2 / 21; closes.forEach((c, j) => e.push(j ? c * a + e[j - 1] * (1 - a) : c));
    return keys.map(k => { const j = idx[k] - 1; return j < 20 ? null : (closes[j] > e[j] ? 1 : 0); });
}

// simula las 3 salidas desde la vela i+1 (entrada en su apertura)
function outcomes(sym, tf, bars, i, atr, K, p6tp) {   // p6tp: objetivo 'volver a la media' de P6 (precio), si aplica   // K>0: velas en espejo; el coste se calcula sobre el precio real (K - precio)
    const e = bars[i + 1].o, t0 = Date.parse(bars[i + 1].t), cost = (K ? K - e : e) * costBp(sym) * 2 / 10000;
    const res = {}; let mfe = 0, mae = 0;
    const specs = { STD: { sl: 1.5, tp: 3 }, T2: { sl: 1.5, tp: 2 }, PESCA: { sl: 1, tp: null } };
    if (p6tp) specs.P6X = { sl: 1, tpAbs: p6tp > e ? p6tp : e + atr * 1.5, maxBars: 12 };   // la salida propia de P6
    for (const [name, sp] of Object.entries(specs)) {
        const risk = atr * sp.sl; let sl = e - risk, tp = sp.tpAbs ? sp.tpAbs : (sp.tp ? e + atr * sp.tp : Infinity), hi = e, out = null, why = null, armed = false;
        for (let k = i + 1; k < bars.length; k++) {
            const b = bars[k], tMs = Date.parse(b.t), n = k - i;
            if (name === 'STD') { mfe = Math.max(mfe, (b.h - e) / risk); mae = Math.min(mae, (b.l - e) / risk); }
            if (b.l <= sl) { out = Math.min(sl, b.o); why = armed ? 'protegida' : 'stop'; break; }
            if (b.h >= tp) { out = Math.max(tp, b.o); why = 'objetivo'; break; }
            hi = Math.max(hi, b.h);
            if (name === 'PESCA') {
                if (!armed && hi >= e + risk) { armed = true; sl = Math.max(sl, e + 0.2 * risk); }
                if (armed) sl = Math.max(sl, hi - atr * 1.5);
                if (!armed && n >= 3 && hi < e + 0.5 * risk) { out = b.c; why = 'no picó'; break; }
            }
            if (sp.maxBars && n >= sp.maxBars) { out = b.c; why = 'tiempo P6'; break; }
            if (sym !== 'SOLUSD' && tf !== '4H' && tf !== '1H' && ny(tMs + TFS[tf].ms).mins >= 955) { out = b.c; why = 'cierre NY'; break; }
            if (tMs + TFS[tf].ms - t0 > TFS[tf].hold) { out = b.c; why = 'tiempo'; break; }
        }
        if (out == null) { res[name] = null; continue; }
        res[name] = { R: +(((out - e) - cost) / risk).toFixed(3), why };
    }
    res.mfe = +mfe.toFixed(2); res.mae = +mae.toFixed(2);
    return res;
}

(async () => {
    if (!HEADERS['APCA-API-KEY-ID'] && !process.env.BT_FAKE) { console.error('Falta ALPACA_API_KEY'); process.exit(1); }
    const fromMs = Date.parse(FROM);
    console.log(`Laboratorio ${ESTRATEGIA.toUpperCase()} por marco (lado ${LADO}) desde ${FROM} (${SYMS.join(', ')}; costes ${COST_BP != null ? COST_BP + ' pb/lado' : 'por activo: acciones 1 pb, oro 2 pb, SOL 10 pb'})…`);
    const senales = [];
    // [v3.12] BT_MARCOS: marcos a probar (p. ej. "15m,1H,4H"; el 5m ya está descartado y es el más lento)
    const MARCOS = (process.env.BT_MARCOS || Object.keys(TFS).join(',')).split(',').map(x => x.trim()).filter(x => TFS[x]);
    for (const sym of SYMS) for (const tf of MARCOS) {
        try {
            process.stdout.write(`  ${sym} ${tf}: descargando… `);
            const raw0 = await download(sym, tf);
            for (const lado of (LADO === 'CV' ? ['C', 'V'] : [LADO])) {
            const K = lado === 'V' ? 2 * Math.max(...raw0.map(b => b.h)) : 0;
            const raw = K ? raw0.map(b => ({ ...b, o: K - b.o, h: K - b.l, l: K - b.h, c: K - b.c })) : raw0;
            const bars = ti.enrichBarsWithIndicators(raw);
            const dtr = dailyTrend(sym, raw);   // en espejo: 1 = la tendencia diaria va a favor del corto (el precio real baja)
            let n = 0, lastBar = -99;
            for (let i = 0; i < bars.length - 1; i++) {
                const ms = Date.parse(bars[i + 1].t);
                if (ms < fromMs || !entryOk(sym, ms)) continue;
                if (i < 160) continue;
                const b = bars[i]; const atr = Math.max(b.c * 0.0005, b.atr || b.c * 0.01);
                if (ESTRATEGIA === 'p6') {   // candidata: RSI(2) bajo 15 y cierre cerca o debajo de la banda inferior de Bollinger
                    const bbl = b.bollinger && b.bollinger.lower;
                    if (!(b.rsi2 < 15) || !(bbl > 0) || !(b.c < bbl + 0.25 * atr)) continue;
                    const vm6 = bars.slice(Math.max(0, i - 19), i + 1).reduce((a, x) => a + (x.v || 0), 0) / 20 || 1;
                    let tx6 = null; try { tx6 = trendX4(bars, i); } catch (e) { }
                    const tp6 = Math.max(b.ema20 || b.ema21 || 0, b.vwap || 0);
                    const o6 = outcomes(sym, tf, bars, i, atr, K, tp6);
                    if (!o6.STD) continue;
                    senales.push({ s: sym, tf, lado, t: bars[i + 1].t, r2: +(+b.rsi2).toFixed(1), bb: +((bbl - b.c) / atr).toFixed(2),
                        buy: (b.ema200 && b.c >= b.ema200 && b.rsi2 < 5 && b.c < bbl) ? 1 : 0, rsi: b.rsi != null ? +(+b.rsi).toFixed(1) : null,
                        rv: +((b.v || 0) / vm6).toFixed(2), e200: (b.ema200 && b.c > b.ema200) ? 1 : 0, d1: dtr[i], x4: tx6 ? (tx6.up ? 1 : 0) : null,
                        vw: (b.vwap && atr) ? +((b.c - b.vwap) / atr).toFixed(2) : null, rr: +(((tp6 > bars[i + 1].o ? tp6 : bars[i + 1].o + 1.5 * atr) - bars[i + 1].o) / atr).toFixed(2),
                        h: sym === 'SOLUSD' ? new Date(ms).getUTCHours() : Math.floor(ny(ms).mins / 60), sig: i - lastBar <= 1 ? 1 : 0,
                        P6: o6.P6X && o6.P6X.R, STD: o6.STD.R, T2: o6.T2 && o6.T2.R, PE: o6.PESCA && o6.PESCA.R, wP6: o6.P6X && o6.P6X.why, mfe: o6.mfe, mae: o6.mae });
                    lastBar = i; n++; continue;
                }
                const lo = Math.max(0, i - 400), win = bars.slice(lo, i + 1), j = i - lo;
                let p; try { p = hermanas(sym, win, j); } catch (e) { continue; }
                if (!p || !p.groups || !(p.score >= 35)) continue;
                const vm = win.slice(-20).reduce((a, x) => a + (x.v || 0), 0) / 20 || 1;
                let tx = null; try { tx = trendX4(win, j); } catch (e) { }
                const o = outcomes(sym, tf, bars, i, atr, K);
                if (!o.STD) continue;
                senales.push({ s: sym, tf, lado, t: bars[i + 1].t, sc: p.score, nv: p.nivel, g: p.groups, el: p.elefante ? 1 : 0, adx: p.adx, buy: p.action === 'BUY' ? 1 : 0,
                    rsi: b.rsi != null ? +(+b.rsi).toFixed(1) : null, rv: +((b.v || 0) / vm).toFixed(2), e200: (b.ema200 && b.c > b.ema200) ? 1 : 0,
                    tr: (b.ema9 && b.ema21 && atr) ? +((b.ema9 - b.ema21) / atr).toFixed(2) : null, vw: (b.vwap && atr) ? +((b.c - b.vwap) / atr).toFixed(2) : null,
                    d1: dtr[i], x4: tx ? (tx.up ? 1 : 0) : null, h: sym === 'SOLUSD' ? new Date(ms).getUTCHours() : Math.floor(ny(ms).mins / 60),
                    sig: i - lastBar <= 1 ? 1 : 0,          // 1 = vela seguida de otra candidata (la señal ya estaba "encendida")
                    STD: o.STD.R, T2: o.T2 && o.T2.R, PE: o.PESCA && o.PESCA.R, wS: o.STD.why, wP: o.PESCA && o.PESCA.why, mfe: o.mfe, mae: o.mae });
                lastBar = i; n++;
            }
            console.log(`${lado === 'V' ? 'ventas' : 'compras'}: ${raw.length} velas, ${n} candidatas`);
            }
        } catch (e) { console.log('ERROR ' + e.message); }
    }
    fs.writeFileSync(OUT, JSON.stringify({ estrategia: ESTRATEGIA, lado: LADO, desde: FROM, hasta: new Date().toISOString(), costesPbPorLado: COST_BP != null ? COST_BP : 'por activo', n: senales.length, senales }));
    console.log(`Listo: ${senales.length} señales guardadas en ${path.basename(OUT)}`);
})();
