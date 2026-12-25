/**
 * LAS ESTRATEGIAS DE ANASTASIA QUE OPERAN SOLAS — una que inventó o aprendió sube aquí cuando ha pasado el examen Y ha ganado en papel con velas nuevas.
 * Abre sin gastar IA, con la mitad de riesgo y con los mismos límites de dinero. Si en vivo pierde, baja otra vez a papel ella sola.
 */
'use strict';

const mercado = require('./mercado');
const taller = require('./estrategias');
const calc = require('./calculo');

// Se juzgan en estos momentos y no cada día: mirando sin parar hasta que haya una buena racha, el 55 % de las que pierden acababan subiendo. Así, el 3 %.
const HITOS = [30, 60, 100, 150, 200], SUBE = { n: 30, media: .05, factor: 1.15, t: 2 }, BAJA = { n: 10, media: -.2, caida: 5 }, MAX = 6, CADA_PAPEL = 6 * 3600e3;
const MS = Object.fromEntries(Object.entries(mercado.MARCOS).map(([k, v]) => [k, v.ms])), signo = x => `${x > 0 ? '+' : ''}${mercado.es(x, 2)}`;
/** Cómo le va en vivo: solo lo que ha cerrado de verdad. */
function enVivo(x, cerradas) {
    const l = cerradas.filter(y => y.plan && y.plan.estrategia === x.id && Number.isFinite(y.R) && (!x.auto || Date.parse(y.abierta) >= Date.parse(x.auto.desde))).sort((a, b) => String(a.cerrada).localeCompare(String(b.cerrada))); let s = 0, alto = 0; for (const y of l) { s += y.R; alto = Math.max(alto, s); }
    return { n: l.length, total: +s.toFixed(2), media: l.length ? +(s / l.length).toFixed(2) : 0, caida: +(alto - s).toFixed(2) };
}
const merece = x => { const p = x.papel || {}; return p.media >= SUBE.media && p.factor >= SUBE.factor && p.t >= SUBE.t; };
/** El examen que toca, si acaba de llegar a uno. Los de antes ya no se repiten. */
function hito(x) { const n = ((x.papel || {}).n || 0) - (x.fuera ? x.fuera.n : 0), h = [...HITOS].reverse().find(y => n >= y) || 0; return h > (x.hito || 0) ? h : 0; }

