/**
 * La parte lenta de su cabeza: un modelo de texto que piensa más que la voz. La voz sigue hablando mientras tanto.
 *   preguntar({ sistema, texto, json })  → { ok, texto | datos, usd } o { ok: false, error }
 */
'use strict';

const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const MODELO = process.env.VALENTINA_MODELO_PENSAR || 'gemini-helium';
const PRECIO = [+(process.env.VALENTINA_PENSAR_IN || 1.5), +(process.env.VALENTINA_PENSAR_OUT || 7.5)];   // $ por millón de tokens

function pensador({ clave = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY, pide = fetch, modelo = MODELO, plazo = 40000 } = {}) {
    return async function preguntar({ sistema, texto, json = false, tope = 2500 }) {
        try {
            const r = await pide(`${API}${modelo}:generateContent`, {
                method: 'POST', signal: AbortSignal.timeout(plazo), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
                body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: texto }] }], generationConfig: { maxOutputTokens: tope, ...(json && { responseMimeType: 'application/json' }) } })
            });
            const d = await r.json().catch(() => ({})), u = d.usageMetadata || {};
            const usd = ((u.promptTokenCount || 0) * PRECIO[0] + ((u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)) * PRECIO[1]) / 1e6;
            if (!r.ok) return { ok: false, usd, error: `Google ${r.status}` };
            const t = (((d.candidates || [])[0] || {}).content || { parts: [] }).parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
            if (!t) return { ok: false, usd, error: 'respuesta vacía' };
            if (!json) return { ok: true, usd, texto: t };
            try { return { ok: true, usd, datos: JSON.parse(t.replace(/^```(?:json)?|```$/g, '')) }; } catch (e) { return { ok: false, usd, error: 'respuesta que no se entiende' }; }
        } catch (e) { return { ok: false, usd: 0, error: e.name === 'TimeoutError' ? 'ha tardado demasiado' : 'sin conexión' }; }
    };
}

module.exports = { pensador };
