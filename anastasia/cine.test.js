'use strict';
// node --test anastasia/cine.test.js   (sin red: Veo está simulado)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.ROPA_CARPETA = fs.mkdtempSync(path.join(os.tmpdir(), 'cine-'));
const vertex = require('./vertex'), ropero = require('./ropa'), cine = require('./cine');
const error = estado => Object.assign(new Error('x'), { estado });
let pedidos, apuntado, veo;
vertex.apuntar = usd => { apuntado += usd; };
vertex.largo = async (m, metodo, c) => { pedidos.push([metodo, c]); return veo(metodo, c); };
const bien = (metodo, c) => metodo === 'predictLongRunning' ? { name: 'op-' + pedidos.length } : { done: true, response: { videos: [{ bytesBase64Encoded: Buffer.from('mp4 ' + c.operationName).toString('base64') }] } };
test.beforeEach(() => { pedidos = []; apuntado = 0; veo = bien; cine.borrar('abrigo'); fs.writeFileSync(ropero.archivoCine('abrigo') + '.img', Buffer.from([0xff, 0xd8, 1])); });
const vueltas = async n => { for (let i = 0; i < n; i++) await cine.mirar(); };

test('seis vídeos que empiezan y acaban en la misma postura; se pagan una vez', async () => {
    await cine.mirar();
    assert.equal(pedidos.length, 0, 'sin que Pedro lo pida no se gasta nada');
    cine.rodar('abrigo');
    await Promise.all([cine.mirar(), cine.mirar()]);
    assert.equal(pedidos.length, 6);
    const c = pedidos[0][1];
    assert.deepEqual(c.instances[0].image, c.instances[0].lastFrame);
    assert.equal(c.instances[0].image.mimeType, 'image/jpeg');
    assert.deepEqual([c.parameters.aspectRatio, c.parameters.generateAudio, c.parameters.sampleCount], ['9:16', false, 1]);
    assert.equal(cine.estado('abrigo').haciendo, 6);
    await vueltas(3);
    cine.rodar('abrigo');
    await vueltas(2);
    assert.equal(pedidos.filter(p => p[0] === 'predictLongRunning').length, 6);
    assert.equal(cine.estado('abrigo').listos.length, 6);
    assert.equal(+apuntado.toFixed(2), cine.estado('abrigo').precio);
    assert.match(fs.readFileSync(cine.ruta('abrigo', 'habla'), 'utf8'), /^mp4 op-/);
    for (const malo of ['../casa', 'toString', '', null]) { assert.equal(cine.ruta('abrigo', malo), null); assert.equal(cine.ruta(malo, 'habla'), null); }
});

test('un corte de red o de cupo reintenta; un rechazo se dice y se puede repetir solo lo que falta', async () => {
    let caido = true;
    veo = (m, c) => { if (caido) throw error(429); if (m === 'fetchPredictOperation' && c.operationName === 'op-9') return { done: true, response: { raiMediaFilteredCount: 1 } }; return bien(m, c); };
    cine.rodar('abrigo');
    await cine.mirar();
    assert.equal(cine.estado('abrigo').haciendo, 6);
    caido = false;
    await vueltas(2);
    let e = cine.estado('abrigo');
    assert.deepEqual([e.listos.length, e.fallos], [5, 1]);
    assert.match(e.motivo, /no ha entregado/);
    veo = bien; pedidos = [];
    cine.rodar('abrigo'); await vueltas(2);
    assert.equal(pedidos.length, 2, 'solo se repite el que faltaba');
    cine.borrar('abrigo');
    veo = () => { throw error(403); };
    cine.rodar('abrigo'); await cine.mirar();
    e = cine.estado('abrigo');
    assert.deepEqual([e.fallos, e.haciendo, e.motivo], [6, 0, 'Tu Google Cloud no deja usar Veo con esta cuenta.']);
});

test('si los borra a media grabación, no reaparecen', async () => {
    cine.rodar('abrigo'); await cine.mirar();
    veo = (m, c) => { cine.borrar('abrigo'); return bien(m, c); };
    await cine.mirar();
    const e = cine.estado('abrigo');
    assert.deepEqual([e.listos.length, e.haciendo, cine.ruta('abrigo', 'quieta')], [0, 0, null]);
});
