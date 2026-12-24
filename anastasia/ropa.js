/**
 * ARMARIO DE ANASTASIA — conjuntos ya dibujados para su escritorio: la foto public/assets/anastasia-pc[-<id>].jpg y sus vídeos en
 * public/assets/anastasia/<id>/ (deploy/estudio/). Cambiarse no cuesta nada. La lista es cerrada a propósito: ropa de diario y
 * elegante, nunca texto libre. Los retratos con Gemini solo sirven para los vídeos de pago (Simli y Veo).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vertex = require('./vertex');

const CARPETA = process.env.ROPA_CARPETA || path.join(__dirname, '..', 'functions', 'anastasia_ropa');
const PUBLICO = path.join(__dirname, '..', 'public', 'assets');
const MODELOS = (process.env.CASA_MODELOS_FOTO || 'gemini-3.1-flash-image,gemini-2.5-flash-image').split(',').map(x => x.trim()).filter(Boolean);
const PRECIO = [0.5, 60];   // ~0,07 $ por foto

const ARMARIO = {
    abrigo: { nombre: 'Abrigo y cuello alto', ingles: 'a fine black turtleneck under a tailored taupe wool blazer' },
    rojo: { nombre: 'Vestido rojo', ingles: 'an elegant deep red long-sleeved knit dress with a high neckline' },
    noche: { nombre: 'Vestido negro', ingles: 'an elegant long-sleeved black evening dress with a modest neckline and small pearl earrings' },
    jersey: { nombre: 'Jersey crema y vaqueros', ingles: 'a cosy oversized cream cable-knit sweater and blue jeans' },
    salon: { nombre: 'En casa, en el salón', ingles: 'a soft beige knitted lounge set with long sleeves', sitio: 'salon' }
};
const suyo = (id, n) => Object.hasOwn(ARMARIO, id) && fs.existsSync(path.join(PUBLICO, 'anastasia', id, n + '.webm'));
const existe = id => id === 'abrigo' || suyo(id, 'calla');       // un conjunto entra en el armario cuando están sus clips
// Lo que sabe hacer con el cuerpo: { id: { que, de: 'mesa'|'pie', clips, musica?, solo? } }. Un gesto cuenta cuando ese conjunto tiene todos sus vídeos.
const GESTOS = JSON.parse(fs.readFileSync(path.join(PUBLICO, 'anastasia-gestos.json'), 'utf8'));
const sabe = (id, g) => Object.hasOwn(GESTOS, g) && [...Object.keys(GESTOS[g].clips), ...(GESTOS[g].de === 'pie' ? ['levanta', 'sienta'] : [])].every(n => suyo(id, n));
const enCasa = id => (ARMARIO[id] || {}).sitio === 'salon';
const armario = () => Object.entries(ARMARIO).filter(([id]) => module.exports.existe(id)).map(([id, x]) => ({ id, nombre: x.nombre, gestos: Object.keys(GESTOS).filter(g => module.exports.sabe(id, g)) }));
const RETRATO = path.join(PUBLICO, 'anastasia-pc.jpg');

const enMarcha = {};
// Genera una foto y la guarda. Devuelve { ok, usd }. Dos peticiones iguales a la vez comparten la misma generación.
function generar(destino, referencia, texto, tamano) {
    enMarcha[destino] = enMarcha[destino] || (async () => {
        const r = await vertex.generar({
            clave: 'casa-ropa', modelos: MODELOS, precio: PRECIO, plazoMs: 150000, rutaMs: 75000,
            cuerpo: (modelo, via) => ({
                contents: [{ role: 'user', parts: [{ inlineData: { mimeType: referencia.tipo, data: referencia.datos.toString('base64') } }, { text: texto }] }],
                generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '3:4', ...tamano(modelo, via) } }
            })
        });
        const im = r.ok && r.partes.find(p => p.inlineData && /^image\/(png|jpeg|webp)$/.test(p.inlineData.mimeType || '') && !p.thought);
        if (!im) { console.warn('[CASA] foto:', r.error || 'sin imagen'); return { ok: false, usd: r.usd || 0 }; }
        fs.mkdirSync(CARPETA, { recursive: true });
        fs.writeFileSync(destino + '.tmp', Buffer.from(im.inlineData.data, 'base64'));
        fs.renameSync(destino + '.tmp', destino);
        return { ok: true, usd: r.usd };
    })().finally(() => { delete enMarcha[destino]; });
    return enMarcha[destino];
}
// Retrato nítido de cintura para arriba, del que sale el vídeo. El original tiene la cara a unos 80 píxeles.
const archivoHd = id => path.join(CARPETA, 'hd-' + id + '.img');
const retratar = id => generar(archivoHd(id), abrirFoto(id !== 'abrigo' && fs.existsSync(archivoHd('abrigo')) ? archivoHd('abrigo') : RETRATO),
    `Create a new high-resolution, photorealistic portrait photograph of the same fictional, AI-generated adult woman. Keep her exact identity: face shape, blue eyes, long wavy blonde hair and natural makeup. She faces the camera directly, centred and framed from the hips up, shoulders relaxed, empty hands both fully visible and resting loosely in front of her, mouth closed with a slight warm smile. She wears ${ARMARIO[id].ingles}. Background: a cosy living room in warm evening light, softly out of focus. Real skin texture, sharp focus on the eyes, 50 mm lens, soft window light. Tasteful everyday styling, no text, nothing covering her face or hands.`,
    // Simli admite hasta 5 MB: 2K solo donde se puede pedir JPEG
    (modelo, via) => /^gemini-2\.5/.test(modelo) ? {} : via === 'vertex' ? { imageSize: '2K', imageOutputOptions: { mimeType: 'image/jpeg', compressionQuality: 92 } } : { imageSize: '1K' });

// Retrato vertical, encuadrado como una videollamada: es el primer y el último fotograma de sus vídeos (anastasia/cine.js).
const archivoCine = id => path.join(CARPETA, 'cine-' + id);
const posar = id => generar(archivoCine(id) + '.img', abrirFoto([archivoCine('abrigo') + '.img', archivoHd('abrigo')].find(f => id !== 'abrigo' && fs.existsSync(f)) || RETRATO),
    `Create a new photorealistic vertical photograph of the same fictional, AI-generated adult woman, as seen on a phone video call. Keep her exact identity: face shape, blue eyes, long wavy blonde hair and natural makeup. She faces the camera directly and is centred, framed from the thighs up, with her head in the upper third of the picture. Relaxed shoulders, both hands empty and resting loosely in front of her waist, lips closed in a slight warm smile. She wears ${ARMARIO[id].ingles}. Background: a cosy living room in warm evening light, softly out of focus. Real skin texture, sharp eyes, soft window light. Tasteful everyday styling, no text, nothing covering her face or hands.`,
    (modelo, via) => ({ aspectRatio: '9:16', ...(/^gemini-2\.5/.test(modelo) ? {} : via === 'vertex' ? { imageSize: '2K', imageOutputOptions: { mimeType: 'image/jpeg', compressionQuality: 92 } } : { imageSize: '1K' }) }));

function abrirFoto(ruta) {
    const datos = fs.readFileSync(ruta);
    return { datos, tipo: datos[0] === 0x89 ? 'image/png' : datos.toString('latin1', 0, 4) === 'RIFF' ? 'image/webp' : 'image/jpeg' };
}
const leerHd = id => existe(id) && fs.existsSync(archivoHd(id)) ? abrirFoto(archivoHd(id)) : null;
const leerCine = id => existe(id) && fs.existsSync(archivoCine(id) + '.img') ? abrirFoto(archivoCine(id) + '.img') : null;

module.exports = { ARMARIO, GESTOS, existe, sabe, enCasa, armario, retratar, posar, leerHd, leerCine, archivoCine };
