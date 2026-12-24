'use strict';
// node --test anastasia/motor.test.js   (sin red: el broker y Firestore están simulados)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.ANASTASIA_ESTADO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motor-')), 'estado.json');
const broker = require('./pepperstone'), store = require('../functions/firestore_store');
for (const k of Object.keys(store)) if (/^(save|sync)/.test(k)) store[k] = async () => true;
const motor = require('./motor'), estado = motor._test.estado();
const pos = () => ({ casilla: 'c1', est: 'p6', s: 'NVDA', tf: '5m', dir: 1, entrada: 100, riesgo: 1, abierta: new Date().toISOString(), real: { positionId: 7, volumen: 1 } });

test('cerrar a mano: solo se da por cerrada si Pepperstone lo confirma', async () => {
    estado.abiertas = [pos()]; estado.cerradas = [];
    broker.cerrar = async () => false;
    assert.equal((await motor.cerrarAMano('c1')).ok, false);
    assert.equal(estado.abiertas.length, 1);
    broker.cerrar = async () => { throw new Error('timeout'); };
    assert.match((await motor.cerrarAMano('c1')).error, /no sé si se ha cerrado/);
    assert.equal(estado.abiertas.length, 1);
    let veces = 0;
    broker.cerrar = async () => { veces++; await new Promise(r => setTimeout(r, 50)); return true; };
    const r = await Promise.all([motor.cerrarAMano('c1'), motor.cerrarAMano('c1')]);
    assert.deepEqual(r.map(x => x.ok), [true, false], 'dos pulsaciones no la cierran dos veces');
    assert.deepEqual([veces, estado.abiertas.length, estado.cerradas.length], [1, 0, 1]);
    assert.equal(estado.cerradas[0].motivo, 'cerrada a mano por Pedro');
});

test('la pausa general no toca las pausas por activo', () => {
    estado.activosPausados = ['SOL'];
    motor.pausarTodo(true);
    assert.ok(motor.resumen().pausaGeneral);
    motor.pausarTodo(false);
    assert.equal(motor.resumen().pausaGeneral, null);
    assert.deepEqual(estado.activosPausados, ['SOL']);
});
