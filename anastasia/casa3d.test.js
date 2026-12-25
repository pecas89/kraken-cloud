'use strict';
// La casa en 3D: que estén todos sus archivos, que se sirvan y que se pueda llegar andando a cada cuarto.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const P = path.join(__dirname, '../public/assets'), D = path.join(P, 'casa3d'), js = fs.readFileSync(path.join(P, 'casa-3d.js'), 'utf8');
const casa = JSON.parse(fs.readFileSync(path.join(D, 'casa.json'), 'utf8'));
const SITIOS = [...js.matchAll(/^  (\w+): \{ nombre: '[^']+', a: \[([-\d.]+), ([-\d.]+)\](.*)\},?$/gm)].map(m => ({ id: m[1], x: +m[2], y: +m[3], alto: /alto: true/.test(m[4]) }));
const libre = (p, i, j) => p.filas[j] !== undefined && p.filas[j][i] === '1';
function cerca(p, x, y) { let mejor = null, d = 1e9; p.filas.forEach((f, j) => { for (let i = 0; i < f.length; i++) if (f[i] === '1') { const q = Math.hypot(p.x + (i + .5) * p.paso - x, p.y + (j + .5) * p.paso - y); if (q < d) { d = q; mejor = [i, j]; } } }); return { celda: mejor, d }; }
function alcanza(p, c) { const v = new Set([c.join()]), q = [c]; while (q.length) { const [i, j] = q.pop(); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = `${i + a},${j + b}`; if ((a || b) && !v.has(k) && libre(p, i + a, j + b) && libre(p, i + a, j) && libre(p, i, j + b)) { v.add(k); q.push([i + a, j + b]); } } } return v; }
const [abajo, arriba] = casa.andar, desde = alcanza(abajo, cerca(abajo, 0, -18.6).celda), oeste = alcanza(arriba, cerca(arriba, -8.1, 5.45).celda), este = alcanza(arriba, cerca(arriba, 8.1, 9.05).celda);

test('casa 3D: están todos los archivos que pide la página', () => {
  const zonas = Object.keys(casa.luz); assert.strictEqual(zonas.length, 8);
  const pide = ['casa.glb', 'three.min.js', 'reflejo_salon.hdr', 'reflejo_fuera.hdr', 'portada.jpg', 'anastasia.webp', ...zonas.map(z => `luz_${z}.webp`), ...Object.values(casa.materiales).filter(m => m.textura).map(m => m.textura + '.webp')];
  for (const f of pide) assert.ok(fs.existsSync(path.join(D, f)) && fs.statSync(path.join(D, f)).size > 1000, 'falta ' + f);
  const total = fs.readdirSync(D).reduce((a, f) => a + fs.statSync(path.join(D, f)).size, 0); assert.ok(total < 14e6, 'pesa demasiado para el móvil: ' + total);
});
test('casa 3D: se llega andando a todos los sitios desde la entrada', () => {
  assert.strictEqual(SITIOS.length, 13);
  for (const s of SITIOS) { const p = s.alto ? arriba : abajo, c = cerca(p, s.x, s.y), k = c.celda.join(); assert.ok(c.d < .4, s.id + ' cae en un mueble'); assert.ok(s.alto ? oeste.has(k) || este.has(k) : desde.has(k), 'no se llega a ' + s.id); }
  for (const [x, y] of [[-5.3, 5.5], [5.2, 8.7]]) assert.ok(desde.has(cerca(abajo, x, y).celda.join()), 'no se llega al ascensor');
});
test('casa 3D: no se anda sobre el agua de la piscina', () => {
  abajo.filas.forEach((f, j) => { for (let i = 0; i < f.length; i++) { const x = abajo.x + (i + .5) * abajo.paso, y = abajo.y + (j + .5) * abajo.paso; if (Math.abs(x) < 5.3 && y > -15.3 && y < -6.1) assert.strictEqual(f[i], '0', `se pisa el agua en ${x}, ${y}`); } });
});
test('casa 3D: se entra en los cuatro baños y en el vestidor', () => {
  for (const [n, x, y] of [['baño de Valentina y Fiona', -16.5, 8.3], ['baño de Anastasia y Chiara', -16.5, 2.7], ['baño de Amira y Lucero', 16.5, 8.3], ['vestidor', 19.1, 1.4], ['baño de la suite', 22.3, 2.7]]) { const k = cerca(arriba, x, y).celda.join(); assert.ok(oeste.has(k) || este.has(k), 'no se entra en: ' + n); }
});
test('casa 3D: el servidor da la página y todos sus archivos', async () => {
  const { manejar } = require('./casa_http'), pide = ruta => new Promise(ok => manejar({ method: 'GET', headers: {} }, { setHeader() { }, writeHead(codigo, cab) { this.c = [codigo, cab]; }, end(d) { ok([...this.c, d]); } }, new URL('http://x' + ruta), {}));
  for (const r of ['/casa', '/assets/casa-3d.js', ...fs.readdirSync(D).map(f => '/assets/casa3d/' + f + '?v=1')]) { const [codigo, cab] = await pide(r); assert.strictEqual(codigo, 200, r); if (r.includes('?v')) assert.match(cab['Cache-Control'], /immutable/); }
  assert.doesNotMatch(js + fs.readFileSync(path.join(__dirname, '../public/casa.html'), 'utf8'), /https?:\/\/(?!fonts\.)/, 'la casa no pide nada fuera, salvo las letras');
});
