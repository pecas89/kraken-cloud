'use strict';
// node --test anastasia/mercado.test.js   (sin red: Pepperstone y Gemini están simulados)
const test = require('node:test'), assert = require('node:assert');
const broker = require('./pepperstone'), calc = require('./calculo'), taller = require('./estrategias'), vertex = require('./vertex');
require.cache[require.resolve('./motor')] = { exports: { paraMirar: () => ({}), resumen: () => ({ abiertas: [{ s: 'NVDA', dir: 1, entrada: 100, sl: 95, tp: 110, flotanteR: .4 }] }) } };
const mercado = require('./mercado');
const MS = { '5m': 3e5, '15m': 9e5, '1H': 36e5, '4H': 144e5, '1D': 864e5 };
function camino(semilla, n, ms, deriva = 0, fin = Math.floor(Date.now() / ms) * ms) {
    let s = semilla, p = 100; const u = () => (s = (s * 48271) % 2147483647) / 2147483647, b = [];
    for (let i = 0; i < n; i++) { const o = p; p = Math.max(5, o * (1 + (u() - .5) * .012 + deriva)); b.push({ t: fin - (n - 1 - i) * ms, o, h: Math.max(o, p) * (1 + u() * .002), l: Math.min(o, p) * (1 - u() * .002), c: p, v: 500 + 500 * u() }); }
    return b;
}
const base = { nombre: 'x', idea: '', marco: '1H', lado: 'compra', entrada: [{ a: { i: 'cierre' }, op: 'cruza_arriba', b: { i: 'ema', n: 20 } }], salida: { stop: 1.5, objetivo: 3, velas: 40 } }, K = { lado: 0, noche: 0 };

test('los indicadores dan lo que deben y no inventan valores al principio', () => {
    const x = Array.from({ length: 30 }, (_, i) => i + 1);
    assert.ok(Number.isNaN(calc.sma(x, 5)[3])); assert.equal(calc.sma(x, 5)[4], 3); assert.ok(Number.isNaN(calc.ema(x, 10)[8])); assert.equal(calc.ema(x, 10)[9], 5.5);
    assert.equal(calc.rsi(x, 14)[20], 100); assert.equal(calc.rsi(Array(30).fill(7), 14)[20], 50);
    assert.deepEqual([...calc.extremoPrevio([3, 9, 4, 5, 8, 1], 3, true)].slice(3), [9, 9, 8]);      // sin contar la vela de ahora
});

test('una estrategia nunca mira el futuro', () => {
    const b = camino(11, 2500, 36e5), r = taller.repasar({ ...base, lado: 'ambos', entrada: [{ a: { i: 'cierre' }, op: 'cruza_arriba', b: { i: 'max_previo', n: 20 } }, { a: { i: 'rsi', n: 14 }, op: 'mayor', b: { i: 'numero', x: 50 } }] });
    const todo = taller.simular(b, r, K), corte = 1800, corto = taller.simular(b.slice(0, corte), r, K);
    const otro = taller.simular(b.map((x, i) => i < corte ? x : { ...x, o: x.o * 3, h: x.h * 3, l: x.l * 3, c: x.c * 3 }), r, K);
    const antes = l => l.filter(o => o.j < corte - 1).map(o => [o.i, o.j, o.lado, o.R.toFixed(9)]);
    assert.ok(antes(todo).length > 30); assert.deepEqual(antes(corto), antes(todo)); assert.deepEqual(antes(otro), antes(todo));
    for (const o of todo) assert.ok(o.t > b[o.i].t, 'entra en la vela siguiente a la señal');
});

test('si en una vela toca el stop y el objetivo, cuenta el stop; los huecos y los costes se pagan', () => {
    const b = camino(5, 260, 36e5).map(x => ({ ...x, o: 100, h: 100.5, l: 99.5, c: 100 })); b[249].c = 100.4; b[250] = { ...b[250], o: 100, h: 120, l: 80, c: 100 };
    const r = taller.repasar({ ...base, entrada: [{ a: { i: 'cierre' }, op: 'mayor', b: { i: 'numero', x: 100.3 } }], salida: { stop: 1.5, objetivo: 3, velas: 5 } });
    const [o] = taller.simular(b, r, K); assert.equal(o.por, 'stop'); assert.ok(Math.abs(o.R + 1) < 1e-9);
    b[250] = { ...b[250], h: 100.5, l: 99.5 }; b[251] = { ...b[251], o: 90, h: 91, l: 89, c: 90 }; const [q] = taller.simular(b, r, K); assert.equal(q.por, 'stop con hueco'); assert.ok(q.R < -5);
    assert.ok(taller.simular(b, r, { lado: .001, noche: 0 })[0].R < q.R);
});

