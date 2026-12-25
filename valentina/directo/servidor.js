/**
 * VALENTINA EN DIRECTO — sirve su página y une el navegador de Pedro con su cabeza (../cabeza.js).
 *   VALENTINA_LLAVE=… GEMINI_API_KEY=… node valentina/directo/servidor.js
 * La clave de Gemini se queda aquí: al navegador solo le llega la voz. Sin VALENTINA_LLAVE no arranca, para que nadie más hable con ella ni gaste.
 *
 * Por el enchufe /voz van trozos de sonido en binario (él: PCM 16 bits a 16 kHz; ella: a 24 kHz) y avisos en JSON.
 */
'use strict';

const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Cabeza } = require('../cabeza');
const { Memoria } = require('../memoria');

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.webm': 'video/webm', '.webmanifest': 'application/manifest+json' };
const WEB = path.join(__dirname, 'web'), CALLADOS = 45000, MAXIMO = 55 * 60000;
const igual = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

function crear({ llave = process.env.VALENTINA_LLAVE, nueva, medios = process.env.VALENTINA_MEDIOS || path.join(__dirname, 'medios') } = {}) {
    if (!llave || llave.length < 6) throw new Error('Falta VALENTINA_LLAVE, de seis caracteres o más.');
    // Una sola memoria para todas las llamadas: al volver a llamar enseguida, la anterior puede estar aún repasándose
    if (!nueva) { const memoria = new Memoria(); nueva = () => new Cabeza({ memoria }); }
    let actual = null, fallos = 0, castigo = 0;

    const servidor = http.createServer((q, r) => {
        const ruta = decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html');
        const [raiz, nombre] = ruta.startsWith('/medios/') ? [medios, ruta.slice(8)] : [WEB, ruta.slice(1)];
        const cabeceras = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' };
        if (!/^[\w-]+\.\w+$/.test(nombre) || !TIPOS[path.extname(nombre)]) { r.writeHead(404, cabeceras); return r.end(); }
        fs.readFile(path.join(raiz, nombre), (e, d) => {
            if (e) { r.writeHead(404, cabeceras); return r.end(); }
            r.writeHead(200, { ...cabeceras, 'Content-Type': TIPOS[path.extname(nombre)], 'Cache-Control': raiz === medios ? 'private, max-age=86400' : 'no-cache' }); r.end(d);
        });
    });

    const enchufes = new WebSocketServer({ server: servidor, path: '/voz', maxPayload: 64 * 1024 });
    enchufes.on('connection', ws => {
        let cabeza = null, dentro = false, callados = null;
        const di = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
        const fuera = motivo => { di({ tipo: 'fuera', motivo }); ws.close(1000); };
        const sinLlave = setTimeout(() => ws.close(1008), 10000), tope = setTimeout(() => fuera('Llevamos casi una hora. Vuelve a llamarme cuando quieras.'), MAXIMO);
        const cuenta = () => { clearTimeout(callados); callados = setTimeout(() => cabeza && cabeza.silencio(), CALLADOS); };

        async function entrar(m) {
            if (Date.now() < castigo) return fuera('Demasiados intentos. Espera un minuto.');
            if (!igual(m.llave || '', llave)) { if (++fallos >= 5) { castigo = Date.now() + 60000; fallos = 0; } return fuera('Esa no es la llave.'); }
            clearTimeout(sinLlave); dentro = true; fallos = 0;
            if (actual) actual();                       // si se quedó abierta en otro sitio, manda la última
            const esta = cabeza = nueva(); actual = () => fuera('Has abierto la llamada en otro sitio.'); ws.suya = actual;
            cabeza.on('voz', b => { clearTimeout(callados); if (ws.readyState === 1) ws.send(b); });
            cabeza.on('callate', () => di({ tipo: 'callate' }));
            cabeza.on('gesto', g => di({ tipo: 'gesto', ...g }));
            cabeza.on('dice', texto => di({ tipo: 'dice', texto }));
            cabeza.on('oye', texto => { clearTimeout(callados); di({ tipo: 'oye', texto }); });
            cabeza.on('fin', () => { di({ tipo: 'fin' }); cuenta(); });
            cabeza.on('aviso', texto => { console.warn('Valentina:', texto); di({ tipo: 'aviso', texto }); });
            cabeza.on('repasada', r => console.log('Valentina ha repasado la conversación:', JSON.stringify(r)));
            cabeza.on('cerrada', motivo => { if (cabeza === esta) { cabeza = null; fuera(motivo === 'colgada' ? '' : 'Se ha cortado. Vuelve a llamarme.'); } });
            try { await cabeza.conectar(); di({ tipo: 'dentro' }); }
            catch (e) { console.error('Valentina no puede conectarse:', e.message); cabeza = null; fuera(/tope de gasto/.test(e.message) ? 'Por hoy ya hemos hablado bastante: se ha llegado al tope de gasto.' : 'No he podido conectarme. Prueba en un rato.'); }
        }
        ws.on('message', (d, binario) => {
            if (binario) { if (cabeza) cabeza.oir(d); return; }
            let m; try { m = JSON.parse(d); } catch (e) { return; }
            if (!dentro) { if (m.tipo === 'llave') entrar(m); return; }
            if (m.tipo === 'escribe' && cabeza) { clearTimeout(callados); cabeza.escribir(m.texto); }
            if (m.tipo === 'colgar' && cabeza) cabeza.colgar();
        });
        ws.on('close', () => { [sinLlave, tope, callados].forEach(clearTimeout); if (actual === ws.suya) actual = null; if (cabeza) { const c = cabeza; cabeza = null; c.colgar(); } });
        ws.on('error', () => { });
    });
    servidor.despedir = () => { if (actual) actual(); servidor.close(); };   // Google apaga la máquina: se cuelga bien, para que guarde el resumen
    return servidor;
}

module.exports = { crear };
if (require.main === module) { const p = +(process.env.PORT || 8080); const s = crear(); s.listen(p, () => console.log('Valentina en directo en el puerto', p)); process.on('SIGTERM', () => { s.despedir(); setTimeout(() => process.exit(0), 8000); }); }
