'use strict';
// node --test anastasia/entrada.test.js   (Google simulado con una clave propia)
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');

const archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'entrada-')), 'k');
process.env.ENTRADA_ARCHIVO = archivo;
process.env.ANASTASIA_DUENO_EMAIL = 'Duena@Ejemplo.com';
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const otra = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
globalThis.fetch = async () => ({ ok: true, headers: new Headers({ 'cache-control': 'max-age=100' }), json: async () => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) });
const { entrar, sesionValida } = require('./entrada');

const s = () => Math.floor(Date.now() / 1000), b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(cambios = {}, cab = {}, clave = privateKey) {
    const x = b64({ alg: 'RS256', kid: 'k1', ...cab }) + '.' + b64({
        aud: 'kraken-trading-cloud', iss: 'https://securetoken.google.com/kraken-trading-cloud', sub: 'u1', iat: s(), auth_time: s(), exp: s() + 3600,
        email: 'duena@ejemplo.com', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...cambios
    });
    return x + '.' + crypto.sign('RSA-SHA256', Buffer.from(x), clave).toString('base64url');
}

test('la cuenta del dueño entra y su sesión vale', async () => {
    const ses = await entrar(token());
    assert.equal(sesionValida(ses), true);
    assert.equal(fs.statSync(archivo).mode & 0o777, 0o600);
    assert.ok(!Buffer.from(ses.split('.')[1], 'base64url').toString().includes('duena'));
    const [v, d, f] = ses.split('.');
    const larga = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(d, 'base64url')), exp: 9e15 })).toString('base64url');
    for (const mala of [`${v}.${larga}.${f}`, `${v}.${d}.`, `${v}.${d}`, `${ses}.x`, 'g1..', '', null]) assert.equal(sesionValida(mala), false, String(mala));
});

test('cambiar de dueño anula las sesiones; sin dueño, cerrado', async () => {
    const ses = await entrar(token());
    process.env.ANASTASIA_DUENO_EMAIL = 'otra@ejemplo.com';
    assert.equal(sesionValida(ses), false);
    process.env.ANASTASIA_DUENO_EMAIL = '';
    assert.equal(sesionValida(ses), false);
    await assert.rejects(entrar(token()), { codigo: 503 });
    process.env.ANASTASIA_DUENO_EMAIL = 'duena@ejemplo.com';
});

test('la sesión caduca', async () => {
    const ses = await entrar(token()), ahora = Date.now;
    Date.now = () => ahora() + 181 * 864e5;
    try { assert.equal(sesionValida(ses), false); } finally { Date.now = ahora; }
});

test('rechaza cuentas ajenas y tokens no válidos', async () => {
    await assert.rejects(entrar(token({ email: 'ladron@ejemplo.com' })), { codigo: 403 });
    const malos = {
        'otra firma': token({}, {}, otra), 'sin firma': token({}, { alg: 'none' }), 'HS256': token({}, { alg: 'HS256' }), 'clave desconocida': token({}, { kid: 'x' }),
        'otro proyecto': token({ aud: 'otro' }), 'otro emisor': token({ iss: 'https://accounts.google.com' }), 'caducado': token({ exp: s() - 1 }),
        'inicio antiguo': token({ auth_time: s() - 3600 }), 'sin auth_time': token({ auth_time: undefined }), 'correo sin verificar': token({ email_verified: false }),
        'por contraseña': token({ firebase: { sign_in_provider: 'password' } }), 'basura': 'a.b.c', 'vacío': undefined
    };
    for (const [nombre, t] of Object.entries(malos)) await assert.rejects(entrar(t), { codigo: 401 }, nombre);
});