test('vender es comprar en el gráfico dado la vuelta', () => {
    const b = camino(21, 1500, 36e5), m = 1000, esp = b.map(x => ({ ...x, o: m - x.o, h: m - x.l, l: m - x.h, c: m - x.c }));
    const v = taller.simular(b, taller.repasar({ ...base, lado: 'venta' }), K), c = taller.simular(esp, taller.repasar(base), K);
    assert.ok(v.length > 20); assert.deepEqual(v.map(o => [o.i, o.R.toFixed(6)]), c.map(o => [o.i, o.R.toFixed(6)]));
});

test('las reglas que llegan de la IA se repasan: ni piezas raras ni números locos', () => {
    assert.throws(() => taller.repasar({ ...base, entrada: [{ a: { i: 'process.exit()' }, op: 'mayor', b: { i: 'cierre' } }] }), /No conozco/);
    assert.throws(() => taller.repasar({ ...base, entrada: [] }), /señal de entrada/); assert.throws(() => taller.repasar({ ...base, marco: '3m' }), /marco/);
    const r = taller.repasar({ ...base, salida: { stop: 0, objetivo: 999, velas: -3 }, entrada: [{ a: { i: 'ema', n: 99999 }, op: 'mayor', b: { i: 'rsi' } }] });
    assert.deepEqual(r.salida, { stop: .5, objetivo: 12, velas: 2, cierraSesion: false }); assert.equal(r.entrada[0].a.n, 300); assert.equal(r.entrada[0].b.n, 14);
    assert.match(taller.enPalabras(r), /media exponencial \(300\) está por encima de el RSI|media exponencial/);
});

test('el dictamen es severo, y más cuantas más veces se prueba', () => {
    const d = taller._test.dictamen, bien = { hacer: { n: 120, media: .2 }, elegir: { n: 40, media: .15 }, examen: { n: 40, media: .2, factor: 1.4 } };
    assert.equal(d(bien, 96, 1).nota, 'papel'); assert.equal(d(bien, 96, 5).nota, 'no'); assert.equal(d({ ...bien, examen: { n: 40, media: -.1, factor: .9 } }, 99, 1).nota, 'no'); assert.equal(d({ ...bien, examen: { n: 5, media: 1, factor: 3 } }, 99, 1).nota, 'pocas');
});

test('en mercados sin nada que ganar casi nunca aprueba nada', { timeout: 60000 }, () => {
    let aprueba = 0; for (let s = 1; s <= 16; s++) { const r = taller.buscar({ '1H': camino(900 + s * 31, 6000, 36e5) }, { lado: .0004, noche: .0001 }, false, 0); if (r.mejor && r.mejor.examen.nota === 'papel') aprueba++; }
    assert.ok(aprueba <= 3, 'aprobó ' + aprueba + ' de 16');
});

test('las cuentas largas van en otro hilo y un fallo no rompe nada', async () => {
    const r = await taller.aparte({ que: 'examinar', velas: camino(3, 3000, 36e5), regla: base, costes: K, intentos: 1 }); assert.ok(r.hacer.n > 10 && r.porque);
    await assert.rejects(taller.aparte({ que: 'examinar', velas: camino(3, 300, 36e5), regla: { ...base, marco: 'x' }, costes: K }), /marco/); assert.ok((await taller.aparte({ que: 'papel', velas: camino(3, 900, 36e5), regla: base, costes: K, desde: 0 })).n > 1);
});

