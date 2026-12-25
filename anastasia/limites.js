/**
 * LOS FRENOS DE DINERO Y LOS CONSEJOS — dos cosas distintas (Pedro, 25-dic: a ella se le sugiere, no se la obliga).
 *   FRENOS: protegen la cuenta y no se los salta nadie. Stop siempre, lo que puede perder por operación y lo que puede tener en juego al día. Los comprueba
 *           el motor justo antes de enviar cada orden. Son cuentas, no IA: ni una noticia tramposa ni una respuesta rara pueden con ellos.
 *   CONSEJOS: lo que diría un compañero prudente. Le llegan antes de decidir, ella contesta si está de acuerdo y hace lo que crea. Se apunta, para ver quién acierta.
 */
'use strict';

const LIMITES = {
    perderDiaEur: 60,       // FRENO: lo perdido hoy + lo que arriesga lo abierto + lo nuevo
    riesgoEur: 15,          // FRENO: por operación; el objetivo son 10 €, pero el tamaño mínimo a veces obliga a algo más
    cae: 6,                 // FRENO: si cae estas R desde su mejor momento, arriesga la mitad hasta recuperar
    costeTope: .5,          // FRENO: si la diferencia entre compra y venta es medio stop, no es una operación, es una comisión
    autoAbiertas: 4, autoDia: 8,      // FRENO de sus automáticas, que no piensan
    // Consejos
    abiertas: 5, mismoLado: 2, dia: 8, seguidas: 3, asia: 3, ganaPorRiesgo: [1.5, 8], costeMax: .15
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
/** ¿Queda dinero que arriesgar hoy? Devuelve el motivo si no. */
function puede(c, { pedro = false, auto = false, riesgo = 10 } = {}) {
    const L = LIMITES;
    if (Math.max(0, -c.eur) + c.enRiesgo + riesgo > L.perderDiaEur) return `ya hay bastante en juego por hoy: ${eur(c.eur)} € cerrados y ${eur(c.enRiesgo)} € en riesgo, y el tope es de ${L.perderDiaEur} € al día`;
    if (pedro) return null;
    if (auto) return c.abiertas.filter(deAuto).length >= L.autoAbiertas ? `ya hay ${L.autoAbiertas} automáticas abiertas` : c.aperturasAuto >= L.autoDia ? `las automáticas ya han abierto ${L.autoDia} hoy` : null;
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
    const entrada = d > 0 ? m.compra : m.venta, stop = +p.stop, objetivo = +p.objetivo, riesgo = (entrada - stop) * d, gana = (objetivo - entrada) * d, coste = m.compra - m.venta;
    if (!(stop > 0) || !(riesgo > 0)) return no('el stop está en el lado equivocado o ya lo ha pasado el precio');
    if (!(objetivo > 0) || !(gana > 0)) return no('el objetivo está en el lado equivocado o ya lo ha pasado el precio');
    if (!(m.atr15 > 0) || !(m.atr4h > 0)) return no('no tienes cuánto se mueve ahora ese activo');
    if (coste > L.costeTope * riesgo) return no('el stop está casi pegado a lo que cuesta entrar: saltaría solo');
    const rr = (gana - coste) / riesgo; if (!(rr > 0)) return no('ni llegando al objetivo cubre lo que cuesta entrar');
    return { ok: true, entrada, riesgo, gana: +rr.toFixed(2) };
}
/** Lo que le diría un compañero prudente antes de abrir. No obliga a nada. p y m como en revisar(); entrada: precio aproximado. */
function consejos(p, m, c) {
    const L = LIMITES, d = p.dir, r = [], entrada = m.precio, riesgo = (entrada - p.stop) * d, gana = (p.objetivo - entrada) * d, coste = m.coste || 0, lado = d > 0 ? 'compra' : 'venta', n = c.abiertas.filter(sola).length, iguales = c.abiertas.filter(x => sinPedro(x) && grupo(x.turno) === grupo(p.turno) && x.dir === d).length;
    if (riesgo > 0 && gana > 0) { const rr = (gana - coste) / riesgo; if (rr < L.ganaPorRiesgo[0]) r.push(`ganaría ${eur(rr)} por cada euro que arriesga; lo habitual es pedir ${eur(L.ganaPorRiesgo[0])}`); else if (rr > L.ganaPorRiesgo[1]) r.push(`el objetivo está a ${eur(rr)} veces el riesgo: pocas veces llega`); }
    if (riesgo > 0 && m.atr15 > 0 && riesgo < .8 * m.atr15) r.push('el stop está dentro de lo que se mueve una vela normal de 15 minutos: puede saltar por ruido');
    if (riesgo > 0 && m.atr4h > 0 && riesgo > 3 * m.atr4h) r.push('el stop está a más de tres velas normales de 4 horas: muy lejos');
    if (riesgo > 0 && coste > L.costeMax * riesgo) r.push(`entrar y salir ya cuesta el ${Math.round(100 * coste / riesgo)} % de lo que arriesga`);
    if (c.racha >= L.seguidas) r.push(`llevas ${c.racha} pérdidas seguidas hoy: muchos paran aquí`); if (n >= L.abiertas) r.push(`ya tienes ${n} abiertas a la vez`); if (c.aperturas >= L.dia) r.push(`hoy ya has abierto ${c.aperturas}`);
    if (iguales >= L.mismoLado) r.push(`ya hay ${iguales} en ${lado} en ese mismo mercado: se mueven juntas y sería la misma apuesta`); if (grupo(p.turno) === 'AS' && c.asia >= L.asia) r.push(`esta noche ya has abierto ${c.asia} en Asia`);
    return r;
}
module.exports = { LIMITES, consejos, cuentaDelDia, riesgo, puede, revisar, suya, sola, deAuto, sinPedro, dia, hora };
