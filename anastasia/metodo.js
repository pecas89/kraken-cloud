/**
 * EL MÉTODO DE ANASTASIA — mira todo lo que se ha operado (las cuatro estrategias, lo suyo y lo que sigue a la sombra), saca conclusiones y escribe cómo
 * va a trabajar. Las cuentas las hace este archivo, no la IA: a ella le llegan ya con su margen de error, para que no confunda suerte con saber.
 * Lo revisa cada semana o cuando hay bastantes operaciones nuevas; no después de cada mala tarde.
 */
'use strict';

const mercado = require('./mercado');
const calendario = require('./calendario');
const taller = require('./estrategias');
const { sola, deAuto } = require('./limites');

const NUEVAS = 25, MINIMAS = 20, SEMANA = 7 * 864e5, TIPOS = ['tendencia', 'retroceso', 'ruptura', 'rebote', 'aviso', 'noticia'];
const NOMBRE = { p9: 'P9', p9t: 'P9T', p6: 'P6', p6m: 'P6M', ana: 'tuyas' };
const corto = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n), S = t => ({ type: t }), signo = x => `${x > 0 ? '+' : ''}${mercado.es(x, 2)}`;
const horaDe = t => +new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' });
const FRANJAS = [[0, 8, 'noche, 0 a 8'], [8, 12, 'mañana, 8 a 12'], [12, 15, 'mediodía, 12 a 15'], [15, 18, 'apertura de EE. UU., 15 a 18'], [18, 24, 'tarde de EE. UU., 18 a 24']];

