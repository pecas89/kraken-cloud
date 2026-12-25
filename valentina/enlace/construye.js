/**
 * Prepara la página de Valentina para publicarla como artefacto de Claude: node valentina/enlace/construye.js SALIDA [MEDIOS]
 * El cerebro es el mismo de siempre (caracter.js, memoria.js, reflexion.js): aquí solo se envuelve para el navegador, sin tocarlo.
 */
'use strict';
const fs = require('fs'), path = require('path');
const [salida, medios] = process.argv.slice(2), V = path.join(__dirname, '..');
if (!salida) { console.error('Uso: node construye.js SALIDA [MEDIOS]'); process.exit(2); }
const trozos = ['edificio', 'caracter', 'memoria', 'reflexion'].map(n => `modulos['./${n}'] = (() => { const module = { exports: {} };\n${fs.readFileSync(path.join(V, n + '.js'), 'utf8').replace(/^'use strict';$/m, '')}\nreturn module.exports; })();`);
fs.mkdirSync(path.join(salida, 'medios'), { recursive: true });
fs.writeFileSync(path.join(salida, 'cerebro.js'), `// Hecho por valentina/enlace/construye.js a partir de edificio.js, caracter.js, memoria.js y reflexion.js. No se edita a mano.
const process = { env: {} }, __dirname = '', modulos = {}, disco = new Map();
let alGuardar = () => {};
modulos.path = { join: (...x) => x.join('/') };
modulos.fs = {   // el «disco» de la memoria: un texto aquí dentro, que la página guarda en su sitio privado
  readFileSync(f) { if (!disco.has(f)) throw Object.assign(new Error('no existe'), { code: 'ENOENT' }); return disco.get(f); },
  writeFileSync(f, t) { disco.set(f, t); },
  renameSync(a, b) { disco.set(b, disco.get(a)); disco.delete(a); alGuardar(disco.get(b)); }
};
const require = n => modulos[n];
${trozos.join('\n')}
export const { ANIMOS, HERRAMIENTAS, instrucciones } = modulos['./caracter'], { reflexionar } = modulos['./reflexion'];
/** Abre la memoria a partir del texto guardado, o vacía si no hay. guardar(texto) se llama cada vez que cambia. */
export function abrirMemoria(texto, guardar) { if (texto) disco.set('m', texto); else disco.delete('m'); alGuardar = guardar; return new modulos['./memoria'].Memoria('m'); }
`);
for (const f of ['index.html', 'pagina.js', 'boca.js']) fs.copyFileSync(path.join(__dirname, f), path.join(salida, f));
for (const f of ['viva.js', 'cara.js']) fs.copyFileSync(path.join(V, 'directo', 'web', f), path.join(salida, f));
if (medios) for (const f of fs.readdirSync(medios)) if (/\.(jpg|webm)$/.test(f) && f !== 'icono.jpg') fs.copyFileSync(path.join(medios, f), path.join(salida, 'medios', f));
console.log(fs.readdirSync(salida).join(' '), '|', fs.readdirSync(path.join(salida, 'medios')).join(' '));