/** c: { T(), casa, apuntar(), motor() } */
module.exports = function automatas(c) {
    const T = () => { const t = c.T(); if (t.autos === undefined) t.autos = true; return t; }, todas = () => c.casa.estado().estrategias || [], vivas = () => todas().filter(x => x.auto);
    /** Cada seis horas mide las de papel con velas nuevas; sube a las que lo merecen y baja a las que fallan. */
    async function repasar(ahora = Date.now()) {
        const t = T(); if (ahora - (t.papelA || 0) < CADA_PAPEL) return false; t.papelA = ahora;
        if (todas().some(x => x.papel)) await c.casa.repasarPapel();
        for (const x of todas().filter(x => x.papel && !x.auto)) { const h = hito(x); if (!h || vivas().length >= MAX) continue; x.hito = h; if (!merece(x)) continue; x.auto = { desde: new Date(ahora).toISOString(), ultima: 0 }; c.apuntar('auto', `«${x.regla.nombre}» en ${x.activo} sube a operar sola: en papel lleva ${x.papel.n} operaciones y ${signo(x.papel.media)} R de media. Empieza con la mitad de riesgo.`, { activo: x.activo }); }
        bajar(); c.casa.guardar(); return true;
    }
    function bajar() {
        const cerradas = c.motor().paraMetodo().cerradas;
        for (const x of vivas()) { const v = enVivo(x, cerradas); if (v.n >= BAJA.n && v.media <= BAJA.media || v.caida >= BAJA.caida) { x.fuera = { a: new Date().toISOString(), n: 0, en: v }; x.papel = { desde: x.fuera.a, n: 0 }; x.hito = 0; delete x.auto; c.apuntar('auto', `«${x.regla.nombre}» en ${x.activo} deja de operar: en vivo lleva ${v.n} operaciones y ${signo(v.total)} R. Vuelve a papel y tiene que ganarse subir otra vez.`, { activo: x.activo }); } }
    }
    /** Mira si alguna da señal en la vela que acaba de cerrar. Solo pide velas cuando toca que haya una nueva. */
    async function tick(ahora = Date.now()) {
        const t = T(), M = c.motor(); let abiertas = 0; bajar();
        // Las que llevan más velas de las que dice su regla se cierran
        for (const p of M.deElla().abiertas.filter(p => p.de === 'auto')) { const x = todas().find(y => y.id === (p.plan || {}).estrategia); if (x && ahora - Date.parse(p.abierta) > x.regla.salida.velas * MS[x.regla.marco]) { const q = await M.cerrarAMano(p.casilla, 'tiempo máximo de su regla'); if (q.ok) c.apuntar('auto', `Cierro ${p.activo}: ha pasado el tiempo que da la regla de «${x.regla.nombre}».`, { activo: p.activo }); } }
        if (!t.activa || !t.autos || M.puedeElla(false, true)) return 0;
        for (const x of vivas()) {
            const ms = MS[x.regla.marco]; if (x.auto.ultima && ahora < x.auto.ultima + 2 * ms + 5000) continue;
            try {
                const sym = await mercado.resolver(x.activo); if (!sym || sym.fuera) continue;
                const v = mercado.cerradas(await mercado.velas(sym, x.regla.marco), x.regla.marco), u = v[v.length - 1]; if (!(u.t > (x.auto.ultima || 0))) continue;
                x.auto.ultima = u.t; if (ahora - (u.t + ms) > Math.max(10 * 60e3, .15 * ms)) continue;      // una vela vieja ya no es una entrada
                const lado = taller.senalAhora(v, x.regla); if (!lado) continue;
                const a = calc.atr(v)[v.length - 1], l = await mercado.analizar(sym), d = lado === 'compra' ? 1 : -1, s = x.regla.salida; if (!l.abierto || !(a > 0)) continue;
                const q = await M.abrirElla({ activo: x.activo, lado, stop: l.precio - d * s.stop * a, objetivo: l.precio + d * s.objetivo * a, atr15: (l.marcos['15m'] || {}).atr, atr4h: (l.marcos['4H'] || {}).atr, razon: `regla «${x.regla.nombre}» en ${x.regla.marco}`, plan: { entrada: `auto: ${x.regla.nombre}`, estrategia: x.id, razon: taller.enPalabras(x.regla) }, auto: true });
                x.auto.nota = q.ok ? null : q.error; if (q.ok) { abiertas++; c.apuntar('auto', `«${x.regla.nombre}» abre ${lado} de ${x.activo} a ${String(q.entrada).replace('.', ',')}, arriesgando unos ${mercado.es(q.riesgoEur, 0)} €.`, { activo: x.activo, casilla: q.casilla }); }
            } catch (e) { x.auto.nota = e.message; }
        }
        return abiertas;
    }
    const pantalla = () => { const cer = c.motor().paraMetodo().cerradas; return { si: T().autos, lista: todas().filter(x => x.papel).map(x => ({ id: x.id, nombre: x.regla.nombre, activo: x.activo, marco: x.regla.marco, sola: !!x.auto, vivo: x.auto ? enVivo(x, cer) : null, nota: x.auto && x.auto.nota || null, papel: { n: (x.papel.n || 0) - (x.fuera ? x.fuera.n : 0), media: x.papel.media || 0 }, siguiente: HITOS.find(h => h > (x.hito || 0)) || null })) }; };
    const contar = () => { const l = pantalla().lista; return `TUS ESTRATEGIAS AUTOMÁTICAS (${T().autos ? 'encendidas' : 'apagadas por Pedro'}): ${l.filter(x => x.sola).map(x => `«${x.nombre}» en ${x.activo}: opera sola, en vivo ${x.vivo.n} operaciones y ${signo(x.vivo.total)} R`).join('; ') || 'ninguna opera sola todavía'}. EN PAPEL: ${l.filter(x => !x.sola).map(x => `«${x.nombre}» en ${x.activo}, ${x.papel.n} operaciones${x.siguiente ? `, se examina a las ${x.siguiente}` : ', ya sin más exámenes'}, ${signo(x.papel.media)} R de media`).join('; ') || 'ninguna'}.`; };
    return { repasar, tick, pantalla, contar, bajar, encender: si => { T().autos = si === true; c.casa.guardar(); } };
};
Object.assign(module.exports, { hito, HITOS, enVivo, merece, SUBE, BAJA });
