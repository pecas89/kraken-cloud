/**
 * VÍDEO DE ANASTASIA — abre una sesión de Simli (avatar en directo con su cara y los labios sincronizados).
 * La clave se queda en el servidor: al navegador solo llega un pase de un uso.
 *   SIMLI_API_KEY  clave de la cuenta
 *   SIMLI_CARAS    "abrigo:<id de cara>,rojo:<id de cara>" (una cara por prenda; un id suelto vale como "abrigo")
 * Sin esas dos variables la llamada usa la foto animada, como siempre.
 */
'use strict';

const USD_MIN = +(process.env.SIMLI_USD_MIN || 0.01);
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function caras() {
    const r = {};
    for (const x of (process.env.SIMLI_CARAS || '').split(',')) {
        const [a, b] = x.trim().split(':').map(y => y.trim());
        if (ID.test(b || a)) r[b ? a : 'abrigo'] = b || a;
    }
    return r;
}
const hay = ropa => !!process.env.SIMLI_API_KEY && Object.hasOwn(caras(), ropa);

async function abrir(ropa) {
    if (!hay(ropa)) return null;
    const r = await fetch('https://api.simli.ai/compose/token', {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', 'x-simli-api-key': process.env.SIMLI_API_KEY },
        // Se corta sola a los 10 min sin hablar y a la hora de llamada, por si se queda abierta
        body: JSON.stringify({ faceId: caras()[ropa], handleSilence: true, maxSessionLength: 3600, maxIdleTime: 600, streaming_width: 720, streaming_height: 1280 })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.session_token) throw new Error(`Simli ${r.status}: ${JSON.stringify(d.detail || d).slice(0, 160)}`);
    return d.session_token;
}

module.exports = { hay, abrir, coste: segundos => segundos / 60 * USD_MIN };
