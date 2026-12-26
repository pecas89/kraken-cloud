'use strict';
// node --test anastasia/ctrader.test.js   Un cTrader de mentira al otro lado de un WebSocket de verdad: aquí el código del bróker y el bloqueo son los reales.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
process.env.ANASTASIA_ESTADO = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ct-')), 'estado.json');
Object.assign(process.env, { PEPPERSTONE_CLIENT_ID: 'x', PEPPERSTONE_CLIENT_SECRET: 'x', PEPPERSTONE_ACCESS_TOKEN: 'x' });
const recibidas = [], posiciones = new Map(), vistos = [], canales = []; let n = 500, conexiones = 0, echada = false, negada = false;
function servidor(q, s) {
    conexiones++; s.nueva = echada; s.on('error', () => { }); s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const di = o => { const b = Buffer.from(JSON.stringify(o)); s.write(Buffer.concat([b.length < 126 ? Buffer.from([129, b.length]) : b.length < 65536 ? Buffer.from([129, 126, b.length >> 8, b.length & 255]) : Buffer.concat([Buffer.from([129, 127, 0, 0, 0, 0]), (() => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); return l; })()]), b])); };
    canales.push(di); let r = Buffer.alloc(0); s.on('data', d => {
        r = Buffer.concat([r, d]); for (;;) {
            if (r.length < 6) return; let l = r[1] & 127, o = 2; if (l === 126) { l = r.readUInt16BE(2); o = 4; } if (r.length < o + 4 + l) return; const m = r.subarray(o, o + 4), p = Buffer.from(r.subarray(o + 4, o + 4 + l)).map((x, i) => x ^ m[i % 4]), op = r[0] & 15; r = r.subarray(o + 4 + l); if (op !== 1) continue;
            const j = JSON.parse(p), P = j.payload || {}, re = (t, x = {}) => di({ clientMsgId: j.clientMsgId, payloadType: t, payload: x }); vistos.push(j.payloadType); if (j.payloadType === 2102) s.dentro = true; if ((negada || echada && !s.nueva) && ![2100, 2102, 51].includes(j.payloadType)) return re(2142, { errorCode: 'INVALID_REQUEST', description: 'Trading account is not authorized' }); if (j.payloadType >= 2106 && j.payloadType <= 2111) recibidas.push(j);
            if (j.payloadType === 2106) { const i = ++n; posiciones.set(i, { positionId: i, price: 100.1, tradeData: { symbolId: P.symbolId, volume: P.volume, tradeSide: P.tradeSide, comment: P.comment, openTimestamp: Date.now() } }); re(2126, { executionType: 2, position: { positionId: i } }); re(2126, { executionType: 3, position: { positionId: i, price: 100.1 }, deal: { executionPrice: 100.1 } }); }
            else if (j.payloadType === 2110) { const x = posiciones.get(P.positionId); if (x) Object.assign(x, { stopLoss: P.stopLoss, takeProfit: P.takeProfit }); re(2126, { executionType: 4, position: x }); }
            else if (j.payloadType === 2111) { posiciones.delete(P.positionId); re(2126, { executionType: 3, order: { closingOrder: true } }); }
            else if (j.payloadType === 2124) re(2125, { position: [...posiciones.values()] }); else if (j.payloadType === 2121) re(2122, { trader: { balance: 853649, moneyDigits: 2 } });
            else if (j.payloadType === 2116) re(2117, { symbol: P.symbolId.map(i => ({ symbolId: i, digits: 2, minVolume: 100, stepVolume: 100, maxVolume: 1e8, lotSize: 100 })) });
            else if (j.payloadType === 2127) { re(2128); di({ payloadType: 2131, payload: { symbolId: P.symbolId[0], bid: 10005000, ask: 10010000 } }); } else if (j.payloadType !== 51) re(j.payloadType + 1);
        }
    });
}
let motor, broker, bloqueo, E; const srv = http.createServer(); srv.on('upgrade', servidor);
test.before(async () => {
    await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); process.env.ANASTASIA_CTRADER_WS = `ws://127.0.0.1:${srv.address().port}`; const store = require('../functions/firestore_store'); for (const k of Object.keys(store)) if (/^(save|sync)/.test(k)) store[k] = async () => true;
    bloqueo = require('../functions/bloqueo_pepperstone'); broker = require('./pepperstone'); motor = require('./motor'); E = motor._test.estado(); broker.esDemo = () => true; const c = require('./catalogo'), cal = require('./calendario'); c.enVentanaEntrada = s => !!s; cal.impide = () => null;
});
test.after(() => { srv.closeAllConnections(); srv.close(); setImmediate(() => process.exit(process.exitCode || 0)); });
const O = { activo: 'NVDA', lado: 'compra', stop: 98, objetivo: 106, atr15: .5, atr4h: 3, razon: 'prueba' }, AJENA = { positionId: 77, price: 100, tradeData: { symbolId: 338, volume: 100, tradeSide: 'BUY', comment: 'ANASTASIA_orb_15m_US500_C', openTimestamp: Date.now() - 9e6 } };

