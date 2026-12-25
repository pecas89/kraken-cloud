/**
 * KRAKEN QUANT ENGINE // 24/7 AUTONOMOUS CLOUD DAEMON RUNNER
 * Castillo Imperial Holding S.A.
 * 
 * Corre 24/7 en servidor cloud autónomo (PC apagado).
 * Funcionalidades:
 * - Supervisa el motor Anastasia con las 8 Pistas en 5m, 15m, 1H.
 * - Watchdog interno: Captura errores y alerta a Pedro por Telegram.
 * - Auto-Sync a Firebase Hosting cada 5 minutos.
 * - Health Check HTTP Server en puerto $PORT (Render / Cloud Web Service).
 */

require('./bloqueo_pepperstone'); // [CLAUDE v3.22] 15-dic (Pedro): ninguna orden a Pepperstone desde este proceso
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const { exec } = require('child_process');
const PORT = process.env.PORT || 10000;

if (process.env.RENDER && process.env.ALLOW_RENDER_TRADING !== 'true') {
    console.warn('🛑 [CANDADO DE SEGURIDAD] Contenedor Render detectado: el motor vive únicamente en Google Compute Engine (34.24.255.179). Trading, Firestore y Keep-Alive desactivados en Render.');
    const { manejarLab } = require('./lab_server');   // [CLAUDE v3.31] Render = solo laboratorio (velas de Alpaca, sin órdenes)
    const standby = http.createServer((req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Referrer-Policy', 'no-referrer');
        let parsedUrl;
        try { parsedUrl = new URL(req.url, 'http://localhost'); } catch (e) { parsedUrl = new URL('http://localhost/'); }
        if (req.method === 'GET' && parsedUrl.pathname === '/lab') return manejarLab(req, res, parsedUrl);
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({
            ok: true,
            status: 'DISABLED_MOVED_TO_GCE',
            message: 'Contenedor Render en reposo por seguridad para evitar órdenes duplicadas. Motor activo en Google Cloud.',
            panel: 'https://kraken-trading-cloud.web.app/anastasia'
        }));
    });
    standby.listen(PORT, '0.0.0.0', () => console.log(`🛑 [Render Standby] Escuchando en 0.0.0.0:${PORT} sin operar.`));
    module.exports = { startServerDaemon: async () => {} };
    return;
}

require('dotenv').config({ path: path.join(__dirname, '.env') });

const anastasiaEngine = require('./anastasia_autonomous_engine');
const firestoreStore = require('./firestore_store');

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

async function sendTelegramAlert(text) {
    if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) return;
    const https = require('https');
    const payload = JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: text,
        parse_mode: 'HTML'
    });

    return new Promise((resolve) => {
        const req = https.request({
            hostname: 'api.telegram.org',
            path: `/bot${TELEGRAM_TOKEN}/sendMessage`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
            }
        }, (res) => {
            res.on('data', () => {});
            res.on('end', () => resolve(true));
        });
        req.on('error', () => resolve(false));
        req.write(payload);
        req.end();
    });
}

