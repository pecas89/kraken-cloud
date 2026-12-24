'use strict';
// node --test anastasia/casa.test.js   (sin red: Gemini, Firestore y el motor están simulados)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casa-'));
process.env.CASA_ARCHIVO = path.join(dir, 'casa.json');
process.env.ROPA_CARPETA = path.join(dir, 'ropa');
const vertex = require('./vertex'), store = require('../functions/firestore_store');
require.cache[require.resolve('./motor')] = {
    exports: {
        resumen: () => ({}),
        resumenConCuenta: async () => ({
            cuentaPepperstone: { balanceEur: 987.5 },
            cerradas: [{ casilla: 'p9_15m_STD', s: 'NVDA', dir: 1, confirmada: true, cerrada: new Date().toISOString(), euros: 12.3, R: 1.2 }],
            abiertas: [{ casilla: 'p6_5m_P6X', s: 'XAUUSD', dir: -1, entrada: 4100, precioActual: 4095, flotanteR: 0.4 }]
        })
    }
};

let nube = null, falloNube = false, pedido = null, responder;
store.loadAnastasiaCasa = async () => { if (falloNube) throw new Error('caída'); return nube; };
store.syncAnastasiaCasa = async c => { nube = c; return true; };
vertex.generar = async o => { pedido = { clave: o.clave, cuerpo: o.cuerpo(o.modelos[0]) }; return responder(o); };
const dice = d => () => ({ ok: true, usd: 0.001, partes: [{ text: JSON.stringify({ oido: '', texto: 'Hola, cariño.', animo: 'alegre', recordar: [], olvidar: [], ...d }) }] });
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60)]).toString('base64');

const casa = require('./casa');
test.beforeEach(() => { nube = null; falloNube = false; fs.rmSync(process.env.CASA_ARCHIVO, { force: true }); casa._test.reiniciar(); responder = dice({}); });

test('conoce el laboratorio y recuerda entre reinicios', async () => {
    responder = dice({ oido: 'Mañana ceno con mi hermano', texto: '*Qué bien* 😊', recordar: ['Cena con su hermano el 25', 'cena con su hermano el 25'] });
    const r = await casa.turno({ tipo: 'audio', audio: WAV });
    assert.equal(r.texto, 'Qué bien');
    assert.equal(r.oido, 'Mañana ceno con mi hermano');
    const sistema = pedido.cuerpo.systemInstruction.parts[0].text;
    assert.match(sistema, /"saldoEur":987\.5/);
    assert.match(sistema, /"eur":12\.3/);
    assert.match(sistema, /"activo":"XAUUSD","lado":"venta"/);

    casa._test.reiniciar();
    const f = await casa.ficha();
    assert.deepEqual(f.recuerdos.map(x => x.texto), ['Cena con su hermano el 25']);
    responder = dice({ olvidar: [f.recuerdos[0].id] });
    await casa.turno({ tipo: 'texto', texto: 'Olvida lo de la cena' });
    assert.match(pedido.cuerpo.systemInstruction.parts[0].text, /Cena con su hermano/);
    assert.equal((await casa.ficha()).recuerdos.length, 0);
});

test('el ruido no se guarda como conversación', async () => {
    responder = dice({ oido: '', texto: '' });
    assert.deepEqual(await casa.turno({ tipo: 'audio', audio: WAV }), { nada: true });
    assert.equal((await casa.ficha()).mensajes, 0);
});

test('la voz lleva el tono aparte del texto y sale como WAV', async () => {
    const r = await casa.turno({ tipo: 'saludo' });
    responder = () => ({ ok: true, usd: 0, partes: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: Buffer.alloc(480).toString('base64') } }] });
    const wav = await casa.voz(r.id);
    assert.equal(wav.toString('latin1', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.equal(wav.length, 524);
    const parte = pedido.cuerpo.contents[0].parts[0];
    assert.equal(parte.text, 'Hola, cariño.');
    assert.match(parte.speechMetadata.style, /Contenta/);
    await assert.rejects(casa.voz('nada'), { codigo: 404 });
});

test('si Firestore falla y no hay copia local, no pisa la memoria', async () => {
    falloNube = true;
    await assert.rejects(casa.turno({ tipo: 'saludo' }), { codigo: 503 });
    falloNube = false;
    nube = { actualizado: '2026-12-01', recuerdos: [{ id: 'a', texto: 'Le gusta el café', a: '2026-12-01' }], historial: [] };
    assert.equal((await casa.ficha()).recuerdos.length, 1);
});

