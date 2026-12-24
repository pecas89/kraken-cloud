'use strict';
// node --test anastasia/vertex.test.js   (sin red: Google está simulado)
const test = require('node:test');
const assert = require('node:assert');
const store = require('../functions/firestore_store');
store.loadCredentialJson = () => null;
const os = require('os'), path = require('path'), fs = require('fs');
process.env.VERTEX_GASTO_ARCHIVO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gasto-')), 'gasto.json');
Object.assign(process.env, { GEMINI_AI_STUDIO_KEY: 'falsa', PREFERIR_STUDIO: '1' }); delete process.env.VERTEX_PROYECTO;
const vertex = require('./vertex');

const linea = x => 'data: ' + JSON.stringify(x) + '\r\n\r\n', texto = t => ({ candidates: [{ content: { parts: [{ text: t }] } }] });
// Un cuerpo que llega cortado por cualquier sitio, también en medio de una letra con tilde
const flujo = (todo, corte, rompe) => { const b = Buffer.from(todo); let i = 0; return new Response(new ReadableStream({ pull(c) { if (i < b.length) c.enqueue(b.subarray(i, i += corte)); else if (rompe) c.error(new Error('se cortó')); else c.close(); } })); };
const pide = (alLlegar, clave) => vertex.generar({ clave, modelos: ['uno', 'dos'], cuerpo: m => ({ m }), precio: [1, 1], alLlegar });

test('por trozos: avisa de cada uno, junta todo y cuenta el gasto', async () => {
    let url;
    global.fetch = async u => { url = u; return flujo(linea(texto('{"a":"ñand')) + linea(texto('ú"}')) + linea({ usageMetadata: { promptTokenCount: 1e6 } }), 7); };
    const llega = [], r = await pide(p => llega.push(p[0].text), 'a');
    assert.match(url, /uno:streamGenerateContent\?alt=sse$/);
    assert.deepEqual(llega, ['{"a":"ñand', 'ú"}']); assert.equal(r.ok, true); assert.equal(r.partes.map(p => p.text).join(''), '{"a":"ñandú"}'); assert.equal(r.usd, 1);
});

test('si un modelo no sabe por trozos prueba el siguiente, pero no repite lo que ya ha empezado a decir', async () => {
    const urls = [];
    global.fetch = async u => { urls.push(u); return /uno/.test(u) ? new Response('{"error":{"message":"no"}}', { status: 400 }) : flujo(linea(texto('hola')), 50, true); };
    const llega = [], r = await pide(p => llega.push(p[0].text), 'b');
    assert.equal(urls.length, 2); assert.deepEqual(llega, ['hola']); assert.equal(r.ok, false); assert.equal(r.empezado, true);
    global.fetch = async u => { urls.push(u); return new Response(JSON.stringify(texto('entera'))); };
    const e = await pide(undefined, 'c');
    assert.equal(e.partes[0].text, 'entera'); assert.match(urls.at(-1), /:generateContent$/);
});