/** Media por operación con su margen de error. El margen es ancho (2,6) porque se miran muchos grupos y alguno sale bueno por suerte. */
function grupo(l) {
    const n = l.length, total = l.reduce((a, x) => a + x.R, 0), media = n ? total / n : 0, d = n > 1 ? Math.sqrt(l.reduce((a, x) => a + (x.R - media) ** 2, 0) / (n - 1)) : 0, error = n > 1 ? 2.6 * d / Math.sqrt(n) : 0;
    return { n, media: +media.toFixed(3), error: +error.toFixed(3), total: +total.toFixed(1), eur: +l.reduce((a, x) => a + (+x.euros || 0), 0).toFixed(2), acierto: n ? Math.round(100 * l.filter(x => x.R > 0).length / n) : 0, juicio: n < 20 ? 'pocas' : media - error > 0 ? 'gana' : media + error < 0 ? 'pierde' : 'suerte' };
}
function tabla(l, clave, min = 8) { const g = {}; for (const x of l) { const k = clave(x); if (k) (g[k] = g[k] || []).push(x); } return Object.entries(g).map(([k, v]) => ({ k, ...grupo(v) })).filter(x => x.n >= min).sort((a, b) => b.media - a.media); }
const valida = x => x && Number.isFinite(x.R) && Math.abs(x.R) < 50;
/** Todo lo que se sabe, en cuentas. d: { cerradas, sombras, kraken } */
function estudiar(d) {
    const otra = d.v31 || { cerradas: [], sombras: [] }, real = d.cerradas.filter(valida), lab = [...real.filter(x => x.est !== 'ana'), ...otra.cerradas.filter(valida)], suyas = real.filter(sola), autos = real.filter(deAuto), medidas = suyas.filter(x => x.maxR != null), sombra = [...d.sombras, ...otra.sombras].filter(valida), todo = [...lab, ...sombra], est = x => `${NOMBRE[x.est] || (/^v31-/.test(x.est) ? `${x.est.slice(4).toUpperCase()} (de la v3.1)` : x.est)} en ${x.tf}`, lado = x => x.dir < 0 ? 'vendiendo' : 'comprando';
    const cruces = tabla(todo, x => `${est(x)}, ${x.s}, ${lado(x)}`, 15);
    return {
        autos: grupo(autos), extremos: medidas.length ? { n: medidas.length, media: +(medidas.reduce((a, x) => a + x.maxR, 0) / medidas.length).toFixed(2), llegan: medidas.filter(x => x.maxR >= 1).length, seVan: medidas.filter(x => x.maxR >= 1 && x.R <= 0).length } : null,
        n: real.length, general: grupo(lab), suyas: grupo(suyas), sombra: grupo(sombra), estrategias: tabla(todo, est), lados: tabla(todo, x => `${est(x)}, ${lado(x)}`), activos: tabla(todo, x => x.s), franjas: tabla(todo, x => (FRANJAS.find(([a, b]) => horaDe(x.abierta) >= a && horaDe(x.abierta) < b) || [])[2]),
        cruces: [...cruces.slice(0, 6), ...cruces.slice(6).slice(-6)], mirados: cruces.length, porEntrada: tabla(suyas, x => x.plan && x.plan.entrada, 1), porConsejo: tabla(suyas, x => x.plan && Array.isArray(x.plan.desoye) ? (x.plan.desoye.length ? 'cuando abriste aunque te sugerían cuidado' : 'cuando nadie veía pegas') : null, 1), porMemoria: suyas.some(x => x.plan && x.plan.recuerda) ? tabla(suyas, x => !x.plan || x.plan.recuerda == null ? null : x.plan.recuerda ? 'abriendo aunque se parecía a un fallo tuyo' : 'sin parecerse a ningún fallo', 1) : [], porHabito: tabla(suyas, x => !x.plan || x.plan.habitos == null ? null : x.plan.habitos ? 'siguiendo tus hábitos' : 'saltándote alguno', 1), porTipo: tabla(suyas, x => x.plan && x.plan.tipo, 1), porActivo: tabla(suyas, x => x.s, 1)
    };
}
const JUICIO = { pocas: 'pocas para saberlo', gana: 'gana de verdad', pierde: 'pierde de verdad', suerte: 'puede ser suerte' };
const linea = x => `${x.k}: ${x.n} operaciones, ${signo(x.media)} R de media (margen ±${mercado.es(x.error, 2)}), acierta el ${x.acierto} %: ${JUICIO[x.juicio]}`;
function contar(e) {
    const t = (n, l) => `${n}\n${l.map(linea).join('\n') || 'sin datos'}`;
    return [`LABORATORIO, con dinero de la demo: ${linea({ k: 'todas las estrategias automáticas juntas', ...e.general })}; ${signo(e.general.eur)} €.`, e.sombra.n ? `A LA SOMBRA, sin dinero: ${linea({ k: 'juntas', ...e.sombra })}.` : '', t('POR ESTRATEGIA:', e.estrategias), t('COMPRANDO Y VENDIENDO:', e.lados), t('POR ACTIVO:', e.activos), t('POR HORA DE ITALIA A LA QUE SE ABRIÓ:', e.franjas),
        t(`LOS MEJORES Y LOS PEORES CRUCES (de ${e.mirados} mirados: alguno sale bueno o malo solo por suerte):`, e.cruces), `LO TUYO: ${linea({ k: 'todas', ...e.suyas })}; ${signo(e.suyas.eur)} €.`, e.extremos ? `HASTA DÓNDE LLEGAN LAS TUYAS ANTES DE CERRARSE (${e.extremos.n} medidas): llegan a ganar ${mercado.es(e.extremos.media, 2)} R de media; ${e.extremos.llegan} pasaron de 1R y ${e.extremos.seVan} de esas acabaron sin ganar.` : '', e.autos.n ? `TUS ESTRATEGIAS AUTOMÁTICAS: ${linea({ k: 'todas', ...e.autos })}.` : '', e.porEntrada.length ? t('TUYAS, POR ENTRADA DE TU MÉTODO:', e.porEntrada) : '', e.porConsejo.length ? t('TUYAS, SEGÚN LOS CONSEJOS:', e.porConsejo) : '', e.porMemoria.length ? t('TUYAS, SEGÚN TU MEMORIA DE FALLOS:', e.porMemoria) : '', e.porHabito.length ? t('TUYAS, SEGÚN TUS HÁBITOS (en tu método y sin acabar de perder):', e.porHabito) : '', e.porTipo.length ? t('TUYAS, POR TIPO:', e.porTipo) : '', e.porActivo.length ? t('TUYAS, POR ACTIVO:', e.porActivo) : ''].filter(Boolean).join('\n\n');
}

