/**
 * EL OFICIO DE UN RESTAURANTE — solo cuentas, sin IA. Recibe los datos tal como están y dice lo que ve, con su cifra. No toca nada.
 *
 * datos: { cuando, platos: [{ id, nombre, precio, coste?, stock, tipo }], insumos: [{ id, nombre, stock, minimo?, unidad, coste? }], recetas: [{ plato, insumo, cantidad }],
 *          cuentas: [{ id, mesa, estado: 'abierta'|'cerrada', total, a? }], lineas: [{ cuenta, plato, cantidad, nota? }] }
 */
'use strict';

const es = (n, d = 2) => (+n).toLocaleString('es-ES', { minimumFractionDigits: Number.isInteger(+n) ? 0 : d, maximumFractionDigits: d }), num = x => typeof x === 'number' && Number.isFinite(x);
const plano = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim(), COSTE_MAX = 35;
function lejos(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
const parecidos = (a, b) => { const x = plano(a).replace(/ /g, ''), y = plano(b).replace(/ /g, ''); return x.length > 5 && y.length > 5 && lejos(x, y) <= Math.max(1, Math.floor(Math.min(x.length, y.length) / 7)); };

function revisar(d = {}, ahora = Date.now()) {
    const r = [], pon = (clave, texto, cifra, grave = false) => r.push({ clave, texto, cifra, grave }), P = d.platos || [], I = d.insumos || [], L = d.lineas || [], C = d.cuentas || [], de = id => P.find(p => p.id === id), dias = d.cuando ? Math.floor((ahora - Date.parse(d.cuando)) / 864e5) : null;
    if (dias === null || dias > 3) pon('datos_viejos', dias === null ? 'No sé de cuándo son los datos.' : `Los datos son de hace ${dias} días: lo que sigue puede haber cambiado.`, dias, true);
    // Lo que se acaba, y lo que no puede ser
    for (const p of P) { if (num(p.stock) && p.stock < 0) pon(`stock_${p.id}`, `${p.nombre}: quedan ${p.stock} raciones. Menos de cero no puede ser: se vende sin apuntar la entrada.`, p.stock, true); else if (num(p.stock) && p.stock <= 2) pon(`acaba_${p.id}`, `${p.nombre}: quedan ${p.stock} raciones.`, p.stock); }
    for (const i of I) if (num(i.minimo) && num(i.stock) && i.stock <= i.minimo) pon(`falta_${i.id}`, `${i.nombre}: quedan ${es(i.stock)} ${i.unidad || ''}, y el mínimo es ${es(i.minimo)}.`, i.stock, true);
    // El mismo plato dos veces: las ventas y el stock salen partidos
    for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) if (P[a].precio === P[b].precio && parecidos(P[a].nombre, P[b].nombre)) pon(`doble_${P[a].id}_${P[b].id}`, `«${P[a].nombre}» y «${P[b].nombre}» parecen el mismo plato, los dos a ${es(P[a].precio)} €: sus raciones (${P[a].stock} y ${P[b].stock}) y sus ventas salen partidas.`, 2);
    // Lo que se cobró contra lo que se pidió
    const lineas = {}; for (const l of L) (lineas[l.cuenta] = lineas[l.cuenta] || []).push(l); const dif = {};
    for (const c of C) { const l = lineas[c.id] || []; if (!l.length || !num(c.total)) continue;
        // Con algo sin precio o sin cantidad, solo se puede decir «al menos»
        if (l.some(x => !de(x.plato) || !num(x.cantidad))) { const s = l.reduce((a, x) => a + (de(x.plato) && num(x.cantidad) ? de(x.plato).precio * x.cantidad : 0), 0), q = +(s - c.total).toFixed(2); if (q >= 1) pon(`cuenta_${c.id}`, `Mesa ${c.mesa || '?'}${c.estado === 'abierta' ? ', sin cerrar' : ''}: lo pedido suma al menos ${es(s)} € y en la cuenta pone ${es(c.total)} €. Faltan al menos ${es(q)} € por cobrar.`, -q, q >= 5); continue; }
        const debe = l.reduce((s, x) => s + de(x.plato).precio * x.cantidad, 0); dif[c.id] = { c, l, debe, dif: +(c.total - debe).toFixed(2) }; }
    // Si la diferencia es siempre la misma por unidad de un plato, no son cuentas mal hechas: ese precio no coincide con la carta
    const explica = {}; for (const p of P) { const x = Object.values(dif).map(v => ({ v, n: v.l.filter(y => y.plato === p.id).reduce((s, y) => s + y.cantidad, 0) })).filter(y => y.n && y.v.c.estado === 'cerrada'), k = x.length >= 3 ? +(x[0].v.dif / x[0].n).toFixed(2) : 0; if (k && x.filter(y => Math.abs(y.v.dif - k * y.n) < .01).length >= .8 * x.length) { explica[p.id] = k; pon(`precio_${p.id}`, `${p.nombre}: en la carta pone ${es(p.precio)} € y se está cobrando a ${es(p.precio + k)} € (${x.length} cuentas).`, +(p.precio + k).toFixed(2)); } }
    for (const v of Object.values(dif)) { const queda = +(v.dif - v.l.reduce((s, y) => s + (explica[y.plato] || 0) * y.cantidad, 0)).toFixed(2); if (Math.abs(queda) >= 1) pon(`cuenta_${v.c.id}`, `Mesa ${v.c.mesa || '?'}${v.c.estado === 'abierta' ? ', sin cerrar' : ''}: lo pedido suma ${es(v.debe)} € y en la cuenta pone ${es(v.c.total)} €. ${queda < 0 ? `Faltan ${es(-queda)} € por cobrar` : `Sobran ${es(queda)} €`}.`, queda, queda <= -5); }
    const fuera = L.filter(x => !de(x.plato) && x.nota); if (fuera.length) pon('fuera_de_carta', `${fuera.length === 1 ? 'Se pidió algo' : `Se pidieron ${fuera.length} cosas`} que no ${fuera.length === 1 ? 'está' : 'están'} en la carta (${fuera.slice(0, 3).map(x => x.nota).join(', ')}): sin precio, no se cobra.`, fuera.length);
    const sinCantidad = L.filter(x => x.plato && !num(x.cantidad)).length; if (sinCantidad) pon('sin_cantidad', `${sinCantidad} líneas de pedido sin cantidad: no se sabe si se cobraron.`, sinCantidad);
    // Lo que no se puede saber todavía, que también es una respuesta
    const cocina = P.filter(p => p.tipo !== 'bebida'), conCoste = cocina.filter(p => num(p.coste) || (d.recetas || []).some(x => x.plato === p.id)); if (cocina.length && conCoste.length < cocina.length) pon('sin_receta', `${cocina.length - conCoste.length} de ${cocina.length} platos no tienen receta ni coste: no puedo decir cuáles dejan dinero.`, cocina.length - conCoste.length, conCoste.length === 0);
    for (const p of cocina) if (num(p.coste) && p.precio > 0 && 100 * p.coste / p.precio > COSTE_MAX) pon(`margen_${p.id}`, `${p.nombre}: los ingredientes son el ${Math.round(100 * p.coste / p.precio)} % del precio. Por encima del ${COSTE_MAX} % suele quedar poco.`, Math.round(100 * p.coste / p.precio));
    const malas = C.filter(c => !c.a || !(Date.parse(c.a) > Date.parse('2020-01-01'))).length; if (C.length && malas > C.length / 2) pon('sin_fecha', `${malas} de ${C.length} cuentas no tienen una fecha válida: no puedo decir qué días ni a qué horas se vende más.`, malas, true);
    // Lo que más se pide, si hay bastantes
    const v = {}; let total = 0; for (const l of L) if (de(l.plato) && num(l.cantidad) && de(l.plato).tipo !== 'bebida') { v[l.plato] = (v[l.plato] || 0) + l.cantidad; total += l.cantidad; } const mas = Object.entries(v).sort((a, b) => b[1] - a[1]).slice(0, 3); if (total >= 30) pon('mas_pedidos', `De ${total} raciones, lo más pedido: ${mas.map(([k, n]) => `${de(k).nombre} (${n})`).join(', ')}.${total < 200 ? ' Son pocas: es una pista, no una conclusión.' : ''}`, total);
    return r.sort((a, b) => b.grave - a.grave);
}
module.exports = { revisar, _test: { parecidos } };
