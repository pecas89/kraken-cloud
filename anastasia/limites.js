/**
 * LOS LÍMITES DE ANASTASIA CUANDO OPERA — ella decide qué y cuándo; esto decide si se puede. Son cuentas, no IA: ni un mal día suyo,
 * ni una noticia tramposa, ni una respuesta rara pueden saltárselos. Lo comprueba el motor justo antes de enviar cada orden.
 */
'use strict';

const LIMITES = {
    abiertas: 5,            // suyas a la vez
    mismoLado: 2,           // en el mismo mercado y en la misma dirección: tres compras de tecnológicas son una sola apuesta
    dia: 8,                 // aperturas al día
    seguidas: 3,            // pérdidas seguidas en el día: se para hasta mañana
    perderDiaEur: 60,       // lo perdido hoy + lo que arriesga lo abierto + lo nuevo
    riesgoEur: 15,          // por operación; el objetivo son 10 €, pero el tamaño mínimo a veces obliga a algo más
    cae: 6,                 // si cae estas R desde su mejor momento, arriesga la mitad hasta recuperar
    ganaPorRiesgo: [1.5, 8],
    costeMax: .15,          // la diferencia entre compra y venta no puede comerse más de esto del riesgo
    autoAbiertas: 4, autoDia: 8,      // las de sus estrategias automáticas, aparte de las que decide ella
    asia: 3                 // aperturas en la sesión de Asia, para que la noche no gaste las del día
};
const { grupo } = require('./calendario');
const roma = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short' }), dia = x => roma.format(new Date(x));
const hora = (t = Date.now()) => +new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' });
// Tres clases de operaciones suyas: las que decide ella («ella»), las de sus estrategias automáticas («auto») y las que ordena Pedro («pedro»)
const suya = p => p && p.est === 'ana', deAuto = p => suya(p) && p.de === 'auto', sola = p => suya(p) && p.de !== 'pedro' && p.de !== 'auto', sinPedro = p => suya(p) && p.de !== 'pedro';
const eur = x => String(+x.toFixed(2)).replace('.', ',');

/** Lo que lleva hoy: aperturas, resultado, racha y lo que puede perder todavía con lo abierto. */
function cuentaDelDia(abiertas, cerradas, ahora = Date.now()) {
    const hoy = dia(ahora), A = abiertas.filter(suya), C = cerradas.filter(suya), cerradasHoy = C.filter(x => x.cerrada && dia(x.cerrada) === hoy && x.euros != null).sort((a, b) => b.cerrada.localeCompare(a.cerrada));
    let racha = 0; for (const x of cerradasHoy.filter(sola)) { if (x.euros < 0) racha++; else break; }
    const enRiesgo = A.reduce((s, p) => { const r = Math.abs(p.entrada - (p.slInicial == null ? p.sl : p.slInicial)) || p.riesgo, queda = (p.entrada - p.sl) * p.dir; return s + (p.real && +p.real.riesgoEstimadoEur || 10) * Math.max(0, Math.min(1, r > 0 ? queda / r : 1)); }, 0);
    const sinConfirmar = C.filter(x => !x.confirmada && x.cerrada && dia(x.cerrada) === hoy).reduce((s, x) => s + (x.real && +x.real.riesgoEstimadoEur || 10), 0);      // recién cerradas: hasta saber el resultado, se cuentan como perdidas
    return { abiertas: A, aperturas: [...A, ...C].filter(x => sola(x) && x.abierta && dia(x.abierta) === hoy).length, aperturasAuto: [...A, ...C].filter(x => deAuto(x) && x.abierta && dia(x.abierta) === hoy).length, asia: [...A, ...C].filter(x => sinPedro(x) && grupo(x.turno) === 'AS' && ahora - Date.parse(x.abierta) < 12 * 36e5).length, eur: +cerradasHoy.reduce((s, x) => s + x.euros, 0).toFixed(2), racha, enRiesgo: +(enRiesgo + sinConfirmar).toFixed(2) };
}
/** Cuánto arriesga por operación: la confianza se gana con resultados y se pierde con una mala racha. */
function riesgo(cerradas, base = 10) {
    const l = cerradas.filter(x => Number.isFinite(x.R)).sort((a, b) => String(a.cerrada).localeCompare(String(b.cerrada))), n = l.length; let suma = 0, mejor = 0; for (const x of l) { suma += x.R; mejor = Math.max(mejor, suma); }
    const caida = mejor - suma, media = n ? suma / n : 0, d = n > 1 ? Math.sqrt(l.reduce((a, x) => a + (x.R - media) ** 2, 0) / (n - 1)) : 0;
    if (caida >= LIMITES.cae) return { eur: base / 2, porque: `has caído ${eur(caida)} R desde tu mejor momento: arriesgas la mitad hasta que te recuperes` };
    if (n >= 30 && media - 2 * d / Math.sqrt(n) > 0) return { eur: base * 1.5, porque: `llevas ${n} operaciones ganando más de lo que explica la suerte` };
    return { eur: base, porque: n < 30 ? 'lo normal mientras demuestras que sabes' : 'lo normal' };
}
/** ¿Puede abrir algo hoy? Devuelve el motivo si no. Las que ordena Pedro solo miran el dinero. */
function puede(c, { pedro = false, auto = false, riesgo = 10 } = {}) {
    const L = LIMITES;
    if (Math.max(0, -c.eur) + c.enRiesgo + riesgo > L.perderDiaEur) return `ya hay bastante en juego por hoy: ${eur(c.eur)} € cerrados y ${eur(c.enRiesgo)} € en riesgo, y el tope es de ${L.perderDiaEur} € al día`;
    if (pedro) return null;
    if (auto) return c.abiertas.filter(deAuto).length >= L.autoAbiertas ? `ya hay ${L.autoAbiertas} automáticas abiertas` : c.aperturasAuto >= L.autoDia ? `las automáticas ya han abierto ${L.autoDia} hoy` : null;
    if (c.racha >= L.seguidas) return `llevas ${c.racha} pérdidas seguidas hoy: descansas hasta mañana`;
    if (c.abiertas.filter(sola).length >= L.abiertas) return `ya tienes ${L.abiertas} abiertas`;
    if (c.aperturas >= L.dia) return `ya has abierto ${L.dia} hoy`;
    return null;
}
/**
 * p: { activo, turno, dir, stop, objetivo, pedro, auto }   m: { compra, venta, atr15, atr4h }   c: cuentaDelDia()
 * Devuelve { ok, entrada, riesgo, gana } o { ok: false, error }.
 */
