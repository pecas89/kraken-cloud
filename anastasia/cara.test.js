'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PUBLICO = path.join(__dirname, '..', 'public');

// Un audio de 24 kHz con los tramos [segundos, hercios, volumen]
function audio(...tramos) {
    const hz = 24000, x = [];
    for (const [s, f, v] of tramos) for (let i = 0; i < s * hz; i++) x.push(Math.sin(2 * Math.PI * f * i / hz) * v);
    return { sampleRate: hz, getChannelData: () => Float32Array.from(x) };
}
// Los labios de ese audio, dado de una vez o a trozos
const labios = (vivos, a, corte = 1e9) => { const l = vivos(a.sampleRate), x = a.getChannelData(0); for (let i = 0; i < x.length; i += corte) l.anadir(x.subarray(i, i + corte)); return l; };
const modulo = import(path.join(PUBLICO, 'assets/anastasia-cara.js'));

test('los labios se abren con la voz y se cierran en las pausas, hable alto o bajo', async () => {
    const { labiosVivos } = await modulo;
    for (const v of [.05, .6]) {
        const l = labios(labiosVivos, audio([.5, 500, v], [.5, 500, 0], [.5, 500, v]));
        assert.ok(l.en(.25)[0] > .7, 'abierta al hablar'); assert.ok(l.en(.75)[0] < .05, 'cerrada en la pausa'); assert.ok(l.en(1.2)[0] > .7);
        const aTrozos = labios(labiosVivos, audio([.5, 500, v], [.5, 500, 0], [.5, 500, v]), 1111);
        for (const t of [.25, .75, 1.2]) assert.deepEqual(aTrozos.en(t), l.en(t), 'a trozos sale igual');
        assert.deepEqual(l.en(9), [0, 0]); assert.deepEqual(l.en(-1), [0, 0]);
    }
});

test('los sonidos agudos ensanchan la boca y los graves la redondean', async () => {
    const { labiosVivos } = await modulo;
    const l = labios(labiosVivos, audio([.5, 2600, .4], [.5, 900, .4], [.5, 400, .4]));
    assert.ok(l.en(.2)[1] > .3); assert.ok(l.en(1.2)[1] < -.3);
});

test('el servidor entrega las fotos y los vídeos de todos los conjuntos', async () => {
    const ropero = require('./ropa'), { manejar } = require('./casa_http');
    const pide = ruta => new Promise(ok => manejar({ method: 'GET', headers: {} }, { setHeader() { }, writeHead(codigo, cab) { this.c = [codigo, cab]; }, end(d) { ok([...this.c, d]); } }, new URL('http://x' + ruta), {}));
    assert.equal((await pide('/assets/anastasia/musica.webm'))[0], 200);
    assert.ok(ropero.armario().some(x => x.id === 'abrigo'));
    for (const { id, gestos } of ropero.armario()) {
        const suyos = gestos.flatMap(g => [...Object.keys(ropero.GESTOS[g].clips), ...(ropero.GESTOS[g].de === 'pie' ? ['levanta', 'sienta'] : [])]);
        assert.equal((await pide(`/assets/anastasia-pc${id === 'abrigo' ? '' : '-' + id}.jpg`))[0], 200, id);
        for (const n of ['calla', 'habla', 'piensa', 'rie', 'beso', ...suyos]) {
            const [codigo, cab, datos] = await pide(`/assets/anastasia/${id}/${n}.webm`);
            assert.equal(codigo, 200, `${id}/${n}`); assert.equal(cab['Content-Type'], 'video/webm');
            assert.equal(datos.readUInt32BE(0), 0x1A45DFA3, `${id}/${n} es un WebM`);
        }
    }
});
