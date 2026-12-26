/**
 * Rutas de la llamada con Anastasia (las monta functions/autonomous_daemon_runner.js).
 *   GET  /llamada, /casa            páginas (también en Firebase Hosting): la llamada y la casa en 3D
 *   GET  /anastasia/entrada         ¿se puede entrar con Google? (configuración pública)
 *   POST /anastasia/entrada         { idToken } -> { sesion }
 *   GET  /anastasia/casa            memoria y ajustes
 *   POST /anastasia/casa/hablar     { tipo: 'saludo'|'texto'|'audio'|'foto'|'sigue'|'silencio', texto?, audio? (WAV en base64), foto?, camara? (JPEG), vivo?, modo?: 'oido'|'mensajes' }
 *                                   con vivo, una línea JSON por trozo en cuanto se puede decir y al final { fin }
 *   POST /anastasia/casa/orden      { id, si } confirma o descarta la orden que ella ha preparado
 *   GET  /anastasia/casa/voz?id=&n= WAV de un trozo de una respuesta (con &vivo=1, PCM según llega)
 *   GET  /anastasia/casa/ropa?id=&hd=1 su retrato para los vídeos de pago (Simli; con &cine=1, Veo)
 *   GET  /anastasia/casa/clip?id=&n= uno de los vídeos de Veo
 *   GET  /anastasia/casa/mesa       ?activo&marco -> gráfico, niveles, noticias, bróker y estrategias de la empresa que analizan
 *   POST /anastasia/casa/su-video   un vídeo que le enseña Pedro (el archivo tal cual, 14 MB) -> lo ve mientras habláis
 *   GET  /anastasia/casa/hogar      quién está en la casa, dónde y su agenda
 *   GET  /anastasia/casa/tareas     ¿ha terminado algo que hacía mientras hablabais?
 *   POST /anastasia/casa/video      -> { sesion } pase para el vídeo en directo (null: usar la foto animada)
 *   POST /anastasia/casa/accion     { accion, ... }
 * Todo salvo la página y la entrada exige x-kraken-token (clave de mando o sesión de Google).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const ropero = require('./ropa');
const PUBLICO = path.join(__dirname, '..', 'public');
const ESTATICOS = {
    '/llamada': ['llamada.html', 'text/html; charset=utf-8'],
    '/llamada.html': ['llamada.html', 'text/html; charset=utf-8'],
    '/casa': ['casa.html', 'text/html; charset=utf-8'],
    '/casa.html': ['casa.html', 'text/html; charset=utf-8'],
    '/assets/casa-3d.js': ['assets/casa-3d.js', 'text/javascript; charset=utf-8'],
    '/assets/casa-hogar.js': ['assets/casa-hogar.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-casa.jpg': ['assets/anastasia-casa.jpg', 'image/jpeg'],
    '/assets/anastasia-viva.js': ['assets/anastasia-viva.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-cine.js': ['assets/anastasia-cine.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-cara.js': ['assets/anastasia-cara.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-mesa.js': ['assets/anastasia-mesa.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-salida.js': ['assets/anastasia-salida.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-voz.js': ['assets/anastasia-voz.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-gestos.json': ['assets/anastasia-gestos.json', 'application/json; charset=utf-8'],
    '/assets/anastasia-cuerpo.js': ['assets/anastasia-cuerpo.js', 'text/javascript; charset=utf-8'],
    '/assets/anastasia-video.js': ['assets/anastasia-video.js', 'text/javascript; charset=utf-8'],
    '/assets/simli-client.js': ['assets/simli-client.js', 'text/javascript; charset=utf-8'],
    '/llamada-sw.js': ['llamada-sw.js', 'text/javascript; charset=utf-8'],
    '/llamada.webmanifest': ['llamada.webmanifest', 'application/manifest+json'],
    '/assets/anastasia-icono-192.png': ['assets/anastasia-icono-192.png', 'image/png'],
    '/assets/anastasia-icono-512.png': ['assets/anastasia-icono-512.png', 'image/png']
};
// Las fotos y los vídeos de cada conjunto, según lo que haya en la carpeta al arrancar
for (const id of Object.keys(ropero.ARMARIO)) {
    const foto = `assets/anastasia-pc${id === 'abrigo' ? '' : '-' + id}.jpg`, carpeta = path.join(PUBLICO, 'assets/anastasia', id);
    if (fs.existsSync(path.join(PUBLICO, foto))) ESTATICOS['/' + foto] = [foto, 'image/jpeg'];
    if (fs.existsSync(carpeta)) for (const f of fs.readdirSync(carpeta)) if (/^\w+\.webm$/.test(f)) ESTATICOS[`/assets/anastasia/${id}/${f}`] = [`assets/anastasia/${id}/${f}`, 'video/webm'];
}
// La casa en 3D (deploy/estudio/casa3d)
const TIPOS = { js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', glb: 'model/gltf-binary', hdr: 'application/octet-stream', webp: 'image/webp', jpg: 'image/jpeg' }, CASA3D = path.join(PUBLICO, 'assets/casa3d');
if (fs.existsSync(CASA3D)) for (const f of fs.readdirSync(CASA3D)) if (TIPOS[f.split('.').pop()]) ESTATICOS['/assets/casa3d/' + f] = ['assets/casa3d/' + f, TIPOS[f.split('.').pop()]];
ESTATICOS['/assets/anastasia/musica.webm'] = ['assets/anastasia/musica.webm', 'video/webm'];
const MAX_CUERPO = 3 * 1024 * 1024;   // ~25 s de WAV 16 kHz mono en base64, con margen
const HORA = 60 * 60 * 1000;

const esRuta = ruta => Object.hasOwn(ESTATICOS, ruta) || ruta === '/anastasia/entrada' || ruta === '/anastasia/casa' || ruta.startsWith('/anastasia/casa/');

function leerVideo(req, tope) {
    return new Promise((ok, mal) => { const t = []; let n = 0; req.on('data', c => { n += c.length; if (n <= tope) t.push(c); else t.length = 0; }); req.on('end', () => n > tope ? mal(Object.assign(new Error('Ese vídeo pesa demasiado: 14 MB como mucho. Recórtalo o pásale uno más corto.'), { codigo: 413 })) : ok(Buffer.concat(t))); req.on('error', mal); });
}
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
            res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=(self)');
            if (ruta === '/llamada') res.setHeader('X-Frame-Options', 'SAMEORIGIN');      // la casa la abre dentro; ninguna otra página puede
            res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');   // Firebase Authentication necesita saber el origen
            res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': datos.length, 'Cache-Control': tipo === 'video/webm' || url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache' });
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
        if (op === 'POST /anastasia/casa/hablar') {
            const { vivo, ...peticion } = await leerJson(req);
            if (!vivo) return json(200, { ok: true, ...await casa.turno(peticion) });
            const linea = x => { if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); res.write(JSON.stringify(x) + '\n'); };
            try { const fin = await casa.turno(peticion, linea); linea({ fin }); }
            catch (e) { if (!res.headersSent) throw e; if (!e.codigo) console.warn('[CASA]', e.message); linea({ error: e.codigo ? e.message : 'Algo ha fallado en el servidor.', codigo: e.codigo || 500 }); }
            return res.end();
        }
        if (op === 'GET /anastasia/casa/hogar') return json(200, { ok: true, ...await casa.suCasa() });
        if (op === 'POST /anastasia/casa/parte') { casa.parte(await leerJson(req)); return json(200, { ok: true }); }
        if (op === 'GET /anastasia/casa/mensajes') return json(200, { ok: true, ...await casa.mensajes() });
        if (op === 'POST /anastasia/casa/orden') return json(200, { ok: true, ...await casa.orden(await leerJson(req)) });
        if (op === 'GET /anastasia/casa/mesa') return json(200, { ok: true, ...await casa.pantalla(url.searchParams.get('activo') || '', url.searchParams.get('marco') || '') });
        if (op === 'POST /anastasia/casa/su-video') return json(200, { ok: true, ...await casa.suVideo(await leerVideo(req, require('./videos').MAX_ARCHIVO), String(req.headers['content-type'] || '').split(';')[0]) });
        if (op === 'GET /anastasia/casa/tareas') return json(200, { ok: true, ...await casa.tareas() });
        if (op === 'POST /anastasia/casa/video') return json(200, { ok: true, sesion: await casa.video() });
        if (op === 'POST /anastasia/casa/accion') return json(200, { ok: true, ...await casa.accion(await leerJson(req)) });
        if (op === 'GET /anastasia/casa/ropa') {
            const p = (url.searchParams.has('cine') ? casa.retratoCine : casa.retratoHd)(url.searchParams.get('id'));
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
        if (op === 'GET /anastasia/casa/voz' && url.searchParams.has('vivo')) {
            const v = await casa.vozViva(url.searchParams.get('id'), url.searchParams.get('n'));
            res.writeHead(200, { 'Content-Type': `audio/L16;rate=${v.hz};channels=1`, 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
            for await (const b of v.trozos) { if (res.destroyed) return; res.write(b); }
            return res.end();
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