function esTokenValido(req, parsedUrl) {
    // Sesión de Google (anastasia/entrada.js): solo por cabecera, nunca en la URL.
    const sesion = req.headers['x-kraken-token'];
    if (sesion && String(sesion).startsWith('g1.')) return require('../anastasia/entrada').sesionValida(sesion);
    const expected = String(process.env.KRAKEN_CEREBRO_TOKEN || '');
    if (!expected) return false;
    const given = String(req.headers['x-kraken-token'] || (parsedUrl && parsedUrl.searchParams.get('token')) || '');
    if (!given) return false;
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(given, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function ipCliente(req) {
    return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
}

function limitarTasa(bucket, key, maxHits, winMs) {
    const store = global[bucket] = global[bucket] || {};
    const now = Date.now();
    const hits = (store[key] || []).filter(t => now - t < winMs);
    if (hits.length >= maxHits) return false;
    hits.push(now);
    store[key] = hits;
    return true;
}

function estaBloqueadoAuth(ip) {
    const store = global.__authFailHits = global.__authFailHits || {};
    const now = Date.now(), win = 15 * 60 * 1000;
    const hits = (store[ip] || []).filter(t => now - t < win);
    store[ip] = hits;
    return hits.length >= 20;
}

function registrarFalloAuth(ip) {
    const store = global.__authFailHits = global.__authFailHits || {};
    const now = Date.now(), win = 15 * 60 * 1000;
    const hits = (store[ip] || []).filter(t => now - t < win);
    hits.push(now);
    store[ip] = hits;
}

// ------------------------------------------------------------------------------
// HTTP HEALTH CHECK & API SERVER (PARA SERVIDOR PRINCIPAL EN GOOGLE CLOUD)
// ------------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, 'http://localhost');
    const url = parsedUrl.pathname;

    // Cabeceras HTTP de seguridad
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');

    // [FIX CLAUDE 18-NOV + AUDIT] CORS para los dominios propios del panel y de la VM
    const allowedOrigins = new Set([
        process.env.KRAKEN_ALLOWED_ORIGIN || 'https://kraken-trading-cloud.web.app',
        'https://kraken-trading-cloud.firebaseapp.com',
        'https://34-24-255-179.sslip.io',
        'http://localhost:5000',
        'http://localhost:3000'
    ]);
    const reqOrigin = req.headers.origin;
    res.setHeader('Access-Control-Allow-Origin', (reqOrigin && allowedOrigins.has(reqOrigin)) ? reqOrigin : (process.env.KRAKEN_ALLOWED_ORIGIN || 'https://kraken-trading-cloud.web.app'));
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-kraken-token');

    const sendJsonGzip = (code, obj) => {
        const raw = Buffer.from(JSON.stringify(obj), 'utf8');
        if (raw.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
            res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'Content-Encoding': 'gzip' });
            return res.end(require('zlib').gzipSync(raw, { level: 6 }));
        }
        res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
        return res.end(raw);
    };

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
    }

    if (url === '/trading_state.json') {
        const statePath = path.join(__dirname, '..', 'public', 'trading_state.json');
        if (fs.existsSync(statePath)) {
            // [CLAUDE v2.8] Comprimido (gzip) y con ETag: el JSON pesa cientos de KB y el panel lo pide cada minuto.
            // Sin esto se agotó el tráfico gratuito de Render (nov-2026). Con 304 no se reenvía si no cambió.
            const st = fs.statSync(statePath);
            const etag = '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
            if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
            const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', ETag: etag };
            if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
                headers['Content-Encoding'] = 'gzip';
                res.writeHead(200, headers);
                return fs.createReadStream(statePath).pipe(require('zlib').createGzip({ level: 6 })).pipe(res);
            }
            res.writeHead(200, headers);
            return fs.createReadStream(statePath).pipe(res);
        }
    }

    // [CLAUDE v3.5] BACKTEST DEL EQUIPO (solo lectura de velas de Alpaca; no envía órdenes).
    // GET /backtest -> estado y último resultado.  GET /backtest?run=1 -> lo lanza en un proceso aparte (uno a la vez, máx. cada 10 min).
    // [CLAUDE v3.13] PEPPERSTONE SOLO LECTURA: lista de símbolos y velas históricas de cTrader (para mercados de Asia/Europa
    // que Alpaca no tiene, y para que las estrategias vean el mismo precio que ejecuta el broker). No envía órdenes.
    if (url === '/pep/simbolos' || url === '/pep/velas') {
        if (!limitarTasa('__pepReadHits', ipCliente(req), 60, 60000)) {
            return sendJsonGzip(429, { error: 'demasiadas consultas a Pepperstone (máx. 60/min)' });
        }
        const pep = require('./pepperstone_centinela');
        const anaBroker = require('../anastasia/pepperstone');
        const send = sendJsonGzip;
        try {
            if (url === '/pep/simbolos') {
                const now = Date.now();
                if (!global.__pepSyms || now - global.__pepSyms.at > 6 * 3600 * 1000) { const r = await pep.getSymbolsViaOpenAPI(); if (r.error) return send(502, r); global.__pepSyms = { at: now, list: r.symbols }; }
                const q = (parsedUrl.searchParams.get('q') || '').toLowerCase();
                const list = global.__pepSyms.list.filter(s => !q || (s.name + ' ' + (s.desc || '')).toLowerCase().includes(q));
                return send(200, { total: global.__pepSyms.list.length, n: list.length, symbols: list.slice(0, 500) });
            }
            const id = parseInt(parsedUrl.searchParams.get('id'), 10), tf = parsedUrl.searchParams.get('tf') || '1H';
            const dias = Math.min(120, Math.max(1, parseInt(parsedUrl.searchParams.get('dias') || '10', 10)));
            if (!(id > 0)) return send(400, { error: 'falta id' });
            const cKey = `${id}|${tf}|${dias}`;
            const cache = global.__pepVelasCache = global.__pepVelasCache || new Map();
            const cached = cache.get(cKey);
            if (cached && (Date.now() - cached.at) < 20000) {
                return send(200, cached.data);
            }
            const r = await anaBroker.velasPorId(id, tf, dias);
            if (r.error) return send(502, r);
            const payload = { id, tf, n: r.bars.length, bars: r.bars };
            if (cache.size >= 60) cache.delete(cache.keys().next().value);
            cache.set(cKey, { at: Date.now(), data: payload });
            return send(200, payload);
        } catch (e) { return send(500, { error: e.message }); }
    }

    // [ANASTASIA 24h] Panel web, estado en vivo, gestión dinámica de activos y chat Gemini guardado en Firestore
    if (url === '/anastasia' || url === '/anastasia/') {
        try { const h = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'anastasia.html')); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); return res.end(h); }
        catch (e) { res.writeHead(500, { 'Content-Type': 'text/plain' }); return res.end('panel no disponible: ' + e.message); }
    }

    if (url === '/pep/cuentas') {   // solo lectura (requiere clave de mando)
        const ip = ipCliente(req);
        if (estaBloqueadoAuth(ip)) return sendJsonGzip(429, { error: 'demasiados intentos fallidos' });
        if (!esTokenValido(req, parsedUrl)) {
            registrarFalloAuth(ip);
            return sendJsonGzip(401, { error: 'no autorizado: requiere x-kraken-token' });
        }
        try { const r = await require('./pepperstone_centinela').listAccountsViaOpenAPI(); return sendJsonGzip(r.error ? 502 : 200, r); }
        catch (e) { return sendJsonGzip(500, { error: e.message }); }
    }

    if (url === '/anastasia/estado') {
        try {
            const m = require('../anastasia/motor');
            const data = await m.resumenConCuenta();
            try { data.sola = await require('../anastasia/casa').vistazo(); } catch (e) { data.sola = { error: e.message }; }
            if (esTokenValido(req, parsedUrl)) {
                return sendJsonGzip(200, { ...data, chatBloqueado: false });
            }
            return sendJsonGzip(200, {
                ...data,
                chatHistorial: [],
                chatBloqueado: true,
                cuentaPepperstone: data.cuentaPepperstone
                    ? { ...data.cuentaPepperstone, accountId: undefined }
                    : null
            });
        } catch (e) { return sendJsonGzip(500, { error: e.message }); }
    }

    if (url === '/anastasia/activos' && req.method === 'POST') {
        const ip = ipCliente(req);
        if (estaBloqueadoAuth(ip)) {
            return sendJsonGzip(429, { ok: false, error: 'Demasiados intentos de clave fallidos; espera 15 min' });
        }
        if (!esTokenValido(req, parsedUrl)) {
            registrarFalloAuth(ip);
            return sendJsonGzip(401, { ok: false, error: 'Clave no válida (pulsa "🔑 Clave" arriba a la derecha en el panel)' });
        }
        if (!limitarTasa('__anaActHits', ip, 30, 60 * 60 * 1000)) {
            return sendJsonGzip(429, { ok: false, error: 'Límite horario alcanzado (30 cambios/hora)' });
        }
        let body = '';
        req.on('data', c => { if (body.length < 32000) body += c; });
        req.on('end', async () => {
            try {
                const j = body ? JSON.parse(body) : {};
                const m = require('../anastasia/motor');
                if (j.accion === 'pausar') {
                    const out = m.alternarPausaActivo(j.clave, j.pausar);
                    return sendJsonGzip(out.ok ? 200 : 400, out);
                }
                const out = await m.agregarActivo(j);
                return sendJsonGzip(out.ok ? 200 : 400, out);
            } catch (e) {
                return sendJsonGzip(500, { ok: false, error: e.message });
            }
        });
        return;
    }

    if (url === '/anastasia/chat' && req.method === 'POST') {
        const ip = ipCliente(req);
        if (estaBloqueadoAuth(ip)) {
            return sendJsonGzip(429, { ok: false, error: 'Demasiados intentos de clave fallidos; espera 15 min' });
        }
        if (!esTokenValido(req, parsedUrl)) {
            registrarFalloAuth(ip);
            return sendJsonGzip(401, { ok: false, error: 'Clave no válida (pulsa "🔑 Clave" arriba a la derecha para hablar con Anastasia)' });
        }
        if (!limitarTasa('__anaChatHits', ip, 45, 60 * 60 * 1000)) {
            return sendJsonGzip(429, { ok: false, error: 'Límite horario alcanzado (45 mensajes/hora)' });
        }

        let body = '';
        req.on('data', c => { if (body.length < 32000) body += c; });
        req.on('end', async () => {
            try {
                const j = body ? JSON.parse(body) : {};
                const msg = String(j.mensaje || '').trim();
                if (!msg) return sendJsonGzip(400, { ok: false, error: 'Escribe un mensaje para Anastasia' });
                const m = require('../anastasia/motor');
                const gerente = require('../anastasia/gerente');
                const stActual = await m.resumenConCuenta();
                const r = await gerente.conversar(msg, stActual);
                if (!r.ok) return sendJsonGzip(502, { ok: false, error: r.error || 'Anastasia no pudo responder' });
                m.guardarMensajeChat('pedro', msg, null);
                m.guardarMensajeChat('anastasia', r.texto, r.modelo || null);
                return sendJsonGzip(200, { ok: true, respuesta: r.texto, modelo: r.modelo, usd: r.usd });
            } catch (e) {
                return sendJsonGzip(500, { ok: false, error: e.message });
            }
        });
        return;
    }

    // [ANASTASIA EN CASA] Llamada de voz privada con Anastasia. Módulo aparte: no toca el motor ni envía órdenes.
    const casaHttp = require('../anastasia/casa_http');
    if (casaHttp.esRuta(url)) {
        return casaHttp.manejar(req, res, parsedUrl, {
            json: sendJsonGzip, tokenValido: r => esTokenValido(r, null), bloqueado: estaBloqueadoAuth,
            fallo: registrarFalloAuth, limitar: limitarTasa, ip: ipCliente(req)
        });
    }

    if (url === '/backtest/resumen') {
        const send = sendJsonGzip;
        const sc = parsedUrl.searchParams.get('script') === 'p6' ? 'p6' : 'p9';
        const file = path.join(__dirname, sc === 'p6' ? 'backtest_p6_resultado.json' : 'backtest_p9_resultado.json');
        const BT = global.__krakenBacktest || {};
        try {
            if (!fs.existsSync(file)) return send(200, { script: sc, running: !!BT.running, startedAt: BT.startedAt || null, listo: false, log: (BT.log || '').slice(-400) });
            const j = JSON.parse(fs.readFileSync(file, 'utf8'));
            const exits = sc === 'p6' ? ['P6', 'STD', 'T2', 'PE'] : ['STD', 'T2', 'PE'];
            const minN = Math.max(1, parseInt(parsedUrl.searchParams.get('min') || '8', 10));
            const g = {};
            for (const x of j.senales || []) {
                if (x.sig !== 0 || x.buy !== 1) continue;
                const k = `${x.s}|${x.tf}|${x.lado}`; const m = String(x.t).slice(5, 7);
                const c = g[k] = g[k] || {};
                for (const e of exits) { if (x[e] == null) continue; const a = c[e] = c[e] || {}; const b = a[m] = a[m] || { n: 0, R: 0, w: 0 }; b.n++; b.R += x[e]; if (x[e] > 0) b.w++; }
            }
            const casillas = [];
            for (const [k, c] of Object.entries(g)) for (const [e, a] of Object.entries(c)) {
                const n = Object.values(a).reduce((p, b) => p + b.n, 0); if (n < minN) continue;
                const R = Object.values(a).reduce((p, b) => p + b.R, 0), w = Object.values(a).reduce((p, b) => p + b.w, 0);
                casillas.push({ k, salida: e, n, R: +R.toFixed(1), gan: Math.round(w / n * 100), meses: Object.fromEntries(Object.entries(a).sort().map(([m, b]) => [m, `${b.R.toFixed(1)}R/${b.n}`])) });
            }
            casillas.sort((a, b) => b.R - a.R);
            return send(200, { script: sc, running: !!BT.running, listo: true, desde: j.desde, hasta: j.hasta, costes: j.costesPbPorLado, lado: j.lado, senales: (j.senales || []).length, casillas });
        } catch (e) { return send(500, { error: e.message }); }
    }

    // [CLAUDE v3.30] LABORATORIO DE LA NOCHE (solo lectura, velas de Alpaca): /lab?run=1&activos=..&marcos=..&estrategias=..&combos=..&solo_combos=1
    //   /lab → estado y resultado (gzip). Un solo proceso a la vez, con prioridad baja (nice) y memoria limitada.
    if (url === '/lab') {
        const LAB = global.__krakenLab = global.__krakenLab || { running: false, startedAt: null, finishedAt: null, error: null, log: '' };
        const outFile = path.join(__dirname, 'lab_noche_resultado.json');
        const q = k => parsedUrl.searchParams.get(k);
        if (q('run') === '1') {
            const ip = ipCliente(req);
            if (estaBloqueadoAuth(ip)) return sendJsonGzip(429, { error: 'demasiados intentos fallidos' });
            if (!esTokenValido(req, parsedUrl)) {
                registrarFalloAuth(ip);
                return sendJsonGzip(401, { error: 'no autorizado: falta x-kraken-token para lanzar lab' });
            }
        }
        if (q('run') === '1' && !LAB.running) {
            LAB.running = true; LAB.startedAt = new Date().toISOString(); LAB.finishedAt = null; LAB.error = null; LAB.log = '';
            const env = { ...process.env,
                LAB_ACTIVOS: (q('activos') || '').replace(/[^A-Z,]/gi, '').toUpperCase(), LAB_MARCOS: (q('marcos') || '').replace(/[^0-9a-zA-Z,]/g, ''),
                LAB_ESTRATEGIAS: (q('estrategias') || '').replace(/[^0-9a-z,]/gi, '').toLowerCase(), LAB_COMBOS: (q('combos') || '').replace(/[^0-9a-zA-Z|+;\-]/g, ''),
                LAB_SOLO_COMBOS: q('solo_combos') === '1' ? '1' : '', LAB_MERGE: q('merge') === '1' ? '1' : '',
                LAB_DESDE: /^\d{4}-\d{2}-\d{2}$/.test(q('desde') || '') ? q('desde') + 'T00:00:00Z' : '', LAB_CORTE: /^\d{4}-\d{2}-\d{2}$/.test(q('corte') || '') ? q('corte') + 'T00:00:00Z' : '' };
            for (const k of ['LAB_ACTIVOS', 'LAB_MARCOS', 'LAB_ESTRATEGIAS', 'LAB_DESDE', 'LAB_CORTE']) if (!env[k]) delete env[k];
            const child = require('child_process').spawn('nice', ['-n', '15', process.execPath, '--max-old-space-size=200', '--expose-gc', path.join(__dirname, 'lab_noche.js')], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
            const keep = d => { LAB.log = (LAB.log + d.toString()).slice(-4000); };
            child.stdout.on('data', keep); child.stderr.on('data', keep);
            child.on('error', e => { LAB.running = false; LAB.error = e.message; LAB.finishedAt = new Date().toISOString(); });
            child.on('exit', code => { LAB.running = false; LAB.finishedAt = new Date().toISOString(); if (code) LAB.error = 'salió con código ' + code; });
        }
        if (q('estado') === '1' || !fs.existsSync(outFile)) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); return res.end(JSON.stringify(LAB)); }
        const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' };
        if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) { headers['Content-Encoding'] = 'gzip'; res.writeHead(200, headers); return fs.createReadStream(outFile).pipe(require('zlib').createGzip({ level: 6 })).pipe(res); }
        res.writeHead(200, headers); return fs.createReadStream(outFile).pipe(res);
    }

    if (url === '/backtest') {
        const BT = global.__krakenBacktest = global.__krakenBacktest || { running: false, startedAt: null, finishedAt: null, error: null, log: '' };
        const script = ['p9', 'p6'].includes(parsedUrl.searchParams.get('script')) ? parsedUrl.searchParams.get('script') : 'top10';   // [v3.14] p6 = laboratorio de P6   // [CLAUDE v3.8] p9 = laboratorio de P9 por marco
        const outFile = path.join(__dirname, script === 'p9' ? 'backtest_p9_resultado.json' : script === 'p6' ? 'backtest_p6_resultado.json' : 'backtest_top10_resultado.json');
        if (parsedUrl.searchParams.get('run') === '1') {
            const ip = ipCliente(req);
            if (estaBloqueadoAuth(ip)) return sendJsonGzip(429, { error: 'demasiados intentos fallidos' });
            if (!esTokenValido(req, parsedUrl)) {
                registrarFalloAuth(ip);
                return sendJsonGzip(401, { error: 'no autorizado: falta x-kraken-token para lanzar backtest' });
            }
            if (!BT.running && (!BT.startedAt || Date.now() - Date.parse(BT.startedAt) > 10 * 60 * 1000)) {
                BT.running = true; BT.startedAt = new Date().toISOString(); BT.finishedAt = null; BT.error = null; BT.log = '';
                try { fs.unlinkSync(outFile); } catch (e) { }
                const child = require('child_process').spawn('nice', ['-n', '15', process.execPath, path.join(__dirname, script === 'top10' ? 'backtest_top10.js' : 'backtest_p9_senales.js')], { cwd: __dirname, env: { ...process.env, BT_DESDE: parsedUrl.searchParams.get('desde') || process.env.BT_DESDE || '', BT_MODO: parsedUrl.searchParams.get('modo') || 'real', BT_LADO: parsedUrl.searchParams.get('lado') || 'C', BT_ESTRATEGIA: script === 'p6' ? 'p6' : 'p9', ...(parsedUrl.searchParams.get('costes') ? { COSTE_PB: String(parseFloat(parsedUrl.searchParams.get('costes')) || 5) } : {}),
                    BT_ACTIVOS: (parsedUrl.searchParams.get('activos') || process.env.BT_ACTIVOS || 'SOLUSD,TSLA,NVDA').replace(/[^A-Z,]/gi, '').toUpperCase(),
                    BT_MARCOS: (parsedUrl.searchParams.get('marcos') || '5m,15m,1H,4H').replace(/[^0-9a-zA-Z,]/g, '') }, stdio: ['ignore', 'pipe', 'pipe'] });
                const keep = d => { BT.log = (BT.log + d.toString()).slice(-6000); };
                child.stdout.on('data', keep); child.stderr.on('data', keep);
                child.on('error', e => { BT.running = false; BT.error = e.message; BT.finishedAt = new Date().toISOString(); });
                child.on('exit', code => { BT.running = false; BT.finishedAt = new Date().toISOString(); if (code) BT.error = 'salió con código ' + code; });
            }
        }
        // Evitar OOM en la VM e2-micro (backtest_p9_resultado.json pesa ~37 MB: JSON.parse en RAM disparaba >250 MB)
        if (!BT.running && fs.existsSync(outFile)) {
            const stFile = fs.statSync(outFile);
            if (parsedUrl.searchParams.get('full') === '1') {
                const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' };
                if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
                    headers['Content-Encoding'] = 'gzip';
                    res.writeHead(200, headers);
                    return fs.createReadStream(outFile).pipe(require('zlib').createGzip({ level: 6 })).pipe(res);
                }
                res.writeHead(200, headers);
                return fs.createReadStream(outFile).pipe(res);
            }
            if (stFile.size > 2 * 1024 * 1024) {
                return sendJsonGzip(200, { running: BT.running, startedAt: BT.startedAt, finishedAt: BT.finishedAt, error: BT.error, log: BT.log,
                    listo: true, fileSizeMB: +(stFile.size / 1048576).toFixed(2), nota: `Resultado grande (${(stFile.size / 1048576).toFixed(1)} MB): usa /backtest/resumen?script=${script} o añade ?full=1 para descarga en streaming.` });
            }
            let result = null;
            try { result = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch (e) { }
            return sendJsonGzip(200, { running: BT.running, startedAt: BT.startedAt, finishedAt: BT.finishedAt, error: BT.error, log: BT.log, result });
        }
        return sendJsonGzip(200, { running: BT.running, startedAt: BT.startedAt, finishedAt: BT.finishedAt, error: BT.error, log: BT.log, result: null });
    }

    // ENDPOINT VELAS REALES (ALPACA IEX/CRYPTO -> TRADINGVIEW LIGHTWEIGHT CHARTS)
    if (url === '/bars') {
        const symbol = parsedUrl.searchParams.get('symbol') || 'TSLA';
        const tf = parsedUrl.searchParams.get('tf') || '5m';
        let rawBars = anastasiaEngine.getLatestBars(symbol, tf);
        if (!rawBars || rawBars.length === 0) {
            await anastasiaEngine.fetchMarketQuotes().catch(() => {});
            rawBars = anastasiaEngine.getLatestBars(symbol, tf);
        }
        const seenTimes = new Set();
        const candles = (rawBars || [])
            .map(b => ({
                time: Math.floor(new Date(b.t).getTime() / 1000),
                open: parseFloat(b.o),
                high: parseFloat(b.h),
                low: parseFloat(b.l),
                close: parseFloat(b.c),
                volume: parseFloat(b.v || 0)
            }))
            .filter(c => Number.isFinite(c.time) && Number.isFinite(c.close))
            .sort((a, b) => a.time - b.time)
            .filter(c => {
                if (seenTimes.has(c.time)) return false;
                seenTimes.add(c.time);
                return true;
            });

        const lastRaw = (rawBars && rawBars.length > 0) ? rawBars[rawBars.length - 1] : null;
        const st = anastasiaEngine.getEngineState();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            symbol,
            tf,
            candles,
            count: candles.length,
            lastBarTime: lastRaw ? lastRaw.t : null,
            liveQuote: (st.liveQuotes && st.liveQuotes[symbol.toUpperCase()]) || (candles.length ? candles[candles.length - 1].close : null),
            indicators: lastRaw ? {
                ema9: lastRaw.ema9,
                ema21: lastRaw.ema21,
                atr: lastRaw.atr,
                vwap: lastRaw.vwap,
                rsi: lastRaw.rsi,
                rvol: lastRaw.rvol,
                supertrend: lastRaw.supertrend
            } : null
        }));
    }

    // ENDPOINT CEREBRO SOBERANO KRAKEN (RENDER / CLOUD 24/7)
    if (url === '/cerebro') {
        const st = anastasiaEngine.getEngineState();
        const lm = st.liveMetrics || {};
        const dd = isFinite(lm.dailyDrawdownPct) ? lm.dailyDrawdownPct : 0.00;
        const alpBal = st.accountBalances?.alpaca || 'PENDIENTE_API';
        const pepBal = st.accountBalances?.pepperstone || 'PENDIENTE_API';
        const perf = st.performanceStats?.global || {};

        if (req.method === 'GET') {
            const romeDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
            const hist = Array.isArray(st.closedTradesHistory) ? st.closedTradesHistory : [];
            const todayTrades = hist.filter(t => t.closedAt && new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date(t.closedAt)) === romeDate);
            const alpNum = isFinite(lm.alpacaPortfolioUsd) ? lm.alpacaPortfolioUsd : null;
            const pepNum = isFinite(lm.pepperstoneBalanceEur) ? lm.pepperstoneBalanceEur : null;
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                ok: true,
                status: 'ONLINE_24_7',
                piso: 2,
                reina: 'Anastasia',
                rol: 'Chief Investment Officer & Quant Lead',
                doctrina: 'Verdad Factual Pura & Frialdad Matemática Rusa',
                alpacaBalance: alpNum,
                pepperstoneBalance: pepNum,
                alpacaBalanceLabel: alpBal,
                pepperstoneBalanceLabel: pepBal,
                alpacaPnlToday: parseFloat((st.dailyRealizedPnlUSD || 0).toFixed(2)),
                pepperstonePnlToday: parseFloat((st.dailyRealizedPnlEUR || 0).toFixed(2)),
                currentDrawdownPct: dd,
                maxDailyDrawdownLimit: 2.50,
                emergencyStop: !!st.emergencyStop,
                tradesTodayCount: todayTrades.length,
                balancesAuditados: {
                    alpacaPaper: alpBal,
                    alpacaPaperUsd: alpNum,
                    pepperstoneEcn: pepBal,
                    pepperstoneEcnEur: pepNum,
                    dailyReturnPct: lm.dailyReturnPct ?? 0.00,
                    currentDrawdownPct: dd,
                    maxDailyDrawdownLimit: 2.50,
                    statusRiesgo: st.emergencyStop ? '🚨 KILL SWITCH ACTIVO' : (dd >= 2.50 ? '🚨 KILL SWITCH' : (dd >= 2.00 ? '🟡 ALERTA' : `🟢 PROTEGIDO (${dd.toFixed(2)}% DD)`))
                },
                timeframes: ['5m', '15m', '1H', '4H'],
                estrategias: 8,
                estadisticas: perf,
                posicionesAbiertasMotor: (st.openPositions || []).length,
                posicionesRealesAlpaca: st.brokerReconciliation?.alpacaPositions?.length ?? null,
                posicionesRealesCTrader: st.brokerReconciliation?.ctraderRealCount ?? null,
                firestorePersisted: firestoreStore.isConfigured(),
                filtroRVol: 'Activo (rVol >= 1.5 en SOL)',
                serverTime: new Date().toISOString()
            }, null, 2));
        }

        if (req.method === 'POST') {
            // [FIX CLAUDE 18-NOV] POST /cerebro gasta la clave de Gemini: exigir token (cerrado por defecto) y limitar ritmo
            const ip = ipCliente(req);
            if (estaBloqueadoAuth(ip)) {
                return sendJsonGzip(429, { error: 'demasiados intentos fallidos' });
            }
            if (!esTokenValido(req, parsedUrl)) {
                registrarFalloAuth(ip);
                return sendJsonGzip(401, { error: 'no autorizado' });
            }
            if (!limitarTasa('__cerebroHits', ip, 30, 60 * 60 * 1000)) {
                return sendJsonGzip(429, { error: 'demasiadas peticiones' });
            }
            let body = '';
            req.on('data', chunk => body += chunk);
            req.on('end', async () => {
                try {
                    const parsed = body ? JSON.parse(body) : {};
                    const rawText = (parsed.contents && parsed.contents[0] && parsed.contents[0].parts && parsed.contents[0].parts[0].text) || 'Reporte de estado';
                    const attachedParts = (parsed.contents && parsed.contents[0] && parsed.contents[0].parts) ? parsed.contents[0].parts.slice(1) : [];

                    const systemPrompt = `Eres 🇷🇺 Anastasia, CIO del Piso 2 (Kraken Quant Fund) de Castillo Imperial Holding S.A.
DOCTRINA DE VERDAD FACTUAL PURA (CERO SUPOSICIONES):
- Saldos reales auditados ahora mismo en vivo:
  • Alpaca Paper Algorithmic: ${alpBal} (${st.brokerReconciliation?.alpacaPositions?.length ?? 'N/A'} pos API)
  • Pepperstone cTrader ECN (#4285238): ${pepBal} (${st.brokerReconciliation?.ctraderRealCount ?? 'N/A'} pos cTrader)
  • Drawdown Diario Real: ${dd.toFixed(2)}% (Límite: 2.50% | Kill Switch: ${st.emergencyStop ? 'ACTIVO' : 'INACTIVO'})
  • Temporalidades activas: 5m, 15m, 1H, 4H (1m eliminado)
  • Estadísticas reales cerradas (${perf.total || 0} trades): WR ${perf.winRate || 0}%, PF ${perf.profitFactor || 0}, PnL Neto $${perf.netPnlUSD || 0} USD
  • Posiciones en libreta motor: ${(st.openPositions || []).length}
  • Persistencia Google Firestore (kraken-trading-cloud): ${firestoreStore.isConfigured() ? 'ACTIVA' : 'PENDIENTE DE CREDENCIAL'}
- TERMINANTEMENTE PROHIBIDO INVENTAR OPERACIONES, WIN RATES O RESULTADOS SIMULADOS.
- Si falta un dato: "DATO NO REGISTRADO: [motivo técnico]".
- FRIALDAD MATEMÁTICA RUSA: concisa, sin rodeos, cero adulación («cero sobona»).`;

                    const geminiPayload = {
                        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nConsulta de Pedro: ${rawText}` }, ...attachedParts] }]
                    };

                    // Autonomía total de Piso 2 (Cero dependencia de Valentina / otros pisos):
                    // 1. Intentar Google AI Studio (generativelanguage.googleapis.com) con GEMINI_AI_STUDIO_KEY o GEMINI_API_KEY
                    const studioKey = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY || '';
                    const vertexKey = process.env.GEMINI_API_KEY || '';
                    let lastErr = null;

                    if (studioKey) {
                        const studioModels = [
                            process.env.GEMINI_STUDIO_MODEL,
                            'gemini-3-flash-preview',
                            'gemini-3.5-flash-lite',
                            'gemini-flash-lite-latest',
                            'gemini-3.1-flash-lite-preview'
                        ].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

                        for (const modelName of studioModels) {
                            const studioUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${studioKey}`;
                            try {
                                const sRes = await fetch(studioUrl, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify(geminiPayload)
                                });
                                const sJson = await sRes.json();
                                if (sRes.ok && sJson && !sJson.error && sJson.candidates) {
                                    res.writeHead(200, { 'Content-Type': 'application/json' });
                                    return res.end(JSON.stringify(sJson));
                                }
                                lastErr = sJson;
                                if (sRes.status === 401 || sRes.status === 403 || sJson?.error?.details?.some?.(d => d.reason === 'API_KEY_INVALID')) {
                                    break;
                                }
                            } catch(sErr) { lastErr = { error: { message: sErr.message } }; }
                        }
                    }

                    // 2. Intentar Vertex AI directo con GEMINI_API_KEY propio
                    if (vertexKey) {
                        const vertexUrl = `https://aiplatform.googleapis.com/v1/publishers/google/models/${process.env.GEMINI_MODEL || 'gemini-3-flash-preview'}:generateContent?key=${vertexKey}`;
                        try {
                            const vRes = await fetch(vertexUrl, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(geminiPayload)
                            });
                            const vJson = await vRes.json();
                            if (vRes.ok && vJson && !vJson.error && vJson.candidates) {
                                res.writeHead(200, { 'Content-Type': 'application/json' });
                                return res.end(JSON.stringify(vJson));
                            }
                            lastErr = vJson;
                        } catch(vErr) { lastErr = { error: { message: vErr.message } }; }
                    }

                    res.writeHead(502, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify(lastErr || { error: { message: 'GEMINI_API_KEY / GEMINI_AI_STUDIO_KEY sin acceso o créditos en Render.' } }));
                } catch(e) {
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ error: e.message }));
                }
            });
            return;
        }
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
        status: 'ONLINE',
        service: 'Kraken Autonomous Cloud Daemon',
        director: 'Pedro Castillo',
        holding: 'Castillo Imperial Holding S.A.',
        serverTimeRome: new Date().toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome' }),
        strategies: 8,
        activeAssets: ['TSLA', 'NVDA', 'GLD/XAUUSD', 'SOLUSD'],
        maxPositions: 24,
        firestorePersisted: firestoreStore.isConfigured(),
        uptimeSeconds: Math.floor(process.uptime())
    }, null, 2));
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`🌐 [Cloud Server] Health HTTP Server escuchando en 0.0.0.0:${PORT}`);
});

