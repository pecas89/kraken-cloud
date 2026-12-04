/**
 * [CLAUDE v3.31] Laboratorio en Render (solo lectura).
 *
 * Render quedó en reposo (no opera: ni órdenes, ni Firestore, ni Pepperstone).
 * Aquí solo corre el laboratorio de estrategias con velas de Alpaca, para no
 * quitarle memoria al motor de Google ni cortarse cuando ese motor se reinicia.
 *
 *   /lab?run=1&activos=..&marcos=..&estrategias=..&combos=..&solo_combos=1&desde=AAAA-MM-DD&corte=AAAA-MM-DD&merge=1
 *   /lab?estado=1   → estado y log
 *   /lab            → resultado (gzip si el navegador lo acepta)
 *
 * Sin clave: lab_noche.js solo descarga velas y calcula; no manda órdenes.
 * Al proceso hijo solo se le pasan las claves de Alpaca (lectura de datos).
 */
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { spawn } = require('child_process');

const LAB = { running: false, startedAt: null, finishedAt: null, error: null, log: '' };
const OUT = path.join(__dirname, 'lab_noche_resultado.json');
const MEM_MB = String(parseInt(process.env.LAB_MEM_MB, 10) || 380);

function lanzar(q) {
    LAB.running = true; LAB.startedAt = new Date().toISOString(); LAB.finishedAt = null; LAB.error = null; LAB.log = '';
    const fecha = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v + 'T00:00:00Z' : '');
    const env = {
        PATH: process.env.PATH || '',
        HOME: process.env.HOME || '',
        NODE_ENV: 'production',
        ALPACA_API_KEY: process.env.ALPACA_API_KEY || '',
        ALPACA_SECRET_KEY: process.env.ALPACA_SECRET_KEY || '',
        LAB_ACTIVOS: (q('activos') || '').replace(/[^A-Z,]/gi, '').toUpperCase(),
        LAB_MARCOS: (q('marcos') || '').replace(/[^0-9a-zA-Z,]/g, ''),
        LAB_ESTRATEGIAS: (q('estrategias') || '').replace(/[^0-9a-z,]/gi, '').toLowerCase(),
        LAB_COMBOS: (q('combos') || '').replace(/[^0-9a-zA-Z|+;\-]/g, ''),
        LAB_SOLO_COMBOS: q('solo_combos') === '1' ? '1' : '',
        LAB_MERGE: q('merge') === '1' ? '1' : '',
        LAB_DESDE: fecha(q('desde')),
        LAB_CORTE: fecha(q('corte'))
    };
    for (const k of Object.keys(env)) if (!env[k]) delete env[k];
    const child = spawn(process.execPath, ['--max-old-space-size=' + MEM_MB, '--expose-gc', path.join(__dirname, 'lab_noche.js')],
        { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = d => { LAB.log = (LAB.log + d.toString()).slice(-4000); };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    child.on('error', e => { LAB.running = false; LAB.error = e.message; LAB.finishedAt = new Date().toISOString(); });
    child.on('exit', code => { LAB.running = false; LAB.finishedAt = new Date().toISOString(); if (code) LAB.error = 'salió con código ' + code; });
}

function manejarLab(req, res, parsedUrl) {
    const q = k => parsedUrl.searchParams.get(k);
    if (q('run') === '1' && !LAB.running) lanzar(q);
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (q('run') === '1' || q('estado') === '1' || !fs.existsSync(OUT)) {
        res.writeHead(200, headers);
        return res.end(JSON.stringify({ ...LAB, servidor: 'render-laboratorio', alpaca: !!process.env.ALPACA_API_KEY }));
    }
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        headers['Content-Encoding'] = 'gzip';
        res.writeHead(200, headers);
        return fs.createReadStream(OUT).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    }
    res.writeHead(200, headers);
    return fs.createReadStream(OUT).pipe(res);
}

module.exports = { manejarLab };
