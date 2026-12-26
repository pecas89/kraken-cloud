/**
 * EL HOGAR — quién vive en la casa, dónde está cada una, su agenda y los recados. Lo que pidió Pedro el 25 de diciembre de 2026:
 *   - Cada una tiene su agenda, su cerebro y sus conversaciones, y son privados. Este archivo no abre la memoria de ninguna: cada cerebro da aquí solo dónde
 *     está y qué hace, y de una no se le cuenta nada a otra.
 *   - Un recado pasa de una a otra solo si Pedro lo pide y además pulsa el botón. Cada una recibe los suyos y no ve los demás.
 *   - Su cuarto es suyo: si está dentro, se llama a la puerta y sale ella.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('../functions/firestore_store');
const calendario = require('./calendario');
const { dia, hora } = require('./limites');

const ARCHIVO = process.env.HOGAR_ARCHIVO || path.join(__dirname, '..', 'functions', 'hogar.json');
const MIN = 60e3, ROMA = 'Europe/Rome', corto = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const segura = u => /^https:\/\/[\w.-]+(\/[\w./-]*)?(#[a-z]+)?$/.test(u || '') ? u : '';
// Las demás entran cuando tengan cara y voz de verdad. Para Valentina basta con poner su dirección
const GENTE = {
    anastasia: { nombre: 'Anastasia', enlace: () => '/llamada' },
    valentina: { nombre: 'Valentina', enlace: () => segura(process.env.VALENTINA_URL), falta: 'Su cara y su voz están hechas. Falta traerla a la casa.' },
    lucero: { nombre: 'Lucero' }, fiona: { nombre: 'Fiona' }, amira: { nombre: 'Amira' },
    // Chiara trabaja dentro del Radar de clientes, que es un artefacto privado de Pedro: su puerta lleva allí. La dirección no va en el repositorio, que es público
    chiara: { nombre: 'Chiara', enlace: () => segura(process.env.CHIARA_URL), falta: 'Ya trabaja: está en el Radar de clientes. Falta poner su dirección en la casa.' }
};
const FALTA = 'Tiene su cuarto. Le faltan la cara, la voz y su trabajo.';
const vive = id => Object.hasOwn(GENTE, id), enlace = id => vive(id) && GENTE[id].enlace ? GENTE[id].enlace() : '', nombre = id => vive(id) ? GENTE[id].nombre : '';
const quienEs = t => { const n = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); return Object.keys(GENTE).find(k => k === n) || ''; };

// --- La agenda y el sitio de Anastasia: salen de lo que hace de verdad
const cita = (h, m, ahora) => calendario.instante(dia(ahora), `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, ROMA);
/** t: su libreta de trading; avisos: lo que Pedro le ha pedido que le recuerde. Solo lo de hoy. */
function agenda(t = {}, avisos = [], ahora = Date.now()) {
    const hoy = dia(ahora), hecho = (k, d = hoy) => ((t.hecho || {})[`${d}|${k}`] || 0) >= 9, l = [], pon = (a, que, si = null) => { if (a && dia(a) === hoy) l.push({ t: a, hora: calendario.hora(a), que, hecho: si === null ? ahora > a : si, pasada: ahora > a + 60 * MIN }); };
    if (t.activa !== false) {
        const eu = calendario.region('EU', ahora), us = calendario.region('US', ahora), as = calendario.region('AS', ahora), domingo = new Date(ahora).toLocaleDateString('en', { timeZone: ROMA, weekday: 'short' }) === 'Sun';
        for (const [r, s] of [['AS', as], ['EU', eu], ['US', us]]) if (s) { const n = calendario.REGIONES[r].nombre; pon(s.abre - 50 * MIN, `Preparar ${n}: noticias y plan`, hecho('plan:' + r, dia(s.abre))); pon(s.abre, `Abre ${n}`); }
        if (us) pon(us.cierra, 'Cierra Wall Street'); if (!eu && !us) { pon(cita(11, 0, ahora), 'Estudiar', hecho('estudio')); pon(cita(17, 0, ahora), 'Buscar cómo mejorar', hecho('estudio2')); } else pon(cita(22, 20, ahora), 'Estudiar', hecho('estudio'));
        if (domingo) pon(cita(18, 0, ahora), 'Informe de la semana', hecho('informe')); pon(cita(22, eu || us ? 40 : 0, ahora), 'Repaso de la noche', hecho('noche'));
    }
    for (const x of avisos) { const a = Date.parse(x.a); if (a) pon(a, `Recordarte: ${corto(x.texto, 80)}`); }
    return l.sort((a, b) => a.t - b.t).map(({ t: _, ...x }) => x);
}
/** Dónde está y qué hace. De 0 a 7 está en su cuarto; de noche, en el salón; de día, en el estudio. Igual que en sus fotos de la llamada. */
function donde(t = {}, ahora = Date.now()) {
    const h = hora(ahora), sitio = h < 7 ? 'cuarto' : h >= 20 ? 'salon' : 'estudio', abierta = r => { const s = calendario.region(r, ahora); return !!s && ahora >= s.abre && ahora < s.cierra; }, pronto = r => { const s = calendario.region(r, ahora); return !!s && ahora < s.abre && ahora > s.abre - 50 * MIN; }, u = (t.diario || []).slice(-1)[0], hace = u && ahora - Date.parse(u.a) < 12 * MIN ? u.tipo : '';
    const que = t.activa === false ? 'descansa: tiene apagado operar sola' : hace === 'noche' ? 'acaba de repasar su día' : hace === 'estudio' || hace === 'video' || hace === 'mejora' ? 'está estudiando' : hace === 'abre' ? 'acaba de abrir una operación' : pronto('US') ? 'prepara la apertura de Wall Street' : pronto('EU') ? 'prepara la apertura de Europa' : abierta('US') ? 'sigue Wall Street' : abierta('EU') ? 'sigue las bolsas de Europa' : abierta('AS') ? 'sigue las bolsas de Asia' : 'las bolsas están cerradas: vigila las criptos';
    return { sitio, puerta: sitio === 'cuarto', que };
}
/** Lo que ve Pedro de la casa. De cada una, solo dónde está, qué hace y su agenda: nunca de qué habláis. suyo: { anastasia: { donde, agenda } } */
const vista = suyo => ({ gente: Object.keys(GENTE).map(id => { const e = enlace(id), x = suyo[id] || {}; return { id, nombre: nombre(id), lista: !!e, enlace: e, sitio: e && x.donde ? x.donde.sitio : null, puerta: !!(x.donde && x.donde.puerta), que: e ? (x.donde || {}).que || '' : GENTE[id].falta || FALTA, agenda: x.agenda || [] }; }) });