// --- Con el bróker simulado
const pedidas = [];
Object.assign(broker, {
    historia: async (id, tf, n) => { pedidas.push([id, tf, n]); if (id === 41) return { error: 'timeout' }; return { bars: camino(id + MS[tf] / 1e5, Math.min(n, 3000), MS[tf], .0004) }; },
    diferencial: async () => ({ venta: 99.98, compra: 100.02 }), listaSimbolos: async () => [{ id: 999, nombre: 'MSFT.US', desc: 'Microsoft Corp' }], cargarEspecificaciones: async () => { }, enMantenimiento: () => ({ activo: false }),
    obtenerSpec: () => ({ digits: 2, vol: 10, minVolume: 10, divisa: 'USD', apalancamiento: 5, costes: { comisionTipo: 3, comision: 17500, swapCompra: -7, swapVenta: 1, swapTipo: 1 } }), estadoCuenta: async () => ({ ok: true, balanceEur: 987.5, margenUsadoEur: 100, margenLibreAproxEur: 887.5, posicionesAbiertasBroker: 2, riesgoObjetivoEur: 10 })
});
test('sabe de qué empresa le hablas, aunque no esté en el laboratorio', async () => {
    for (const [t, k] of [['nvidia', 'NVDA'], ['NVDA', 'NVDA'], ['el oro', 'XAUUSD'], ['las acciones de Tesla', 'TSLA'], ['el gráfico del DAX', 'GER40'], ['oro', 'XAUUSD'], ['Google', 'GOOGL'], ['Banco Santander', 'SAN'], ['microsoft', 'MSFT'], ['Microsoft Corp', 'MSFT'], ['zzzz', undefined], ['', undefined]]) assert.equal(((await mercado.resolver(t)) || {}).clave, k, t);
});
test('lee los cinco marcos, los niveles quedan a cada lado del precio y si falla el bróker lo dice', async () => {
    const r = await mercado.analizar(await mercado.resolver('NVDA')); assert.deepEqual(Object.keys(r.marcos), ['5m', '15m', '1H', '4H', '1D']);
    for (const x of r.resistencias) assert.ok(x.precio > r.precio); for (const x of r.soportes) assert.ok(x.precio < r.precio);
    const t = mercado.contar(r); assert.match(t, /NVDA/); assert.match(t, /1D: .*RSI \d/); assert.doesNotMatch(t, /NaN|undefined|null/);
    const n = pedidas.length; await mercado.analizar(await mercado.resolver('NVDA')); assert.equal(pedidas.length, n, 'no vuelve a pedir lo que acaba de mirar');
    await assert.rejects(mercado.analizar(await mercado.resolver('oro')), /Pepperstone no ha dado/);
});
test('explica lo que cobra el bróker', async () => {
    const t = mercado.contarCondiciones(await mercado.condiciones(await mercado.resolver('NVDA'))); assert.match(t, /1:5/); assert.match(t, /0,175 % por lado/); assert.match(t, /0,040 %/); assert.match(t, /-7,00 % al año/); assert.match(t, /hora de Italia/);
    assert.match(await mercado.brokers(), /987,50 €[\s\S]*ALPACA[\s\S]*no la ves ni la tocas/);
});
test('vigila: cuenta lo que cambia, no lo que ya estaba', async () => {
    const f = mercado._test.sucesos, sym = { clave: 'X' }, r = (precio, mas = {}) => ({ digitos: 2, precio, ayer: { alto: 110, bajo: 90 }, marcos: { '1H': { tendencia: 'alcista', ema200: 100, rsi: 55, ...mas }, '15m': { vela: 'verde normal', cerrada: 'a' } } });
    mercado._test.limpiar(); assert.deepEqual(f(sym, r(99)), []); const s = f(sym, r(101)); assert.equal(s.length, 1); assert.ok(s[0].fuerte); assert.match(s[0].texto, /por encima de la media de 200/); assert.deepEqual(f(sym, r(102)), []); assert.match(f(sym, r(111, { rsi: 80 })).map(x => x.texto).join(), /máximo de ayer.*muy caliente/);
});

