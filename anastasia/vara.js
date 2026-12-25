/**
 * LA VARA DE MEDIR — ¿lo que hace Anastasia vale algo? Compara sus operaciones con entrar al azar en los mismos mercados, los mismos días y con el mismo stop y
 * objetivo, y la cuenta entera con comprar el S&P 500 y esperar. Si no gana a los monos, su método no aporta, por bien que suene.
 */
'use strict';

const MONOS = 300, MINIMO = 10, VELAS = 72, CERCA = 10 * 864e5;
const media = l => l.reduce((a, x) => a + x, 0) / (l.length || 1);
function dado(semilla) { let s = semilla % 2147483647 || 7; return () => (s = (s * 48271) % 2147483647) / 2147483647; }
/** Una entrada al azar: la vela i, comprando o vendiendo. Si en una vela toca las dos cosas, cuenta el stop. */
function mono(b, i, dir, stop, objetivo, coste) {
    const e = b[i].o, s = e * stop, g = e * objetivo;
    for (let j = i; j < Math.min(b.length, i + VELAS); j++) { const mal = dir > 0 ? e - b[j].l : b[j].h - e, bien = dir > 0 ? b[j].h - e : e - b[j].l; if (mal >= s) return -1 - 2 * coste / stop; if (bien >= g) return (objetivo - 2 * coste) / stop; }
    const f = b[Math.min(b.length, i + VELAS) - 1].c; return ((f - e) * dir / e - 2 * coste) / stop;
}
/** ops: [{ s, R, entrada, riesgo, tp, abierta }]   velasDe(activo) -> velas de 1 hora   costeDe(activo) -> coste por lado */
async function medir(ops, velasDe, costeDe) {
    const bolsas = [], rnd = dado(ops.length * 7919 + 13), mias = [];
    for (const o of ops) {
        const stop = o.riesgo / o.entrada, objetivo = o.tp == null ? 2 * stop : Math.abs(o.tp - o.entrada) / o.entrada; if (!(stop > 0) || !(objetivo > 0) || !Number.isFinite(o.R)) continue;
        const b = await velasDe(o.s).catch(() => null); if (!b || b.length < 100) continue;
        const t = Date.parse(o.abierta), cerca = b.map((x, i) => i).filter(i => i < b.length - 2 && Math.abs(b[i].t - t) < CERCA); if (cerca.length < 30) continue;
        const k = costeDe(o.s); bolsas.push(Array.from({ length: MONOS }, () => mono(b, cerca[Math.floor(rnd() * cerca.length)], rnd() < .5 ? 1 : -1, stop, objetivo, k))); mias.push(o.R);
    }
    if (mias.length < MINIMO) return { n: mias.length, juicio: 'pocas' };
    const yo = media(mias); let gano = 0; const veces = 1000; for (let v = 0; v < veces; v++) if (media(bolsas.map(l => l[Math.floor(rnd() * l.length)])) < yo) gano++;
    const p = Math.round(100 * gano / veces); return { n: mias.length, media: +yo.toFixed(2), monos: +media(bolsas.map(media)).toFixed(2), percentil: p, juicio: mias.length < 30 ? 'pocas' : p >= 95 ? 'mejor' : p <= 20 ? 'peor' : 'igual' };
}
const TEXTO = { pocas: 'Todavía son pocas para compararla en serio.', mejor: 'Gana a casi todas las entradas al azar: su método aporta.', igual: 'No se distingue de entrar al azar: de momento su método no aporta.', peor: 'Lo hace peor que entrar al azar: así no vale y tiene que cambiarlo.' };
module.exports = { medir, mono, TEXTO, MINIMO };