test('respeta el tope de gasto diario', async () => {
    responder = () => ({ ...dice({})(), usd: 99 });
    await casa.turno({ tipo: 'saludo' });
    await assert.rejects(casa.turno({ tipo: 'texto', texto: 'hola' }), { codigo: 429 });
});

test('rechaza entradas no válidas', async () => {
    await assert.rejects(casa.turno({ tipo: 'audio', audio: 'x' }), { codigo: 400 });
    await assert.rejects(casa.turno({ tipo: 'texto', texto: ' ' }), { codigo: 400 });
    await assert.rejects(casa.accion({ accion: 'voz', voz: 'toString' }), { codigo: 400 });
});

test('ríe con el sonido, pero no se lee en pantalla, y empieza por la primera frase', async () => {
    responder = dice({ texto: 'Ay, Pedro, <laugh> no me hagas esto ahora. <boom>Cuéntamelo despacio, que quiero enterarme bien de todo.', animo: 'picara' });
    const r = await casa.turno({ tipo: 'texto', texto: 'hola' });
    assert.equal(r.texto, 'Ay, Pedro, no me hagas esto ahora. Cuéntamelo despacio, que quiero enterarme bien de todo.');
    assert.equal(r.trozos.length, 2);
    responder = o => { pedido.viejo = o.cuerpo('gemini-2.5-flash-tts').contents[0].parts[0]; return { ok: true, usd: 0, partes: [{ inlineData: { mimeType: 'audio/wav', data: WAV } }] }; };
    await casa.voz(r.id, '0');
    assert.equal(pedido.cuerpo.contents[0].parts[0].text, 'Ay, Pedro, <laugh> no me hagas esto ahora.');
    assert.deepEqual(pedido.viejo, { text: 'Ay, Pedro, no me hagas esto ahora.' });
    await assert.rejects(casa.voz(r.id, '2'), { codigo: 404 });
});

test('usa la ficha privada y retoma la llamada anterior', async () => {
    await casa.accion({ accion: 'perfil', texto: 'Vivo cerca del mar.' });
    await casa.turno({ tipo: 'texto', texto: 'uno' });
    await casa.turno({ tipo: 'texto', texto: 'dos' });
    responder = () => ({ ok: true, usd: 0, partes: [{ text: 'Quedó pendiente lo del médico.' }] });
    await casa.accion({ accion: 'colgar', segundos: 60 });
    await casa._test.enCurso();
    assert.equal((await casa.ficha()).diario.length, 1);
    casa._test.reiniciar();
    responder = dice({});
    await casa.turno({ tipo: 'saludo' });
    const sistema = pedido.cuerpo.systemInstruction.parts[0].text;
    assert.match(sistema, /Vivo cerca del mar/);
    assert.match(sistema, /Quedó pendiente lo del médico/);
    const f = await casa.accion({ accion: 'borrarTodo' });
    assert.deepEqual([f.perfil, f.diario, f.recuerdos, f.mensajes], ['', [], [], 0]);
});

test('se cambia de ropa: solo del armario, y cada prenda se paga una vez', async () => {
    responder = dice({ ropa: 'rojo' });
    assert.equal((await casa.turno({ tipo: 'texto', texto: 'Ponte el vestido rojo' })).ropa, 'rojo');
    let fotos = 0;
    responder = () => { fotos++; return { ok: true, usd: 0.07, partes: [{ inlineData: { mimeType: 'image/png', data: Buffer.from([0x89, 1, 2]).toString('base64') } }] }; };
    const [f] = await Promise.all([casa.accion({ accion: 'ropa', ropa: 'rojo' }), casa.accion({ accion: 'ropa', ropa: 'rojo' })]);
    await casa.accion({ accion: 'ropa', ropa: 'abrigo' });
    await casa.accion({ accion: 'ropa', ropa: 'rojo' });
    assert.equal(fotos, 1);
    assert.equal(f.ropa, 'rojo');
    assert.equal(casa.prenda('rojo').tipo, 'image/png');
    responder = dice({ ropa: 'rojo' });
    assert.equal((await casa.turno({ tipo: 'texto', texto: 'hola' })).ropa, undefined, 'ya lo lleva puesto');
    for (const mala of ['bikini', '../casa', 'toString', undefined]) {
        await assert.rejects(casa.accion({ accion: 'ropa', ropa: mala }), { codigo: 400 });
        assert.equal(casa.prenda(mala), null);
    }
    assert.equal((await casa.accion({ accion: 'ropaMala', ropa: 'rojo' })).ropa, 'abrigo');
    responder = () => ({ ok: false, error: 'x' });
    await assert.rejects(casa.accion({ accion: 'ropa', ropa: 'rojo' }), { codigo: 502 });
});

