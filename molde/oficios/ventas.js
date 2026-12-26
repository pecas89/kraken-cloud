/**
 * EL OFICIO DE VENDER — solo cuentas, sin IA. Recibe las empresas del radar tal como están y dice qué toca hoy y por qué. No toca nada ni escribe a nadie.
 *
 * datos: { cuando, empresas: [{ id, nombre, pais, linea, sector, score, aprox, ficha, listo, temp: 'A'|'B'|'C'|'CANAL'|'FAMILIA', tienda, etapa: 1-7, perdido,
 *          fecha, ultimo, proximo, senal, senalFecha: 'AAAA-MM', decide, email, tel, web, investigado }] }
 *   score: el evaluado (o null). aprox: el evaluado o, si no hay, el estimado. ficha: cuántas partes tiene escritas, de 6. listo: el radar dice que ya se le puede escribir.
 */
'use strict';

const DIA = 864e5, PARADA = 14, MUESTRA = 10, POR_CLASE = 4;
const plano = t => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const hoyEs = t => new Date(t).toLocaleDateString('sv', { timeZone: 'Europe/Rome' }), esDia = f => /^\d{4}-\d\d-\d\d$/.test(f || ''), dias = (f, ahora) => Math.floor((Date.parse(hoyEs(ahora)) - Date.parse(f)) / DIA);
const meses = (f, ahora) => { const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(f || ''); if (!m) return null; const [a, b] = hoyEs(ahora).split('-'); return (a - m[1]) * 12 + (b - m[2]); };
const decir = f => new Date(f + 'T12:00:00Z').toLocaleDateString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const viva = e => e.etapa >= 2 && e.etapa <= 6, cerrada = e => e.etapa >= 7, normal = e => e.temp !== 'CANAL', cosas = (n, una, varias) => `${n} ${n === 1 ? una : varias}`;
const nota = e => e.aprox == null ? -1 : e.aprox, porNota = (a, b) => nota(b) - nota(a) || b.ficha - a.ficha || String(a.nombre).localeCompare(String(b.nombre));
/** A quién estudiar primero: las de más score que no tienen la ficha hecha. Tiendas, canales y perdidas, no. Las que ya se miraron hace poco, al final. */
const porEstudiar = (E, ahora = Date.now()) => E.filter(e => normal(e) && !e.tienda && e.etapa === 1 && (e.ficha < 5 || e.score == null)).sort((a, b) => { const r = e => esDia(e.investigado) && dias(e.investigado, ahora) < 30 && e.ficha >= 2 ? 1 : 0; return r(a) - r(b) || porNota(a, b) || (b.web ? 1 : 0) - (a.web ? 1 : 0); });

