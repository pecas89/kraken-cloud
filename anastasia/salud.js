/**
 * ¿ESTÁ BIEN ANASTASIA? — se mira a sí misma cada minuto: si Pepperstone contesta, si la IA contesta, si está mirando el mercado cuando toca y si todo lo
 * abierto tiene su stop. Son comprobaciones, no IA. Si algo grave dura diez minutos, avisa a Pedro; si se arregla, también lo dice.
 * Lo que no puede contar es que se apague el ordenador entero: entonces no queda nadie para avisar.
 */
'use strict';

const MIN = 60e3, ESPERA = 10 * MIN;
const hora = t => new Date(t).toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }), hace = t => t ? `desde las ${hora(t)}` : 'desde que arranqué';
/**
 * v: { ahora, arranque, latido, broker, mantenimiento, ia: { fallos }, activa, puede, abiertos, cadaMs, ultima, dinero, sinStop: [activos], rechazos, conMetodo, nubeFalla }
 * Devuelve lo que va mal: [{ clave, grave, ya, texto }]. Con «ya» no se espera para avisar.
 */
function mirar(v) {
    const r = [], pasa = (clave, grave, texto, ya = false) => r.push({ clave, grave, ya, texto }), recien = v.ahora - v.arranque < 5 * MIN;
    if (v.sinStop.length) pasa('stop', true, `${v.sinStop.join(' y ')} está abierta sin stop en Pepperstone`, true);
    if (recien) return r;
    if (v.ahora - (v.latido || v.arranque) > 6 * MIN) pasa('motor', true, `el motor de trading está parado ${hace(v.latido)}`);
    if (!v.mantenimiento && v.ahora - (v.broker || v.arranque) > 5 * MIN) pasa('broker', true, `Pepperstone no me contesta ${hace(v.broker)}: lo abierto sigue con su stop, pero no puedo abrir ni cuidar nada`);
    if (v.ia.fallos >= 3) pasa('ia', true, `la IA de Google no me contesta: ${v.ia.fallos} intentos seguidos fallidos. No puedo decidir; lo abierto sigue con su stop`);
    if (v.rechazos >= 3) pasa('rechazos', true, `Pepperstone ha rechazado mis ${v.rechazos} últimas órdenes`);
    if (v.activa && v.puede && v.abiertos && v.dinero && v.ahora - Math.max(v.ultima || 0, v.arranque) > 3 * v.cadaMs) pasa('ronda', true, `hay mercados abiertos y no los miro ${hace(v.ultima)}`);
    if (v.nubeFalla && v.ahora - v.nubeFalla > 5 * MIN) pasa('nube', true, `no consigo guardar mi memoria en la nube ${hace(v.nubeFalla)}; de momento solo está en el ordenador`);
    if (!v.dinero) pasa('dinero', false, 'se me ha acabado lo que puedo gastar hoy en pensar; mañana sigo, y lo abierto tiene su stop');
    if (!v.conMetodo && v.ahora - v.arranque > 6 * 60 * MIN) pasa('metodo', false, 'todavía no he conseguido escribir mi método');
    return r;
}
/** Compara con lo que ya sabía. s es su libreta (se cambia aquí). Devuelve lo que hay que contar: { malas: [...], buenas: [...] } */
function seguir(s, lista, ahora) {
    s.cosas = s.cosas || {}; const malas = [], buenas = [];
    for (const x of lista) { const y = s.cosas[x.clave] || (s.cosas[x.clave] = { desde: ahora }); y.texto = x.texto; y.grave = x.grave; if (x.grave && !y.avisada && (x.ya || ahora - y.desde >= ESPERA)) { y.avisada = ahora; malas.push(x.texto); } }
    for (const k of Object.keys(s.cosas)) if (!lista.some(x => x.clave === k)) { const y = s.cosas[k]; if (y.avisada) buenas.push(y.texto); delete s.cosas[k]; }
    s.a = ahora; return { malas, buenas };
}
module.exports = { mirar, seguir };