test('vídeo en directo: retrato, creación de la cara y pase', async t => {
    const real = globalThis.fetch, pedidos = [];
    let creacion = { status: 200, d: { face_id: 'cara-1', message: '', warnings: [] } }, va = 'pending', pase = { status: 200, d: { session_token: 'pase' } };
    globalThis.fetch = async (u, o) => {
        const ruta = u.replace('https://api.simli.ai', '').split('?')[0];
        assert.equal(o.headers['x-simli-api-key'], 'secreta');
        pedidos.push([ruta, o.body]);
        const { status, d } = ruta === '/faces/trinity' ? creacion : ruta === '/compose/token' ? pase : { status: 200, d: { status: va } };
        return { ok: status === 200, status, json: async () => d };
    };
    let reloj = Date.now();
    t.mock.method(Date, 'now', () => reloj);
    const camara = async () => (await casa.ficha()).camara;
    try {
        delete process.env.SIMLI_API_KEY;
        await casa.accion({ accion: 'ropa', ropa: 'abrigo' });
        assert.deepEqual(await camara(), { conectada: false, retrato: false, cara: 'no' });
        assert.equal(await casa.video(), null);
        process.env.SIMLI_API_KEY = 'secreta';
        await assert.rejects(casa.accion({ accion: 'grabar' }), { codigo: 400 });
        let pide;
        responder = o => { pide = o; return { ok: true, usd: 0.1, partes: [{ inlineData: { mimeType: 'image/jpeg', data: '/9j/AA==' } }] }; };
        await casa.accion({ accion: 'retrato' });
        assert.equal(pide.cuerpo('gemini-3.1-flash-image', 'vertex').generationConfig.imageConfig.imageSize, '2K');
        assert.equal(pide.cuerpo('gemini-3.1-flash-image', 'studio').generationConfig.imageConfig.imageOutputOptions, undefined);
        assert.equal(casa.retratoHd('abrigo').tipo, 'image/jpeg');
        assert.equal(casa.retratoHd('../casa'), null);
        creacion = { status: 403, d: { detail: 'x' } };
        await assert.rejects(casa.accion({ accion: 'grabar' }), /no le quedan creaciones/);
        assert.equal((await camara()).cara, 'no');
        creacion = { status: 200, d: { face_id: 'cara-1' } };
        const dos = await Promise.allSettled([casa.accion({ accion: 'grabar' }), casa.accion({ accion: 'grabar' })]);
        assert.deepEqual(dos.map(x => x.status), ['fulfilled', 'rejected'], 'no gasta dos creaciones');
        assert.equal(await casa.video(), null);
        va = 'failed'; reloj += 61000;
        assert.equal((await camara()).cara, 'fallo');
        await casa.accion({ accion: 'retrato' });
        assert.equal((await camara()).cara, 'no');
        await casa.accion({ accion: 'grabar' });
        va = 'completed';
        assert.equal((await camara()).cara, 'haciendo', 'pregunta una vez por minuto');
        reloj += 61000;
        assert.equal((await camara()).cara, 'lista');
        assert.equal(await casa.video(), 'pase');
        assert.equal(JSON.parse(pedidos.at(-1)[1]).faceId, 'cara-1');
        pase = { status: 500, d: {} };
        assert.equal(await casa.video(), null, 'si Simli falla, la llamada sigue con la foto');
        responder = () => ({ ok: true, usd: 0, partes: [{ inlineData: { mimeType: 'image/png', data: 'iQEC' } }] });
        await casa.accion({ accion: 'ropa', ropa: 'lino' });
        assert.equal(await casa.video(), null, 'sin cara grabada con esa ropa');
        const antes = (await casa.ficha()).gastoHoyUsd;
        assert.equal(+((await casa.accion({ accion: 'colgar', segundos: 60, video: 600 })).gastoHoyUsd - antes).toFixed(3), 0.1);
    } finally { globalThis.fetch = real; delete process.env.SIMLI_API_KEY; }
});

test('lo íntimo se marca para no salir hacia el vídeo; ante la duda, también', async () => {
    for (const [dado, sale] of [[false, false], [true, true], [undefined, true]]) {
        responder = dice({ intimo: dado });
        assert.equal((await casa.turno({ tipo: 'texto', texto: 'hola' })).intimo, sale);
    }
});