const METODO = {
    type: 'OBJECT', properties: {
        conclusiones: { type: 'ARRAY', items: S('STRING') }, resumen: S('STRING'),
        entradas: { type: 'ARRAY', items: { type: 'OBJECT', properties: { nombre: S('STRING'), tipo: { type: 'STRING', enum: TIPOS }, cuando: S('STRING'), mercados: S('STRING'), marco: S('STRING') }, required: ['nombre', 'tipo', 'cuando', 'mercados', 'marco'] } },
        salidas: { type: 'ARRAY', items: S('STRING') }, evitar: { type: 'ARRAY', items: S('STRING') },
        avisos: { type: 'ARRAY', items: { type: 'OBJECT', properties: { estrategia: { type: 'STRING', enum: ['P9', 'P9T', 'P6', 'P6M'] }, marco: { type: 'STRING', enum: ['5m', '15m', '1H'] }, caso: { type: 'STRING', enum: ['sigo', 'miro', 'ignoro'] }, porque: S('STRING') }, required: ['estrategia', 'marco', 'caso', 'porque'] } },
        cuidado: { type: 'OBJECT', properties: { protegerEn: S('NUMBER'), seguir: S('NUMBER'), caduca: S('INTEGER') }, required: ['protegerEn', 'seguir', 'caduca'] }, cambio: S('STRING'), meEquivoco: S('STRING')
    }, required: ['conclusiones', 'resumen', 'entradas', 'salidas', 'cuidado', 'evitar', 'avisos', 'cambio', 'meEquivoco'], propertyOrdering: ['conclusiones', 'resumen', 'entradas', 'salidas', 'cuidado', 'evitar', 'avisos', 'cambio', 'meEquivoco']
};

