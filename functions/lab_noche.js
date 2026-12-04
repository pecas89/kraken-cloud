/**
 * [CLAUDE v3.30] LABORATORIO DE LA NOCHE (4-dic) — auditoría de estrategias con velas de ALPACA (solo lectura).
 *  Estrategias: V55 (KRAKEN V55 – 26 HERMANAS, traducida 1:1 del Pine de Pedro, con su venta propia),
 *               P9 (26 Hermanas del motor), P9T (P9 + tendencia x4), P6 y P6M (reversión a la media); compra y venta
 *               (P9/P9T/P6/P6M venden con el gráfico espejo, como Anastasia).
 *  Cada configuración = estrategia | salida | filtros. Se simula y se mide en dos tramos:
 *     A = "elegir"  (desde LAB_DESDE hasta el 31-oct)   B = "examen" (desde el 1-nov, meses que no se usan para elegir)
 *  No envía órdenes. Escribe lab_noche_resultado.json. Lo lanza /lab?run=1 (ver autonomous_daemon_runner.js).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const https = require('https');
try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch (e) { }
const ti = require('./technical_indicators');
const { hermanas, trendX4 } = require('./strategy_signals_v2');

const DESDE = process.env.LAB_DESDE || '2026-09-01T00:00:00Z';
const CORTE = Date.parse(process.env.LAB_CORTE || '2026-11-01T00:00:00Z');
const SYMS = (process.env.LAB_ACTIVOS || 'NVDA,TSLA,GOOGL,AMZN,PLTR,TSM,AAPL,BABA,GLD,SOLUSD').split(',').filter(Boolean);
const MARCOS = (process.env.LAB_MARCOS || '5m,15m,1H').split(',').filter(Boolean);
const ESTRATS = (process.env.LAB_ESTRATEGIAS || 'v55,p9,p9t,p6,p6m').split(',').filter(Boolean);
const TF = { '5m': { api: '5Min', ms: 3e5, warm: 12 }, '15m': { api: '15Min', ms: 9e5, warm: 30 }, '1H': { api: '1Hour', ms: 36e5, warm: 70 } };
const OUT = path.join(__dirname, 'lab_noche_resultado.json');
const CACHE = path.join(__dirname, 'lab_cache');
const HEADERS = { 'APCA-API-KEY-ID': process.env.ALPACA_API_KEY || '', 'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET_KEY || '' };
const costBp = s => s === 'SOLUSD' ? 15 : s === 'GLD' ? 2 : 1;   // Alpaca: acciones ~1 pb (spread), GLD 2 pb, cripto ~15 pb (comisión + spread)
const isCrypto = s => s === 'SOLUSD' || s === 'BTCUSD';
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ------------------------------------------------------------ datos de Alpaca (con caché en disco)
function get(url) {
    return new Promise(res => {
        https.get(url, { headers: HEADERS }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => { try { res({ status: r.statusCode, data: JSON.parse(d) }); } catch (e) { res({ status: r.statusCode, raw: d.slice(0, 200) }); } }); })
            .on('error', e => res({ status: 0, error: e.message })).setTimeout(30000, function () { this.destroy(new Error('timeout')); });
    });
}
async function velas(sym, tf) {
    try { fs.mkdirSync(CACHE, { recursive: true }); } catch (e) { }
    const f = path.join(CACHE, `${sym}_${tf}_${DESDE.slice(0, 10)}.json`);
    try { const st = fs.statSync(f); if (Date.now() - st.mtimeMs < 6 * 3600e3) return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { }
    if (process.env.LAB_FAKE) { const out = []; let px = 100; for (let t = Date.parse(DESDE) - TF[tf].warm * 864e5; t < Date.now(); t += TF[tf].ms) { const n = nyInfo(t); if (!isCrypto(sym) && (n.wd === 'Sat' || n.wd === 'Sun' || n.mins < 570 || n.mins >= 960)) continue; const o = px; px *= 1 + (Math.random() - 0.497) * 0.006; out.push({ t: new Date(t).toISOString(), o, h: Math.max(o, px) * 1.002, l: Math.min(o, px) * 0.998, c: px, v: 1000 + Math.random() * 3000 }); } return out; }
    const start = new Date(Date.parse(DESDE) - TF[tf].warm * 864e5).toISOString();
    let out = [], token = null;
    for (let page = 0; page < 100; page++) {
        const pair = sym === 'SOLUSD' ? 'SOL/USD' : sym === 'BTCUSD' ? 'BTC/USD' : null;
        const base = pair ? `https://data.alpaca.markets/v1beta3/crypto/us/bars?symbols=${encodeURIComponent(pair)}&timeframe=${TF[tf].api}&limit=10000&start=${start}`
            : `https://data.alpaca.markets/v2/stocks/${sym}/bars?timeframe=${TF[tf].api}&limit=10000&start=${start}&feed=iex&adjustment=raw`;
        const r = await get(base + (token ? '&page_token=' + encodeURIComponent(token) : ''));
        if (r.status !== 200) throw new Error(`${sym} ${tf}: HTTP ${r.status} ${r.error || r.raw || ''}`);
        const bars = pair ? ((r.data.bars || {})[pair] || []) : (r.data.bars || []);
        out = out.concat(bars.map(b => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
        token = r.data.next_page_token; if (!token) break;
    }
    // acciones: solo sesión regular (9:30-16:00 NY), como el gráfico de TradingView por defecto
    if (!isCrypto(sym)) out = out.filter(b => { const n = nyInfo(Date.parse(b.t)); return n.mins >= 570 && n.mins < 960; });
    try { fs.writeFileSync(f, JSON.stringify(out)); } catch (e) { }
    return out;
}

// ------------------------------------------------------------ utilidades
const nyFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
const ldFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London', hour12: false, hour: '2-digit' });
function nyInfo(ms) { const p = nyFmt.formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {}); return { date: `${p.year}-${p.month}-${p.day}`, mins: (+p.hour % 24) * 60 + (+p.minute), hour: +p.hour % 24, wd: p.weekday }; }
const sma = (a, n) => { const o = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const ema = (a, n) => { const o = new Array(a.length).fill(NaN), k = 2 / (n + 1); let p = NaN; for (let i = 0; i < a.length; i++) { if (isNaN(a[i])) { o[i] = p; continue; } p = isNaN(p) ? a[i] : a[i] * k + p * (1 - k); o[i] = p; } return o; };
const rma = (a, n) => { const o = new Array(a.length).fill(NaN); let p = NaN, s = 0, c = 0; for (let i = 0; i < a.length; i++) { const v = isNaN(a[i]) ? 0 : a[i]; if (isNaN(p)) { s += v; c++; if (c === n) { p = s / n; o[i] = p; } } else { p = (p * (n - 1) + v) / n; o[i] = p; } } return o; };
const stdev = (a, n) => a.map((_, i) => { if (i < n - 1) return NaN; let m = 0; for (let k = i - n + 1; k <= i; k++) m += a[k]; m /= n; let s = 0; for (let k = i - n + 1; k <= i; k++) s += (a[k] - m) ** 2; return Math.sqrt(s / n); });
const hiN = (a, n, i) => { let m = -Infinity; for (let k = Math.max(0, i - n + 1); k <= i; k++) m = Math.max(m, a[k]); return m; };
const loN = (a, n, i) => { let m = Infinity; for (let k = Math.max(0, i - n + 1); k <= i; k++) m = Math.min(m, a[k]); return m; };
const rising = (a, n, i) => { if (i < n) return false; for (let k = 1; k <= n; k++) if (!(a[i] > a[i - k])) return false; return true; };
const falling = (a, n, i) => { if (i < n) return false; for (let k = 1; k <= n; k++) if (!(a[i] < a[i - k])) return false; return true; };
function rsiS(c, n) { const g = [0], l = [0]; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g.push(Math.max(d, 0)); l.push(Math.max(-d, 0)); } const ag = rma(g, n), al = rma(l, n); return ag.map((x, i) => (al[i] === 0 ? 100 : 100 - 100 / (1 + x / al[i]))); }
function linreg(a, n, i) { if (i < n - 1) return NaN; let sx = 0, sy = 0, sxy = 0, sxx = 0; for (let k = 0; k < n; k++) { const y = a[i - n + 1 + k]; sx += k; sy += y; sxy += k * y; sxx += k * k; } const m = (n * sxy - sx * sy) / (n * sxx - sx * sx); const b = (sy - m * sx) / n; return b + m * (n - 1); }

// ------------------------------------------------------------ V55 (KRAKEN V55 – 26 HERMANAS) traducida 1:1 del Pine de Pedro
function pezDe(nivel, score) {
    return nivel >= 6 && score >= 90 ? 'KRAKEN' : nivel >= 5 && score >= 80 ? 'BALLENA' : nivel >= 4 && score >= 70 ? 'TIBURON' : nivel >= 4 && score >= 60 ? 'DELFIN' : nivel >= 3 && score >= 50 ? 'ATUN' : nivel >= 3 && score >= 40 ? 'NEMO' : 'GLOBO';
}
const PEZ = { GLOBO: [0.10, 0.02], NEMO: [0.12, 0.025], ATUN: [0.15, 0.03], DELFIN: [0.18, 0.04], TIBURON: [0.20, 0.05], BALLENA: [0.25, 0.08], KRAKEN: [0.30, 0.12] };

function v55Series(sym, bars, bench, htf, htfMs, tfMs) {
    const n = bars.length, o = bars.map(b => b.o), h = bars.map(b => b.h), l = bars.map(b => b.l), c = bars.map(b => b.c), v = bars.map(b => b.v || 0);
    const t = bars.map(b => Date.parse(b.t)), info = t.map(x => nyInfo(x));
    const hlc3 = bars.map(b => (b.h + b.l + b.c) / 3);
    const tr = bars.map((b, k) => k === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[k - 1]), Math.abs(b.l - c[k - 1])));
    const atr = rma(tr, 14), e8 = ema(c, 8), e13 = ema(c, 13), e21 = ema(c, 21), e55 = ema(c, 55), e144 = ema(c, 144);
    const rsi = rsiS(c, 14), volMA = sma(v, 20), rsiMa7 = sma(rsi, 7), rsiMa14 = sma(rsi, 14);
    const pdm = [0], mdm = [0]; for (let k = 1; k < n; k++) { const up = h[k] - h[k - 1], dn = l[k - 1] - l[k]; pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0); }
    const trR = rma(tr, 14), pR = rma(pdm, 14), mR = rma(mdm, 14);
    const dx = trR.map((x, k) => { const p = 100 * pR[k] / x, m = 100 * mR[k] / x; return (p + m) ? 100 * Math.abs(p - m) / (p + m) : 0; });
    const adx = rma(dx.map(x => isNaN(x) ? 0 : x), 14);
    // VWAP de sesión (Pine ta.vwap: se reinicia cada día de la bolsa; cripto = día UTC)
    const vw = []; { let cv = 0, cpv = 0, d = ''; for (let k = 0; k < n; k++) { const dk = isCrypto(sym) ? bars[k].t.slice(0, 10) : info[k].date; if (dk !== d) { cv = 0; cpv = 0; d = dk; } cv += v[k]; cpv += hlc3[k] * v[k]; vw.push(cv > 0 ? cpv / cv : hlc3[k]); } }
    // MFI (Pine ta.mfi(hlc3,14))
    const mfi = hlc3.map((x, k) => { if (k < 14) return NaN; let up = 0, dn = 0; for (let j = k - 13; j <= k; j++) { const ch = hlc3[j] - hlc3[j - 1]; if (ch > 0) up += v[j] * hlc3[j]; else if (ch < 0) dn += v[j] * hlc3[j]; } return dn === 0 ? 100 : 100 - 100 / (1 + up / dn); });
    const mfiMa5 = sma(mfi.map(x => isNaN(x) ? 50 : x), 5);
    const esa = ema(hlc3, 10), de = ema(hlc3.map((x, k) => Math.abs(x - esa[k])), 10), ci = hlc3.map((x, k) => (x - esa[k]) / (0.015 * de[k]));
    const wt1 = ema(ci.map(x => isFinite(x) ? x : 0), 21), wt2 = sma(wt1, 4);
    const bbm = sma(c, 20), bsd = stdev(c, 20), bbu = bbm.map((m, k) => m + 2 * bsd[k]), bbl = bbm.map((m, k) => m - 2 * bsd[k]);
    const ancho = bbm.map((m, k) => (bbu[k] - bbl[k]) / m), anchoMa = sma(ancho.map(x => isNaN(x) ? 0 : x), 50);
    const obv = []; c.forEach((x, k) => obv.push(k === 0 ? 0 : obv[k - 1] + (x > c[k - 1] ? v[k] : x < c[k - 1] ? -v[k] : 0))); const obvE = ema(obv, 20);
    const trMa = sma(tr, 20);
    const srcSq = c.map((x, k) => x - ((hiN(h, 20, k) + loN(l, 20, k)) / 2 + bbm[k]) / 2);
    const dRaw = bars.map(b => (b.c - b.o) * (b.v || 0) / (b.h - b.l + 0.001)), dS = ema(dRaw, 5), dRawMa = sma(dRaw, 10);
    // Diario de anteayer (el Pine usa high[1]/low[1] con lookahead_off: en histórico devuelve el día D-2)
    const dayKey = k => isCrypto(sym) ? bars[k].t.slice(0, 10) : info[k].date;
    const days = []; const dayIdx = new Array(n); { let cur = null; for (let k = 0; k < n; k++) { const d = dayKey(k); if (!cur || cur.d !== d) { cur = { d, h: -Infinity, l: Infinity }; days.push(cur); } cur.h = Math.max(cur.h, h[k]); cur.l = Math.min(cur.l, l[k]); dayIdx[k] = days.length - 1; } }
    // H25 fuerza relativa contra SPY (acciones) o BTC (cripto), mismo marco
    const bMap = new Map(); (bench || []).forEach(b => bMap.set(b.t, b.c));
    const bc = []; { let last = NaN; for (let k = 0; k < n; k++) { const x = bMap.get(bars[k].t); if (x != null) last = x; bc.push(last); } }
    const roc5 = (a, k) => k >= 5 && a[k - 5] ? 100 * (a[k] - a[k - 5]) / a[k - 5] : NaN;
    const rs = c.map((_, k) => roc5(c, k) - roc5(bc, k));
    // RSI(50) del marco mayor (última vela cerrada del marco mayor)
    const hc = (htf || []).map(b => b.c), hr = rsiS(hc, 50), ht = (htf || []).map(b => Date.parse(b.t));
    const htfRsi = new Array(n).fill(NaN); { let j = -1; for (let k = 0; k < n; k++) { const fin = t[k] + tfMs; while (j + 1 < ht.length && ht[j + 1] + htfMs <= fin) j++; if (j >= 0) htfRsi[k] = hr[j]; } }
    const crypto = isCrypto(sym), forex = !crypto && (sym.includes('XAU') || sym.includes('USD'));
    const minScore = { TSLA: 60, NVDA: 60, PLTR: 48, XAUUSD: 70, BTCUSD: 60, SOLUSD: 52 }[sym] || 60;
    const N = (x, m) => m > 0 ? x / m * 20 : 0;
    const out = { side: new Int8Array(n), score: new Float32Array(n), nivel: new Int8Array(n), pez: new Array(n), cond: new Int8Array(n), adx, atr, elef: new Uint8Array(n), h22: new Int8Array(n), minScore };
    // order-block persistente
    let obBull = 0, obBear = 0, obBullV = false, obBearV = false;
    for (let i = 0; i < n; i++) {
        if (i >= 2) { if (c[i] > h[i - 1] && c[i - 1] < o[i - 1] && l[i - 1] < l[i - 2]) { obBull = l[i - 1]; obBullV = true; } if (c[i] < l[i - 1] && c[i - 1] > o[i - 1] && h[i - 1] > h[i - 2]) { obBear = h[i - 1]; obBearV = true; } }
        if (i < 160 || !isFinite(atr[i])) continue;
        const half = (hiN(h, 15, i) + loN(l, 15, i)) / 2, C = c[i] > half, V = c[i] < half;
        if (!C && !V) continue;
        const A = atr[i], vm = volMA[i] || 1;
        let b1 = 0; b1 += ((C && e8[i] > e13[i]) || (V && e8[i] < e13[i])) ? 10 : 0; b1 += ((C && e13[i] > e55[i]) || (V && e13[i] < e55[i])) ? 5 : 0; b1 += ((C && e55[i] > e144[i]) || (V && e55[i] < e144[i])) ? 5 : 0;
        // H2 FVG
        let b2 = 0; const fb = l[i] > h[i - 2], fs = h[i] < l[i - 2]; const gap = fb ? l[i] - h[i - 2] : fs ? l[i - 2] - h[i] : 0;
        if ((fb && C) || (fs && V)) { b2 += 3; /* barssince(fvg) = 0 en la vela actual */ const cu = Math.abs(c[i - 1] - o[i - 1]); b2 += cu > A * 1.5 ? 4 : cu > A ? 2 : 1; b2 += gap > A * 0.5 ? 6 : gap > A * 0.3 ? 4 : gap > A * 0.15 ? 2 : 0;
            const noMit = C ? c[i] < l[i - 1] : c[i] > h[i - 1]; if (noMit) b2 += 5; else if (C ? h[i] > l[i - 1] : l[i] < h[i - 1]) b2 += 2; }
        b2 = Math.min(b2, 20);
        // H3 RSI
        let b3 = 0; const r = rsi[i], rp = r - rsi[i - 3];
        if (C) { b3 += r >= 52 && r <= 62 ? 8 : r >= 45 && r < 52 ? 6 : r > 62 && r < 70 ? 4 : r >= 70 ? 1 : 0; if (r > rsi[i - 1] && rsi[i - 1] > rsi[i - 2]) b3 += 3; if (r > rsiMa7[i]) b3 += 2; if (r > rsiMa14[i]) b3 += 1; b3 += rp > 1.5 ? 2 : rp > 0.5 ? 1 : 0; if (l[i] < l[i - 5] && r > rsi[i - 5] && r < 50) b3 += 5; }
        else { b3 += r <= 48 && r >= 38 ? 8 : r <= 55 && r > 48 ? 6 : r < 38 && r > 30 ? 4 : r <= 30 ? 1 : 0; if (r < rsi[i - 1] && rsi[i - 1] < rsi[i - 2]) b3 += 3; if (r < rsiMa7[i]) b3 += 2; if (r < rsiMa14[i]) b3 += 1; b3 += rp < -1.5 ? 2 : rp < -0.5 ? 1 : 0; if (h[i] > h[i - 5] && r < rsi[i - 5] && r > 50) b3 += 5; }
        b3 = Math.min(b3, 20);
        // H4 volumen
        let b4 = 0; if (v[i] > vm) { const q = v[i] / vm; b4 += q > 3 ? 8 : q > 2.5 ? 7 : q > 2 ? 6 : q > 1.8 ? 5 : q > 1.5 ? 4 : q > 1.3 ? 3 : q > 1.1 ? 2 : 1; } else b4 -= v[i] < vm * 0.7 ? 2 : v[i] < vm * 0.9 ? 1 : 0;
        b4 += v[i] > v[i - 1] * 2 ? 4 : v[i] > v[i - 1] * 1.5 ? 3 : v[i] > v[i - 1] * 1.2 ? 2 : v[i] > v[i - 1] ? 1 : 0;
        const vela = C ? c[i] > o[i] : c[i] < o[i]; b4 += vela && v[i] > vm * 1.2 ? 5 : vela && v[i] > vm ? 3 : vela ? 1 : 0;
        if (rising(v, 3, i) && (C ? c[i] > c[i - 3] : c[i] < c[i - 3])) b4 += 3; b4 = Math.min(Math.max(b4, 0), 20);
        // H5 Fibonacci
        const sH = hiN(h, 20, i), sL = loN(l, 20, i), rg = sH - sL, f38 = sL + rg * 0.382, f50 = sL + rg * 0.5, f61 = sL + rg * 0.618;
        let b5 = 0; if (c[i] >= f38 && c[i] <= f61) b5 += 8; const dOro = Math.abs(c[i] - f50); b5 += dOro < A * 0.2 ? 6 : dOro < A * 0.4 ? 3 : 0;
        if ((C && c[i] > o[i] && c[i] > c[i - 1]) || (V && c[i] < o[i] && c[i] < c[i - 1])) { if ((C && l[i] <= f50 && c[i] > f50) || (V && h[i] >= f50 && c[i] < f50)) b5 += 6; else if ((C && c[i] < f61) || (V && c[i] > f38)) b5 += 3; }
        b5 = Math.min(b5, 20);
        // H6 vela elefante
        const cu6 = Math.abs(c[i] - o[i]), rg6 = h[i] - l[i], rcr = rg6 > 0 ? cu6 / rg6 : 0, rca = A > 0 ? cu6 / A : 0;
        let b6 = rca > 2.5 ? 10 : rca > 2 ? 8 : rca > 1.5 ? 6 : rca > 1.2 ? 4 : rca > 1 ? 2 : 0; b6 += rcr > 0.85 ? 5 : rcr > 0.7 ? 3 : rcr > 0.55 ? 1 : -2;
        b6 += v[i] > vm * 2 ? 3 : v[i] > vm * 1.5 ? 2 : v[i] > vm ? 1 : 0; if (vela && cu6 > A * 1.2) b6 += 2;
        if ((C ? (c[i] > h[i - 1] && o[i] < l[i - 1]) : (c[i] < l[i - 1] && o[i] > h[i - 1])) && rca > 1.5) b6 += 2; b6 = Math.min(Math.max(b6, 0), 20);
        // H7 VWAP
        let b7 = 0; const vv = vw[i];
        if ((C && c[i] > vv) || (V && c[i] < vv)) { b7 += 4; if (Math.abs(c[i] - vv) / A < 0.5) b7 += 2; }
        if ((C && l[i] <= vv + A * 0.15 && c[i] > vv && c[i] > o[i]) || (V && h[i] >= vv - A * 0.15 && c[i] < vv && c[i] < o[i])) { b7 += 6; if (v[i] > vm * 1.3) b7 += 2; }
        if ((C && vv - vw[i - 5] > 0) || (V && vv - vw[i - 5] < 0)) b7 += 2; if ((C && vv > vw[i - 10]) || (V && vv < vw[i - 10])) b7 += 2; if ((C && vv > e21[i]) || (V && vv < e21[i])) b7 += 2; b7 = Math.min(b7, 20);
        // H8 MFI
        const mv = mfi[i]; let b8 = 0;
        if (C) b8 += mv >= 55 && mv <= 75 ? 8 : mv >= 45 && mv < 55 ? 5 : mv > 75 && mv <= 85 ? 3 : mv > 85 ? 1 : 0; else b8 += mv <= 45 && mv >= 25 ? 8 : mv <= 55 && mv > 45 ? 5 : mv < 25 && mv >= 15 ? 3 : mv < 15 ? 1 : 0;
        const mp = mv - mfi[i - 3]; if ((C && mp > 1) || (V && mp < -1)) b8 += 3; if ((C && mv > mfiMa5[i]) || (V && mv < mfiMa5[i])) b8 += 2;
        if (C && l[i] < l[i - 5] && mv > mfi[i - 5] && mv < 50) b8 += 5; else if (V && h[i] > h[i - 5] && mv < mfi[i - 5] && mv > 50) b8 += 5;
        if (v[i] > vm && ((C && mv > 50) || (V && mv < 50))) b8 += 2; b8 = Math.min(b8, 20);
        // H9 WaveTrend
        let b9 = 0; const w = wt1[i];
        if ((C && w > wt2[i]) || (V && w < wt2[i])) { b9 += 4; if ((C && wt1[i - 1] <= wt2[i - 1]) || (V && wt1[i - 1] >= wt2[i - 1])) b9 += 4; }
        if (C) b9 += w < -40 && w > -80 ? 6 : w >= -40 && w < -20 ? 4 : w <= -80 ? 2 : 0; else b9 += w > 40 && w < 80 ? 6 : w <= 40 && w > 20 ? 4 : w >= 80 ? 2 : 0;
        if ((C && w > wt1[i - 2] && wt1[i - 2] > wt1[i - 4]) || (V && w < wt1[i - 2] && wt1[i - 2] < wt1[i - 4])) b9 += 2; if ((C && w > 0) || (V && w < 0)) b9 += 2;
        if (C && l[i] < l[i - 5] && w > wt1[i - 5]) b9 += 2; else if (V && h[i] > h[i - 5] && w < wt1[i - 5]) b9 += 2; b9 = Math.min(b9, 20);
        // H10 Bollinger
        let b10 = ancho[i] > anchoMa[i] * 1.3 ? 6 : ancho[i] > anchoMa[i] * 1.1 ? 4 : ancho[i] > anchoMa[i] ? 2 : 1; const pb = (c[i] - bbl[i]) / (bbu[i] - bbl[i] + 0.0001);
        if (C) b10 += pb < 0.15 ? 8 : pb < 0.3 ? 6 : pb < 0.5 ? 4 : pb < 0.7 ? 2 : 0; else b10 += pb > 0.85 ? 8 : pb > 0.7 ? 6 : pb > 0.5 ? 4 : pb > 0.3 ? 2 : 0;
        if ((C && bbm[i] > bbm[i - 3] && c[i] > bbm[i]) || (V && bbm[i] < bbm[i - 3] && c[i] < bbm[i])) b10 += 4; else if ((C && c[i] > bbm[i]) || (V && c[i] < bbm[i])) b10 += 2;
        if ((C && l[i] <= bbl[i] * 1.01 && c[i] > bbl[i] && c[i] > o[i]) || (V && h[i] >= bbu[i] * 0.99 && c[i] < bbu[i] && c[i] < o[i])) b10 += 2; b10 = Math.min(b10, 20);
        // H11 order block
        let bob = 0;
        if (C && obBullV) { const d = Math.abs(c[i] - obBull); bob += d < A ? 5 : d < A * 2 ? 3 : d < A * 3 ? 1 : 0; bob += c[i] > obBull ? 6 : c[i] > obBull - A * 0.5 ? 3 : 0; }
        if (V && obBearV) { const d = Math.abs(c[i] - obBear); bob += d < A ? 5 : d < A * 2 ? 3 : d < A * 3 ? 1 : 0; bob += c[i] < obBear ? 6 : c[i] < obBear + A * 0.5 ? 3 : 0; }
        if (obBullV || obBearV) bob += v[i - 1] > vm * 2 ? 4 : v[i - 1] > vm * 1.5 ? 2 : 1; bob = Math.min(bob, 15);
        const ad = adx[i], b12 = ad >= 20 && ad < 25 ? 5 : ad >= 25 && ad <= 40 ? 15 : ad > 40 ? 10 : 0;
        const obvUp = rising(obv, 3, i), obvOver = obv[i] > obvE[i]; const b13 = Math.max(obvUp && obvOver ? 15 : obvOver ? 5 : (!obvOver && !obvUp ? -10 : 0), 0);
        const sqzOn = bbl[i] > bbm[i] - trMa[i] * 1.5 && bbu[i] < bbm[i] + trMa[i] * 1.5, sqzOff = bbl[i] < bbm[i] - trMa[i] * 1.5 && bbu[i] > bbm[i] + trMa[i] * 1.5;
        const val = linreg(srcSq, 20, i), valP = linreg(srcSq, 20, i - 1) || 0;
        const b14 = Math.max(sqzOn ? 5 : (sqzOff && val > valP && val > 0) ? 20 : (sqzOff && val < valP && val < 0) ? 20 : ((val < valP && val > 0) || (val > valP && val < 0)) ? -5 : 0, 0);
        // H15 BOS
        let b15 = 0; const sh = hiN(h, 20, i - 1), sl = loN(l, 20, i - 1);
        if ((C && c[i] > sh) || (V && c[i] < sl)) { const f = C ? (c[i] - sh) / A : (sl - c[i]) / A; b15 += f > 1 ? 8 : f > 0.5 ? 5 : 3; b15 += v[i] > vm * 1.5 ? 6 : v[i] > vm ? 3 : 0; if (C ? c[i - 1] > sh : c[i - 1] < sl) b15 += 4; } b15 = Math.min(b15, 20);
        // H16 CHoCH
        let b16 = 0;
        if (C) { const hp = hiN(h, 10, i - 1); if (l[i] > hp) { b16 += (l[i] - hp) / A > 0.5 ? 10 : 6; if (l[i] > l[i - 1] && c[i] > o[i]) b16 += 4; } }
        else { const lp = loN(l, 10, i - 1); if (h[i] < lp) { b16 += (lp - h[i]) / A > 0.5 ? 10 : 6; if (h[i] < h[i - 1] && c[i] < o[i]) b16 += 4; } } b16 = Math.min(b16, 20);
        // H17 EQH/EQL
        let b17 = 0; const eqh = hiN(h, 5, i - 1), eql = loN(l, 5, i - 1), tol = A * 0.05;
        if ((C && Math.abs(l[i] - eql) <= tol) || (V && Math.abs(h[i] - eqh) <= tol)) { let vp = 0; for (let k = 1; k <= 5; k++) vp += C ? (Math.abs(l[i - k] - eql) <= tol ? 1 : 0) : (Math.abs(h[i - k] - eqh) <= tol ? 1 : 0);
            b17 += vp * 3; b17 += v[i] > vm * 1.3 ? 5 : v[i] > vm ? 2 : 0; if (C ? (c[i] > l[i] && l[i] <= eql + tol) : (c[i] < h[i] && h[i] >= eqh - tol)) b17 += 4; } b17 = Math.min(b17, 20);
        // H18 diario (D-2, como el Pine)
        let b18 = 0; const dd = days[dayIdx[i] - 2];
        if (dd) { if (C) { const x = A > 0 ? Math.abs(c[i] - dd.l) / A : 0; b18 += x < 0.3 ? 12 : x < 0.6 ? 8 : x < 1 ? 4 : 0; if (l[i] <= dd.l && c[i] > dd.l) b18 += 6; } else { const x = A > 0 ? Math.abs(c[i] - dd.h) / A : 0; b18 += x < 0.3 ? 12 : x < 0.6 ? 8 : x < 1 ? 4 : 0; if (h[i] >= dd.h && c[i] < dd.h) b18 += 6; } }
        b18 = Math.min(b18, 20);
        const rv = v[i] / vm; let h19 = rv > 3 ? 20 : rv > 2.5 ? 18 : rv > 2 ? 15 : rv > 1.5 ? 12 : rv > 1.2 ? 8 : rv > 0.9 ? 5 : rv > 0.7 ? 3 : rv > 0.5 ? 1 : 0;
        if (v[i] > v[i - 1] * 1.5) h19 = Math.min(h19 + 4, 20); else if (v[i] > v[i - 1] * 1.2) h19 = Math.min(h19 + 2, 20);
        const rr = A > 0 ? (h[i] - l[i]) / A : 0; let h20 = rr > 2 ? 20 : rr > 1.5 ? 16 : rr > 1.2 ? 12 : rr > 0.9 ? 8 : rr > 0.6 ? 4 : rr > 0.4 ? 2 : 0; if (rr < 0.3) h20 = Math.max(h20 - 5, 0);
        // H21 sweep
        let h21 = 2; const cu21 = Math.abs(c[i] - o[i]), ssup = h[i] - Math.max(c[i], o[i]), sinf = Math.min(c[i], o[i]) - l[i];
        const swH = h[i] > hiN(h, 20, i - 1) && ssup > cu21 * 1.5 && V, swL = l[i] < loN(l, 20, i - 1) && sinf > cu21 * 1.5 && C;
        if (swH || swL) { const ds = A > 0 ? (swH ? (h[i] - hiN(h, 20, i - 1)) / A : (loN(l, 20, i - 1) - l[i]) / A) : 0; h21 = ds > 1 ? 20 : ds > 0.6 ? 16 : ds > 0.3 ? 12 : 8; if (v[i] > vm * 1.5) h21 = Math.min(h21 + 4, 20); else if (v[i] > vm * 1.2) h21 = Math.min(h21 + 2, 20); h21 = Math.min(h21 + 3, 20); }
        // H22 horario
        const hr = crypto ? new Date(t[i]).getUTCHours() : forex ? +ldFmt.format(new Date(t[i])) % 24 : info[i].hour;
        const h22 = crypto ? (((hr >= 12 && hr <= 16) || hr <= 2) ? 20 : ((hr >= 8 && hr <= 11) || (hr >= 17 && hr <= 19)) ? 14 : 8)
            : forex ? (((hr >= 8 && hr <= 11) || (hr >= 13 && hr <= 16)) ? 20 : ((hr >= 6 && hr <= 7) || hr === 12) ? 14 : 6)
            : (((hr >= 9 && hr <= 10) || (hr >= 14 && hr <= 15)) ? 20 : (hr >= 10 && hr <= 13) ? 14 : (hr >= 6 && hr <= 8) ? 10 : 4);
        // H23 presión
        let h23; const acu = c[i] > o[i] && v[i] > vm * 1.2 && c[i] > c[i - 1], dis = c[i] < o[i] && v[i] > vm * 1.2 && c[i] < c[i - 1];
        if (acu || dis) { const bp = v[i] * (c[i] - l[i]) / (h[i] - l[i] + 0.001), sp = v[i] * (h[i] - c[i]) / (h[i] - l[i] + 0.001), pr = bp / (sp + 0.001); h23 = pr > 1.5 ? 18 : pr > 1.2 ? 14 : pr > 1 ? 10 : 6; if (rising(c, 3, i) && acu) h23 = Math.min(h23 + 4, 20); if (falling(c, 3, i) && dis) h23 = Math.min(h23 + 4, 20); }
        else h23 = (A > 0 && (h[i] - l[i]) / A < 0.5 && v[i] < vm * 0.8) ? 5 : 2;
        // H24 eficiencia
        let h24 = 0; const rgt = h[i] - l[i];
        if (rgt > 0) { const ef = cu6 / rgt; h24 = ef > 0.7 ? 18 : ef > 0.5 ? 12 : ef > 0.3 ? 7 : 3; if (ef > 0.7 && vela) h24 = Math.min(h24 + 2, 20); if (ssup > cu6 * 1.5 && C) h24 = Math.max(h24 - 6, 0); if (sinf > cu6 * 1.5 && V) h24 = Math.max(h24 - 6, 0); }
        // H25 fuerza relativa
        let h25 = 0; const r25 = rs[i];
        if (isFinite(r25)) { h25 = r25 > 3 ? 20 : r25 > 2 ? 16 : r25 > 1 ? 12 : r25 > 0.3 ? 8 : r25 > -0.3 ? 5 : r25 > -1 ? 2 : 0; if (rising(rs, 3, i)) h25 = Math.min(h25 + 3, 20); if ((C && r25 < 0) || (V && r25 > 0)) h25 = Math.max(h25 - 8, 0); }
        // H26 delta
        let h26 = 2; const nmax = c[i] > hiN(c, 10, i - 1), nmin = c[i] < loN(c, 10, i - 1);
        const divA = nmin && dS[i] > dS[i - 1] && C, divB = nmax && dS[i] < dS[i - 1] && V;
        if (divA || divB) { h26 = 0; const dc = Math.abs(dS[i] - dS[i - 5]), dp = Math.abs(dRawMa[i]); if (dp > 0) { const it = dc / dp; h26 = it > 2 ? 20 : it > 1.5 ? 16 : it > 1 ? 12 : it > 0.5 ? 8 : 4; } const mecha = C ? o[i] - l[i] : h[i] - o[i]; if (mecha > cu6 * 1.5) h26 = Math.min(h26 + 5, 20); }
        if ((C && dS[i] < dS[i - 3] * 0.5) || (V && dS[i] > dS[i - 3] * 0.5)) h26 = Math.max(h26 - 4, 0);
        const g1 = (N(b1, 20) + N(b10, 20) + N(b12, 15) + N(h22, 20) + N(h25, 20)) / 100 * 100;
        const g2 = (N(b3, 20) + N(b9, 20) + N(b10, 20) + N(b14, 20)) / 80 * 100;
        const g3 = (N(b4, 20) + N(b8, 20) + (b13 > 0 ? N(b13, 15) : 0) + N(h19, 20)) / 80 * 100;
        const g4 = (N(b5, 20) + N(b6, 20) + N(b7, 20) + N(h20, 20) + N(h24, 20)) / 100 * 100;
        const g5 = (N(b2, 20) + N(bob, 15) + N(b15, 20) + N(b16, 20) + N(b17, 20) + N(b18, 20) + N(h21, 20)) / 140 * 100;
        const g6 = (N(h23, 20) + N(h26, 20)) / 40 * 100;
        const gs = [g1, g2, g3, g4, g5, g6].sort((a, b) => b - a);
        const score = Math.min(Math.max((gs[0] + gs[1] + gs[2]) / 3, 0), 100), nivel = [g1, g2, g3, g4, g5, g6].filter(g => g >= 45).length;
        const hrsi = htfRsi[i]; const trampa = (C && hrsi > 70) || (V && hrsi < 30); const trampaOk = !trampa || score > 70;
        const elef = b6 >= 12;
        out.side[i] = C ? 1 : -1; out.score[i] = score; out.nivel[i] = nivel; out.pez[i] = pezDe(nivel, score); out.elef[i] = elef ? 1 : 0; out.h22[i] = h22;
        if (trampaOk && (score >= minScore || elef) && ad > 20) out.cond[i] = C ? 1 : -1;
    }
    return out;
}

