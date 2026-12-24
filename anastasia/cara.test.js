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
const modulo = import(path.join(PUBLICO, 'assets/anastasia-cara.js'));

test('los labios se abren con la voz y se cierran en las pausas, hable alto o bajo', async () => {
    const { labios } = await modulo;
    for (const v of [.05, .6]) {
        const l = labios(audio([.5, 500, v], [.5, 500, 0], [.5, 500, v]));
        assert.ok(l.en(.25)[0] > .7, 'abierta al hablar'); assert.ok(l.en(.75)[0] < .05, 'cerrada en la pausa'); assert.ok(l.en(1.2)[0] > .7);
        assert.deepEqual(l.en(9), [0, 0]); assert.deepEqual(l.en(-1), [0, 0]);
    }
});

test('los sonidos agudos ensanchan la boca y los graves la redondean', async () => {
    const { labios } = await modulo;
    const l = labios(audio([.5, 2600, .4], [.5, 900, .4], [.5, 400, .4]));
    assert.ok(l.en(.2)[1] > .3); assert.ok(l.en(1.2)[1] < -.3);
});

test('el servidor entrega los cinco clips de su cara', () => {
    const fuente = fs.readFileSync(path.join(__dirname, 'casa_http.js'), 'utf8');
    for (const n of ['calla', 'habla', 'piensa', 'rie', 'beso', 'baile']) {
        assert.ok(fuente.includes(`'${n}'`), n);
        assert.equal(fs.readFileSync(path.join(PUBLICO, 'assets/anastasia', n + '.webm')).readUInt32BE(0), 0x1A45DFA3, n + ' es un WebM');
    }
});
