/**
 * ARMARIO DE ANASTASIA — cada prenda se genera una sola vez con Gemini a partir de su retrato y se guarda en
 * functions/anastasia_ropa/. La lista es cerrada a propósito: ropa de diario y elegante, nunca texto libre.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vertex = require('./vertex');

const CARPETA = process.env.ROPA_CARPETA || path.join(__dirname, '..', 'functions', 'anastasia_ropa');
const RETRATO = path.join(__dirname, '..', 'public', 'assets', 'anastasia-casa.jpg');
const MODELOS = (process.env.CASA_MODELOS_FOTO || 'gemini-3.1-flash-image,gemini-2.5-flash-image').split(',').map(x => x.trim()).filter(Boolean);
const PRECIO = [0.5, 60];   // ~0,07 $ por foto

const ARMARIO = {
    abrigo: { nombre: 'Abrigo y cuello alto' },   // el retrato original
    jersey: { nombre: 'Jersey crema', ingles: 'a cosy oversized cream cable-knit sweater' },
    noche: { nombre: 'Vestido negro', ingles: 'an elegant long-sleeved black evening dress with a modest neckline and small pearl earrings' },
    rojo: { nombre: 'Vestido rojo', ingles: 'an elegant deep red long-sleeved dress with a modest neckline' },
    lino: { nombre: 'Camisa de lino', ingles: 'a relaxed white linen button-up shirt' },
    sudadera: { nombre: 'Sudadera gris', ingles: 'a comfortable heather-grey hoodie' }
};
const existe = id => Object.hasOwn(ARMARIO, id);
const archivo = id => path.join(CARPETA, id + '.img');
const hecha = id => existe(id) && (id === 'abrigo' || fs.existsSync(archivo(id)));

const enMarcha = {};
// Devuelve { ok, usd }. Dos peticiones de la misma prenda a la vez comparten la misma generación.
function coser(id) {
    if (hecha(id)) return Promise.resolve({ ok: true, usd: 0 });
    enMarcha[id] = enMarcha[id] || (async () => {
        const foto = fs.readFileSync(RETRATO).toString('base64');
        const r = await vertex.generar({
            clave: 'casa-ropa', modelos: MODELOS, precio: PRECIO, plazoMs: 90000, rutaMs: 45000,
            cuerpo: () => ({
                contents: [{ role: 'user', parts: [
                    { inlineData: { mimeType: 'image/jpeg', data: foto } },
                    { text: `Edit this photo of a fictional, AI-generated adult woman. Change only her clothing: she now wears ${ARMARIO[id].ingles}. Keep everything else identical and in exactly the same position and scale: face, expression, hair, pose, hands, what she holds, framing, background and lighting. Photorealistic, tasteful everyday styling.` }
                ] }],
                generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '3:4' } }
            })
        });
        const im = r.ok && r.partes.find(p => p.inlineData && /^image\/(png|jpeg|webp)$/.test(p.inlineData.mimeType || '') && !p.thought);
        if (!im) { console.warn('[CASA] ropa:', r.error || 'sin imagen'); return { ok: false, usd: r.usd || 0 }; }
        fs.mkdirSync(CARPETA, { recursive: true });
        fs.writeFileSync(archivo(id) + '.tmp', Buffer.from(im.inlineData.data, 'base64'));
        fs.renameSync(archivo(id) + '.tmp', archivo(id));
        return { ok: true, usd: r.usd };
    })().finally(() => { delete enMarcha[id]; });
    return enMarcha[id];
}

function leer(id) {
    if (!hecha(id)) return null;
    const datos = fs.readFileSync(id === 'abrigo' ? RETRATO : archivo(id));
    const tipo = datos[0] === 0x89 ? 'image/png' : datos.toString('latin1', 0, 4) === 'RIFF' ? 'image/webp' : 'image/jpeg';
    return { datos, tipo };
}
const tirar = id => { if (existe(id) && id !== 'abrigo') fs.rmSync(archivo(id), { force: true }); };

module.exports = { ARMARIO, existe, hecha, coser, leer, tirar };
