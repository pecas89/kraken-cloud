/**
 * LA FICHA — lo que hace distinta a cada una. Todo lo demás es el molde, igual para todas. Si a una ficha le falta algo importante, no arranca.
 * El repositorio es público: aquí va el personaje y el trabajo, nunca datos de Pedro, del negocio ni claves.
 */
'use strict';

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/, CABEZAS = { gemini: { modelo: 'gemini-3.8-flash', precio: [.5, 3] }, claude: { modelo: 'claude-opus-5-6', precio: [4, 20] },
    plan: { modelo: 'claude', precio: [0, 0] } };      // plan: Claude con la suscripción de Pedro, dentro de un artefacto: ni clave ni factura. precio: $ por millón de tokens, entrada y salida; solo para el tope
const TRABAJOS = ['mirar', 'noche'];
function revisar(f = {}) {
    const falta = k => { throw new Error(`A la ficha de ${f.nombre || f.id || '¿?'} le falta ${k}.`); };
    if (!/^[a-z]{3,20}$/.test(f.id || '')) falta('un id de letras minúsculas'); for (const k of ['nombre', 'trabajo', 'caracter', 'acierto', 'fallo']) if (String(f[k] || '').trim().length < 3) falta(`«${k}»`);
    // La que vive en un artefacto de Claude no tiene proyecto de Google ni servidor, y puede no tener piso todavía
    const artefacto = f.vive === 'artefacto'; if (!Number.isInteger(f.piso) && !(artefacto && f.piso == null)) falta('su piso'); if (!artefacto && !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(f.proyecto || '')) falta('su proyecto de Google, que es solo suyo');
    const c = f.cabeza || {}, quien = c.quien || 'gemini'; if (!CABEZAS[quien]) throw new Error(`No conozco la cabeza «${quien}». Están: ${Object.keys(CABEZAS).join(', ')}.`); if (artefacto !== (quien === 'plan')) throw new Error('La cabeza «plan» es solo para las que viven en un artefacto, y ellas solo pueden usar esa.');
    const agenda = (f.agenda || [{ hora: '09:00', que: 'mirar' }, { hora: '22:30', que: 'noche' }]).map(x => { if (!HORA.test(x.hora) || !TRABAJOS.includes(x.que)) throw new Error('Algo de su agenda no se entiende.'); return { hora: x.hora, que: x.que, texto: x.texto || (x.que === 'noche' ? 'Repaso de la noche' : 'Mirar cómo va todo') }; }).sort((a, b) => a.hora.localeCompare(b.hora));
    const tope = f.tope || {}, dia = Math.min(2, Math.max(.01, +tope.dia || .1)), mes = Math.min(30, Math.max(dia, +tope.mes || 2));
    return Object.freeze({ id: f.id, nombre: f.nombre, piso: f.piso == null ? null : f.piso, vive: artefacto ? 'artefacto' : 'servidor', proyecto: artefacto ? null : f.proyecto, trabajo: f.trabajo, caracter: f.caracter, acierto: f.acierto, fallo: f.fallo, nunca: f.nunca || [], cabeza: { quien, modelo: c.modelo || CABEZAS[quien].modelo, precio: c.precio || CABEZAS[quien].precio }, agenda, tope: { dia, mes } });
}
module.exports = { revisar, CABEZAS };
