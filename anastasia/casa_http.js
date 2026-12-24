/**
 * Rutas de la llamada con Anastasia (las monta functions/autonomous_daemon_runner.js).
 *   GET  /llamada                   página (también en Firebase Hosting)
 *   GET  /anastasia/entrada         ¿se puede entrar con Google? (configuración pública)
 *   POST /anastasia/entrada         { idToken } -> { sesion }
 *   GET  /anastasia/casa            memoria y ajustes
 *   POST /anastasia/casa/hablar     { tipo: 'saludo'|'texto'|'audio'|'sigue'|'silencio', texto?, audio? (WAV en base64) }
 *   POST /anastasia/casa/orden      { id, si } confirma o descarta la orden que ella ha preparado
 *   GET  /anastasia/casa/voz?id=&n= WAV de un trozo de una respuesta
 *   GET  /anastasia/casa/ropa?id=   foto de una prenda ya hecha (con &hd=1, su retrato para el vídeo)
 *   GET  /anastasia/casa/clip?id=&n= uno de sus vídeos (y ropa?cine=1, el retrato del que salen)
 *   POST /anastasia/casa/video      -> { sesion } pase para el vídeo en directo (null: usar la foto animada)
 *   POST /anastasia/casa/accion     { accion, ... }
 * Todo salvo la página y la entrada exige x-kraken-token (clave de mando o sesión de Google).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const PUBLICO = path.join(__dirname, '..', 'public');
const ESTATICOS = {
    '/llamada': ['llamada.html', 'text/html; charset=utf-8'],
    '/llamada.html': ['llamada.html', 'text/html; charset=utf-8'],
    '/assets/anastasia-casa.jpg': ['assets/anastasia-casa.jpg', 'image/jpeg'],
    '/assets/anastasia-pc.jpg': ['assets/anastasia-pc.jpg', 'image/jpeg'],
    '/assets/anastasia-viva.js': ['assets/anastasia-viva.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-cine.js': ['assets/anastasia-cine.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-cara.js': ['assets/anastasia-cara.js', 'text/javascript; charset=utf-8'],
    ...Object.fromEntries(['calla', 'habla', 'piensa', 'rie', 'beso', 'baile'].map(n => [`/assets/anastasia/${n}.webm`, [`assets/anastasia/${n}.webm`, 'video/webm']])),
    '/assets/anastasia-video.js': ['assets/anastasia-video.js', 'text/javascript; charset=utf-8'],
    '/assets/simli-client.js': ['assets/simli-client.js', 'text/javascript; charset=utf-8'],
    '/llamada-sw.js': ['llamada-sw.js', 'text/javascript; charset=utf-8'],
    '/llamada.webmanifest': ['llamada.webmanifest', 'application/manifest+json'],
    '/assets/anastasia-icono-192.png': ['assets/anastasia-icono-192.png', 'image/png'],
    '/assets/anastasia-icono-512.png': ['assets/anastasia-icono-512.png', 'image/png']
};
const MAX_CUERPO = 3 * 1024 * 1024;   // ~25 s de WAV 16 kHz mono en base64, con margen
const HORA = 60 * 60 * 1000;

const esRuta = ruta => Object.hasOwn(ESTATICOS, ruta) || ruta === '/anastasia/entrada' || ruta === '/anastasia/casa' || ruta.startsWith('/anastasia/casa/');

function leerJson(req) {
    return new Promise((ok, mal) => {
        const trozos = [];
        let n = 0;
        req.on('data', c => {
            n += c.length;
            if (n <= MAX_CUERPO) trozos.push(c); else trozos.length = 0;
        });
        req.on('end', () => {
            if (n > MAX_CUERPO) return mal(Object.assign(new Error('Ese audio es demasiado largo.'), { codigo: 413 }));
            try { ok(JSON.parse(Buffer.concat(trozos).toString('utf8') || '{}') || {}); }
            catch (e) { mal(Object.assign(new Error('Petición no válida.'), { codigo: 400 })); }
        });
        req.on('error', mal);
    });
}

async function manejar(req, res, url, { json, tokenValido, bloqueado, fallo, limitar, ip }) {
    const ruta = url.pathname;
    try {
        if (Object.hasOwn(ESTATICOS, ruta)) {
            const [archivo, tipo] = ESTATICOS[ruta];
            const datos = fs.readFileSync(path.join(PUBLICO, archivo));
            res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=()');
            res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');   // Firebase Authentication necesita saber el origen
            res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': datos.length, 'Cache-Control': tipo === 'video/webm' ? 'public, max-age=31536000, immutable' : 'no-cache' });
            return res.end(datos);
        }
        if (bloqueado(ip)) return json(429, { ok: false, error: 'Demasiados intentos de clave fallidos. Espera 15 minutos.' });
        if (ruta === '/anastasia/entrada') {
            if (!limitar('__entradaHits', ip, 60, HORA)) return json(429, { ok: false, error: 'Demasiados intentos en esta hora.' });
            const entrada = require('./entrada');
            if (req.method === 'GET') return json(200, { ok: true, ...await entrada.configuracion() });
            if (req.method !== 'POST') return json(404, { ok: false, error: 'No existe.' });
            const { idToken } = await leerJson(req);
            try { return json(200, { ok: true, sesion: await entrada.entrar(idToken) }); }
            catch (e) { if (e.codigo === 401 || e.codigo === 403) fallo(ip); throw e; }
        }
        if (!tokenValido(req)) {
            fallo(ip);
            return json(401, { ok: false, error: 'Vuelve a entrar: la clave o la sesión no valen.' });
        }
        if (!limitar('__casaHits', ip, 900, HORA)) return json(429, { ok: false, error: 'Demasiadas peticiones en esta hora.' });

        const casa = require('./casa');
        const op = `${req.method} ${ruta}`;
        if (op === 'GET /anastasia/casa') return json(200, { ok: true, ...await casa.ficha() });
        if (op === 'POST /anastasia/casa/hablar') return json(200, { ok: true, ...await casa.turno(await leerJson(req)) });
        if (op === 'POST /anastasia/casa/orden') return json(200, { ok: true, ...await casa.orden(await leerJson(req)) });
        if (op === 'POST /anastasia/casa/video') return json(200, { ok: true, sesion: await casa.video() });
        if (op === 'POST /anastasia/casa/accion') return json(200, { ok: true, ...await casa.accion(await leerJson(req)) });
        if (op === 'GET /anastasia/casa/ropa') {
            const p = (url.searchParams.has('cine') ? casa.retratoCine : url.searchParams.has('hd') ? casa.retratoHd : casa.prenda)(url.searchParams.get('id'));
            if (!p) return json(404, { ok: false, error: 'Esa foto todavía no está lista.' });
            res.writeHead(200, { 'Content-Type': p.tipo, 'Content-Length': p.datos.length, 'Cache-Control': 'private, no-cache' });
            return res.end(p.datos);
        }
        if (op === 'GET /anastasia/casa/clip') {
            const f = casa.clip(url.searchParams.get('id'), url.searchParams.get('n'));
            if (!f) return json(404, { ok: false, error: 'Ese vídeo todavía no está listo.' });
            res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': fs.statSync(f).size, 'Cache-Control': 'private, max-age=31536000, immutable' });
            return fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
        }
        if (op === 'GET /anastasia/casa/voz') {
            const wav = await casa.voz(url.searchParams.get('id'), url.searchParams.get('n'));
            res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' });
            return res.end(wav);
        }
        return json(404, { ok: false, error: 'No existe.' });
    } catch (e) {
        if (!e.codigo) console.warn('[CASA]', e.message);
        if (res.headersSent) return res.end();
        return json(e.codigo || 500, { ok: false, error: e.codigo ? e.message : 'Algo ha fallado en el servidor.' });
    }
}

module.exports = { esRuta, manejar };
