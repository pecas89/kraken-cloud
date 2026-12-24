/**
 * ENTRADA CON GOOGLE — sustituye a la clave de mando para no tener que recordarla.
 *
 *  1. La página inicia sesión con Firebase Authentication (Google) y manda aquí el token de identidad.
 *  2. entrar() comprueba firma, proyecto, caducidad y que la cuenta sea la del dueño (ANASTASIA_DUENO_EMAIL en functions/.env).
 *  3. Devuelve una sesión firmada de 180 días que vale donde vale la clave (cabecera x-kraken-token).
 *
 * Sin ANASTASIA_DUENO_EMAIL la entrada con Google está cerrada. Cambiar ese correo, o borrar el archivo del secreto,
 * anula todas las sesiones.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PROYECTO = process.env.FIREBASE_PROJECT_ID || 'kraken-trading-cloud';
const ARCHIVO = process.env.ENTRADA_ARCHIVO || path.join(__dirname, '..', 'functions', 'anastasia_sesion.key');
const DIAS = 180;
const URL_CLAVES = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const error = (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo });
const dueno = () => String(process.env.ANASTASIA_DUENO_EMAIL || '').trim().toLowerCase();
const huella = correo => crypto.createHash('sha256').update(correo).digest('base64url').slice(0, 22);

let secreto = null;
function leerSecreto() {
    if (secreto) return secreto;
    try { secreto = fs.readFileSync(ARCHIVO); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!secreto || secreto.length < 32) {
        secreto = crypto.randomBytes(48);
        fs.writeFileSync(ARCHIVO, secreto, { mode: 0o600 });
    }
    return secreto;
}
const firmar = datos => crypto.createHmac('sha256', leerSecreto()).update('sesion.' + datos).digest();

function crearSesion(correo) {
    const datos = Buffer.from(JSON.stringify({ q: huella(correo), exp: Date.now() + DIAS * 864e5 })).toString('base64url');
    return `g1.${datos}.${firmar(datos).toString('base64url')}`;
}

function sesionValida(s) {
    const correo = dueno(), [v, datos, firma, sobra] = String(s || '').split('.');
    if (!correo || v !== 'g1' || !datos || !firma || sobra !== undefined) return false;
    try {
        const a = Buffer.from(firma, 'base64url'), b = firmar(datos);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
        const d = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
        return d.q === huella(correo) && d.exp > Date.now();
    } catch (e) { return false; }
}

// --- Token de identidad de Firebase -------------------------------------------------
let claves = { hasta: 0, pedidas: 0, porId: {} };
async function claveGoogle(kid) {
    const ahora = Date.now();
    if ((ahora > claves.hasta || !claves.porId[kid]) && ahora - claves.pedidas > 30000) {
        const r = await fetch(URL_CLAVES, { signal: AbortSignal.timeout(8000) }).catch(() => null);
        if (!r || !r.ok) throw error(502, 'No pude comprobar tu cuenta con Google. Prueba otra vez.');
        const seg = +((/max-age=(\d+)/.exec(r.headers.get('cache-control') || '') || [])[1] || 3600);
        const porId = {};
        for (const k of (await r.json()).keys || []) porId[k.kid] = crypto.createPublicKey({ key: k, format: 'jwk' });
        claves = { hasta: ahora + seg * 1000, pedidas: ahora, porId };
    }
    return claves.porId[kid];
}

async function comprobarToken(token) {
    const no = () => error(401, 'Google no ha confirmado tu cuenta. Prueba otra vez.');
    const p = String(token || '').split('.');
    if (p.length !== 3) throw no();
    let cab, d;
    try { [cab, d] = p.slice(0, 2).map(x => JSON.parse(Buffer.from(x, 'base64url').toString('utf8'))); } catch (e) { throw no(); }
    if (!cab || !d || cab.alg !== 'RS256' || typeof cab.kid !== 'string') throw no();
    const clave = await claveGoogle(cab.kid);
    if (!clave || !crypto.verify('RSA-SHA256', Buffer.from(p[0] + '.' + p[1]), clave, Buffer.from(p[2], 'base64url'))) throw no();
    const s = Date.now() / 1000;
    const vale = d.aud === PROYECTO && d.iss === 'https://securetoken.google.com/' + PROYECTO && d.sub
        && d.exp > s && d.iat < s + 60 && d.auth_time > s - 600     // solo un inicio de sesión reciente, no un token viejo
        && d.email_verified === true && d.firebase && d.firebase.sign_in_provider === 'google.com';
    if (!vale) throw no();
    return String(d.email || '').toLowerCase();
}

async function entrar(token) {
    if (!dueno()) throw error(503, 'Falta indicar en el servidor qué cuenta de Google puede entrar.');
    const correo = await comprobarToken(token);
    if (!correo || correo !== dueno()) throw error(403, 'Esa cuenta de Google no tiene acceso. Entra con la tuya.');
    return crearSesion(correo);
}

// Configuración pública de Firebase: la da Hosting, así no se copia ninguna clave en este repositorio.
let config = null;
async function configuracion() {
    if (!dueno()) return { google: false };
    if (!config) {
        const r = await fetch(`https://${PROYECTO}.web.app/__/firebase/init.json`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
        const c = r && r.ok ? await r.json().catch(() => null) : null;
        if (!c || !c.apiKey) return { google: false };
        config = { apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId };
    }
    return { google: true, config };
}

module.exports = { entrar, sesionValida, configuracion };