// ------------------------------------------------------------ señales de P9 / P9T / P6 / P6M (código del motor, espejo para ventas)
function espejo(bars) { const K = 2 * Math.max(...bars.map(b => b.h)); return { K, s: bars.map(b => ({ ...b, o: K - b.o, h: K - b.l, l: K - b.h, c: K - b.c })) }; }
function senalesMotor(sym, bars, est) {
    const n = bars.length, sig = new Int8Array(n), lvl = new Array(n), meta = { score: new Float32Array(n), nivel: new Int8Array(n) };
    for (const lado of [1, -1]) {
        const { K, s } = lado > 0 ? { K: 0, s: bars } : espejo(bars);
        const en = ti.enrichBarsWithIndicators(s);
        for (let i = 200; i < n; i++) {
            if (est === 'p6' || est === 'p6m') {
                const cur = en[i]; const atr = Math.max(1e-9, cur.atr || 0); const ema200 = cur.ema200 || cur.ema50;
                if (!(cur.c >= ema200 && cur.rsi2 < 5 && cur.bollinger && cur.c < cur.bollinger.lower)) continue;
                const tpm = Math.max(cur.ema20 || cur.ema21, cur.vwap); const tp = tpm > cur.c ? tpm : cur.c + atr * 1.5;
                if (est === 'p6m' && (tp - cur.c) / atr > 3) continue;
                if (sig[i]) continue;
                sig[i] = lado; const m = x => K ? K - x : x;
                lvl[i] = { sl: m(cur.c - atr), tp: m(tp), be: m(cur.c + atr * 0.7), atr };
            } else {
                const lo = Math.max(0, i - 300), win = en.slice(lo, i + 1), j = i - lo;
                let p; try { p = hermanas(sym, win, j); } catch (e) { continue; }
                if (!p || p.action !== 'BUY') continue;
                if (est === 'p9t') { const tx = trendX4(win, j); if (!(tx && tx.up)) continue; }
                if (sig[i]) continue;
                sig[i] = lado; meta.score[i] = p.score; meta.nivel[i] = p.nivel || 0;
                const atr = Math.max(1e-9, en[i].atr || 0); lvl[i] = { atr };
            }
        }
    }
    return { sig, lvl, meta };
}

