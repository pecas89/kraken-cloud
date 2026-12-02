/**
 * ANASTASIA · cliente de Vertex AI (Gemini pagado con los créditos de Google Cloud, no con AI Studio).
 *
 * - Autentica con la misma cuenta de servicio del proyecto (la del motor), con alcance cloud-platform.
 *   Requisito único en la consola: dar a esa cuenta el rol "Vertex AI User" (roles/aiplatform.user).
 * - Lleva la cuenta de tokens y del gasto estimado del día y del total, y se frena sola al llegar al tope
 *   (VERTEX_TOPE_DIA_USD, por defecto 6 $/día), así nunca se come los créditos.
 * - Pide respuesta en JSON cuando se le pasa `json: true`.
 *
 * Variables: VERTEX_PROYECTO (por defecto el project_id de la credencial), VERTEX_REGION (global),
 *            VERTEX_MODELO_RAPIDO, VERTEX_MODELO_PROFUNDO, VERTEX_PRECIO_IN / VERTEX_PRECIO_OUT ($ por millón de tokens).
 */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('../functions/firestore_store');

const GASTO_FILE = path.join(__dirname, '..', 'functions', 'anastasia_vertex_gasto.json');

const REGION = process.env.VERTEX_REGION || 'global';
const MODELOS = {
    rapido: (process.env.VERTEX_MODELO_RAPIDO || 'gemini-3-flash-preview,gemini-2.5-flash').split(','),
    profundo: (process.env.VERTEX_MODELO_PROFUNDO || 'gemini-3-pro-preview,gemini-2.5-pro').split(',')
};
// Precio aproximado por millón de tokens (entrada / salida). Ajustable sin tocar código.
const PRECIO = { rapido: [+(process.env.VERTEX_PRECIO_IN || 0.75), +(process.env.VERTEX_PRECIO_OUT || 3.75)], profundo: [2.5, 15] };
const TOPE_DIA = +(process.env.VERTEX_TOPE_DIA_USD || 6);

const gasto = { dia: new Date().toISOString().slice(0, 10), usdDia: 0, usdTotal: 0, llamadas: 0, tokIn: 0, tokOut: 0, errores: 0, ultimoError: null };
try {
    if (fs.existsSync(GASTO_FILE)) {
        const saved = JSON.parse(fs.readFileSync(GASTO_FILE, 'utf8'));
        if (saved && typeof saved === 'object') Object.assign(gasto, saved);
    }
} catch (e) { }
function guardarGasto() {
    try { const tmp = GASTO_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(gasto)); fs.renameSync(tmp, GASTO_FILE); } catch (e) { }
}
let token = null, tokenExp = 0;
const b64u = x => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

async function getToken() {
    if (token && Date.now() < tokenExp - 60000) return token;
    const cred = store.loadCredentialJson();
    if (!cred || !cred.client_email || !cred.private_key) throw new Error('sin credencial de servicio');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({
        iss: cred.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(cred.private_key);
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + unsigned + '.' + b64u(sig) });
    const j = await r.json();
    if (!j.access_token) throw new Error('token: ' + (j.error_description || j.error || r.status));
    token = j.access_token; tokenExp = Date.now() + (j.expires_in || 3600) * 1000;
    return token;
}

function proyecto() {
    if (process.env.VERTEX_PROYECTO) return process.env.VERTEX_PROYECTO;
    const c = store.loadCredentialJson(); return c && c.project_id;
}

function rodarDia() { const d = new Date().toISOString().slice(0, 10); if (d !== gasto.dia) { gasto.dia = d; gasto.usdDia = 0; } }

/**
 * pregunta({ sistema, usuario, tipo: 'rapido'|'profundo', json: true|false, maxTokens })
 * -> { ok, texto, datos (si json), modelo, usd } o { ok:false, error }
 */
async function pregunta({ sistema, usuario, tipo = 'rapido', json = true, maxTokens = 800 }) {
    rodarDia();
    if (gasto.usdDia >= TOPE_DIA) return { ok: false, error: `tope diario alcanzado (${TOPE_DIA} $)` };
    const p = proyecto(); if (!p) return { ok: false, error: 'sin proyecto de Google Cloud' };
    const host = REGION === 'global' ? 'aiplatform.googleapis.com' : `${REGION}-aiplatform.googleapis.com`;
    const body = {
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: 'user', parts: [{ text: usuario }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) }
    };
    let ultimo = null;
    for (const modelo of MODELOS[tipo] || MODELOS.rapido) {
        try {
            const url = `https://${host}/v1/projects/${p}/locations/${REGION}/publishers/google/models/${modelo.trim()}:generateContent`;
            const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) { ultimo = `${modelo}: ${r.status} ${(j.error && j.error.message) || ''}`.slice(0, 300); if (r.status === 404 || r.status === 400) continue; break; }
            const texto = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(x => x.text || '').join('');
            const u = j.usageMetadata || {}; const tin = u.promptTokenCount || 0, tout = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
            const pr = PRECIO[tipo] || PRECIO.rapido; const usd = tin / 1e6 * pr[0] + tout / 1e6 * pr[1];
            gasto.llamadas++; gasto.tokIn += tin; gasto.tokOut += tout; gasto.usdDia += usd; gasto.usdTotal += usd;
            guardarGasto();
            let datos = null; if (json) { try { datos = JSON.parse(texto); } catch (e) { const m = texto.match(/\{[\s\S]*\}/); if (m) try { datos = JSON.parse(m[0]); } catch (e2) { } } }
            return { ok: true, texto, datos, modelo: modelo.trim(), usd: +usd.toFixed(5) };
        } catch (e) { ultimo = e.message; }
    }
    gasto.errores++; gasto.ultimoError = ultimo;
    guardarGasto();
    return { ok: false, error: ultimo || 'sin respuesta' };
}

function estadoGasto() { rodarDia(); return { ...gasto, usdDia: +gasto.usdDia.toFixed(3), usdTotal: +gasto.usdTotal.toFixed(3), topeDia: TOPE_DIA }; }
function cargarGasto(g) { if (g && typeof g === 'object') Object.assign(gasto, g); }

module.exports = { pregunta, estadoGasto, cargarGasto };