// [ANASTASIA v1] motor fantasma de la app nueva (solo papel: no envía órdenes). Se apaga con ANASTASIA_OFF=1.
if (process.env.ANASTASIA_OFF !== '1') {
    try { require('../anastasia/motor').start(); } catch (e) { console.warn('[ANASTASIA] no arrancó:', e.message); }
}
// Sus avisos y llamadas van aparte del motor: funcionan aunque el trading esté apagado (entonces no decide ni estudia)
try { if (!process.env.RENDER) require('../anastasia/casa').arrancar(); } catch (e) { console.warn('[CASA] no arrancó:', e.message); }

// ------------------------------------------------------------------------------
// AUTO-DEPLOY A FIREBASE HOSTING CADA 5 MINUTOS (SI FIREBASE_TOKEN ESTÁ PRESENTE)
// ------------------------------------------------------------------------------
let isDeploying = false;
function autoDeployHosting() {
    // DESACTIVADO POR DEFECTO (fix crash-loop 11-nov): la web pública ya lee
    // trading_state.json directamente de Render (/trading_state.json), por lo
    // que este deploy es redundante. Ejecutar `npx --yes firebase-tools deploy`
    // cada 5 min descargaba ~100MB en la instancia gratuita de 512MB de Render
    // y provocaba OOM -> reinicios constantes -> 502. Solo se reactiva si se
    // define ENABLE_FIREBASE_AUTODEPLOY=true en el entorno.
    if (process.env.ENABLE_FIREBASE_AUTODEPLOY !== 'true') {
        return;
    }
    if (isDeploying) return;
    if (!process.env.FIREBASE_TOKEN) {
        console.log('[Firebase Auto-Deploy] Nota: FIREBASE_TOKEN no configurado aún en Render. Omitiendo deploy a Hosting.');
        return;
    }
    isDeploying = true;

    const projectRoot = path.join(__dirname, '..');
    const cmd = `npx --yes firebase-tools deploy --project kraken-trading-cloud --only hosting --non-interactive --token "${process.env.FIREBASE_TOKEN}"`;

    console.log('[Firebase Auto-Deploy] Iniciando sincronización con Firebase Hosting...');
    exec(cmd, { 
        cwd: projectRoot,
        env: Object.assign({}, process.env, { FIREBASE_TOKEN: process.env.FIREBASE_TOKEN })
    }, (error, stdout, stderr) => {
        isDeploying = false;
        const now = new Date().toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome' });
        if (error) {
            console.error(`[Firebase Auto-Deploy ${now}] ERROR DETALLADO:`, error.message);
            if (stderr) console.error(`[Firebase Auto-Deploy ${now}] STDERR:`, stderr);
        } else {
            console.log(`[Firebase Auto-Deploy ${now}] ✅ Web pública sincronizada con éxito en Firebase Hosting.`);
            if (stdout) console.log(`[Firebase Auto-Deploy ${now}] STDOUT:`, stdout.slice(0, 300));
        }
    });
}