// Cómo se cuida cada operación entre mirada y mirada, minuto a minuto y sin IA. Son números de su método, con topes para que no haga locuras.
const CUIDADO = { protegerEn: 1.5, seguir: 0, caduca: 0 };
function cuidado(x) {
    const e = x || CUIDADO, entre = (v, a, b) => +v > 0 ? Math.min(b, Math.max(a, +v)) : 0;
    return { protegerEn: entre(e.protegerEn, .8, 3), seguir: entre(e.seguir, 1, 6), caduca: Math.round(entre(e.caduca, 2, 160)) };
}
const cuentaCuidado = k => [k.protegerEn ? `al ganar ${mercado.es(k.protegerEn, 1)} R, el stop pasa a la entrada` : 'el stop no se mueve a la entrada solo', k.seguir ? `después sigue al precio a ${mercado.es(k.seguir, 1)} veces lo que se mueve una vela de 1 hora` : 'no persigue al precio', k.caduca ? `si en ${k.caduca} horas no ha llegado a ganar medio R, se cierra` : 'no caduca'].join('; ');
/** Cuántos márgenes de error hay que ganar. Sube con cada entrada probada: si no, reescribiendo el método muchas noches alguna aprobaría por insistir. */
const liston = n => +(2.33 + .3 * Math.log(Math.max(1, n))).toFixed(2);
/** Junta lo de varios mercados y da el veredicto. ensayo: el primer 80 % de la historia; examen: el último 20 %; azar: entrar sin mirar en ese último tramo. */
function veredicto(l, intentos = 1) {
    const j = k => l.reduce((a, x) => ({ n: a.n + x[k].n, s: a.s + x[k].s, c: a.c + (x[k].c || 0) }), { n: 0, s: 0, c: 0 }), cuenta = p => { const m = p.n ? p.s / p.n : 0; return { n: p.n, media: +m.toFixed(3), error: +(p.n > 1 ? 2.3 * Math.sqrt(Math.max(0, p.c / p.n - m * m) / p.n) : 9).toFixed(3) }; };
    const e = cuenta(j('e')), x = cuenta(j('x')), todo = cuenta(['e', 'x'].map(j).reduce((a, b) => ({ n: a.n + b.n, s: a.s + b.s, c: a.c + b.c }))), azar = cuenta(j('a')).media;
    const juicio = todo.n < 80 || x.n < 20 ? 'pocas' : todo.media + todo.error < 0 ? 'pierde' : e.media > 0 && x.media - x.error * liston(intentos) / 2.3 > Math.max(0, azar) ? 'gana' : 'suerte';
    return { ensayo: e, examen: x, n: todo.n, media: todo.media, error: todo.error, azar, anos: +(Math.max(0, ...l.map(y => y.dias)) / 365).toFixed(1), juicio };
}
const HISTORIA = { gana: 'aguanta también en los años que no había visto', pierde: 'pierde de verdad', suerte: 'no se distingue de entrar al azar', pocas: 'sale pocas veces para saberlo' };
/** c: { T(), casa, apuntar(), pensar(texto, esquema), normas(), mejoras(), vara(), motor() } */
module.exports = function metodo(c) {
    const T = () => c.T(), datos = () => c.motor().paraMetodo();
    const cuantas = d => d.cerradas.filter(sola).length, sombras = d => d.sombras.length + d.cerradas.length;
    /** ¿Toca escribirlo o revisarlo? La primera vez, cada semana con la bolsa cerrada, o con 25 operaciones suyas nuevas. */
    function toca(cerrado) {
        const m = T().metodo; if (!m) return true;
        const d = datos(), van = Date.now() - Date.parse(m.a); return cuantas(d) - (m.suyas || 0) >= NUEVAS && van > 2 * 864e5 || van > SEMANA && cerrado && sombras(d) > (m.vistas || 0);
    }
    /** Contra el sobreajuste: su método no cambia con cada mala tarde. Hacen falta 20 operaciones suyas nuevas o una semana. Devuelve lo que falta, o ''. */
    function esperaCambio() {
        const m = T().metodo; if (!m) return ''; const van = Math.max(0, cuantas(datos()) - (m.suyas || 0)), dias = (Date.now() - Date.parse(m.a)) / 864e5; if (van >= MINIMAS || dias >= 7) return '';
        return `faltan ${MINIMAS - van} operaciones tuyas, o ${Math.ceil(7 - dias)} días, para poder juzgarlo sin perseguir la suerte`;
    }
    async function escribir(motivo = '') {
        if (c.motor().traerV31) await c.motor().traerV31().catch(() => { });      // si la otra no contesta, se apaña con lo suyo
        const t = T(), d = datos(), e = estudiar(d), antes = t.metodo, probadas = (c.casa.estado().estrategias || []).slice(-12);
        const r = await c.pensar(`${antes ? 'Vas a REVISAR tu método de trabajo.' : 'Vas a ESCRIBIR tu método de trabajo. Hasta ahora la cuenta demo la llevaban estrategias automáticas para probar: primero P9, P9T, P6 y P6M, y desde el 10 de diciembre las de la Anastasia v3.1, que es otro programa. Desde hoy la llevas tú.'} ${antes && antes.entradas.some(pierde) ? 'Alguna de tus entradas, pasada a reglas, pierde con años de precios. Analízalo: puedes quitarla, cambiarla o mantenerla si crees que la regla no recoge lo que tú ves; di cuál y por qué en "cambio". Cambiarle un número para que cuadre con el pasado no la mejora: es sobreajuste. ' : ''}Pocas condiciones y con una razón: si solo funciona con un número exacto, o en un mercado, desconfía. Tus entradas se van a probar con años de velas, así que descríbelas con condiciones que se puedan comprobar: tendencia del diario y de 4 horas, distancia a un soporte, giro de la vela, RSI, medias, rupturas, actividad y hora. El encargo de Pedro: hacer subir la cuenta demo, viendo tú el mercado en vivo y sin limitarte a esas cuatro estrategias.${motivo ? ` Motivo: ${motivo}.` : ''}\n\nTODO LO QUE SE HA OPERADO (cuentas hechas con los resultados de Pepperstone; R es lo arriesgado en cada una):\n${contar(e)}\n\nESTRATEGIAS QUE HAS PROBADO CON AÑOS DE VELAS:\n${probadas.map(x => `${x.regla.nombre} en ${x.activo} (${x.regla.marco}): ${x.examen.porque}${x.descartada ? `. La descartaste: ${x.descartada.porque}` : ''}`).join('\n') || 'ninguna todavía'}\n\n${c.vara()}\n\n${c.mejoras()} Puedes meter una como mucho en cada versión, para saber si es ella la que cambia algo.\n\n${c.fallos()}\n\n${c.grandes()}\n\nLO QUE TE SUGIERE PEDRO, con lo que tú le contestaste:\n${c.normas()}${antes ? `\n\nTU MÉTODO DE AHORA (versión ${antes.version}):\n${texto(antes)}` : ''}\n\nLOS MERCADOS QUE PUEDES OPERAR: ${c.motor().resumen().activos.filter(a => !a.pausado).map(a => a.clave).join(', ')}.\n\nPiensa como matemática: di qué está demostrado, qué es solo un indicio y qué no se sabe. Lo que pierde de verdad merece una explicación si lo mantienes. Lo que "puede ser suerte" no es una prueba de nada. Si los datos no dan para una conclusión, dilo y propón cómo averiguarlo en vivo.
"conclusiones": de tres a seis, cada una con su cifra. "resumen": tu método en dos o tres frases. "entradas": de dos a cuatro maneras concretas de entrar que puedas reconocer mirando el gráfico en vivo, cada una con un nombre corto, cuándo entras exactamente, en qué mercados y en qué marco. "salidas": cómo pones el stop y el objetivo, cuándo proteges y cuándo te sales. "cuidado": lo que el programa hará cada minuto por ti: "protegerEn", a cuántas R de ganancia lleva el stop a la entrada (0 = nunca; hacerlo pronto suele quitar más ganancias que pérdidas); "seguir", a cuántas veces el movimiento normal de una vela de 1 hora sigue al precio después (0 = no lo sigue); "caduca", horas que espera a una que no avanza (0 = no caduca). "evitar": lo que no haces. "avisos": para cada estrategia y marco del laboratorio, si sigues su aviso, solo lo miras o lo ignoras, según sus resultados. "cambio": ${antes ? 'qué cambias respecto a la versión anterior y por qué; si nada lo justifica, no cambies nada y dilo' : 'de dónde sale este método'}. "meEquivoco": qué resultado, con cuántas operaciones, te haría cambiarlo.${antes ? ' Conserva el nombre de las entradas que sigan igual, para poder seguir midiéndolas.' : ''}`, METODO);
        const l = (x, n, m) => (Array.isArray(x) ? x : []).map(y => corto(y, m)).filter(Boolean).slice(0, n);
        const m = {
            ajustes: antes && /examen/.test(motivo) ? (antes.ajustes || 0) + 1 : 0, version: antes ? antes.version + 1 : 1, a: new Date().toISOString(), suyas: cuantas(d), vistas: sombras(d), resumen: corto(r.resumen, 600), conclusiones: l(r.conclusiones, 6, 260), salidas: l(r.salidas, 6, 220), evitar: l(r.evitar, 6, 200), cuidado: cuidado(r.cuidado), cambio: corto(r.cambio, 400), meEquivoco: corto(r.meEquivoco, 300),
            entradas: (r.entradas || []).slice(0, 4).map(x => ({ nombre: corto(x.nombre, 40), tipo: TIPOS.includes(x.tipo) ? x.tipo : 'tendencia', cuando: corto(x.cuando, 320), mercados: corto(x.mercados, 120), marco: corto(x.marco, 40) })).filter(x => x.nombre && x.cuando),
            avisos: (r.avisos || []).slice(0, 8).map(x => ({ estrategia: x.estrategia, marco: x.marco, caso: ['sigo', 'miro', 'ignoro'].includes(x.caso) ? x.caso : 'miro', porque: corto(x.porque, 160) }))
        };
        if (!m.entradas.length || !m.resumen) throw new Error('el método ha llegado a medias');
        if (antes) t.metodosViejos = [...(t.metodosViejos || []), { version: antes.version, a: antes.a, resumen: antes.resumen, cambio: antes.cambio }].slice(-8);
        t.metodo = m; c.apuntar('metodo', `${antes ? `Reviso mi método, versión ${m.version}` : 'Escribo mi método'}. ${m.resumen} ${m.cambio}`); return m;
    }
    /** Cada entrada de su método, contra años de velas de Pepperstone. Es información para ella: lo que hace con eso lo decide ella. */
    async function examinar() {
        const t = T(), m = t.metodo; if (!m) return null; const activos = c.motor().resumen().activos.filter(a => !a.pausado).map(a => a.clave), tr = [];
        for (const e of m.entradas) { try { tr.push(await c.casa.traducir(e, m.salidas, activos)); } catch (x) { tr.push(null); } }
        const orden = [...new Set(tr.flatMap(x => x ? (x.activos.length ? x.activos : activos).slice(0, 10) : []))], suma = m.entradas.map(() => []);
        for (const k of orden) { const l = tr.map((x, i) => x && (x.activos.length ? x.activos : activos).slice(0, 10).includes(k) ? i : -1).filter(i => i >= 0); const r = await c.casa.examinarEn(k, l.map(i => tr[i].regla)).catch(() => []); l.forEach((i, j) => { if (r[j] && !r[j].error) suma[i].push(r[j]); }); }
        // Solo cuentan como intento las reglas que no se habían probado nunca
        t.reglasVistas = t.reglasVistas || []; for (const x of tr) if (x) { const h = JSON.stringify([x.regla.marco, x.regla.lado, x.regla.entrada, x.regla.salida]); if (!t.reglasVistas.includes(h)) t.reglasVistas = [...t.reglasVistas, h].slice(-150); } t.reglasProbadas = Math.max(t.reglasProbadas || 0, t.reglasVistas.length);
        m.entradas.forEach((e, i) => { e.historia = tr[i] && suma[i].length ? { ...veredicto(suma[i], t.reglasProbadas), intentos: t.reglasProbadas, mercados: suma[i].length, fiel: tr[i].fiel, falta: tr[i].falta, regla: tr[i].regla } : { juicio: 'pocas', n: 0, media: 0, error: 0, anos: 0, mercados: 0, fiel: 0, falta: 'no se ha podido probar', regla: null }; });
        m.examinado = new Date().toISOString(); m.costes = taller.COSTES; m.rondas = (m.rondas || 0) + 1;
        c.apuntar('metodo', `He puesto mi método a examen con años de precios. ${m.entradas.map(e => `«${e.nombre}»: ${e.historia.n ? `${e.historia.n} operaciones, ${signo(e.historia.media)} R de media, ${HISTORIA[e.historia.juicio]}` : 'no se ha podido probar'}`).join('. ')}.`); return m;
    }
    /** Lo que dicen los años de precios de una entrada. Es un dato para ella, no una prohibición: la regla puede no recoger lo que ve en el gráfico. */
    const pierde = e => !!(e && e.historia && e.historia.juicio === 'pierde');
    const avisoHistoria = e => pierde(e) ? `«${e.nombre}», pasada a reglas y con ${mercado.es(e.historia.anos, 1)} años de precios, pierde: ${e.historia.n} operaciones, ${signo(e.historia.media)} R de media (la regla se parece a lo tuyo un ${e.historia.fiel} de 10)` : '';
    const porExaminar = () => { const m = T().metodo; return !!m && (!m.examinado || m.costes !== taller.COSTES); }, porRehacer = () => { const m = T().metodo; return !!m && !!m.examinado && (m.ajustes || 0) < 1 && m.entradas.some(pierde); };
    function texto(m) {
        return `${m.resumen}\nCONCLUSIONES: ${m.conclusiones.join(' | ')}\nENTRADAS:\n${m.entradas.map(x => `- ${x.nombre} (${x.tipo}; ${x.mercados}; ${x.marco}): ${x.cuando}${x.historia && x.historia.ensayo ? ` [CON AÑOS DE VELAS, sin contar el último tramo: ${x.historia.ensayo.n} operaciones, ${signo(x.historia.ensayo.media)} R de media ±${mercado.es(x.historia.ensayo.error, 2)}. Veredicto con todo: ${HISTORIA[x.historia.juicio]}. La regla se parece a lo tuyo un ${x.historia.fiel} de 10${x.historia.falta ? `; le falta: ${x.historia.falta}` : ''}]` : ''}`).join('\n')}\nSALIDAS: ${m.salidas.join(' | ')}\nCUIDADO AUTOMÁTICO: ${cuentaCuidado(cuidado(m.cuidado))}\nNO HACES: ${m.evitar.join(' | ') || 'nada en especial'}\nAVISOS DEL LABORATORIO: ${m.avisos.map(x => `${x.estrategia} ${x.marco}: ${x.caso}`).join(', ') || 'sin decidir'}\nLO CAMBIARÍAS SI: ${m.meEquivoco}`;
    }
    const contarMetodo = () => { const m = T().metodo; return m ? `TU MÉTODO (versión ${m.version}, del ${m.a.slice(0, 10)}):\n${texto(m)}` : 'TU MÉTODO: todavía no lo has escrito.'; };
    /** Qué hace con un aviso de las cuatro estrategias, según su método. Si aún no lo tiene, lo mira. */
    const caso = p => { const m = T().metodo, x = m && m.avisos.find(y => y.estrategia.toLowerCase() === p.est && y.marco === p.tf); return x ? x.caso : 'miro'; };
    const entrada = n => { const m = T().metodo, x = m && m.entradas.find(y => y.nombre.toLowerCase() === String(n || '').toLowerCase().trim()); return x || null; };
    /** Cómo van sus entradas en vivo, para la pantalla y para ella. */
    const enVivo = () => estudiar(datos()).porEntrada;
    return { esperaCambio, examinar, porExaminar, porRehacer, pierde, avisoHistoria, cuidado: () => cuidado((T().metodo || {}).cuidado), toca, escribir, contar: contarMetodo, texto, caso, entrada, enVivo, datos: () => estudiar(datos()) };
};
Object.assign(module.exports, { liston, MINIMAS, veredicto, HISTORIA, cuidado, cuentaCuidado, grupo, tabla, estudiar, contarDatos: contar, TIPOS });
