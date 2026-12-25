/**
 * LOS HÁBITOS Y LA NOCHE DE ANASTASIA — de día opera; de noche se corrige.
 * Los hábitos los mide el programa con lo que ha hecho, no con lo que ella dice. No le prohíben nada: se le enseñan, y se apunta si seguirlos le sale a cuenta.
 * Cada noche, con Wall Street cerrado y antes de que abra Sídney, vuelve a mirar todo lo que tiene en marcha (mejoras, lecciones, sugerencias de Pedro,
 * estrategias en papel y su método), decide qué sigue y qué no, y elige UNA cosa en la que trabajar al día siguiente.
 */
'use strict';

const mercado = require('./mercado');
const calendario = require('./calendario');
const metodo = require('./metodo');
const { dia, hora, sola } = require('./limites');

const MIN = 60e3, CALMA = 30 * MIN, PERDER_MAX = -1.3, PARA_DEMOSTRAR = 30, FUERA = 'fuera de método', NOCHES = 45;
const corto = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n), signo = x => `${x > 0 ? '+' : ''}${mercado.es(x, 2)}`, S = t => ({ type: t });
const HABITOS = {
    preparar: 'Preparar la sesión antes de que abra', razon: 'Abrir solo con la razón y la salida escritas', metodo: 'Operar lo que está en su método', calma: 'Parar media hora después de perder',
    riesgo: 'No perder más de lo previsto', estudiar: 'Estudiar cada operación que cierra', aprender: 'Aprender algo nuevo cada día'
};
const ts = x => Date.parse(x), suyas = l => l.filter(x => x.de === 'ella');
/** ¿Acaba de perder? Minutos desde la última pérdida suya de hoy, si son menos de treinta. */
function recienPerdido(cerradas, ahora = Date.now()) { const l = suyas(cerradas).filter(x => x.R < 0 && ts(x.cerrada) <= ahora && ahora - ts(x.cerrada) < CALMA); return l.length ? Math.max(1, Math.round((ahora - Math.max(...l.map(x => ts(x.cerrada)))) / MIN)) : 0; }
/** El día, medido. true: lo hizo; false: no; null: hoy no tocaba. d: { abiertas, cerradas } de motor.deElla(). t: su memoria. */
function medir(d, t, ahora = Date.now()) {
    const hoy = dia(ahora), abre = suyas([...d.abiertas, ...d.cerradas]).filter(x => dia(x.abierta) === hoy), cierra = suyas(d.cerradas).filter(x => dia(x.cerrada) === hoy), todas = (l, f) => l.length ? l.every(f) : null;
    const sesiones = [['EU', 'DE'], ['US', 'US']].map(([r, k]) => [r, calendario.bolsa(k, ahora).hoy]).filter(([, s]) => s && !s.cerrada && s.abre < ahora);
    const perdidas = suyas(d.cerradas).filter(x => x.R < 0), tras = abre.filter(x => perdidas.some(y => dia(y.cerrada) === hoy && ts(y.cerrada) < ts(x.abierta)));
    const viejas = suyas(d.cerradas).filter(x => ahora - ts(x.cerrada) > 12 * 60 * MIN && ahora - ts(x.cerrada) < 7 * 864e5), casos = new Set((t.casos || []).map(x => x.id));
    return {
        preparar: todas(sesiones, ([r, s]) => { const p = (t.plan || {})[r]; return !!p && dia(p.a) === hoy && ts(p.a) <= s.abre; }),
        razon: todas(abre, x => !!(x.plan && x.plan.razon && x.plan.invalida)), metodo: todas(abre, x => !!(x.plan && x.plan.entrada && x.plan.entrada !== FUERA)),
        calma: todas(tras, x => !recienPerdido(d.cerradas, ts(x.abierta))), riesgo: todas(cierra, x => x.R >= PERDER_MAX), estudiar: todas(viejas, x => casos.has(x.id)),
        aprender: [...(t.estudios || []).filter(x => x.nota !== 'nada'), ...(t.videos || []), ...(t.mejoras || [])].some(x => dia(x.a) === hoy) || (hora(ahora) < 22 ? null : false)      // estudia por la noche: antes no se le echa en cara
    };
}
const cuenta = h => { const v = Object.values(h).filter(x => x !== null && x !== undefined); return { si: v.filter(Boolean).length, de: v.length }; };
/** Las noches seguidas que lleva. La de hoy puede no haber llegado todavía. */
function racha(noches, ahora = Date.now()) { const s = new Set(noches.map(x => x.dia)); let n = 0, t = ahora; if (!s.has(dia(t))) t -= 864e5; while (s.has(dia(t))) { n++; t -= 864e5; } return n; }

