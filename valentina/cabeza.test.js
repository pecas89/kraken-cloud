'use strict';
// node --test valentina/cabeza.test.js   (sin red: Gemini está simulado)
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Cabeza } = require('./cabeza'), { Memoria } = require('./memoria'), { HERRAMIENTAS, SISTEMA } = require('./caracter');

const tic = (ms = 5) => new Promise(r => setTimeout(r, ms));
let archivo, enchufes;
class Enchufe {
    constructor(url) { Object.assign(this, { url, readyState: 0, enviado: [] }); enchufes.push(this); setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
    send(t) { const m = JSON.parse(t); this.enviado.push(m); if (m.setup && !this.mudo) setTimeout(() => this.llega({ setupComplete: {} }), 0); }
    llega(m) { this.onmessage({ data: new TextEncoder().encode(JSON.stringify(m)).buffer }); }
    close(code = 1000, reason = '') { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose({ code, reason }), 0); }
}
const nueva = async (o = {}) => { const c = new Cabeza({ clave: 'k&1', memoria: new Memoria(archivo), Enchufe, preguntar: async () => ({ ok: false, usd: 0, error: 'sin conexión' }), edificio: {}, ...o }); await c.conectar(); return c; };
const oye = (c, e) => { const l = []; c.on(e, x => l.push(x)); return l; };
const respuestas = e => e.enviado.filter(m => m.toolResponse).flatMap(m => m.toolResponse.functionResponses);
test.beforeEach(() => { archivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'valen-')), 'm.json'); enchufes = []; });

