/**
 * ANASTASIA EN MOVIMIENTO — seis vídeos de 8 segundos hechos con Veo a partir de un retrato suyo. La página los enlaza
 * según lo que pasa en la llamada. Todos empiezan y acaban en la misma postura, así que encajan entre sí.
 * Se pagan una vez por prenda y se guardan en functions/anastasia_ropa/ (cine-<ropa>…). La lista de gestos es cerrada.
 */
'use strict';

const fs = require('fs');
const vertex = require('./vertex');
const ropero = require('./ropa');

const MODELO = process.env.CASA_MODELO_CINE || 'veo-3.1-fast-generate-001';
const USD_VIDEO = 8 * +(process.env.CASA_CINE_USD_SEG || 0.08);
const CLIPS = {
    quieta: 'She looks at the camera in comfortable silence: natural breathing, blinking, tiny shifts of weight, a slow warm smile, and she tucks a strand of hair behind her ear. Her mouth stays closed.',
    escucha: 'She listens attentively to the person on the call: tilts her head, nods a couple of times, raises her eyebrows with interest and smiles gently. Her mouth stays closed.',
    habla: 'She talks to the camera calmly and affectionately without pausing, with clear natural mouth movement, relaxed hand gestures, blinking and small head movements.',
    animada: 'She talks to the camera in a lively, playful way without pausing, with clear natural mouth movement, expressive hands and a short laugh in the middle.',
    saluda: 'She lights up as the call connects, waves hello with one hand and starts talking cheerfully to the camera.',
    beso: 'She smiles tenderly, blows a kiss to the camera with one hand and gives a soft little laugh.'
};
const COMUN = 'Vertical phone video call with a fictional, AI-generated adult woman in her thirties, tasteful and warm. One continuous photorealistic shot, real skin and hair movement. The phone is fixed: no camera movement, no zoom, no cuts. Framing, clothing, light and background never change. She starts and ends in exactly the same relaxed pose as the reference image. ';
const EVITAR = 'text, subtitles, captions, logos, cuts, camera movement, zoom, extra fingers, distorted face, morphing, other people';

const guion = ropa => ropero.archivoCine(ropa) + '.json';
const cinta = (ropa, n) => `${ropero.archivoCine(ropa)}-${n}.mp4`;
const existe = (ropa, n) => ropero.existe(ropa) && Object.hasOwn(CLIPS, n) && fs.existsSync(cinta(ropa, n));

// { version, clips: { habla: { fase: 'cola'|'rodando'|'lista'|'fallo', op?, a?, intentos, motivo? } } } — en disco: un reinicio no pierde lo pagado
function leer(ropa) {
    try { return JSON.parse(fs.readFileSync(guion(ropa), 'utf8')); } catch (e) { return null; }
}
function escribir(ropa, g) {
    fs.writeFileSync(guion(ropa) + '.tmp', JSON.stringify(g));
    fs.renameSync(guion(ropa) + '.tmp', guion(ropa));
}

function estado(ropa) {
    const g = leer(ropa), c = Object.entries((g && g.clips) || {}), en = (...f) => c.filter(x => f.includes(x[1].fase));
    return {
        ropa, retrato: !!ropero.leerCine(ropa), total: Object.keys(CLIPS).length, precio: +(USD_VIDEO * Object.keys(CLIPS).length).toFixed(2),
        version: g ? g.version : 0, listos: en('lista').map(x => x[0]), haciendo: en('cola', 'rodando').length, fallos: en('fallo').length, motivo: (en('fallo')[0] || [0, {}])[1].motivo || ''
    };
}

function rodar(ropa) {
    const g = leer(ropa) || { version: Date.now(), clips: {} };
    for (const n of Object.keys(CLIPS)) if (!g.clips[n] || g.clips[n].fase === 'fallo') g.clips[n] = { fase: 'cola', intentos: 0 };
    escribir(ropa, g);
}
function borrar(ropa) {
    for (const n of Object.keys(CLIPS)) fs.rmSync(cinta(ropa, n), { force: true });
    fs.rmSync(guion(ropa), { force: true });
}

function motivo(e) {
    if (e.estado === 401 || e.estado === 403) return 'Tu Google Cloud no deja usar Veo con esta cuenta.';
    if (e.estado === 404) return 'Google ya no ofrece este modelo de vídeo.';
    return 'Google no ha aceptado el vídeo.';
}
async function paso(ropa, n, c) {
    if (c.fase === 'cola') {
        const f = ropero.leerCine(ropa), foto = { bytesBase64Encoded: f.datos.toString('base64'), mimeType: f.tipo };
        const r = await vertex.largo(MODELO, 'predictLongRunning', {
            instances: [{ prompt: COMUN + CLIPS[n], image: foto, lastFrame: foto }],
            parameters: { aspectRatio: '9:16', resolution: '720p', durationSeconds: 8, sampleCount: 1, generateAudio: false, personGeneration: 'allow_adult', negativePrompt: EVITAR }
        });
        return { fase: 'rodando', op: r.name, a: Date.now(), intentos: 0 };
    }
    const r = await vertex.largo(MODELO, 'fetchPredictOperation', { operationName: c.op });
    if (!r.done) return Date.now() - c.a > 40 * 60000 ? { fase: 'fallo', motivo: 'Google ha tardado demasiado.' } : c;
    const video = (((r.response || {}).videos) || [])[0];
    if (!video || !video.bytesBase64Encoded) {
        console.warn('[CASA] cine:', n, JSON.stringify(r.error || (r.response || {}).raiMediaFilteredReasons || 'sin vídeo').slice(0, 300));
        return { fase: 'fallo', motivo: 'Google no ha entregado alguno de los vídeos.' };
    }
    fs.writeFileSync(cinta(ropa, n) + '.tmp', Buffer.from(video.bytesBase64Encoded, 'base64'));
    fs.renameSync(cinta(ropa, n) + '.tmp', cinta(ropa, n));
    return { fase: 'lista' };
}

// Encarga lo que esté en cola y recoge lo terminado. De uno en uno: la VM tiene poca memoria.
let mirando = null;
function mirar() {
    return mirando = mirando || (async () => {
        for (const ropa of Object.keys(ropero.ARMARIO)) {
            const g = leer(ropa);
            for (const n of Object.keys((g && g.clips) || {})) {
                const c = g.clips[n];
                if (c.fase !== 'cola' && c.fase !== 'rodando') continue;
                let sigue;
                try { sigue = await paso(ropa, n, c); }
                catch (e) {
                    console.warn('[CASA] cine:', n, e.message);
                    const rotundo = e.estado >= 400 && e.estado < 500 && e.estado !== 429;
                    sigue = rotundo || c.intentos >= 30 ? { fase: 'fallo', motivo: motivo(e) } : { ...c, intentos: c.intentos + 1 };
                }
                const ahora = leer(ropa);
                if (!ahora || ahora.version !== g.version) { fs.rmSync(cinta(ropa, n), { force: true }); break; }   // Pedro los borró mientras tanto
                if (sigue.fase === 'lista') vertex.apuntar(USD_VIDEO);
                g.clips[n] = sigue;
                escribir(ropa, g);
            }
        }
    })().finally(() => { mirando = null; });
}

module.exports = { estado, rodar, borrar, mirar, ruta: (ropa, n) => existe(ropa, n) ? cinta(ropa, n) : null };