// --- Los recados: aparte de todos los cerebros
let estado = null, nube = Promise.resolve();
async function cargar() {
    if (estado) return estado; let local = null, lejos = null; try { local = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { }
    try { lejos = await store.loadHogar(); } catch (e) { if (!local) console.warn('[HOGAR] no se pudo leer la nube:', e.message); }
    return estado = estado || [local, lejos].filter(x => x && Array.isArray(x.recados)).sort((a, b) => String(b.a || '').localeCompare(String(a.a || '')))[0] || { a: null, recados: [] };
}
function guardar() {
    estado.a = new Date().toISOString(); estado.recados = estado.recados.filter(x => !x.leido || Date.now() - Date.parse(x.leido) < 864e5).slice(-60); const copia = JSON.parse(JSON.stringify(estado));
    try { fs.writeFileSync(ARCHIVO + '.tmp', JSON.stringify(copia), { mode: 0o600 }); fs.renameSync(ARCHIVO + '.tmp', ARCHIVO); } catch (e) { console.warn('[HOGAR] no se pudo guardar:', e.message); }
    return nube = nube.then(() => store.syncHogar(copia)).catch(e => { console.warn('[HOGAR] nube:', e.message); });
}
async function dejar({ de, para, texto }) {
    const x = corto(texto, 400); if (!vive(de) || !vive(para) || de === para || x.length < 2) return { ok: false, error: 'ese recado no se puede dar' };
    await cargar(); estado.recados.push({ id: crypto.randomBytes(5).toString('hex'), de, para, texto: x, a: new Date().toISOString() }); guardar(); return { ok: true };
}
/** Los de una, y solo los suyos. */
async function recados(para) { await cargar(); return estado.recados.filter(x => x.para === para && !x.leido).map(x => ({ id: x.id, de: nombre(x.de), texto: x.texto, a: x.a })); }
async function leidos(para, ids) { await cargar(); let n = 0; for (const x of estado.recados) if (x.para === para && !x.leido && ids.includes(x.id)) { x.leido = new Date().toISOString(); n++; } if (n) guardar(); return n; }
/** Lo que sabe cada una de la casa: quién vive y sus propios recados. Nada de las conversaciones de las otras, ni que las haya. */
async function contexto(yo) {
    const otras = Object.keys(GENTE).filter(k => k !== yo), voz = otras.filter(k => enlace(k)), l = await recados(yo);
    return { ids: l.map(x => x.id), texto: `LA CASA: vivís seis, cada una con su cuarto: tú y ${otras.map(nombre).join(', ')}. ${voz.length ? `Ya pueden hablar: ${voz.map(nombre).join(', ')}.` : 'Las demás todavía no tienen voz en la casa: si te pide hablar con una, se lo dices.'} Cada una tiene su agenda, su memoria y sus conversaciones, y son privadas: no sabes de qué habla él con las demás, no lo imaginas ni lo preguntas, y lo vuestro tampoco sale de ti.\nRECADOS PARA TI (te los manda él a través de otra; se los comentas cuando venga a cuento):\n${l.map(x => `- De ${x.de}: ${x.texto}`).join('\n') || '(ninguno)'}` };
}
module.exports = { GENTE, vive, enlace, nombre, quienEs, agenda, donde, vista, dejar, recados, leidos, contexto, _test: { reiniciar: () => { estado = null; } } };
