/**
 * LA FRANCOTIRADORA — la paciencia de elegir (gráficos grandes) y saber lo que cuesta disparar.
 *   Los gráficos grandes: ¿sirve de algo ir a favor del diario y del de 4 horas? No se da por hecho: se prueba con años de velas de 1 hora, entrando en TODAS
 *   las velas y en los dos lados, y se cuenta mes a mes (muchos mercados a la vez el mismo mes son casi un solo dato). Es información para ella, no una orden.
 *   El coste: Pepperstone cobra la diferencia entre comprar y vender, que cambia con el mercado y la hora. Se apunta sola y las pruebas usan la de verdad.
 *
 * Lo que NO hay aquí, y por qué: un gatillo de 1 o 5 minutos. Probado el 25-dic-2026 con 94 operaciones reales de diciembre, esperar a la vela de giro de
 * 1 o 5 minutos no mejoraba la entrada (-0,04 R ±0,20 y -0,06 ±0,24), y el stop corto de los scalpers la empeoraba (-0,36 ±0,41 y -0,27 ±0,29).
 */
'use strict';

const mercado = require('./mercado');
const calendario = require('./calendario');
const taller = require('./estrategias');
const metodo = require('./metodo');
const { sola } = require('./limites');

const DIA = 864e5, CADA_COSTE = 2 * 60e3, MUESTRAS = 60, signo = x => `${x > 0 ? '+' : ''}${mercado.es(x, 2)}`;
const horaDe = t => Math.floor(taller._test.enZona(t, 'Europe/Rome').min / 60), mediana = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
/** Junta los mercados mes a mes y dice si ir a favor de los gráficos grandes sirve. l: lo que devuelve taller.grandes por cada mercado. */
function juntar(l) {
    const meses = {}; for (const m of l) for (const [k, c] of Object.entries(m.meses)) for (const [q, [n, s]] of Object.entries(c)) { const x = (meses[k] = meses[k] || {})[q] || [0, 0]; meses[k][q] = [x[0] + n, x[1] + s]; }
    const cuenta = q => { const v = Object.values(meses).filter(c => c[q] && c[q][0] >= 40).map(c => c[q][1] / c[q][0]); return resumen(v, Object.values(meses).reduce((a, c) => a + (c[q] ? c[q][0] : 0), 0)); }, dif = Object.values(meses).filter(c => ['favor', 'contra'].every(q => c[q] && c[q][0] >= 40)).map(c => c.favor[1] / c.favor[0] - c.contra[1] / c.contra[0]), d = resumen(dif, dif.length);
    return { favor: cuenta('favor'), contra: cuenta('contra'), mezcla: cuenta('mezcla'), dif: d, meses: Object.keys(meses).length, mercados: l.length, juicio: d.meses < 12 ? 'pocas' : d.media - d.error > 0 ? 'sirve' : d.media + d.error < 0 ? 'al reves' : 'suerte' };
}
function resumen(v, n) { const k = v.length, m = k ? v.reduce((a, b) => a + b, 0) / k : 0, e = k > 1 ? 2.3 * Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (k - 1) / k) : 9; return { n, meses: k, media: +m.toFixed(3), error: +e.toFixed(3) }; }
const JUICIO = { pocas: 'todavía hay pocos meses para saberlo', sirve: 'aguanta con años de precios', 'al reves': 'con años de precios sale al revés', suerte: 'con años de precios no se distingue de la suerte' };