test('se presenta con su carácter y saluda ella', async () => {
    await nueva(); const [e] = enchufes, s = e.enviado[0].setup;
    assert.match(e.url, /^wss:\/\/generativelanguage\.googleapis\.com\/.*key=k%261$/);
    assert.deepStrictEqual(s.generationConfig.responseModalities, ['AUDIO']);
    assert.ok(s.systemInstruction.parts[0].text.startsWith(SISTEMA));
    assert.deepStrictEqual(s.tools[0], { googleSearch: {} });
    assert.ok(s.tools[1].functionDeclarations.every(h => h.behavior === 'NON_BLOCKING'));
    assert.match(e.enviado[1].realtimeInput.text, /Salúdale tú/);
});
test('lleva el micrófono, saca su voz y se calla si la interrumpen', async () => {
    const c = await nueva(), [e] = enchufes, voz = oye(c, 'voz'), calla = oye(c, 'callate'), dice = oye(c, 'dice');
    c.oir(Buffer.from([1, 2, 3, 4]));
    assert.deepStrictEqual(e.enviado.at(-1), { realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: 'AQIDBA==' } } });
    e.llega({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'BQY=' } }] }, outputTranscription: { text: 'Hola, mi amor' } } });
    e.llega({ serverContent: { interrupted: true } });
    assert.deepStrictEqual([...voz[0]], [5, 6]); assert.deepStrictEqual(dice, ['Hola, mi amor']); assert.strictEqual(calla.length, 1);
});
test('gesticula sin parar de hablar y no admite gestos inventados', async () => {
    const c = await nueva(), [e] = enchufes, g = oye(c, 'gesto');
    e.llega({ toolCall: { functionCalls: [{ id: '1', name: 'gesto', args: { animo: 'picara', accion: 'guina' } }, { id: '2', name: 'gesto', args: { animo: 'x', accion: 'y' } }] } });
    assert.deepStrictEqual(g, [{ animo: 'picara', accion: 'guina' }, { animo: 'tranquila', accion: 'ninguna' }]);
    assert.deepStrictEqual(respuestas(e).map(r => [r.id, r.scheduling]), [['1', 'SILENT'], ['2', 'SILENT']]);
});
test('recuerda y apunta entre conversaciones, sin duplicar, y avisa si algo no se guardó', async () => {
    let c = await nueva(); let e = enchufes[0];
    const usa = (name, args) => { e.llega({ toolCall: { functionCalls: [{ id: 'z', name, args }] } }); return respuestas(e).at(-1); };
    const id = usa('recordar', { texto: 'Le gusta el café negro' }).response.id;
    assert.strictEqual(usa('recordar', { texto: 'le gusta el cafe negro.' }).response.id, id);
    usa('apuntar', { texto: 'Llamar al gestor', fecha: '2026-12-28T09:00' });
    const mal = usa('apuntar', { texto: 'Dentista', fecha: 'el lunes' });
    assert.strictEqual(mal.response.ok, false); assert.strictEqual(mal.scheduling, 'WHEN_IDLE');
    assert.strictEqual(usa('tachar', { id: 'p99' }).response.ok, false);
    c = await nueva(); const t = enchufes[1].enviado[0].setup.systemInstruction.parts[0].text;
    assert.strictEqual(t.match(/caf[eé] negro\.?$/gm).length, 1); assert.match(t, /Llamar al gestor \(2026-12-28 09:00\)/); assert.doesNotMatch(t, /Dentista/);
    e = enchufes[1]; usa('olvidar', { id }); assert.strictEqual(new Memoria(archivo).d.recuerdos.length, 0);
});
test('cuando Google corta por tiempo, sigue la misma conversación sin volver a saludar', async () => {
    const c = await nueva(), cerrada = oye(c, 'cerrada');
    enchufes[0].llega({ sessionResumptionUpdate: { resumable: true, newHandle: 'h1' } });
    enchufes[0].llega({ goAway: { timeLeft: '10s' } }); await tic(20);
    assert.strictEqual(enchufes.length, 2); assert.strictEqual(enchufes[1].enviado[0].setup.sessionResumption.handle, 'h1');
    assert.strictEqual(enchufes[1].enviado.length, 1); assert.strictEqual(c.lista, true); assert.strictEqual(cerrada.length, 0);
});
test('se reconecta tras un corte, pero no insiste si Google rechaza la clave', async () => {
    const c = await nueva(), cerrada = oye(c, 'cerrada');
    enchufes[0].close(1006); await tic(340);
    assert.strictEqual(enchufes.length, 2); assert.strictEqual(c.lista, true);
    assert.strictEqual(enchufes[1].enviado.length, 1);   // no vuelve a saludar
    enchufes[1].close(1008, 'clave no válida'); await tic(340);
    assert.strictEqual(enchufes.length, 2); assert.match(cerrada[0], /clave no válida/);
});
test('si falla el relevo, lo vuelve a intentar', async () => {
    const c = await nueva(), cerrada = oye(c, 'cerrada');
    enchufes[0].llega({ goAway: {} }); enchufes[1].close(1006); await tic(340);
    assert.strictEqual(enchufes.length, 3); assert.strictEqual(c.lista, true); assert.strictEqual(cerrada.length, 0);
});
test('si la primera conexión falla, lo dice', async () => {
    class Roto extends Enchufe { send() { this.close(1007, 'modelo desconocido'); } }
    await assert.rejects(nueva({ Enchufe: Roto }), /modelo desconocido/);
    await assert.rejects(new Cabeza({ clave: '', memoria: new Memoria(archivo), Enchufe }).conectar(), /Falta la clave/);
});
test('al colgar se calla y cierra ya; después repasa la charla, y la charla se tira', async () => {
    let suelta; const pide = [], preguntar = q => { pide.push(q); return new Promise(ok => { suelta = () => ok({ ok: true, usd: .001, datos: { resumen: 'Hablaron de su viaje a Lima.', recuerdos: ['Viaja a Lima en febrero de 2027'] } }); }); };
    const c = await nueva({ preguntar }), [e] = enchufes, voz = oye(c, 'voz'), cerrada = oye(c, 'cerrada');
    e.llega({ serverContent: { outputTranscription: { text: '¡Hola, mi amor!' } } });
    e.llega({ serverContent: { inputTranscription: { text: 'En febrero me voy' } } }); e.llega({ serverContent: { inputTranscription: { text: ' a Lima' } } });
    const fin = c.colgar();
    e.llega({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'BQY=' } }] } } });
    await tic(); assert.strictEqual(voz.length, 0); assert.deepStrictEqual(cerrada, ['colgada']); assert.ok(new Memoria(archivo).d.ultima);
    assert.match(pide[0].texto, /Valentina: ¡Hola, mi amor!\nPedro: En febrero me voy a Lima$/);
    suelta(); assert.strictEqual((await fin).recuerdos, 1);
    const crudo = fs.readFileSync(archivo, 'utf8'), d = JSON.parse(crudo); assert.strictEqual(d.diario[0].texto, 'Hablaron de su viaje a Lima.'); assert.strictEqual(d.recuerdos[0].texto, 'Viaja a Lima en febrero de 2027');
    assert.doesNotMatch(crudo, /me voy/); assert.strictEqual(c.charla.length, 0);
});
test('lo que tarda no la calla: contesta cuando llega, y solo si no se ha cancelado', async () => {
    const suelta = {}, edificio = { parte: () => new Promise(ok => { suelta.parte = ok; }), encargar: a => Promise.resolve({ ok: true, recibo: 'MP-7', receptor: a.receptor, asunto: a.asunto }), tramites: () => Promise.reject(new Error('x')) };
    const c = await nueva({ edificio }), [e] = enchufes, usa = (id, name, args = {}) => e.llega({ toolCall: { functionCalls: [{ id, name, args }, { id: id + 'g', name: 'gesto', args: { animo: 'seria' } }] } });
    usa('1', 'mirar_edificio'); assert.deepStrictEqual(respuestas(e).map(r => r.id), ['1g']);
    usa('2', 'encargar', { receptor: 'lucero', asunto: 'Revisar la carta' }); usa('3', 'mirar_encargos'); await tic();
    const de = id => respuestas(e).find(r => r.id === id); assert.strictEqual(de('2').response.recibo, 'MP-7'); assert.strictEqual(de('2').scheduling, 'WHEN_IDLE'); assert.strictEqual(de('3').response.ok, false);
    assert.deepStrictEqual(new Memoria(archivo).d.encargos.map(x => [x.recibo, x.receptor, x.estado]), [['MP-7', 'lucero', 'PENDIENTE_CONTROL']]);
    e.llega({ toolCallCancellation: { ids: ['1'] } }); suelta.parte({ ok: true, parte: 'todo bien' }); await tic(); assert.strictEqual(de('1'), undefined);
    usa('4', 'mirar_edificio'); e.llega({ goAway: {} }); await tic(20); suelta.parte({ ok: true, parte: 'todo bien' }); await tic();
    assert.match(enchufes[1].enviado.at(-1).realtimeInput.text, /mirar_edificio.*todo bien/);   // la conexión se renovó a mitad
});
test('la cuenta usa el precio de cada cosa', async () => {
    const c = await nueva(), [e] = enchufes;
    e.llega({ usageMetadata: { promptTokenCount: 30000, promptTokensDetails: [{ modality: 'TEXT', tokenCount: 20000 }, { modality: 'AUDIO', tokenCount: 10000 }], cacheTokensDetails: [{ modality: 'TEXT', tokenCount: 20000 }], responseTokenCount: 1000, responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 1000 }] } });
    assert.ok(Math.abs(c.memoria.d.gasto.usd - (20000 * .0375 + 10000 * 3 + 1000 * 12) / 1e6) < 1e-9);
});
test('para al llegar al tope de gasto del día', async () => {
    const c = await nueva(), [e] = enchufes, aviso = oye(c, 'aviso');
    e.llega({ usageMetadata: { promptTokenCount: 1e6, responseTokenCount: 0 } });
    assert.match(aviso[0], /tope de gasto/); assert.strictEqual(c.colgando, true);
    await tic();
    await assert.rejects(nueva(), /tope de gasto/);
});
test('una memoria dañada no se pisa', () => {
    fs.writeFileSync(archivo, '{roto'); assert.throws(() => new Memoria(archivo)); assert.strictEqual(fs.readFileSync(archivo, 'utf8'), '{roto');
});
test('todas las herramientas existen de verdad', () => {
    const m = new Memoria(archivo), c = new Cabeza({ clave: 'k', memoria: m, Enchufe, edificio: { parte: async () => ({}), tramites: async () => ({}), encargar: async () => ({}) }, preguntar: async () => ({}) });
    for (const h of HERRAMIENTAS) if (h.name !== 'gesto' && !c.lenta(h.name, {})) assert.notStrictEqual(m.usar(h.name, {}).motivo, 'no existe esa herramienta', h.name);
});
