/** La memoria de una, y solo de esa: su archivo. No guarda conversaciones, y nada que parezca una clave o un número privado entra. */
'use strict';

const fs = require('fs'), path = require('path');
const SECRETO = /(contraseñ|password|\bcvv\b|\biban\b|\bpin\b\D{0,12}\d|\b(?:\d[ -]?){12,}\d\b|\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}|\b(?:sk-|AIza|ghp_)[-_A-Za-z0-9]{12,})/i;
const vacia = () => ({ v: 1, serie: 0, sugerencias: [], hallazgos: [], propuestas: [], lecciones: [], noches: [], diario: [], encargos: [], luego: [], hecho: {}, gasto: { dia: '', usd: 0, mes: '', usdMes: 0 } });
function abrir(id, archivo = path.join(process.env.MOLDE_CARPETA || path.join(__dirname, '..', 'functions'), `molde_${id}.json`)) {
    if (!/^[a-z]{3,20}$/.test(id)) throw new Error('Ese nombre no vale.'); let d = vacia(), t = null; try { t = fs.readFileSync(archivo, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (t !== null) d = { ...vacia(), ...JSON.parse(t) };      // si está dañado falla aquí: mejor que empezar de cero encima
    return { d, nuevoId: l => l + ++d.serie, guardar() { fs.writeFileSync(archivo + '.tmp', JSON.stringify(d), { mode: 0o600 }); fs.renameSync(archivo + '.tmp', archivo); } };
}
const limpio = (t, n) => { const x = String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n); return SECRETO.test(x) ? '' : x; };
module.exports = { abrir, limpio, SECRETO };