test('abre de verdad por el socket, con su etiqueta y su stop en el servidor, y la cierra', async () => {
    posiciones.set(77, AJENA); const r = await motor.abrirElla(O); assert.equal(r.ok, true, r.error); const a = recibidas.find(x => x.payloadType === 2106); assert.equal(a.payload.comment, 'ANASOLA_ana_1H_NVDA_C'); const p = E.abiertas[0], s = posiciones.get(p.real.positionId); assert.ok(s.stopLoss > 97.9 && s.stopLoss < 98.2); assert.ok(s.takeProfit > 105.9); assert.equal(p.real.slServidor, s.stopLoss);
    assert.equal((await motor.ajustarElla(p.casilla, 99)).ok, true); assert.equal(posiciones.get(p.real.positionId).stopLoss, 99); assert.equal((await motor.cerrarAMano(p.casilla, 'x')).ok, true); assert.ok(!posiciones.has(p.real.positionId)); assert.ok(posiciones.has(77));
});
test('nunca toca una posición de la v3.1, ni al barrer restos ni aunque se lo pidan', async () => {
    const notas = [], antes = recibidas.length; assert.deepEqual(await broker.barrerHuerfanas({ abiertas: [], cerradas: [] }, x => notas.push(x)), []); assert.equal(await broker.cerrar({ casilla: 'orb', real: { positionId: 77, volumen: 100 } }, x => notas.push(x)), false); assert.equal(await broker.cerrar({ casilla: 'orb', etiqueta: 'ANASTASIA_', real: { positionId: 77, volumen: 100 } }, () => { }), false); assert.equal(await broker.actualizarSLTP({ casilla: 'orb', sl: 1, real: { positionId: 77 } }, null, () => { }), false); assert.equal(recibidas.length, antes); assert.ok(posiciones.has(77)); assert.match(notas[0], /no lleva mi etiqueta/);
    // Un resto suyo de antes de reiniciar sí lo recoge
    posiciones.set(88, { positionId: 88, price: 100, tradeData: { symbolId: 338, volume: 100, tradeSide: 'BUY', comment: 'ANASOLA_ana_1H_NVDA_C', openTimestamp: Date.now() - 9e6 } }); const h = await broker.barrerHuerfanas({ abiertas: [], cerradas: [] }, () => { }); assert.equal(h.length, 1); assert.equal(h[0].casilla, 'ana_1H_NVDA_C'); assert.ok(!posiciones.has(88)); assert.ok(posiciones.has(77));
});
test('el bloqueo de diciembre sigue para todo lo demás', async () => {
    const manda = m => new Promise(ok => { const w = new WebSocket(process.env.ANASTASIA_CTRADER_WS); let llego = false; w.onopen = () => { const k = recibidas.length; w.send(JSON.stringify(m)); setTimeout(() => { llego = recibidas.length > k; try { w.close(); } catch (e) { } ok(llego); }, 120); }; });
    for (const [m, si] of [[{ payloadType: 2106, payload: { comment: 'KRAKEN_p1' } }, false], [{ payloadType: 2106, payload: {} }, false], [{ payloadType: 2106, payload: { comment: 'ANASTASIA_orb' } }, false], [{ payloadType: 2111, payload: { positionId: 77 } }, false], [{ payloadType: 2110, payload: { positionId: 77, stopLoss: 1 } }, false], [{ payloadType: 2108, payload: { orderId: 1 } }, false], [{ payloadType: 2109, payload: { orderId: 1 } }, false], [{ payloadType: 2106, payload: { comment: 'ANASOLA_x', symbolId: 1, volume: 1 } }, true]]) assert.equal(await manda(m), si, JSON.stringify(m)); assert.equal(bloqueo.esSuya(77, 'ANASTASIA_orb'), false); assert.ok(posiciones.has(77));
});
test('sabe decir que su motor está apagado o parado', async () => { process.env.ANASTASIA_OFF = '1'; assert.match(motor.puedeElla(), /apagado en el ordenador/); assert.match((await motor.abrirElla(O)).error, /apagado/); delete process.env.ANASTASIA_OFF; E.latido = '2026-12-06T20:32:27.993Z'; assert.match(motor.puedeElla(), /parado desde el 6 de diciembre/); E.latido = new Date().toISOString(); assert.equal(motor.puedeElla(), null); });