// ------------------------------------------------------------------------------
// KEEP-ALIVE ANTI-SLEEP (RENDER FREE TIER PREVENT 15-MIN INACTIVITY)
// ------------------------------------------------------------------------------
function startInternalKeepAlive() {
    setInterval(() => {
        const keepAliveUrl = 'https://kraken-cloud.onrender.com/health';
        const httpsClient = require('https');
        httpsClient.get(keepAliveUrl, (res) => {
            console.log(`💓 [Keep-Alive Ping] Status: ${res.statusCode} (Render container despierto)`);
        }).on('error', (err) => {
            console.warn('💓 [Keep-Alive Ping Error]:', err.message);
        });
    }, 240000); // Cada 4 minutos (240,000 ms) para nunca llegar a los 15 min de inactividad
}

// ------------------------------------------------------------------------------
// GESTIÓN DE ERRORES Y WATCHDOG
// ------------------------------------------------------------------------------
process.on('uncaughtException', async (err) => {
    console.error('🚨 [WATCHDOG FATAL ERROR]', err);
    await sendTelegramAlert(
        `🚨 <b>[ALERTA SERVIDOR KRAKEN]</b>\n` +
        `Error no capturado en daemon autónomo:\n` +
        `<code>${err.message}</code>\n` +
        `<i>Reiniciando ciclo de rescate automático...</i>`
    );
});