// --- La mesa
function nuevaMesa() {
    const e = {}; let id = 0, gasto = 0; const m = require('./mesa')({ estado: () => e, guardar() { }, sumarGasto: x => { gasto += x; }, nuevoId: () => 'id' + ++id, cuando: t => String(t).slice(0, 16), modelos: ['x'], precio: [1, 1], pensar: () => ({}) }); return { e, m, gasto: () => gasto };
}
const REGLA = { nombre: 'Prueba', idea: 'x', marco: '1H', lado: 'compra', entrada: [{ a: { i: 'cierre' }, op: 'cruza_arriba', b: { i: 'ema', n: 20 } }], salida: { stop: 2, objetivo: 3, velas: 30 } };
test('analizar junta gráfico, noticias y bróker, y deja la empresa sobre la mesa', async t => {
    const { e, m, gasto } = nuevaMesa(); let veces = 0;
    t.mock.method(vertex, 'generar', async o => { veces++; const c = o.cuerpo('x'); assert.ok(c.tools); assert.match(c.contents[0].parts[0].text, /NVIDIA/); return { ok: true, usd: .001, partes: [{ text: 'Reuters: nuevo chip.' }], fuentes: { webSearchQueries: ['a'], groundingChunks: [{ web: { uri: 'https://r.com/x', title: 'reuters.com' } }, { web: { uri: 'javascript:alert(1)', title: 'malo' } }] } }; });
    const r = await m.hacer({ que: 'analizar', activo: 'nvidia', marco: '4H', idea: '' });
    assert.deepEqual(r.ver, { activo: 'NVDA', marco: '4H' }); assert.match(r.nota, /1D:[\s\S]*Reuters: nuevo chip[\s\S]*EL BRÓKER/); assert.deepEqual(r.fuentes, [{ titulo: 'reuters.com', url: 'https://r.com/x' }]); assert.equal(e.mesa.activo, 'NVDA'); assert.deepEqual(e.vigila, ['NVDA']); assert.ok(gasto() > .014);
    await m.hacer({ que: 'analizar', activo: '', marco: '', idea: '' }); assert.equal(veces, 1, 'las noticias valen 45 minutos');
    const c = await m.contexto(); assert.match(c, /LA MESA: estáis analizando NVDA[\s\S]*4H[\s\S]*Reuters[\s\S]*GRÁFICOS QUE VIGILAS: NVDA/);
    const p = await m.pantalla('NVDA', '1D'); assert.equal(p.marco, '1D'); assert.ok(p.velas.length === 160 && p.ema20.length === 160); assert.equal(p.operaciones[0].lado, 'compra');
    await assert.rejects(m.hacer({ que: 'grafico', activo: 'zzzz' }), /no tiene nada/); await assert.rejects(nuevaMesa().m.hacer({ que: 'grafico', activo: '' }), /No hay ninguna empresa/);
});
test('crea una estrategia, la examina y la guarda con su veredicto; una propuesta mala no la tumba', async t => {
    const { e, m } = nuevaMesa(); let n = 0;
    t.mock.method(vertex, 'generar', async () => ({ ok: true, usd: .002, partes: [{ text: JSON.stringify(n++ ? REGLA : { ...REGLA, entrada: [{ a: { i: 'luna_llena' }, op: 'mayor', b: { i: 'cierre' } }] }) }] }));
    const r = await m.hacer({ que: 'crear_estrategia', activo: 'NVDA', marco: '1H', idea: 'cruces' }); assert.equal(e.estrategias.length, 1); const x = e.estrategias[0];
    assert.match(r.nota, /VEREDICTO: /); assert.match(r.nota, /En el examen, con meses que no había visto/); assert.ok(['papel', 'no', 'pocas'].includes(x.examen.nota)); assert.equal(!!x.papel, x.examen.nota === 'papel'); assert.equal(e.cuaderno.NVDA.intentos, 1); assert.ok(x.examen.curva.length < 200);
    x.papel = { desde: new Date(Date.now() - 300 * 36e5).toISOString(), n: 0 }; const q = await m.hacer({ que: 'estrategias', activo: '' }); assert.match(q.nota, /EN PAPEL:[\s\S]*Prueba/); assert.ok(x.papel.visto);
});
test('prueba las clásicas y no vende humo', { timeout: 60000 }, async () => { const { m } = nuevaMesa(), r = await m.hacer({ que: 'buscar_estrategia', activo: 'NVDA' }); assert.match(r.nota, /combinaciones[\s\S]*No le vendas humo/); });

test('prueba una estrategia en varios mercados y solo guarda las que aprueban', async t => {
    const { e, m } = nuevaMesa(), pide = [], notas = { TSLA: 'no', AAPL: 'papel' }; let i = 0; t.mock.method(taller, 'aparte', async x => { pide.push(x.intentos); return { hacer: {}, elegir: {}, examen: {}, curva: [], porque: 'x', nota: Object.values(notas)[i++] }; });
    const r = await m.probarEn(['TSLA', 'AAPL', 'MSFT'], REGLA); assert.deepEqual(r, [{ activo: 'TSLA', nota: 'no' }, { activo: 'AAPL', nota: 'papel' }]); assert.deepEqual(pide, [2, 3], 'el listón sube con cada mercado'); assert.deepEqual(e.estrategias.map(x => [x.activo, !!x.papel]), [['AAPL', true]]); assert.equal(e.cuaderno.TSLA.intentos, 1);
});

