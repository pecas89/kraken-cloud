/**
 * Prepara lo de Chiara para publicarlo dentro del artefacto «Radar de clientes»: node chiara/construye.js SALIDA
 * El cerebro es el del molde, sin tocarlo; aquí solo se envuelve para el navegador. SALIDA es la carpeta chiara/ del artefacto.
 */
'use strict';
const fs = require('fs'), path = require('path'), salida = process.argv[2], R = path.join(__dirname, '..');
if (!salida) { console.error('Uso: node chiara/construye.js SALIDA'); process.exit(2); }
// En este orden: cada uno solo necesita a los de antes
const TROZOS = { memoria: 'molde/memoria.js', ficha: 'molde/ficha.js', encargos: 'anastasia/encargos.js', ella: 'molde/ella.js', ventas: 'molde/oficios/ventas.js', quien: 'molde/fichas/chiara.js', caracter: 'chiara/caracter.js' };
const trozos = Object.entries(TROZOS).map(([n, f]) => `modulos.${n} = (() => { const module = { exports: {} };\n${fs.readFileSync(path.join(R, f), 'utf8').replace(/^'use strict';$/m, '')}\nreturn module.exports; })();`);
fs.mkdirSync(salida, { recursive: true });
fs.writeFileSync(path.join(salida, 'cerebro.js'), `// Hecho por chiara/construye.js a partir de ${Object.values(TROZOS).join(', ')}. No se edita a mano.
const process = { env: {} }, __dirname = '', modulos = {}, disco = new Map();
let alGuardar = () => {};
modulos.path = { join: (...x) => x.join('/') };
modulos.fs = {   // el «disco» de su memoria: un texto aquí dentro, que la página guarda en su sitio privado
  readFileSync(f) { if (!disco.has(f)) throw Object.assign(new Error('no existe'), { code: 'ENOENT' }); return disco.get(f); },
  writeFileSync(f, t) { disco.set(f, t); },
  renameSync(a, b) { disco.set(b, disco.get(a)); disco.delete(a); alGuardar(disco.get(b)); }
};
const require = n => modulos[n.split('/').pop()];
${trozos.join('\n')}
export const { caracter, ventas } = modulos;
/** Abre su memoria a partir del texto guardado, o vacía si no hay. guardar(texto) se llama cada vez que cambia. */
export function abrirMemoria(texto, guardar) { if (texto) disco.set('m', texto); else disco.delete('m'); alGuardar = guardar; return modulos.memoria.abrir('chiara', 'm'); }
export const crearElla = con => modulos.ella(modulos.ficha.revisar(modulos.quien), { oficio: ventas, ...con });
`);
for (const f of fs.readdirSync(path.join(__dirname, 'pagina'))) fs.copyFileSync(path.join(__dirname, 'pagina', f), path.join(salida, f));
console.log(fs.readdirSync(salida).join(' '));