const NOCHE = {
    type: 'OBJECT', properties: {
        dia: S('STRING'), focoAyer: { type: 'STRING', enum: ['si', 'en parte', 'no', 'no tocaba'] }, focoPorque: S('STRING'),
        decisiones: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: S('STRING'), que: { type: 'STRING', enum: ['sigue', 'demostrada', 'cambio de opinion', 'descarto'] }, porque: S('STRING') }, required: ['id', 'que', 'porque'] } },
        metodo: { type: 'STRING', enum: ['sigue', 'revisar'] }, metodoPorque: S('STRING'), foco: S('STRING'), comoSabre: S('STRING')
    }, required: ['dia', 'focoAyer', 'focoPorque', 'decisiones', 'metodo', 'metodoPorque', 'foco', 'comoSabre'], propertyOrdering: ['dia', 'focoAyer', 'focoPorque', 'decisiones', 'metodo', 'metodoPorque', 'foco', 'comoSabre']
};
const QUE = { sigue: 'sigue', demostrada: 'demostrada', 'cambio de opinion': 'la vuelvo a pensar', descarto: 'fuera' };

/** c: { T(), casa, apuntar(), pensar(texto, esquema), motor(), metodo() → texto, espera() → lo que falta para poder cambiarlo, fallos() → texto, vara() → texto } */
module.exports = function habitos(c) {
    const T = () => { const t = c.T(); if (!t.noches) t.noches = []; return t; }, ultima = () => T().noches[T().noches.length - 1] || null;
    /** Lo que hay en marcha, con su código, para volver a decidir sobre cada cosa. */
    function enMarcha() {
        const t = T(), l = c.motor().deElla().cerradas, desde = a => suyas(l).filter(x => x.cerrada > a), van = a => desde(a).length, cifra = a => { const g = metodo.grupo(desde(a)), b = metodo.grupo(suyas(l).filter(x => x.cerrada <= a)); return g.n ? `${g.n}, a ${signo(g.media)} R de media (±${mercado.es(g.error, 2)}); antes, ${b.n ? `${b.n} a ${signo(b.media)} R` : 'ninguna'}` : '0'; };
        return [
            ...(t.mejoras || []).filter(x => x.estado !== 'descartada' && x.estado !== 'demostrada').map(x => ({ id: x.id, clase: 'mejora', x, van: van(x.a), gana: metodo.grupo(desde(x.a)).juicio === 'gana', texto: `MEJORA: ${x.idea} (para: ${x.flojo} Lo sabrías: ${x.comoSabre || '?'}). Desde que la apuntaste has cerrado ${cifra(x.a)}.${x.nota ? ` La última vez dijiste: ${x.nota}` : ''}` })),
            ...(t.lecciones || []).map(x => ({ id: x.id, clase: 'leccion', x, texto: `LECCIÓN: ${x.texto} Te ha pasado ${(x.casos || []).length || 1} veces.` })),
            ...(t.normas || []).filter(x => x.acuerdo).map(x => ({ id: x.id, clase: 'norma', x, texto: `PEDRO TE SUGIERE: «${x.texto}». Le contestaste: ${x.acuerdo}. ${x.porque}` })),
            ...(c.casa.estado().estrategias || []).filter(x => x.papel && !x.auto).slice(-8).map(x => ({ id: x.id, clase: 'papel', x, texto: `EN PAPEL: «${x.regla.nombre}» en ${x.activo}, ${x.papel.n || 0} operaciones, ${signo(x.papel.media || 0)} R de media.` }))
        ];
    }
    function decidir(m, d) {
        const x = m.x, porque = corto(d.porque, 220); let que = d.que;
        if (m.clase === 'mejora') { if (que === 'demostrada' && (m.van < PARA_DEMOSTRAR || !m.gana)) que = 'sigue'; x.estado = que === 'demostrada' ? 'demostrada' : que === 'descarto' ? 'descartada' : 'probando'; x.nota = porque; }      // demostrar pide 30 operaciones y ganar más que el margen de error, no ganas
        else if (que === 'demostrada') que = 'sigue';
        else if (m.clase === 'leccion') { if (que === 'descarto') T().lecciones = T().lecciones.filter(y => y !== x); else que = 'sigue'; }
        else if (m.clase === 'norma') { if (que === 'sigue') return null; que = 'cambio de opinion'; delete x.acuerdo; }      // lo que sugiere Pedro no se borra: se vuelve a pensar y se le contesta
        else if (que === 'descarto') { x.descartada = { a: new Date().toISOString(), porque }; delete x.papel; } else que = 'sigue';
        return { clase: m.clase, que, texto: corto(m.clase === 'mejora' ? x.idea : m.clase === 'papel' ? `${x.regla.nombre} en ${x.activo}` : x.texto, 160), porque };
    }
    /** La noche: se mide el día, se vuelve a mirar todo y se elige una sola cosa para mañana. */
    async function noche() {
        const t = T(), ahora = Date.now(), d = c.motor().deElla(), hoy = dia(ahora), h = medir(d, t, ahora), q = cuenta(h), cer = suyas(d.cerradas).filter(x => dia(x.cerrada) === hoy), ayer = ultima(), l = enMarcha(), R = cer.reduce((a, x) => a + x.R, 0), eur = cer.reduce((a, x) => a + (+x.eur || 0), 0);
        const nuevas = t.metodo ? Math.max(0, c.motor().paraMetodo().cerradas.filter(sola).length - (t.metodo.suyas || 0)) : 0, suDia = (t.diario || []).filter(x => dia(x.a) === hoy && !['espera', 'ajuste', 'noche', 'salud'].includes(x.tipo));
        const r = await c.pensar(`Es de noche y Wall Street ha cerrado o hoy no abría. Es tu rato de corregirte, como hacen los buenos: con frialdad, mirando cómo has decidido y no cuánto has ganado.\n\nHOY: ${cer.length} cerradas, ${signo(R)} R, ${signo(eur)} €.\nTUS HÁBITOS DE HOY (los mide el programa):\n${Object.keys(HABITOS).map(k => `- ${HABITOS[k]}: ${h[k] === null ? 'hoy no tocaba' : h[k] ? 'sí' : 'NO'}`).join('\n')}\n${contarRacha()}\n\nTU DÍA:\n${suDia.map(x => `${calendario.hora(x.a)} ${x.tipo}: ${x.texto}`).join('\n') || 'hoy no has hecho nada más que mirar'}\n\n${ayer ? `AYER ELEGISTE TRABAJAR EN: ${ayer.foco} (lo sabrías así: ${ayer.comoSabre}).` : 'Es tu primera noche: ayer no elegiste nada.'}\n\n${c.metodo()}\nDesde que lo escribiste has cerrado ${nuevas} tuyas. ${c.espera() ? `Todavía no toca cambiarlo: ${c.espera()}. Si dices "revisar", queda apuntado y se hace cuando haya datos.` : 'Ya hay datos para revisarlo, si lo ves.'}\n\n${c.fallos()}\n\n${c.vara()}\n\nTODO LO QUE TIENES EN MARCHA. Vuelve a decidir sobre cada cosa:\n${l.map(x => `[${x.id}] ${x.texto}`).join('\n') || 'nada todavía'}\n\n${calendario.contar()}\n\n"dia": qué has decidido bien y qué mal hoy, en dos frases y sin hablar de suerte. "focoAyer": si has trabajado en lo que elegiste ayer. "decisiones": una por cada código: "sigue", "demostrada" solo si los datos ya lo dicen, "cambio de opinion" si quieres volver a pensar algo que te sugiere Pedro, o "descarto" si ya no te sirve; con su porqué en una frase. "metodo": si sigue igual o esta noche lo revisas, y por qué. "foco": UNA sola cosa en la que trabajar mañana, concreta. "comoSabre": cómo se verá mañana por la noche si lo has hecho.`, NOCHE);
        const hechas = []; for (const x of r.decisiones || []) { const m = l.find(y => y.id === String(x.id).replace(/[\[\]\s]/g, '')); if (!m || m.visto || !QUE[x.que]) continue; m.visto = true; const y = decidir(m, x); if (y) hechas.push(y); }
        const n = { a: new Date(ahora).toISOString(), dia: hoy, texto: corto(r.dia, 420), habitos: h, si: q.si, de: q.de, cerradas: cer.length, R: +R.toFixed(2), eur: +eur.toFixed(2), focoAyer: ayer ? { foco: ayer.foco, hecho: r.focoAyer, porque: corto(r.focoPorque, 220) } : null, decisiones: hechas.slice(0, 20), revisar: r.metodo === 'revisar', metodoPorque: corto(r.metodoPorque, 260), foco: corto(r.foco, 220) || 'Seguir igual.', comoSabre: corto(r.comoSabre, 220) };
        t.noches = [...t.noches.filter(x => x.dia !== hoy), n].slice(-NOCHES); if (n.revisar && t.metodo) t.revisar = n.metodoPorque || 'lo decidí por la noche';
        const fuera = hechas.filter(x => x.que === 'descarto').length; c.apuntar('noche', `${n.texto}${q.de ? ` Hábitos: ${q.si} de ${q.de}.` : ''}${hechas.length ? ` He vuelto a mirar ${hechas.length} cosas${fuera ? ` y descarto ${fuera}` : ''}.` : ''} ${n.revisar ? c.espera() ? `Quiero revisar mi método, pero ${c.espera()}. ` : 'Esta noche reviso mi método. ' : ''}Mañana trabajo en: ${n.foco}`); return n;
    }
    const contarRacha = () => { const n = T().noches, r = racha(n); return r ? `Llevas ${r} ${r === 1 ? 'noche' : 'noches seguidas'} corrigiéndote.` : ''; };
    const resumen = (dias = 14) => { const l = T().noches.slice(-dias); return Object.keys(HABITOS).map(k => { const v = l.map(x => (x.habitos || {})[k]).filter(x => x === true || x === false); return { k, texto: HABITOS[k], si: v.filter(Boolean).length, de: v.length }; }); };
    /** Para decidir y para hablar: en qué trabaja hoy y cómo lleva sus hábitos. */
    function contar(entero = false) {
        const u = ultima(), l = resumen().filter(x => x.de); if (!u) return 'TU FOCO DE HOY: todavía no has tenido tu primera noche de repaso.';
        return `TU FOCO DE HOY, que elegiste anoche: ${u.foco} (se verá así: ${u.comoSabre}).${l.length ? `\nTUS HÁBITOS EN ${T().noches.slice(-14).length} DÍAS: ${l.map(x => `${x.texto}, ${x.si} de ${x.de}`).join('; ')}.` : ''}${entero ? `\nTU ÚLTIMA NOCHE (${u.dia}): ${u.texto} ${u.decisiones.map(x => `${x.texto}: ${QUE[x.que]}, porque ${x.porque}`).join(' | ')} ${contarRacha()}` : ''}`;
    }
    const pantalla = () => { const u = ultima(), h = medir(c.motor().deElla(), T()); return { hoy: Object.keys(HABITOS).map(k => ({ texto: HABITOS[k], hoy: h[k] })), dias: resumen(), racha: racha(T().noches), noche: u ? { ...u, habitos: undefined, decisiones: u.decisiones.map(x => ({ ...x, que: QUE[x.que] })) } : null }; };
    return { noche, contar, pantalla, enMarcha };
};
Object.assign(module.exports, { HABITOS, FUERA, medir, cuenta, racha, recienPerdido, PARA_DEMOSTRAR });