// ------------------------------------------------------------ simulador
// cfg: { est, salida: PEZ|STD|T2|PE|A12|TR|NAT, pyr, coste:bool, ses:bool, filtros:Set, rev:bool }
const SALIDAS = { STD: [1.5, 3], T2: [1.5, 2], A12: [1, 2], PE: [1, null], TR: [1.5, null] };
function simular(sym, tf, bars, S, cfg) {
    const n = bars.length, tr = [], ms = TF[tf].ms, cbp = cfg.coste ? costBp(sym) : 0, stock = !isCrypto(sym);
    const info = S.info, atr = S.atr;
    let pos = null; let perdidasSeg = 0, pausaHasta = 0;
    const desde = Date.parse(DESDE);
    const cierra = (j, px, motivo) => {
        for (const e of pos.ents) { const g = (px - e.px) * pos.dir; const cost = (e.px + px) * cbp / 10000; const pnl = g - cost; tr.push({ t: e.t, pct: pnl / e.px * 100, R: pos.riesgo ? pnl / pos.riesgo : null, m: motivo }); if (pnl < 0) perdidasSeg++; else perdidasSeg = 0; }
        if (cfg.f.has('pausa2') && perdidasSeg >= 2) { pausaHasta = j + 6; perdidasSeg = 0; }
        pos = null;
    };
    for (let i = 1; i < n; i++) {
        const b = bars[i], fin = S.t[i] + ms, nyFin = info[i].mins + ms / 60000;
        // 1) gestionar la posición abierta con la vela i (entradas siempre al cierre de una vela anterior)
        if (pos) {
            const d = pos.dir, fav = d > 0 ? b.h : b.l, adv = d > 0 ? b.l : b.h;
            const pasa = (x, nivel) => d > 0 ? x <= nivel : x >= nivel, llega = (x, nivel) => d > 0 ? x >= nivel : x <= nivel;
            pos.velas++;
            if (cfg.salida === 'PEZ') {
                const avg = pos.ents.reduce((a, e) => a + e.px, 0) / pos.ents.length; const [slp, tpp] = PEZ[pos.pez] || PEZ.GLOBO;
                const sl = avg * (1 - d * slp), tp = avg * (1 + d * tpp), act = avg * (1 + d * 0.021), off = avg * 0.021 * 0.01;
                let stop = sl; if (pos.trail != null) stop = d > 0 ? Math.max(stop, pos.trail) : Math.min(stop, pos.trail);
                if (pasa(adv, stop)) { cierra(i, d > 0 ? Math.min(stop, b.o) : Math.max(stop, b.o), pos.trail != null && (d > 0 ? pos.trail > sl : pos.trail < sl) ? 'trailing' : 'stop'); }
                else if (llega(fav, tp)) cierra(i, d > 0 ? Math.max(tp, b.o) : Math.min(tp, b.o), 'objetivo');
                else { if (llega(fav, act)) { const ext = fav - d * off; pos.trail = pos.trail == null ? ext : (d > 0 ? Math.max(pos.trail, ext) : Math.min(pos.trail, ext)); } }
            } else {
                if (pos.be != null && !pos.armada && llega(fav, pos.be)) { pos.armada = true; pos.sl = d > 0 ? Math.max(pos.sl, pos.entrada) : Math.min(pos.sl, pos.entrada); }
                if (pasa(adv, pos.sl)) cierra(i, d > 0 ? Math.min(pos.sl, b.o) : Math.max(pos.sl, b.o), pos.armada ? 'protegida' : 'stop');
                else if (pos.tp != null && llega(fav, pos.tp)) cierra(i, d > 0 ? Math.max(pos.tp, b.o) : Math.min(pos.tp, b.o), 'objetivo');
                else if (cfg.salida === 'NAT' && pos.tiempo && pos.velas >= pos.tiempo) cierra(i, b.c, 'tiempo');
                else if (cfg.salida === 'PE') {
                    const gan = (fav - pos.entrada) * d; pos.mejor = d > 0 ? Math.max(pos.mejor, fav) : Math.min(pos.mejor, fav);
                    if (!pos.armada && pos.velas >= 3 && gan < 0.5 * pos.riesgo && (b.c - pos.entrada) * d < 0.5 * pos.riesgo) cierra(i, b.c, 'no picó');
                    else if (gan >= pos.riesgo) { pos.armada = true; const lock = pos.entrada + d * 0.2 * pos.riesgo, trail = pos.mejor - d * 1.5 * pos.atr; pos.sl = d > 0 ? Math.max(pos.sl, lock, trail) : Math.min(pos.sl, lock, trail); }
                } else if (cfg.salida === 'TR') {
                    pos.mejor = d > 0 ? Math.max(pos.mejor, fav) : Math.min(pos.mejor, fav);
                    if ((pos.mejor - pos.entrada) * d >= pos.riesgo) { const trail = pos.mejor - d * 1.5 * pos.atr; pos.sl = d > 0 ? Math.max(pos.sl, trail) : Math.min(pos.sl, trail); }
                }
            }
            if (pos && cfg.ses && stock && nyFin >= 955) cierra(i, b.c, 'cierre NY');
            if (pos && cfg.salida !== 'PEZ' && fin - pos.t0 > (tf === '1H' ? 10 : tf === '15m' ? 4 : 2) * 864e5) cierra(i, b.c, 'tiempo máx');
        }
        // 2) señal en la vela i -> entrada al cierre de i
        if (S.t[i] < desde) continue;
        let dir = S.sig[i]; if (!dir) continue;
        const f = cfg.f;
        if (f.has('soloC') && dir < 0) continue; if (f.has('soloV') && dir > 0) continue;
        if (cfg.ses && stock && !(info[i].mins >= 570 && nyFin <= 930)) continue;
        if (f.has('skip15') && stock && info[i].mins < 585) continue;
        if (f.has('nivel4') && S.nivel && S.nivel[i] < 4) continue;
        if (f.has('score10') && S.score && S.score[i] < (S.minScore || 60) + 10) continue;
        if (f.has('adx25') && S.adx && !(S.adx[i] > 25)) continue;
        if (f.has('hora') && S.h22 && S.h22[i] < 20) continue;
        if (f.has('ema200') && !(dir > 0 ? bars[i].c > S.ema200[i] : bars[i].c < S.ema200[i])) continue;
        if (f.has('tx4') && !(S.tx4[i] === dir)) continue;
        if (f.has('confirm') && !(S.sig[i - 1] === dir)) continue;
        if (f.has('pausa2') && i < pausaHasta) continue;
        const px = bars[i].c, a = S.atr[i] || (S.lvl && S.lvl[i] && S.lvl[i].atr) || px * 0.005;
        if (pos) {
            if (pos.dir === dir) { if (cfg.salida === 'PEZ' && pos.ents.length < cfg.pyr) { pos.ents.push({ t: S.t[i], px }); pos.pez = S.pez ? S.pez[i] : pos.pez; } continue; }
            if (cfg.rev) cierra(i, px, 'reversa'); else continue;
        }
        pos = { dir, t0: S.t[i], velas: 0, ents: [{ t: S.t[i], px }], entrada: px, mejor: px, atr: a, armada: false, pez: S.pez ? S.pez[i] : 'GLOBO' };
        if (cfg.salida === 'PEZ') { pos.riesgo = px * (PEZ[pos.pez] || PEZ.GLOBO)[0]; }
        else if (cfg.salida === 'NAT' && S.lvl && S.lvl[i] && S.lvl[i].sl != null) { const L = S.lvl[i]; pos.sl = L.sl; pos.tp = L.tp; pos.be = L.be; pos.riesgo = Math.abs(px - L.sl); pos.tiempo = cfg.est === 'p6' ? 12 : 0; }
        else { const [s1, t1] = SALIDAS[cfg.salida === 'NAT' ? 'STD' : cfg.salida]; pos.sl = px - dir * s1 * a; pos.tp = t1 ? px + dir * t1 * a : null; pos.riesgo = s1 * a; }
    }
    // Lo que sigue abierto al final se cierra al último precio (si no, las pérdidas abiertas no cuentan y el resultado se infla)
    if (pos) cierra(n - 1, bars[n - 1].c, 'abierta al final');
    return tr;
}
function medir(tr) {
    const out = {};
    for (const [k, sel] of [['A', x => x.t < CORTE], ['B', x => x.t >= CORTE]]) {
        const a = tr.filter(sel); let gw = 0, gl = 0, w = 0, sum = 0, sR = 0, nR = 0, eq = 0, pk = 0, dd = 0;
        for (const x of a) { sum += x.pct; if (x.pct > 0) { gw += x.pct; w++; } else gl -= x.pct; if (x.R != null && isFinite(x.R)) { sR += x.R; nR++; } eq += x.pct; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
        out[k] = { n: a.length, w, abiertas: a.filter(x => x.m === 'abierta al final').length, pct: +sum.toFixed(2), pf: gl > 0 ? +(gw / gl).toFixed(2) : (gw > 0 ? 99 : 0), R: +sR.toFixed(2), dd: +dd.toFixed(2) };
    }
    return out;
}

// ------------------------------------------------------------ configuraciones
const FILTROS = ['', 'score10', 'nivel4', 'skip15', 'ema200', 'adx25', 'hora', 'confirm', 'soloC', 'soloV', 'pausa2', 'tx4'];
function configsBase(est) {
    const out = [];
    if (est === 'v55') {
        out.push({ id: 'v55|ORIGINAL', est, salida: 'PEZ', pyr: 5, coste: false, ses: false, rev: true, f: new Set() });
        out.push({ id: 'v55|ORIGINAL+coste', est, salida: 'PEZ', pyr: 5, coste: true, ses: false, rev: true, f: new Set() });
        out.push({ id: 'v55|JUSTO', est, salida: 'PEZ', pyr: 1, coste: true, ses: true, rev: false, f: new Set() });
    }
    const sal = est === 'v55' ? ['PEZ', 'STD', 'T2', 'A12', 'PE', 'TR'] : ['NAT', 'STD', 'T2', 'A12', 'PE', 'TR'];
    for (const s of sal) for (const fl of FILTROS) {
        if ((fl === 'nivel4' || fl === 'score10') && (est === 'p6' || est === 'p6m')) continue;
        out.push({ id: `${est}|${s}|${fl || '-'}`, est, salida: s, pyr: 1, coste: true, ses: true, rev: false, f: new Set(fl ? [fl] : []) });
    }
    return out;
}
// Combinaciones extra por parámetro: LAB_COMBOS="v55|STD|ema200+nivel4;p6|NAT|skip15+tx4"
function configsCombo(txt) {
    return (txt || '').split(';').map(x => x.trim()).filter(Boolean).map(x => {
        const [est, salida, fl] = x.split('|'); const fs2 = (fl || '').split('+').filter(y => FILTROS.includes(y) || y === 'noses');
        if (!ESTRATS.includes(est) || !['PEZ', 'NAT', ...Object.keys(SALIDAS)].includes(salida)) return null;
        return { id: x, est, salida, pyr: 1, coste: true, ses: !fs2.includes('noses'), rev: false, f: new Set(fs2.filter(y => y !== 'noses')) };
    }).filter(Boolean);
}

// ------------------------------------------------------------ main
(async () => {
    let previo = null; if (process.env.LAB_MERGE === '1') { try { previo = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { } }
    const res = { desde: DESDE, corte: new Date(CORTE).toISOString(), creado: new Date().toISOString(), activos: SYMS, marcos: MARCOS, estrategias: ESTRATS, fuente: 'Alpaca (IEX acciones, cripto Alpaca)', r: {}, errores: [] };
    if (previo && previo.r) { res.r = previo.r; res.errores = previo.errores || []; res.partes = (previo.partes || []).concat([{ activos: SYMS, marcos: MARCOS, estrategias: ESTRATS, en: res.creado }]); }
    const guardar = () => { try { fs.writeFileSync(OUT + '.tmp', JSON.stringify(res)); fs.renameSync(OUT + '.tmp', OUT); } catch (e) { } };
    const combos = configsCombo(process.env.LAB_COMBOS);
    const soloCombos = process.env.LAB_SOLO_COMBOS === '1';
    for (const tf of MARCOS) {
        const htfTf = tf === '5m' ? '15m' : '1H';
        for (const sym of SYMS) {
            try {
                const bars = await velas(sym, tf); if (bars.length < 300) { res.errores.push(`${sym} ${tf}: pocas velas (${bars.length})`); continue; }
                const bench = await velas(isCrypto(sym) ? 'BTCUSD' : 'SPY', tf).catch(() => []);
                const htf = await velas(sym, htfTf).catch(() => []);
                const t = bars.map(b => Date.parse(b.t)), info = t.map(x => nyInfo(x));
                const c = bars.map(b => b.c), ema200 = ema(c, 200);
                // tendencia x4 (misma regla que trendX4 del motor, calculada en una sola pasada: bloques de 4 velas, EMA20 de cierres de bloques cerrados, sube vs hace 3)
                const tx = new Int8Array(bars.length); { const blk = TF[tf].ms * 4; const ks = [], cs = []; let e = NaN; const em = []; const a = 2 / 21;
                    for (let i = 0; i < bars.length; i++) { const key = Math.floor(t[i] / blk);
                        if (ks.length && ks[ks.length - 1] === key) cs[cs.length - 1] = c[i]; else { if (cs.length) { const x = cs[cs.length - 1]; e = isNaN(e) ? x : x * a + e * (1 - a); em.push(e); } ks.push(key); cs.push(c[i]); }
                        const n = em.length; tx[i] = n >= 24 ? (em[n - 1] > em[n - 4] ? 1 : -1) : 0; } }
                for (const est of ESTRATS) {
                    let S;
                    if (est === 'v55') { const V = v55Series(sym, bars, bench, htf, TF[htfTf].ms, TF[tf].ms); S = { sig: V.cond, score: V.score, nivel: V.nivel, pez: V.pez, adx: V.adx, atr: V.atr, h22: V.h22, minScore: V.minScore }; }
                    else { if (tf === '5m' && (est === 'p9' || est === 'p9t')) continue; const M = senalesMotor(sym, bars, est); const tr = bars.map((b, k) => k === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[k - 1]), Math.abs(b.l - c[k - 1]))); S = { sig: M.sig, lvl: M.lvl, score: est.startsWith('p9') ? M.meta.score : null, nivel: est.startsWith('p9') ? M.meta.nivel : null, atr: rma(tr, 14), minScore: 60 }; }
                    S.t = t; S.info = info; S.ema200 = ema200; S.tx4 = tx;
                    if (!S.adx) { const tr = bars.map((b, k) => k === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - c[k - 1]), Math.abs(b.l - c[k - 1]))); const pdm = [0], mdm = [0]; for (let k = 1; k < bars.length; k++) { const up = bars[k].h - bars[k - 1].h, dn = bars[k - 1].l - bars[k].l; pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0); } const trR = rma(tr, 14), pR = rma(pdm, 14), mR = rma(mdm, 14); S.adx = rma(trR.map((x, k) => { const p = 100 * pR[k] / x, m = 100 * mR[k] / x; return (p + m) ? 100 * Math.abs(p - m) / (p + m) : 0; }), 14); }
                    const cfgs = (soloCombos ? [] : configsBase(est)).concat(combos.filter(x => x.est === est));
                    for (const cfg of cfgs) {
                        const m = medir(simular(sym, tf, bars, S, cfg));
                        ((res.r[cfg.id] = res.r[cfg.id] || {})[tf] = res.r[cfg.id][tf] || {})[sym] = m;
                    }
                    log(sym, tf, est, 'señales', S.sig.reduce((a, x) => a + (x ? 1 : 0), 0), 'configs', cfgs.length);
                }
            } catch (e) { res.errores.push(`${sym} ${tf}: ${e.message}`); log('ERROR', sym, tf, e.message); }
            guardar(); if (global.gc) global.gc();
        }
    }
    res.terminado = new Date().toISOString(); guardar(); log('fin');
})();
