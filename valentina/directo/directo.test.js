'use strict';
const { test } = require('node:test'), assert = require('node:assert'), { EventEmitter, once } = require('node:events'), fs = require('fs'), os = require('os'), path = require('path');
const { crear } = require('./servidor');

class Falsa extends EventEmitter {
    constructor(error) { super(); Object.assign(this, { error, oido: [], escrito: [], colgada: 0 }); }
    async conectar() { if (this.error) throw this.error; }
    oir(b) { this.oido.push(Buffer.from(b)); } escribir(t) { this.escrito.push(t); } silencio() { }
    colgar() { this.colgada++; this.emit('cerrada', 'colgada'); }
}
async function montar(t, error) {
    const medios = fs.mkdtempSync(path.join(os.tmpdir(), 'val-')); fs.writeFileSync(path.join(medios, 'foto.jpg'), 'x'); fs.writeFileSync(path.join(medios, 'secreto.txt'), 'x');
    const cabezas = [], s = crear({ llave: 'arepa-dulce', medios, nueva: () => { const c = new Falsa(error); cabezas.push(c); return c; } });
    s.listen(0, '127.0.0.1'); await once(s, 'listening'); t.after(() => { s.closeAllConnections(); s.close(); fs.rmSync(medios, { recursive: true }); });
    const base = '127.0.0.1:' + s.address().port;
    const abrir = async llave => {
        const w = new WebSocket(`ws://${base}/voz`), llega = [], espera = []; w.binaryType = 'arraybuffer';
        w.onmessage = e => { const m = typeof e.data === 'string' ? JSON.parse(e.data) : Buffer.from(e.data); (espera.shift() || (x => llega.push(x)))(m); };
        w.siguiente = () => llega.length ? Promise.resolve(llega.shift()) : new Promise(ok => espera.push(ok));
        w.cerrada = new Promise(ok => { w.onclose = ok; }); await new Promise(ok => { w.onopen = ok; }); w.send(JSON.stringify({ tipo: 'llave', llave })); return w;
    };
    return { base, cabezas, abrir };
}

test('sin la llave buena no se habla con ella, y a la quinta hay que esperar', async t => {
    const { abrir, cabezas } = await montar(t);
    for (let i = 0; i < 5; i++) { const w = await abrir('mala'); assert.equal((await w.siguiente()).motivo, 'Esa no es la llave.'); await w.cerrada; }
    const w = await abrir('arepa-dulce'); assert.match((await w.siguiente()).motivo, /Espera/); assert.equal(cabezas.length, 0);
});
test('la voz va y viene, y al irse él se cuelga', async t => {
    const { abrir, cabezas } = await montar(t), w = await abrir('arepa-dulce');
    assert.equal((await w.siguiente()).tipo, 'dentro'); const c = cabezas[0];
    w.send(new Uint8Array([1, 2, 3, 4])); w.send(JSON.stringify({ tipo: 'escribe', texto: 'hola' }));
    c.emit('voz', Buffer.from([9, 8])); assert.deepEqual([...await w.siguiente()], [9, 8]);
    c.emit('gesto', { animo: 'alegre', accion: 'rie' }); assert.deepEqual(await w.siguiente(), { tipo: 'gesto', animo: 'alegre', accion: 'rie' });
    c.emit('callate'); assert.equal((await w.siguiente()).tipo, 'callate');
    assert.deepEqual([...c.oido[0]], [1, 2, 3, 4]); assert.deepEqual(c.escrito, ['hola']);
    w.close(); await w.cerrada; await new Promise(ok => setTimeout(ok, 50)); assert.equal(c.colgada, 1);
});
test('si la abre en otro sitio, la primera se cierra', async t => {
    const { abrir, cabezas } = await montar(t), a = await abrir('arepa-dulce'); await a.siguiente();
    const b = await abrir('arepa-dulce'); assert.equal((await b.siguiente()).tipo, 'dentro'); assert.match((await a.siguiente()).motivo, /otro sitio/); await a.cerrada;
    await new Promise(ok => setTimeout(ok, 50)); assert.equal(cabezas[0].colgada, 1); assert.equal(cabezas[1].colgada, 0);
    cabezas[1].emit('voz', Buffer.from([5])); assert.deepEqual([...await b.siguiente()], [5]); b.close();
});
test('si Gemini falla, se lo dice sin contar detalles', async t => {
    const { abrir } = await montar(t, new Error('API key XYZ inválida')), w = await abrir('arepa-dulce'), m = await w.siguiente();
    assert.equal(m.tipo, 'fuera'); assert.doesNotMatch(m.motivo, /XYZ/);
});
test('solo da los archivos de la página', async t => {
    const { base } = await montar(t), pide = async r => (await fetch(`http://${base}${r}`)).status;
    assert.equal(await pide('/'), 200); assert.equal(await pide('/pagina.js'), 200); assert.equal(await pide('/medios/foto.jpg'), 200);
    for (const r of ['/medios/secreto.txt', '/..%2fservidor.js', '/medios/..%2f..%2fcabeza.js', '/servidor.js', '/no.js']) assert.equal(await pide(r), 404, r);
});
test('sin llave no arranca', () => { assert.throws(() => crear({ llave: '' })); assert.throws(() => crear({ llave: 'corta' })); });