/** c: { T(), casa, apuntar(), motor() } */
module.exports = function francotiradora(c) {
    const T = () => { const t = c.T(); if (!t.costes) t.costes = {}; taller.medidos(t.costes); return t; };
    // --- Lo que cuesta de verdad: un mercado abierto cada dos minutos, por turno
    let ultimo = 0, turno = 0;
    async function medirCoste(ahora = Date.now()) {
        if (ahora - ultimo < CADA_COSTE) return null; ultimo = ahora; const t = T(), l = []; for (const a of c.motor().resumen().activos.filter(a => a.enEntrada && !a.pausado)) { const sym = await mercado.resolver(a.clave); if (sym && !sym.fuera && !calendario.impide(sym)) l.push(sym); }
        if (!l.length) return null; const sym = l[turno++ % l.length], pb = await mercado.diferencia(sym); if (!(pb > 0) || pb > 200) return null;
        const x = t.costes[sym.clave] = t.costes[sym.clave] || { pb: [], h: [] }; x.pb = [...x.pb, +pb.toFixed(2)].slice(-MUESTRAS); x.h = [...x.h, horaDe(ahora)].slice(-MUESTRAS); return { clave: sym.clave, pb };
    }
    // --- Los gráficos grandes: una vez por semana, con las bolsas cerradas. No gasta IA
    const porMirar = (ahora = Date.now()) => { const g = T().grandes; return (!g || ahora - Date.parse(g.a) > 7 * DIA) && ![calendario.region('EU', ahora), calendario.region('US', ahora)].some(s => s && ahora > s.abre - 60 * 60e3 && ahora < s.cierra); };
    async function mirarGrandes() {
        const t = T(), l = []; for (const a of c.motor().resumen().activos.filter(a => !a.pausado)) try { const sym = await mercado.resolver(a.clave); if (!sym || sym.fuera) continue; const r = await c.casa.grandesEn(a.clave); if (r) l.push(r); } catch (e) { }
        if (!l.length) throw new Error('sin velas para mirar los gráficos grandes'); t.grandes = { ...juntar(l), a: new Date().toISOString() }; c.apuntar('estudio', `He comprobado si sirve ir a favor de los gráficos grandes. ${texto(t.grandes)}`); return t.grandes;
    }
    const texto = g => `Entrando en todas las velas de 1 hora, en ${g.mercados} mercados y ${g.meses} meses: a favor del diario y del de 4 horas, ${signo(g.favor.media)} R (±${mercado.es(g.favor.error, 2)}); en contra de los dos, ${signo(g.contra.media)} R (±${mercado.es(g.contra.error, 2)}). La diferencia ${JUICIO[g.juicio]}.`;
    /** Si va contra los dos gráficos grandes y está demostrado que importa, se lo dicen. Decide ella. */
    function aviso(foto) { const g = T().grandes; return g && g.juicio === 'sirve' && foto && foto.d === 'contra' && foto.h4 === 'contra' ? `va contra el diario y el de 4 horas: con ${g.meses} meses de precios, entrar así saca ${signo(g.contra.media)} R de media, y a favor, ${signo(g.favor.media)} R` : ''; }
    /** Lo que sabe de un mercado, en hechos: cuánto cuesta y cómo le ha ido a ella ahí. */
    function ficha(clave, atrPct) {
        const x = T().costes[clave], pb = x && mediana(x.pb), suyas = c.motor().paraMetodo().cerradas.filter(y => sola(y) && y.s === clave), g = metodo.grupo(suyas); let barata = '';
        if (x && x.pb.length >= 30) { const p = {}; x.pb.forEach((v, i) => { (p[x.h[i]] = p[x.h[i]] || []).push(v); }); const h = Object.entries(p).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, mediana(v)]).sort((a, b) => b[1] - a[1]); if (h.length > 2 && h[0][1] > 1.8 * pb) barata = `; a las ${h[0][0]} cuesta ${mercado.es(h[0][1] / pb, 1)} veces más`; }
        return { clave, pb, n: x ? x.pb.length : 0, parte: pb && atrPct > 0 ? +(pb / (atrPct * 150) * 100).toFixed(0) : null, barata, suyas: g.n, media: g.media };
    }
    const contarFicha = (clave, atrPct) => { const f = ficha(clave, atrPct); return [f.pb == null ? '' : `Entrar y salir cuesta ${mercado.es(f.pb, 1)} puntos básicos${f.parte == null ? '' : `, el ${f.parte} % de un stop de vela y media de 1 hora`}${f.barata}.`, f.suyas ? `Tuyas aquí: ${f.suyas}, ${signo(f.media)} R de media${f.suyas < 20 ? ' (pocas)' : ''}.` : 'Aquí todavía no has cerrado ninguna.'].filter(Boolean).join(' '); };
    const contar = () => { const g = T().grandes; return g ? `LOS GRÁFICOS GRANDES: ${texto(g)}` : 'LOS GRÁFICOS GRANDES: todavía no has comprobado si ir a su favor sirve.'; };
    const pantalla = () => { const t = T(); return { grandes: t.grandes ? { a: t.grandes.a, texto: texto(t.grandes), juicio: t.grandes.juicio } : null, costes: Object.entries(t.costes).filter(([, x]) => x.pb.length >= 5).map(([k, x]) => ({ clave: k, pb: mediana(x.pb), n: x.pb.length })).sort((a, b) => a.pb - b.pb) }; };
    return { medirCoste, porMirar, mirarGrandes, aviso, contarFicha, contar, pantalla, reiniciar: () => { ultimo = turno = 0; } };
};
Object.assign(module.exports, { juntar, JUICIO });
