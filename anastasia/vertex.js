/**
 * ANASTASIA · CLIENTE GEMINI (AI Studio API + respaldo automático Vertex AI)
 *
 * - Usa GEMINI_AI_STUDIO_KEY / GEMINI_API_KEY (generativelanguage.googleapis.com) cuando está presente en el entorno,
 *   y cae automáticamente a Vertex AI (cuenta de servicio del proyecto) si se prefiere o si la clave no responde.
 * - Soporta tanto respuestas estructuradas JSON (`json: true`) para decisiones del motor como conversación multi-turno
 *   en español (`historial` + `json: false`) para la ventana "Hablar con Anastasia".
 * - Controla el tope diario (VERTEX_TOPE_DIA_USD, por defecto 6 $/día) para proteger siempre el presupuesto de Pedro.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('../functions/firestore_store');

const GASTO_FILE = path.join(__dirname, '..', 'functions', 'anastasia_vertex_gasto.json');

const REGION = process.env.VERTEX_REGION || 'global';
const MODELOS_STUDIO = {
    rapido: [
        process.env.GEMINI_STUDIO_MODEL,
        'gemini-2.5-flash',
        'gemini-3-flash-preview',
        'gemini-flash-lite-latest'
    ].filter((m, i, a) => m && a.indexOf(m) === i),
    profundo: [
        'gemini-2.5-pro',
        'gemini-3-pro-preview',
        'gemini-2.5-flash'
    ]
};
const MODELOS_VERTEX = {
    rapido: (process.env.VERTEX_MODELO_RAPIDO || 'gemini-2.5-flash,gemini-3-flash-preview').split(','),
    profundo: (process.env.VERTEX_MODELO_PROFUNDO || 'gemini-2.5-pro,gemini-3-pro-preview').split(',')
};

const PRECIO = {
    rapido: [+(process.env.VERTEX_PRECIO_IN || 0.30), +(process.env.VERTEX_PRECIO_OUT || 2.50)],
    profundo: [1.25, 10]
};
const TOPE_DIA = +(process.env.VERTEX_TOPE_DIA_USD || 6);

const gasto = {
    dia: new Date().toISOString().slice(0, 10),
    usdDia: 0,
    usdTotal: 0,
    llamadas: 0,
    tokIn: 0,
    tokOut: 0,
    errores: 0,
    ultimoModelo: null,
    ultimoError: null
};

try {
    if (fs.existsSync(GASTO_FILE)) {
        const saved = JSON.parse(fs.readFileSync(GASTO_FILE, 'utf8'));
        if (saved && typeof saved === 'object') Object.assign(gasto, saved);
    }
} catch (e) { }

function guardarGasto() {
    try {
        const tmp = GASTO_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(gasto));
        fs.renameSync(tmp, GASTO_FILE);
    } catch (e) { }
}

let token = null, tokenExp = 0;
let gceToken = null, gceTokenExp = 0;
const b64u = x => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

async function getToken() {
    if (token && Date.now() < tokenExp - 60000) return token;
    const cred = store.loadCredentialJson();
    if (!cred || !cred.client_email || !cred.private_key) throw new Error('sin credencial de servicio');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({
        iss: cred.client_email,
        scope: 'https://www.googleapis.com/auth/cloud-platform',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
    }));
    const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(cred.private_key);
    const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + unsigned + '.' + b64u(sig)
    });
    const j = await r.json();
    if (!j.access_token) throw new Error('token: ' + (j.error_description || j.error || r.status));
    token = j.access_token;
    tokenExp = Date.now() + (j.expires_in || 3600) * 1000;
    return token;
}

async function getGceMetadataToken() {
    if (gceToken && Date.now() < gceTokenExp - 60000) return gceToken;
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 1500);
    try {
        const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
            headers: { 'Metadata-Flavor': 'Google' },
            signal: ctrl.signal
        });
        clearTimeout(tm);
        if (!r.ok) return null;
        const j = await r.json();
        if (!j || !j.access_token) return null;
        gceToken = j.access_token;
        gceTokenExp = Date.now() + ((j.expires_in || 1800) * 1000);
        return gceToken;
    } catch (e) {
        clearTimeout(tm);
        return null;
    }
}

function proyecto() {
    if (process.env.VERTEX_PROYECTO) return process.env.VERTEX_PROYECTO;
    const c = store.loadCredentialJson();
    return c && c.project_id;
}

function rodarDia() {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== gasto.dia) { gasto.dia = d; gasto.usdDia = 0; }
}

function extraerRespuesta(j, tipo, json, modeloNombre) {
    const texto = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(x => x.text || '').join('').trim();
    const u = j.usageMetadata || {};
    const tin = u.promptTokenCount || 0;
    const tout = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
    const pr = PRECIO[tipo] || PRECIO.rapido;
    const usd = tin / 1e6 * pr[0] + tout / 1e6 * pr[1];
    gasto.llamadas++;
    gasto.tokIn += tin;
    gasto.tokOut += tout;
    gasto.usdDia += usd;
    gasto.usdTotal += usd;
    gasto.ultimoModelo = modeloNombre;
    guardarGasto();
    let datos = null;
    if (json) {
        try { datos = JSON.parse(texto); }
        catch (e) {
            const m = texto.match(/\{[\s\S]*\}/);
            if (m) { try { datos = JSON.parse(m[0]); } catch (e2) { } }
        }
    }
    return { ok: true, texto, datos, modelo: modeloNombre, usd: +usd.toFixed(5) };
}

/**
 * pregunta({ sistema, usuario, historial: [{rol, texto}], tipo: 'rapido'|'profundo', json: true|false, maxTokens })
 */
