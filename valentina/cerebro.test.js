'use strict';
// node --test valentina/cerebro.test.js   (sin red: El Edificio y Gemini están simulados)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { Memoria } = require('./memoria'), { Edificio } = require('./edificio'), { reflexionar } = require('./reflexion'), { pensador } = require('./pensar'), { enLaMesa, instrucciones, SISTEMA } = require('./caracter');
const nueva = () => new Memoria(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cer-')), 'm.json'));
const contesta = (codigo, d) => { const visto = [], pide = async (url, o) => { visto.push({ url, ...o }); return { ok: codigo < 400, status: codigo, json: async () => { if (d instanceof Error) throw d; return d; } }; }; return { pide, visto }; };

test('un proyecto se pone al día por su nombre, sin repetirse ni perder lo que ya sabía', () => {
    const m = nueva(); m.usar('proyecto', { nombre: 'Web de Zabor', estado: 'Empezada', siguiente: 'Fotos de la carta', fecha: '2027-01-10' }); m.usar('proyecto', { nombre: 'web de zabor', estado: 'Fotos hechas' });
    assert.strictEqual(m.d.proyectos.length, 1); assert.deepStrictEqual([m.d.proyectos[0].estado, m.d.proyectos[0].siguiente], ['Fotos hechas', 'Fotos de la carta']);
    assert.strictEqual(m.usar('proyecto', { nombre: 'X', fecha: 'pronto' }).ok, false);
});
test('no guarda claves ni números privados, y no se enfada con frases normales', () => {
    const m = nueva();
    for (const t of ['La contraseña del wifi es gato', 'Su tarjeta es 4111 1111 1111 1111', 'La clave de la caja es 8841', 'IBAN IT60X0542811101000000123456', 'El PIN es 1234']) assert.strictEqual(m.usar('recordar', { texto: t }).ok, false, t);
    for (const t of ['Dice que la clave es tener paciencia', 'Le gusta madrugar', 'El móvil nuevo acaba en 783', 'El menú cuesta 25 euros y entra el 2027-01-10']) assert.strictEqual(m.usar('recordar', { texto: t }).ok, true, t);
    assert.strictEqual(m.usar('apuntar', { texto: 'Pagar con la tarjeta 4111-1111-1111-1111' }).ok, false);
});
test('una memoria de la versión anterior sigue valiendo', () => {
    const f = nueva().archivo; fs.writeFileSync(f, JSON.stringify({ version: 1, serie: 4, ficha: 'x', recuerdos: [{ id: 'r4', texto: 'Le gusta el mar', a: '2026-12-24T10:00:00Z' }], pendientes: [], diario: [], ultima: null, gasto: { dia: '', usd: 0 } }));
    const m = new Memoria(f); assert.strictEqual(m.usar('seguir', { texto: '¿Cómo fue el examen?' }).id, 'h5'); assert.match(instrucciones(m.d), /Le gusta el mar/);
});
test('un encargo solo vale con recibo', async () => {
    let x = contesta(200, { ok: true, tramiteId: 'MP-2026-001' }), e = new Edificio({ llave: 'k', pide: x.pide }), r = await e.encargar({ receptor: 'Lucero', asunto: 'Mirar las neveras', tipo: 'INVENTADO' });
    assert.deepStrictEqual([r.ok, r.recibo], [true, 'MP-2026-001']); const c = JSON.parse(x.visto[0].body); assert.deepStrictEqual([c.accion, c.reina, c.receptor, c.tipo, c.prioridad], ['crear', 'valentina', 'lucero', 'ORDEN_OPERATIVA', 'NORMAL']); assert.strictEqual(x.visto[0].headers['x-reina-key'], 'k');
    assert.strictEqual((await new Edificio({ llave: 'k', pide: contesta(200, { ok: true }).pide }).encargar({ receptor: 'lucero', asunto: 'x' })).ok, false);
    r = await new Edificio({ llave: 'k', pide: contesta(401, { error: 'UNAUTHORIZED', mensaje: 'Acceso denegado' }).pide }).encargar({ receptor: 'lucero', asunto: 'x' }); assert.deepStrictEqual([r.ok, r.codigo, r.error], [false, 401, 'Acceso denegado']);
    x = contesta(200, {}); assert.strictEqual((await new Edificio({ llave: 'k', pide: x.pide }).encargar({ receptor: 'grace', asunto: 'x' })).ok, false); assert.strictEqual(x.visto.length, 0);
});
test('sin llave, sin red o con una respuesta rota, lo dice y no se inventa nada', async () => {
    const x = contesta(200, {}); assert.match((await new Edificio({ llave: '', pide: x.pide }).parte()).error, /No estoy conectada/); assert.strictEqual(x.visto.length, 0);
    assert.match((await new Edificio({ llave: 'k', pide: async () => { throw new TypeError('fetch failed'); } }).tramites()).error, /Sin conexión/);
    assert.strictEqual((await new Edificio({ llave: 'k', pide: contesta(200, new Error('html')).pide }).parte()).ok, false);
});
test('un fallo que llega con HTTP 200 es un fallo, y no se repite el encargo', async () => {
    const x = contesta(200, { ok: false, error: 'Firestore no responde' }), r = await new Edificio({ llave: 'k', pide: x.pide }).encargar({ receptor: 'fiona', asunto: 'Precio' });
    assert.deepStrictEqual([r.ok, r.error, x.visto.length], [false, 'Firestore no responde', 1]);
});
test('la lista se filtra aquí y saca lo que espera a Pedro; el Reloj, solo de lectura', async () => {
    const x = contesta(200, { ok: true, tramites: [{ id: 'a', receptor: { nombre: 'Fiona' }, asunto: 'Prensa', estado: 'PENDIENTE_CONTROL', respuestaFactual: null, requierePedro: true, notaReina: '¿Acero o fundición?' }, { tramiteId: 'b', receptor: { nombre: 'Lucero' }, asunto: 'Carta', estado: 'RESPONDIDO', respuestaFactual: 'Hecha' }] }), e = new Edificio({ llave: 'k', pide: x.pide });
    const p = await e.tramites('PENDIENTE_CONTROL'); assert.strictEqual(p.cuantos, 1); assert.deepStrictEqual([p.tramites[0].recibo, p.tramites[0].espera_a_pedro], ['a', '¿Acero o fundición?']); assert.ok(!x.visto[0].url.includes('estado='));
    await e.parte(); assert.ok(x.visto[1].url.endsWith('/relojNocturno?fase=0800&enviar=false')); assert.strictEqual(x.visto[1].method, 'GET');
});
test('al repasar, solo entra lo que cumple las reglas', async () => {
    const m = nueva(); m.usar('recordar', { texto: 'Trabaja los sábados' }); m.usar('seguir', { texto: '¿Llamó al gestor?' }); m.usar('apuntar', { texto: 'Comprar café' });
    const datos = { resumen: 'Hablaron del restaurante.', recuerdos: ['Prefiere reunirse por la tarde', 'La contraseña de la app es 1234', 7], corregir: [{ id: 'r1', texto: 'Ya no trabaja los sábados' }, { id: 'r99', texto: 'x' }], borrar: ['p3', 'y1', 'r55'], proyectos: [{ nombre: 'Carta nueva', siguiente: 'Pedir precios', fecha: '2027-01-15' }, 'raro'], hilos: ['¿Qué tal los precios?'], cerrar: ['h2', 'p3'] };
    const r = await reflexionar({ charla: [{ quien: 'Pedro', texto: 'Ya no trabajo los sábados, y prefiero vernos por la tarde' }], memoria: m, preguntar: async () => ({ ok: true, usd: .002, datos }) });
    assert.deepStrictEqual(r, { ok: true, recuerdos: 1, corregidos: 1, borrados: 0, proyectos: 1, hilos: 1 });
    assert.deepStrictEqual(m.d.recuerdos.map(x => x.texto), ['Ya no trabaja los sábados', 'Prefiere reunirse por la tarde']); assert.deepStrictEqual(m.d.hilos.map(x => x.texto), ['¿Qué tal los precios?']);
    assert.strictEqual(m.d.pendientes.length, 1); assert.ok(m.d.gasto.usd > 0);
});
test('si él no ha dicho nada no gasta, y si Google falla lo intenta dos veces y no toca nada', async () => {
    const m = nueva(); let n = 0; const preguntar = async () => { n++; return { ok: false, usd: 0, error: 'Google 503' }; };
    assert.strictEqual((await reflexionar({ charla: [{ quien: 'Valentina', texto: 'Hola, ¿estás ahí?' }, { quien: 'Pedro', texto: 'sí' }], memoria: m, preguntar })).nada, true); assert.strictEqual(n, 0);
    assert.deepStrictEqual(await reflexionar({ charla: [{ quien: 'Pedro', texto: 'hoy he vendido mucho en el restaurante' }], memoria: m, preguntar }), { ok: false, error: 'Google 503' }); assert.strictEqual(n, 2); assert.strictEqual(m.d.recuerdos.length, 0);
});
test('trae preparado lo que vence, lo que se pasó y lo que lleva parado, por ese orden', () => {
    const m = nueva(), ahora = new Date('2027-01-10T09:00:00Z'); m.usar('apuntar', { texto: 'Dentista', fecha: '2027-01-10T18:00' }); m.usar('apuntar', { texto: 'Pagar la luz', fecha: '2027-01-08T12:00' }); m.usar('apuntar', { texto: 'Vacaciones', fecha: '2027-08-01T09:00' });
    m.usar('proyecto', { nombre: 'Web', siguiente: 'Publicar', fecha: '2027-01-09' }); m.usar('proyecto', { nombre: 'Leads', estado: 'x' }); m.d.proyectos[1].a = '2026-12-30T00:00:00Z';
    assert.deepStrictEqual(enLaMesa(m.d, ahora).split('\n'), ['- Se pasó: Pagar la luz (2027-01-08 12:00)', '- Web: Publicar (era para el 2027-01-09)', '- Hoy, 18:00: Dentista', '- Leads: 11 días sin novedades']);
});
test('pensar: no cuela los pensamientos, cuenta el gasto y no enseña la clave si falla', async () => {
    const ok = contesta(200, { candidates: [{ content: { parts: [{ text: 'mmm', thought: true }, { text: '{"a":1}' }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 100 } });
    const r = await pensador({ clave: 'SECRETA', pide: ok.pide })({ sistema: 's', texto: 't', json: true }); assert.deepStrictEqual(r.datos, { a: 1 }); assert.ok(Math.abs(r.usd - .003) < 1e-9); assert.ok(!ok.visto[0].url.includes('SECRETA'));
    const mal = await pensador({ clave: 'SECRETA', pide: contesta(403, { error: { message: 'key SECRETA' } }).pide })({ sistema: 's', texto: 't' }); assert.deepStrictEqual(mal, { ok: false, usd: 0, error: 'Google 403' });
});
test('su carácter público no lleva nada privado', () => { assert.doesNotMatch(SISTEMA, /@|HACCP|hijos? de|\+\d{2}/); });
