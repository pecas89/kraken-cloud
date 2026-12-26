/**
 * LA CABEZA — con qué piensa cada una: Gemini o Claude, las dos por Vertex y con el proyecto de esa IA. El resto del molde no sabe cuál es.
 * pensar({ sistema, texto, esquema }) → { dato, usd }. esquema: JSON Schema normal, con additionalProperties: false en cada objeto.
 */
'use strict';

const mayus = s => { if (!s || typeof s !== 'object') return s; if (Array.isArray(s)) return s.map(mayus); const r = {}; for (const [k, v] of Object.entries(s)) if (k !== 'additionalProperties') r[k] = k === 'type' ? String(v).toUpperCase() : k === 'enum' || k === 'required' ? v : mayus(v); return r; };
const lee = t => { try { return JSON.parse(t); } catch (e) { throw new Error('la respuesta llegó cortada'); } };

function gemini(ficha, { generar }) {
    return async ({ sistema, texto, esquema }) => {
        const r = await generar({ clave: 'molde-' + ficha.id, modelos: [ficha.cabeza.modelo], precio: ficha.cabeza.precio, plazoMs: 90000, rutaMs: 60000, cuerpo: () => ({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: texto }] }], generationConfig: { maxOutputTokens: 12288, responseMimeType: 'application/json', responseSchema: mayus(esquema), thinkingConfig: { thinkingLevel: 'LOW' } } }) });
        if (!r.ok) throw new Error('la IA no contesta'); return { dato: lee(r.partes.filter(p => !p.thought).map(p => p.text || '').join('')), usd: r.usd || 0 };
    };
}
/** Claude en Vertex. El paquete solo se carga si una ficha lo pide: npm install @anthropic-ai/vertex-sdk */
function claude(ficha, { cliente } = {}) {
    let c = cliente; const [entra, sale] = ficha.cabeza.precio;
    return async ({ sistema, texto, esquema }) => {
        if (!c) { const { AnthropicVertex } = require('@anthropic-ai/vertex-sdk'); c = new AnthropicVertex({ projectId: ficha.proyecto, region: process.env.CLAUDE_REGION || 'global' }); }
        const r = await c.messages.create({ model: ficha.cabeza.modelo, max_tokens: 16000, system: sistema, messages: [{ role: 'user', content: texto }], output_config: { effort: 'medium', format: { type: 'json_schema', schema: esquema } } });
        const u = r.usage || {}, usd = ((u.input_tokens || 0) * entra + (u.output_tokens || 0) * sale) / 1e6;
        if (r.stop_reason !== 'end_turn') throw Object.assign(new Error(r.stop_reason === 'refusal' ? 'la IA no ha querido contestar a eso' : 'la respuesta no llegó entera'), { usd });
        return { dato: lee(r.content.filter(b => b.type === 'text').map(b => b.text).join('')), usd };
    };
}
/** Con qué busca en internet. Siempre Gemini con Google, piense con quien piense. fuentes: lo que ha leído de verdad. */
function buscador(ficha, { generar = o => require('../anastasia/vertex').generar(o) } = {}) {
    return async q => {
        const g = ficha.cabeza.quien === 'gemini' ? ficha.cabeza : require('./ficha').CABEZAS.gemini, r = await generar({ clave: 'molde-busca-' + ficha.id, modelos: [g.modelo], precio: g.precio, plazoMs: 25000, cuerpo: () => ({ contents: [{ role: 'user', parts: [{ text: `Hoy es ${new Date().toLocaleDateString('es-ES', { timeZone: 'Europe/Rome', dateStyle: 'full' })}. Busca en internet y contesta en español, en menos de 150 palabras, con datos concretos. Si no lo encuentras, dilo. Pregunta: ${q}` }] }], tools: [{ googleSearch: {} }], generationConfig: { maxOutputTokens: 6000 } }) });
        const f = r.fuentes || {}, usd = (r.usd || 0) + .014 * (f.webSearchQueries || []).length; if (!r.ok) throw Object.assign(new Error('no ha podido buscar'), { usd });
        return { texto: r.partes.filter(p => !p.thought).map(p => p.text || '').join('').trim().slice(0, 2000), fuentes: (f.groundingChunks || []).map(c => c.web).filter(w => w && /^https:\/\//.test(w.uri || '')).slice(0, 4).map(w => ({ titulo: String(w.title || 'Fuente').slice(0, 60), url: w.uri })), usd };
    };
}
module.exports = { buscador, gemini, claude, crear: (ficha, con = {}) => ficha.cabeza.quien === 'claude' ? claude(ficha, con) : gemini(ficha, { generar: con.generar || (o => require('../anastasia/vertex').generar(o)) }), _test: { mayus } };