test('si Pepperstone le cierra la sesión tras un mantenimiento, vuelve a entrar sola y no repite aperturas', async t => {
    let ahora = Date.now(); t.mock.method(Date, 'now', () => ahora); await broker.velasPorId(338, '1H', 2); const con = conexiones; echada = true; ahora += 60000; const r = await Promise.all([broker.velasPorId(338, '1H', 2), broker.diferencial(338), broker.velasPorId(338, '5m', 1)]); assert.ok(!r[0].error && !r[2].error, JSON.stringify(r)); assert.ok(r[1] && r[1].compra > 0); assert.equal(conexiones, con + 1, 'una entrada para todas, no una por consulta'); echada = false;
    canales.at(-1)({ payloadType: 2164, payload: { ctidTraderAccountId: 1 } }); await new Promise(ok => setTimeout(ok, 60)); await broker.velasPorId(338, '1H', 2); assert.equal(conexiones, con + 1, 'si echan a otra cuenta, no es cosa suya'); canales.at(-1)({ payloadType: 2148, payload: {} }); await new Promise(ok => setTimeout(ok, 60)); await broker.velasPorId(338, '1H', 2); assert.equal(conexiones, con + 2, 'si la echan a ella, entra al momento');
    // Con la sesión cerrada, una apertura falla y ya está: ni se cuela después ni sale dos veces
    const n0 = recibidas.filter(x => x.payloadType === 2106).length, pos0 = posiciones.size; echada = true; const a = await motor.abrirElla({ ...O, activo: 'TSLA' }).catch(e => ({ ok: false, error: e.message })); assert.ok(recibidas.filter(x => x.payloadType === 2106).length <= n0 + 1); assert.equal(posiciones.size, pos0 + (a.ok ? 1 : 0)); if (a.ok) await motor.cerrarAMano(E.abiertas.find(x => x.s === 'TSLA').casilla, 'x'); echada = false;
    // Si ni volviendo a entrar la dejan, no aporrea la puerta
    const c2 = conexiones; negada = true; ahora += 60000; for (let i = 0; i < 6; i++) await broker.velasPorId(338, '1H', 2); assert.ok(conexiones <= c2 + 1, `${conexiones - c2} entradas`); ahora += 21000; negada = false; assert.ok(!(await broker.velasPorId(338, '1H', 2)).error);
});
