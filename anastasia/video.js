/**
 * VÍDEO DE ANASTASIA — Simli convierte su voz en vídeo en directo con su cara y los labios sincronizados.
 * La clave (SIMLI_API_KEY) se queda en el servidor: al navegador solo llega un pase de un uso.
 * Sin clave, sin cara o si Simli falla, la llamada usa la foto animada.
 * Sus normas no admiten contenido sugerente: lo íntimo se queda fuera (campo "intimo" en casa.js).
 */
'use strict';

const API = 'https://api.simli.ai';
const USD_MIN = +(process.env.SIMLI_USD_MIN || 0.01);
const conectada = () => !!process.env.SIMLI_API_KEY;

async function pedir(ruta, opciones, plazo) {
    const r = await fetch(API + ruta, { ...opciones, signal: AbortSignal.timeout(plazo), headers: { ...opciones.headers, 'x-simli-api-key': process.env.SIMLI_API_KEY } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`Simli ${r.status}: ${JSON.stringify(d.detail || d).slice(0, 200)}`), { estado: r.status });
    return d;
}

async function abrir(cara) {
    const d = await pedir('/compose/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Se corta sola a los 10 min sin hablar y a la hora de llamada, por si se queda abierta
        body: JSON.stringify({ faceId: cara, handleSilence: true, maxSessionLength: 3600, maxIdleTime: 600, streaming_width: 768, streaming_height: 1366 })
    }, 8000);
    if (!d.session_token) throw new Error('Simli no dio el pase');
    return d.session_token;
}

// Crea su cara de vídeo a partir de un retrato. Gasta una creación del plan y tarda unas 4 horas.
async function grabar({ datos, tipo }, nombre) {
    const f = new FormData();
    f.append('image', new Blob([datos], { type: tipo }), 'retrato.' + tipo.split('/')[1]);
    const d = await pedir('/faces/trinity?face_name=' + encodeURIComponent(nombre), { method: 'POST', body: f }, 180000);
    if (!d.face_id) throw new Error('Simli no devolvió la cara');
    return d.face_id;
}

// 'lista' | 'fallo' | 'haciendo'
async function comoVa(cara) {
    const d = await pedir('/faces/trinity/generation_status?face_id=' + encodeURIComponent(cara), {}, 8000);
    return d.status === 'completed' ? 'lista' : d.status === 'failed' ? 'fallo' : 'haciendo';
}

module.exports = { conectada, abrir, grabar, comoVa, coste: segundos => segundos / 60 * USD_MIN };