function revisar(d = {}, ahora = Date.now()) {
    // De cada empresa, una sola cosa: la primera de esta lista, que va de lo más urgente a lo menos
    const r = [], dicha = new Set(), pon = (clave, texto, cifra, grave = false, id = null) => { if (id) { if (dicha.has(id)) return; dicha.add(id); } r.push({ clave, texto, cifra, grave, id }); }, E = d.empresas || [], N = E.filter(normal), hoy = hoyEs(ahora);
    // Lo que ya tenía fecha va antes que nada
    const conFecha = E.filter(e => esDia(e.fecha) && !cerrada(e)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const e of conFecha.filter(x => x.fecha < hoy).slice(0, 6)) { const n = dias(e.fecha, ahora); pon(`vencido_${e.id}`, `${e.nombre} (${e.pais}): «${e.proximo || 'seguimiento'}» era para el ${decir(e.fecha)}. Lleva ${cosas(n, 'día', 'días')} de retraso.`, n, true, e.id); }
    for (const e of conFecha.filter(x => x.fecha === hoy).slice(0, 6)) pon(`hoy_${e.id}`, `Hoy toca ${e.nombre} (${e.pais}): ${e.proximo || 'seguimiento'}.`, e.aprox, true, e.id);
    // Conversaciones que se enfrían
    const parada = e => esDia(e.ultimo) ? dias(e.ultimo, ahora) : null, frias = N.filter(e => viva(e) && !(esDia(e.fecha) && e.fecha >= hoy) && (parada(e) === null || parada(e) >= PARADA)).sort((a, b) => b.etapa - a.etapa || (parada(b) || 0) - (parada(a) || 0));
    for (const e of frias.slice(0, POR_CLASE)) pon(`parada_${e.id}`, `${e.nombre} (${e.pais}) está en conversación y ${parada(e) === null ? 'no consta cuándo se habló por última vez' : `lleva ${parada(e)} días sin contacto`}, sin próximo paso con fecha.`, parada(e), true, e.id);
    // Estudiadas y sin escribirles: es dinero parado
    const listas = N.filter(e => e.listo && e.etapa === 1).sort(porNota); for (const e of listas.filter(x => !dicha.has(x.id)).slice(0, POR_CLASE)) pon(`escribir_${e.id}`, `${e.nombre} (${e.pais}): estudiada, score ${e.score}, y todavía no se le ha escrito.${e.email || e.tel ? '' : ' Falta por dónde: no hay correo ni teléfono.'}`, e.score, true, e.id);
    if (listas.length > POR_CLASE) pon('listas', `${listas.length} empresas estudiadas y listas esperan un primer mensaje.`, listas.length, true);
    // Una señal de compra pierde valor con los meses
    for (const e of N.filter(x => x.etapa === 1 && nota(x) >= 45).map(x => ({ x, m: meses(x.senalFecha, ahora) })).filter(y => y.m === 11 || y.m === 12).sort((a, b) => porNota(a.x, b.x)).slice(0, 3)) pon(`caduca_${e.x.id}`, `${e.x.nombre} (${e.x.pais}): su señal de compra es de hace ${e.m} meses. Pasados los 12 vale bastante menos.`, e.m, false, e.x.id);
    // A quién estudiar ahora
    const est = porEstudiar(E, ahora), calientes = est.filter(e => nota(e) >= 70); for (const e of est.filter(x => nota(x) >= 45 && !dicha.has(x.id)).slice(0, POR_CLASE)) pon(`estudiar_${e.id}`, `${e.nombre} (${e.pais}): score ${e.score == null ? `${e.aprox}, solo estimado` : e.score}, y su ficha tiene ${e.ficha} de 6 partes.`, e.aprox, false, e.id);
    if (calientes.length > POR_CLASE) pon('calientes', `${calientes.length} empresas calientes están sin estudiar del todo.`, calientes.length);
    const sinDecide = N.filter(e => e.etapa === 1 && nota(e) >= 70 && !String(e.decide || '').trim()); if (sinDecide.length) pon('sin_decisor', `De ${cosas(sinDecide.length, 'empresa caliente', 'empresas calientes')} no se sabe quién decide la compra.`, sinDecide.length);
    // El embudo entero, sin adornos
    const tocadas = N.filter(e => e.etapa >= 2).length; if (N.length >= 20 && !tocadas) pon('nadie', `Hay ${N.length} empresas en el radar y no consta ni un contacto. Sin escribir a nadie no hay ventas.`, N.length, true);
    const v = contestan(E); if (v.total.escritas >= MUESTRA) { pon('contestan', `De ${v.total.escritas} contactadas han contestado ${v.total.contestan} (${Math.round(100 * v.total.contestan / v.total.escritas)} %).${v.total.escritas < 30 ? ' Son pocas: es una pista, no una conclusión.' : ''}`, v.total.contestan); }
    // Datos que estorban
    const mal = N.filter(e => e.senalFecha && meses(e.senalFecha, ahora) === null).length; if (mal) pon('fechas_mal', `${cosas(mal, 'señal tiene', 'señales tienen')} una fecha que no se entiende: cuentan como si fueran nuevas.`, mal);
    const vistas = new Map(); let dobles = 0; for (const e of N) { const k = plano(e.nombre) + '|' + e.pais; if (plano(e.nombre).length > 4) { if (vistas.has(k)) dobles++; else vistas.set(k, e); } } if (dobles) pon('dobles', `${cosas(dobles, 'empresa parece', 'empresas parecen')} estar dos veces en el radar.`, dobles);
    return r.sort((a, b) => b.grave - a.grave);
}
/** Quién contesta, por país y por línea. Un grupo con menos de diez escritas no se enseña: sería leer la suerte. Contestar es haber pasado de «Contactado»; de las perdidas no consta si contestaron, y no se cuentan a favor. */
function contestan(E) {
    const T = E.filter(e => normal(e) && (e.etapa >= 2)), cuenta = l => ({ escritas: l.length, contestan: l.filter(e => e.etapa >= 3 && !e.perdido).length }), por = k => Object.entries(T.reduce((m, e) => { (m[e[k]] = m[e[k]] || []).push(e); return m; }, {})).filter(([, l]) => l.length >= MUESTRA).map(([n, l]) => ({ nombre: n, ...cuenta(l) })).sort((a, b) => b.contestan / b.escritas - a.contestan / a.escritas);
    return { total: cuenta(T), pais: por('pais'), linea: por('linea') };
}
/** Filtra como lo haría él en la lista. Nada de tiendas salvo que se pidan. */
function buscar(E, f = {}) {
    const q = plano(f.texto).split(' ').filter(Boolean), es = (a, b) => !b || plano(a) === plano(b), l = E.filter(e => (f.tiendas || !e.tienda) && es(e.pais, f.pais) && es(e.linea, f.linea) && es(e.sector, f.sector) && (!f.temperatura || e.temp === { caliente: 'A', tibio: 'B', frio: 'C', canal: 'CANAL' }[plano(f.temperatura)])
        && (!f.estado || { __proto__: null, listas: e.listo && e.etapa === 1, sin_estudiar: normal(e) && e.etapa === 1 && e.ficha < 5, en_conversacion: viva(e), ganadas: e.etapa === 7 && !e.perdido, perdidas: !!e.perdido }[f.estado]) && (!q.length || (t => q.every(x => t.includes(x)))(plano([e.nombre, e.ciudad, e.segmento, e.sector, e.senal, e.personas].join(' ')))));
    return { hay: l.length, empresas: l.sort(porNota).slice(0, Math.min(15, Math.max(1, Math.round(+f.cuantas) || 8))) };
}
function resumen(E) {
    const N = E.filter(normal), n = f => N.filter(f).length, por = k => Object.entries(N.reduce((m, e) => { m[e[k]] = (m[e[k]] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, b]) => `${a} ${b}`).join(', ');
    return `${N.length} empresas (${n(e => e.tienda)} parecen tiendas). Calientes ${n(e => e.temp === 'A')}, tibias ${n(e => e.temp === 'B')}. Con la ficha hecha ${n(e => e.ficha >= 5)}; listas para escribirles ${n(e => e.listo && e.etapa === 1)}; en conversación ${n(viva)}; ganadas ${n(e => e.etapa === 7 && !e.perdido)}.\nPor país: ${por('pais')}.\nPor línea: ${por('linea')}.`;
}
/** Su meta: el mundo hispano y portugués, país a país. Un país cuenta cuando se ha escrito a alguien, no por tener empresas apuntadas. */
function meta(E, paises = []) {
    const N = E.filter(normal), van = p => N.filter(e => e.pais === p && e.etapa >= 2), abiertos = paises.filter(p => van(p).length), ganados = paises.filter(p => van(p).some(e => e.etapa === 7 && !e.perdido)), mejor = paises.filter(p => !van(p).length).map(p => ({ p, n: N.filter(e => e.pais === p && e.listo).length })).sort((a, b) => b.n - a.n)[0];
    return { abiertos, ganados, texto: `Vender en todo el mundo hispano y portugués. Países con alguna empresa contactada: ${abiertos.length} de ${paises.length}. Con una venta: ${ganados.length}.${mejor && mejor.n ? ` El más cerca de abrirse es ${mejor.p}, con ${cosas(mejor.n, 'empresa lista', 'empresas listas')} para escribirle.` : ''}` };
}
module.exports = { revisar, porEstudiar, contestan, buscar, resumen, meta, _test: { meses, dias } };