async function pregunta({ sistema, usuario, historial = [], tipo = 'rapido', json = true, maxTokens = 900, temperatura = 0.25 }) {
    rodarDia();
    if (gasto.usdDia >= TOPE_DIA) return { ok: false, error: `tope diario de IA alcanzado (${TOPE_DIA} $)` };

    const contents = [];
    if (Array.isArray(historial)) {
        for (const h of historial.slice(-12)) {
            if (!h || !h.texto) continue;
            contents.push({
                role: h.rol === 'anastasia' || h.rol === 'model' ? 'model' : 'user',
                parts: [{ text: String(h.texto) }]
            });
        }
    }
    contents.push({ role: 'user', parts: [{ text: String(usuario || '') }] });

    const body = {
        systemInstruction: { parts: [{ text: String(sistema || '') }] },
        contents,
        generationConfig: {
            temperature: temperatura,
            maxOutputTokens: Math.max(maxTokens || 0, tipo === 'profundo' ? 8192 : 4096),
            ...(json ? { responseMimeType: 'application/json' } : {})
        }
    };

    let ultimo = null;
    const p = proyecto();
    const studioKey = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY || '';

    // 1. Intentar primero Vertex AI (créditos de Google Cloud via cuenta de servicio Firebase o identidad GCE)
    if (p && process.env.PREFERIR_STUDIO !== '1') {
        const host = REGION === 'global' ? 'aiplatform.googleapis.com' : `${REGION}-aiplatform.googleapis.com`;
        const proveedoresToken = [
            ['vertex', () => getToken()],
            ['vertex-gce', () => getGceMetadataToken()]
        ];
        for (const [prefijo, fnTok] of proveedoresToken) {
            let tok = null;
            try { tok = await fnTok(); } catch (e) { ultimo = e.message; }
            if (!tok) continue;
            let permisoDenegado = false;
            for (const modelo of MODELOS_VERTEX[tipo] || MODELOS_VERTEX.rapido) {
                try {
                    const url = `https://${host}/v1/projects/${p}/locations/${REGION}/publishers/google/models/${modelo.trim()}:generateContent`;
                    const r = await fetch(url, {
                        method: 'POST',
                        headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
                        body: JSON.stringify(body)
                    });
                    const j = await r.json().catch(() => ({}));
                    if (r.ok && j.candidates && j.candidates.length) {
                        return extraerRespuesta(j, tipo, json, `${prefijo}/${modelo.trim()}`);
                    }
                    ultimo = `${prefijo}/${modelo}: ${r.status} ${(j.error && j.error.message) || ''}`.slice(0, 260);
                    if (r.status === 403 || r.status === 401) { permisoDenegado = true; break; }
                    if (r.status === 404 || r.status === 400) continue;
                    break;
                } catch (e) {
                    ultimo = e.message;
                }
            }
            if (!permisoDenegado) break;
        }
    }

    // 2. Respaldo automático en API de AI Studio (GEMINI_AI_STUDIO_KEY / GEMINI_API_KEY) si Vertex falla o PREFERIR_STUDIO=1
    if (studioKey) {
        for (const modelo of MODELOS_STUDIO[tipo] || MODELOS_STUDIO.rapido) {
            try {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo.trim()}:generateContent?key=${studioKey}`;
                const r = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body)
                });
                const j = await r.json().catch(() => ({}));
                if (r.ok && j.candidates && j.candidates.length) {
                    return extraerRespuesta(j, tipo, json, modelo.trim());
                }
                ultimo = `${modelo}: ${r.status} ${(j.error && j.error.message) || ''}`.slice(0, 260);
                if (r.status === 401 || r.status === 402 || r.status === 403) break;
            } catch (e) {
                ultimo = e.message;
            }
        }
    }

    gasto.errores++;
    gasto.ultimoError = ultimo;
    guardarGasto();
    return { ok: false, error: ultimo || 'sin respuesta de Gemini / Vertex AI' };
}

function estadoGasto() {
    rodarDia();
    return { ...gasto, usdDia: +gasto.usdDia.toFixed(3), usdTotal: +gasto.usdTotal.toFixed(3), topeDia: TOPE_DIA };
}
function cargarGasto(g) { if (g && typeof g === 'object') Object.assign(gasto, g); }

module.exports = { pregunta, estadoGasto, cargarGasto };