function revisar(p, m, c, ahora = Date.now()) {
    const L = LIMITES, no = error => ({ ok: false, error }), d = p.dir;
    if (d !== 1 && d !== -1) return no('falta decir si es compra o venta');
    if (!(m.compra > 0) || !(m.venta > 0) || m.compra < m.venta) return no('Pepperstone no da el precio de ahora');
    const motivo = puede(c, { pedro: p.pedro, auto: p.auto }); if (motivo) return no(motivo);
    if (c.abiertas.some(x => x.s === p.activo)) return no(`ya hay una tuya abierta en ${p.activo}`);
    if (!p.pedro && c.abiertas.filter(x => sinPedro(x) && grupo(x.turno) === grupo(p.turno) && x.dir === d).length >= L.mismoLado) return no(`ya tienes ${L.mismoLado} en la misma dirección en ese mercado: sería la misma apuesta`);
    if (!p.pedro && grupo(p.turno) === 'AS' && c.asia >= L.asia) return no(`ya has abierto ${L.asia} en Asia esta noche`);
    const entrada = d > 0 ? m.compra : m.venta, stop = +p.stop, objetivo = +p.objetivo, riesgo = (entrada - stop) * d, gana = (objetivo - entrada) * d, coste = m.compra - m.venta;
    if (!(stop > 0) || !(riesgo > 0)) return no('el stop está en el lado equivocado o ya lo ha pasado el precio');
    if (!(objetivo > 0) || !(gana > 0)) return no('el objetivo está en el lado equivocado o ya lo ha pasado el precio');
    if (!(m.atr15 > 0) || !(m.atr4h > 0)) return no('no tienes cuánto se mueve ahora ese activo');
    if (riesgo < .8 * m.atr15) return no('el stop está tan cerca que lo tocaría el ruido');
    if (riesgo > (p.auto ? 9 : 3) * m.atr4h) return no('el stop está demasiado lejos');
    if (coste > L.costeMax * riesgo) return no('la diferencia entre compra y venta se come la operación');
    const rr = (gana - coste) / riesgo;
    if (rr < (p.auto ? .5 : p.pedro ? 1 : L.ganaPorRiesgo[0])) return no(`gana poco para lo que arriesga: ${eur(rr)} por cada euro${p.pedro || p.auto ? '' : `, y pides al menos ${eur(L.ganaPorRiesgo[0])}`}`);
    if (!p.auto && rr > L.ganaPorRiesgo[1]) return no('el objetivo está demasiado lejos para creérselo');
    return { ok: true, entrada, riesgo, gana: +rr.toFixed(2) };
}
module.exports = { LIMITES, cuentaDelDia, riesgo, puede, revisar, suya, sola, deAuto, sinPedro, dia, hora };
