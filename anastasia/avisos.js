/**
 * QUE LLAME ELLA — notificación push al móvil de Pedro (Web Push con VAPID, sin librerías).
 * El aviso va vacío a propósito: por los servidores de Google solo pasa «hay una llamada»; el motivo se cuenta al contestar.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ARCHIVO = process.env.PUSH_ARCHIVO || path.join(__dirname, '..', 'functions', 'anastasia_push.key');
const SERVICIOS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
const b64 = x => Buffer.from(x).toString('base64url');

let clave = null;
function claves() {
    if (clave) return clave;
    let jwk;
    try { jwk = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); }
    catch (e) {
        if (e.code !== 'ENOENT') throw e;   // un archivo dañado no se pisa: dejaría sin avisos a los móviles ya dados de alta
        jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
        fs.writeFileSync(ARCHIVO, JSON.stringify(jwk), { mode: 0o600 });
    }
    clave = {
        privada: crypto.createPrivateKey({ key: jwk, format: 'jwk' }),
        publica: b64(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]))
    };
    return clave;
}

function valido(endpoint) {
    try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && SERVICIOS.test(u.hostname) && endpoint.length < 1000; }
    catch (e) { return false; }
}

// 'ok' | 'baja' (el móvil ya no quiere avisos) | 'fallo'
async function llamar(endpoint) {
    const { privada, publica } = claves();
    const texto = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({
        aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://kraken-trading-cloud.web.app'
    }));
    const firma = crypto.sign('sha256', Buffer.from(texto), { key: privada, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    try {
        const r = await fetch(endpoint, {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
            headers: { TTL: '900', Urgency: 'high', 'Content-Length': '0', Authorization: `vapid t=${texto}.${firma}, k=${publica}` }
        });
        if (!r.ok) console.warn('[CASA] push:', r.status);
        return r.ok ? 'ok' : r.status === 404 || r.status === 410 ? 'baja' : 'fallo';
    } catch (e) { console.warn('[CASA] push:', e.message); return 'fallo'; }
}

module.exports = { publica: () => claves().publica, valido, llamar };
