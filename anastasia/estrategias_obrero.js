'use strict';
// Hace las cuentas largas de estrategias.js en otro hilo. No toca la red, ni archivos, ni órdenes.
const { workerData: t, parentPort } = require('worker_threads'), E = require('./estrategias');
try {
    const dato = t.que === 'examinar' ? E.examinar(t.velas, E.repasar(t.regla), t.costes, t.intentos)
        : t.que === 'ensayar' ? (() => { const T = E._test.tramos(t.velas), r = E.repasar(t.regla), c = {}; return { hacer: E.cuentas(E.simular(t.velas, r, t.costes, ...T.hacer, c)), elegir: E.cuentas(E.simular(t.velas, r, t.costes, ...T.elegir, c)) }; })()
        : t.que === 'grandes' ? E.grandes(t.velas, t.costes)
        : t.que === 'metodo' ? E.examinarMetodo(t.velas, t.reglas, t.costes)
        : t.que === 'papel' ? E.cuentas(E.simular(t.velas, E.repasar(t.regla), t.costes, t.desde))
        : E.buscar(t.porMarco, t.costes, t.sesion, t.intentos);
    parentPort.postMessage({ dato });
} catch (e) { parentPort.postMessage({ error: e.message }); }
