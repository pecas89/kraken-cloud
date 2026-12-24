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

const GASTO_FILE = process.env.VERTEX_GASTO_ARCHIVO || path.join(__dirname, '..', 'functions', 'anastasia_vertex_gasto.json');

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

/**
 * generar({ clave, modelos, cuerpo, precio, plazoMs }) — llamada cruda a generateContent (audio, voz, esquemas).
 * La usa anastasia/casa.js. Mismo orden que pregunta(): Vertex y, si no responde, AI Studio. Recuerda la última ruta
 * que funcionó por `clave` para no perder segundos en plena llamada, y suma el gasto al mismo tope diario.
 *   cuerpo: (modelo, 'vertex'|'studio') => body   ·   precio: [usd/1M entrada, usd/1M salida]   ·   rutaMs: espera máxima por intento
 *   alLlegar(partes): si se pasa, la respuesta viene por trozos y se avisa de cada uno. Si se corta después del primero, devuelve
 *   { ok: false, empezado: true } sin probar otra ruta: lo que ya se ha dicho no se puede repetir.
 */
const rutaBuena = {};
async function leerFlujo(r, alLlegar) {
    const partes = [], lector = r.body.getReader(), dec = new TextDecoder();
    let resto = '', uso = {};
    for (let fin = false; !fin;) {
        const { done, value } = await lector.read();
        fin = done;
        resto += done ? dec.decode() : dec.decode(value, { stream: true });
        const lineas = resto.split(/\r?\n/);
        resto = done ? '' : lineas.pop();
        for (const l of lineas) {
            if (!l.startsWith('data:')) continue;
            const j = JSON.parse(l.slice(5));
            if (j.error) throw new Error(j.error.message || 'flujo cortado');
            if (j.usageMetadata) uso = j.usageMetadata;
            const p = ((((j.candidates || [])[0] || {}).content || {}).parts) || [];
            if (p.length) { partes.push(...p); alLlegar(p); }
        }
    }
    return { candidates: [{ content: { parts: partes } }], usageMetadata: uso };
}
async function generar({ clave, modelos, cuerpo, precio = PRECIO.rapido, plazoMs = 30000, rutaMs = 20000, alLlegar }) {
    rodarDia();
    if (gasto.usdDia >= TOPE_DIA) return { ok: false, error: `tope diario de IA alcanzado (${TOPE_DIA} $)` };
    const fin = Date.now() + plazoMs;
    const p = proyecto();
    const studioKey = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY || '';
    const host = REGION === 'global' ? 'aiplatform.googleapis.com' : `${REGION}-aiplatform.googleapis.com`;

    const proveedores = [];
    if (p && process.env.PREFERIR_STUDIO !== '1') proveedores.push(['vertex', getToken], ['vertex-gce', getGceMetadataToken]);
    if (studioKey) proveedores.push(['studio', async () => studioKey]);
    const rutas = proveedores.flatMap(([prov, tok]) => modelos.map(modelo => ({ prov, tok, modelo, id: `${prov}/${modelo}` })));
    rutas.sort((a, b) => (b.id === rutaBuena[clave]) - (a.id === rutaBuena[clave]));

    const descartados = new Set();
    let ultimo = proveedores.length ? null : 'sin credencial de Gemini / Vertex AI', empezado = false;
    const metodo = alLlegar ? 'streamGenerateContent?alt=sse' : 'generateContent', avisar = alLlegar && (p => { empezado = true; alLlegar(p); });
    for (const { prov, tok, modelo, id } of rutas) {
        if (descartados.has(prov)) continue;
        const queda = fin - Date.now();
        if (queda < 1000) { ultimo = ultimo || 'Gemini tardó demasiado'; break; }
        try {
            const t = await tok().catch(e => { ultimo = e.message; return null; });
            if (!t) { descartados.add(prov); continue; }
            const url = prov === 'studio'
                ? `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:${metodo}`
                : `https://${host}/v1/projects/${p}/locations/${REGION}/publishers/google/models/${modelo}:${metodo}`;
            const auth = prov === 'studio' ? { 'x-goog-api-key': t } : { Authorization: 'Bearer ' + t };
            const r = await fetch(url, {
                method: 'POST',
                headers: { ...auth, 'Content-Type': 'application/json' },
                body: JSON.stringify(cuerpo(modelo, prov === 'studio' ? 'studio' : 'vertex')),
                signal: AbortSignal.timeout(Math.min(queda, rutaMs))
            });
            const j = alLlegar && r.ok ? await leerFlujo(r, avisar) : await r.json().catch(() => ({}));
            const partes = ((((j.candidates || [])[0] || {}).content || {}).parts) || [];
            if (r.ok && partes.length) {
                const u = j.usageMetadata || {};
                const tin = u.promptTokenCount || 0, tout = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
                const usd = tin / 1e6 * precio[0] + tout / 1e6 * precio[1];
                gasto.llamadas++; gasto.tokIn += tin; gasto.tokOut += tout;
                gasto.usdDia += usd; gasto.usdTotal += usd; gasto.ultimoModelo = id;
                guardarGasto();
                rutaBuena[clave] = id;
                return { ok: true, partes, modelo: id, usd, fuentes: j.candidates[0].groundingMetadata };
            }
            ultimo = `${id}: ${r.status} ${(j.error && j.error.message) || 'respuesta vacía'}`.slice(0, 260);
            if (r.status === 401 || r.status === 403) descartados.add(prov);
        } catch (e) {
            ultimo = `${id}: ${e.name === 'TimeoutError' ? 'sin respuesta a tiempo' : e.message}`;
        }
        if (empezado) break;
    }
    gasto.errores++;
    gasto.ultimoError = ultimo;
    guardarGasto();
    return { ok: false, empezado, error: ultimo || 'sin respuesta de Gemini / Vertex AI' };
}

/**
 * largo(modelo, 'predictLongRunning'|'fetchPredictOperation', cuerpo) — operaciones largas (vídeo con Veo). Solo Vertex.
 * Lanza un error con .estado si Google lo rechaza.
 */
const REGION_VIDEO = process.env.VERTEX_REGION_VIDEO || 'us-central1';
async function largo(modelo, metodo, cuerpo) {
    const p = proyecto();
    let fallo = Object.assign(new Error('sin credencial de Vertex AI'), { estado: 401 });
    for (const tok of p ? [getToken, getGceMetadataToken] : []) {
        const t = await tok().catch(() => null);
        if (!t) continue;
        const r = await fetch(`https://${REGION_VIDEO}-aiplatform.googleapis.com/v1/projects/${p}/locations/${REGION_VIDEO}/publishers/google/models/${modelo}:${metodo}`, {
            method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(90000)
        });
        const j = await r.json().catch(() => ({}));
        if (r.ok) return j;
        fallo = Object.assign(new Error(`${modelo}: ${r.status} ${(j.error && j.error.message) || ''}`.slice(0, 260)), { estado: r.status });
        if (r.status !== 401 && r.status !== 403) break;
    }
    throw fallo;
}
// Gasto puntual que Pedro ha aceptado en pantalla: cuenta en el total, pero no deja sin IA al resto del día.
function apuntar(usd) { gasto.usdTotal += usd; guardarGasto(); }

function estadoGasto() {
    rodarDia();
    return { ...gasto, usdDia: +gasto.usdDia.toFixed(3), usdTotal: +gasto.usdTotal.toFixed(3), topeDia: TOPE_DIA };
}
function cargarGasto(g) { if (g && typeof g === 'object') Object.assign(gasto, g); }

module.exports = { pregunta, generar, largo, apuntar, estadoGasto, cargarGasto };