test('las pruebas respetan el horario de bolsa, y las piezas nuevas no miran el futuro', () => {
    const J = { zona: 'America/New_York', abre: '09:32', cierra: '15:55' }, t0 = Date.parse('2026-10-26T00:00:00Z'), b = camino(17, 24 * 40, 36e5, 0, t0 + 24 * 40 * 36e5), T2 = taller._test, s = T2.sesiones(b, J), hora = x => T2.enZona(x.t, 'America/New_York').min / 60;
    b.forEach((x, i) => { if (s.puede[i]) assert.ok(hora(x) >= 9.6 && hora(x) <= 15.6 && T2.enZona(x.t, 'America/New_York').dia % 6, new Date(x.t).toISOString()); }); assert.ok(s.puede.reduce((a, x) => a + x, 0) > 120); const cambio = Date.parse('2026-11-02T14:00:00Z'); assert.equal(T2.enZona(cambio, 'America/New_York').min, 9 * 60, 'con el cambio de hora hecho'); assert.equal(T2.enZona(Date.parse('2026-10-30T14:00:00Z'), 'America/New_York').min, 10 * 60);
    const r = taller.repasar({ ...base, lado: 'ambos', salida: { stop: 5, objetivo: 10, velas: 100 }, entrada: [{ a: { i: 'tendencia_4h' }, op: 'mayor', b: { i: 'numero', x: -.5 } }, { a: { i: 'dist_soporte' }, op: 'menor', b: { i: 'numero', x: 3 } }] }), k = { ...K, jornada: J }, o = taller.simular(b, r, k); assert.ok(o.length > 8); for (const x of o) assert.ok(x.fin - x.t < 9 * 36e5 && new Date(x.t).getUTCDate() === new Date(x.fin).getUTCDate(), 'nunca se queda de noche');
    const c = 700, corto = taller.simular(b.slice(0, c), r, k), an = l => l.filter(x => x.j < c - 12).map(x => [x.i, x.R.toFixed(8)]); assert.deepEqual(an(corto), an(o)); for (const f of [x => T2.mayor(x, 864e5), x => T2.mayor(x, 144e5), x => [...T2.soporte(x, calc.atr(x))], T2.giro]) assert.deepEqual([...f(b.slice(0, c))].slice(0, c), [...f(b)].slice(0, c));
    assert.deepEqual(taller.costes({ turno: 'US', abre: '09:32', cierra: '15:55', zona: 'America/New_York' }).jornada, J); assert.equal(taller.costes({ turno: 'CRYPTO', siempre: true, abre: '0', cierra: '1', zona: 'UTC' }).jornada, undefined); assert.match(taller.examinar(b, { ...r, marco: '4H' }, k).porque, /cerráis cada día/); assert.match(taller.examinarMetodo(b, [{ ...r, marco: '1D' }], k)[0].error, /cerráis/); const m = taller.examinarMetodo(b, [r], k)[0]; assert.ok(m.e.n && m.x.n && m.a.n > 50);
});