process.on('unhandledRejection', (reason, promise) => {
    console.warn('⚠️ [WATCHDOG UNHANDLED PROMISE]', reason);
});

// ------------------------------------------------------------------------------
// ARRANQUE DEL LABORATORIO EN SERVIDOR
// ------------------------------------------------------------------------------
async function startServerDaemon() {
    console.log('================================================================');
    console.log('🏛️ CASTILLO IMPERIAL HOLDING // KRAKEN AUTONOMOUS CLOUD SERVER');
    console.log('   Director: Pedro Castillo');
    console.log('   Modo: 24/7 Cloud Daemon (PC Apagado)');
    console.log('   Pistas: 8 Estrategias x 4 Activos x 5m/15m/1H/4H');
    console.log('================================================================');

    // 1. Iniciar motor autónomo (escaneo cada 30 segundos)
    anastasiaEngine.startAutonomousDaemon(30000);

    // 2. Iniciar Keep-Alive interno anti-sleep (cada 4 min)
    if (process.env.RENDER) startInternalKeepAlive(); // [CLAUDE v2.8] solo hace falta en Render (se dormía); en la VM de Google no

    // 3. Programar Auto-Deploy a Firebase Hosting cada 5 minutos (300,000 ms)
    setInterval(autoDeployHosting, 300000);
    setTimeout(autoDeployHosting, 60000);

    // 3. Notificación de Arranque a Pedro
    const bootMsg = `👑✨ <b>[KRAKEN CLOUD // LABORATORIO 24/7 EN LÍNEA]</b>\n` +
        `─────────────────────────\n` +
        `Comandante Pedro, el motor cuántico está corriendo en Google Compute Engine (us-east1).\n\n` +
        `🏛️ <b>Arquitectura Activa:</b>\n` +
        `• <b>8 Pistas:</b> P1 a P5 + P6 (RSI-2), P7 (ORB-30), P8 (TTM Squeeze)\n` +
        `• <b>4 Activos:</b> TSLA, NVDA, Oro (GLD/XAU), SOL/USD\n` +
        `• <b>Temporalidades:</b> 5m, 15m, 1H y 4H\n` +
        `• <b>Brokers en Duelo:</b> Alpaca Paper API vs Pepperstone cTrader #4285238 (consulta live)\n` +
        `• <b>Tope Concurrencia:</b> Máximo 24 posiciones en Pepperstone\n` +
        `• <b>Auto-Sync Web:</b> Cada 5 min a https://kraken-trading-cloud.web.app\n\n` +
        `<i>Tu PC puede apagarse con total tranquilidad. El Kraken vigila el mercado 24/7.</i>`;

    await sendTelegramAlert(bootMsg);
    console.log('📱 Notificación de inicio enviada a Pedro por Telegram.');
}

if (require.main === module) {
    startServerDaemon();
}

module.exports = {
    startServerDaemon
};