test('pasa una entrada contada con palabras a reglas y la prueba en el otro hilo', async t => {
    const { m, gasto } = nuevaMesa(); let v = 0; t.mock.method(vertex, 'generar', async o => { const c = o.cuerpo('x'); assert.match(c.contents[0].parts[0].text, /no la mejores[\s\S]*«Retroceso»[\s\S]*vuelve al soporte/); assert.match(c.systemInstruction.parts[0].text, /tendencia_dia[\s\S]*dist_soporte[\s\S]*hora/); return { ok: true, usd: .004, partes: [{ text: JSON.stringify(v++ ? { regla: { ...REGLA, entrada: [] }, activos: [], fiel: 9, falta: '' } : { regla: { ...REGLA, entrada: [{ a: { i: 'tendencia_dia' }, op: 'mayor', b: { i: 'numero', x: .5 } }, { a: { i: 'dist_soporte' }, op: 'menor', b: { i: 'numero', x: 1.5 } }] }, activos: ['nvda', 'INVENTADO'], fiel: 8, falta: 'la lectura del volumen' }) }] }; });
    const e = { nombre: 'Retroceso', tipo: 'retroceso', cuando: 'vuelve al soporte', mercados: 'Nvidia', marco: '1H' }, r = await m.traducir(e, ['stop detrás'], ['NVDA', 'TSLA']); assert.deepEqual(r.activos, ['NVDA']); assert.equal(r.regla.nombre, 'Retroceso'); assert.equal(r.fiel, 8); assert.ok(gasto() > .003); await assert.rejects(m.traducir(e, [], ['NVDA']), /señal de entrada/);
    const x = await m.examinarEn('NVDA', [r.regla, { ...r.regla, marco: '4H' }]); assert.ok(x[0].dias > 20 && x[0].a.n > 10); assert.match(x[1].error, /cerráis cada día/); assert.deepEqual(await m.examinarEn('zzzz', [r.regla]), [null]);
});

test('contra el sobreajuste: el listón sube con todo lo probado y una regla que solo vale con su número exacto suspende', () => {
    const l = n => taller._test.dictamen({ hacer: { n: 100, media: .2 }, elegir: { n: 40, media: .2 }, examen: { n: 40, media: .2, factor: 1.5 } }, 99.3, n); assert.equal(l(1).nota, 'papel'); assert.equal(l(10).nota, 'papel'); assert.equal(l(50).nota, 'no'); assert.equal(l(50).liston, 99.8); assert.equal(l(1e4).liston, 99.9);
    const r = taller.repasar({ ...base, entrada: [{ a: { i: 'rsi', n: 7 }, op: 'menor', b: { i: 'numero', x: 30 } }], salida: { stop: 2, objetivo: 2, velas: 30 } }), v = taller.vecinasDe(r); assert.equal(v.length, 10); assert.equal(r.salida.stop, 2, 'no toca la original'); assert.ok(v.every(x => JSON.stringify(x) !== JSON.stringify(r))); assert.ok(v.some(x => x.entrada[0].b.x === 25.5) && v.some(x => x.salida.objetivo === 2.5));
    // Un mercado que vuelve a su media: hay algo que ganar y los números de al lado también ganan
    let s = 77, p = 100, m = 100; const u = () => (s = (s * 48271) % 2147483647) / 2147483647, b = Array.from({ length: 6000 }, (_, i) => { const o = p; m += (p - m) / 20; p *= 1 + (u() + u() + u() - 1.5) * .006 - .08 * (p / m - 1); return { t: 1.6e12 + i * 36e5, o, h: Math.max(o, p) * 1.0006, l: Math.min(o, p) * .9994, c: p, v: 1 }; });
    const q = taller.aguanta(b, r, K); assert.ok(q.bien, JSON.stringify(q)); const e = taller.examinar(b, r, K, 1); assert.equal(e.nota, 'papel', e.porque); assert.ok(e.vecinas.bien); assert.ok(e.examen.t > 1); assert.equal(taller.aguanta(camino(5, 6000, 36e5, -.0004), r, { lado: .001, noche: 0 }).bien, false);
});

test('en un índice no gasta el estudio en velas diarias: la pasa a una hora o dice que no se puede', async t => {
    const { m } = nuevaMesa(), sym = await mercado.resolver('US500'), D = { ...REGLA, marco: '1D' }; let v = 0, textos = []; const da = l => { v = 0; textos = []; t.mock.method(vertex, 'generar', async o => { textos.push(o.cuerpo('x').contents[0].parts[0].text); return { ok: true, usd: 0, partes: [{ text: JSON.stringify(l[Math.min(v++, l.length - 1)]) }] }; }); }; da([D, { ...REGLA, marco: '1H' }]); const x = await m.estudiar(sym, 'RSI de 2 en velas diarias'); assert.equal(x.regla.marco, '1H'); assert.match(textos[0], /solo valen velas de 5m, 15m o 1H/); assert.match(textos[1], /va en 1D y aquí se cierra cada día/); da([D]); await assert.rejects(m.estudiar(sym, 'x'), e => e.codigo === 422 && /solo sirve en velas de 1D/.test(e.message));
});
