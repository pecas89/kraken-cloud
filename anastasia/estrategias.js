/**
 * EL TALLER DE ESTRATEGIAS DE ANASTASIA — una estrategia es un puñado de reglas escritas en datos, no en código: así puede inventarlas ella
 * sin tocar el programa. Aquí se simulan vela a vela con costes, se comparan con entrar al azar y se examinan con meses que no se usaron para hacerlas.
 * No abre operaciones: lo que aprueba pasa a «papel», que es seguir midiéndola con velas nuevas.
 *
 * Una regla siempre se escribe para COMPRAR. Para vender se aplica la misma al gráfico dado la vuelta, como hace el motor.
 */
'use strict';

const path = require('path');
const calc = require('./calculo');

const COSAS = ['cierre', 'apertura', 'maximo', 'minimo', 'ema', 'sma', 'rsi', 'banda_alta', 'banda_media', 'banda_baja', 'max_previo', 'min_previo', 'macd', 'macd_senal', 'volumen_rel', 'cuerpo_atr', 'numero'];
const CON_N = { ema: [2, 300, 50], sma: [2, 300, 50], rsi: [2, 50, 14], banda_alta: [5, 100, 20], banda_media: [5, 100, 20], banda_baja: [5, 100, 20], max_previo: [2, 200, 20], min_previo: [2, 200, 20], volumen_rel: [5, 100, 20] };
const SIGNOS = ['cruza_arriba', 'cruza_abajo', 'mayor', 'menor'];
const MARCOS = ['5m', '15m', '1H', '4H', '1D'];
const LADOS = ['compra', 'venta', 'ambos'];
// Cuánta historia se pide de cada marco
const HISTORIA = { '5m': 12000, '15m': 14000, '1H': 12000, '4H': 6000, '1D': 2500 };
// Lo que cuesta entrar o salir, en tanto por uno, contando diferencia de precio y deslizamiento; y dejarla abierta cada noche. Tirando a caro a propósito.
function costes(sym = {}) {
    if (sym.turno === 'CRYPTO') return { lado: .0015, noche: .0005 };
    if (sym.turno === 'METAL') return { lado: .00012, noche: .0002 };
    if (+sym.apalancamiento >= 10) return { lado: .00012, noche: .0002 };
    return { lado: sym.turno === 'US' ? .0006 : .001, noche: .0002 };
}
const entre = (x, a, b, si) => Number.isFinite(+x) ? Math.min(b, Math.max(a, +x)) : si;

/** Deja una regla en condiciones o explica qué le falta. Lo que llega de la IA no se ejecuta: solo se leen estos campos. */
function repasar(r = {}) {
    const cosa = x => {
        const i = String((x || {}).i || ''); if (!COSAS.includes(i)) throw new Error('No conozco «' + i.slice(0, 30) + '».');
        if (i === 'numero') { if (!Number.isFinite(+x.x)) throw new Error('Falta un número.'); return { i, x: +x.x }; }
        return CON_N[i] ? { i, n: Math.round(entre(x.n, ...CON_N[i])) } : { i };
    };
    const entrada = (Array.isArray(r.entrada) ? r.entrada : []).slice(0, 5).map(k => { if (!SIGNOS.includes(k.op)) throw new Error('No conozco esa comparación.'); return { a: cosa(k.a), op: k.op, b: cosa(k.b) }; });
    if (!entrada.length) throw new Error('Le falta la señal de entrada.');
    if (!MARCOS.includes(r.marco)) throw new Error('Ese marco de tiempo no lo tengo.');
    const s = r.salida || {};
    return {
        nombre: String(r.nombre || 'Sin nombre').trim().slice(0, 60), idea: String(r.idea || '').trim().slice(0, 300), marco: r.marco, lado: LADOS.includes(r.lado) ? r.lado : 'compra', entrada,
        salida: { stop: entre(s.stop, .5, 6, 1.5), objetivo: entre(s.objetivo, .5, 12, 3), velas: Math.round(entre(s.velas, 2, 300, 60)), cierraSesion: !!s.cierraSesion && !['4H', '1D'].includes(r.marco) }
    };
}
const NOMBRES = { cierre: 'el cierre', apertura: 'la apertura', maximo: 'el máximo de la vela', minimo: 'el mínimo de la vela', ema: 'la media exponencial', sma: 'la media simple', rsi: 'el RSI', banda_alta: 'la banda alta', banda_media: 'la banda media', banda_baja: 'la banda baja', max_previo: 'el máximo de las velas anteriores', min_previo: 'el mínimo de las velas anteriores', macd: 'el MACD', macd_senal: 'la señal del MACD', volumen_rel: 'la actividad respecto a la normal', cuerpo_atr: 'el tamaño de la vela' };
function enPalabras(r) {
    const c = x => x.i === 'numero' ? String(x.x).replace('.', ',') : NOMBRES[x.i] + (x.n ? ` (${x.n})` : ''), op = { cruza_arriba: 'cruza por encima de', cruza_abajo: 'cruza por debajo de', mayor: 'está por encima de', menor: 'está por debajo de' }, n = x => String(x).replace('.', ',');
    return `En ${r.marco}, ${r.lado === 'ambos' ? 'compra (y vende cuando pasa lo contrario)' : r.lado === 'venta' ? 'vende cuando pasa lo contrario de esto' : 'compra'} si ${r.entrada.map(k => `${c(k.a)} ${op[k.op]} ${c(k.b)}`).join(' y ')}. Sale perdiendo a ${n(r.salida.stop)} ATR, ganando a ${n(r.salida.objetivo)} ATR, o a las ${r.salida.velas} velas${r.salida.cierraSesion ? ', y nunca se queda de noche' : ''}.`;
}

// --- Simular ---------------------------------------------------------------------------------------------------------------
const alReves = b => { let m = 0; for (const x of b) if (x.h > m) m = x.h; const K = m * 2; return b.map(x => ({ t: x.t, o: K - x.o, h: K - x.l, l: K - x.h, c: K - x.c, v: x.v })); };
function preparar(b) {
    const c = b.map(x => x.c), v = b.map(x => x.v), memo = new Map();
    const p = { b, atr: calc.atr(b, 14) };
    p.serie = ({ i, n, x }) => {
        const k = i + '|' + (i === 'numero' ? x : n); if (memo.has(k)) return memo.get(k);
        let r; const banda = s => { const m = calc.sma(c, n), d = calc.desviacion(c, n); return m.map((y, j) => y + s * 2 * d[j]); };
        if (i === 'cierre') r = c; else if (i === 'apertura') r = b.map(y => y.o); else if (i === 'maximo') r = b.map(y => y.h); else if (i === 'minimo') r = b.map(y => y.l);
        else if (i === 'ema') r = calc.ema(c, n); else if (i === 'sma' || i === 'banda_media') r = calc.sma(c, n); else if (i === 'rsi') r = calc.rsi(c, n);
        else if (i === 'banda_alta') r = banda(1); else if (i === 'banda_baja') r = banda(-1);
        else if (i === 'max_previo') r = calc.extremoPrevio(b.map(y => y.h), n, true); else if (i === 'min_previo') r = calc.extremoPrevio(b.map(y => y.l), n, false);
        else if (i === 'macd') r = calc.macd(c).linea; else if (i === 'macd_senal') r = calc.macd(c).senal;
        else if (i === 'volumen_rel') { const m = calc.sma(v, n); r = v.map((y, j) => y / m[j]); } else if (i === 'cuerpo_atr') r = b.map((y, j) => (y.c - y.o) / p.atr[j]);
        else r = b.map(() => x);
        memo.set(k, r); return r;
    };
    return p;
}
function senales(p, entrada) {
    const n = p.b.length, si = new Uint8Array(n).fill(1); si[0] = 0;
    for (const { a, op, b } of entrada) {
        const x = p.serie(a), y = p.serie(b);
        for (let i = 1; i < n; i++) if (si[i] && !(op === 'mayor' ? x[i] > y[i] : op === 'menor' ? x[i] < y[i] : op === 'cruza_arriba' ? x[i] > y[i] && x[i - 1] <= y[i - 1] : x[i] < y[i] && x[i - 1] >= y[i - 1])) si[i] = 0;
    }
    return si;
}
/** Qué habría pasado entrando en la apertura de la vela siguiente a i. Si en una vela toca el stop y el objetivo, cuenta el stop. */
function operar(p, real, i, s, k, dia) {
    const b = p.b, a = p.atr[i], e = i + 1; if (!(a > 0) || e >= b.length) return null;
    const entra = b[e].o, stop = entra - s.stop * a, meta = entra + s.objetivo * a, riesgo = s.stop * a; let sale = null, j = e, por = 'tiempo';
    for (; j < b.length; j++) {
        const x = b[j];
        if (j > e && x.o <= stop) { sale = x.o; por = 'stop con hueco'; break; }
        if (x.l <= stop) { sale = stop; por = 'stop'; break; }
        if (j > e && x.o >= meta) { sale = x.o; por = 'objetivo'; break; }
        if (x.h >= meta) { sale = meta; por = 'objetivo'; break; }
        if (s.cierraSesion && (j + 1 >= b.length || dia[j + 1] !== dia[j])) { if (j + 1 >= b.length) return null; sale = x.c; por = 'fin de sesión'; break; }
        if (j - e + 1 >= s.velas) { sale = x.c; break; }
    }
    if (sale == null) return null;      // sigue abierta: no cuenta
    const noches = Math.max(0, Math.round((b[j].t - b[e].t) / 864e5)), gasto = real[e].o * (2 * k.lado + noches * k.noche);
    return { i, j, t: b[e].t, fin: b[j].t, R: (sale - entra - gasto) / riesgo, por };
}
function simular(velas, regla, k, desde = 0, hasta = Infinity, comun = {}) {
    const lados = regla.lado === 'ambos' ? ['compra', 'venta'] : [regla.lado], dia = comun.dia || (comun.dia = velas.map(x => Math.floor(x.t / 864e5))), r = [];
    const caras = lados.map(l => { const p = comun[l] || (comun[l] = preparar(l === 'compra' ? velas : alReves(velas))); return { l, p, si: senales(p, regla.entrada) }; });
    for (let i = 210; i < velas.length - 1; i++) {
        if (velas[i].t < desde) continue; if (velas[i].t >= hasta) break;
        for (const { l, p, si } of caras) {
            if (!si[i]) continue;
            const o = operar(p, velas, i, regla.salida, k, dia);
            if (!o) return r;
            r.push({ ...o, lado: l }); i = o.j - 1; break;      // una sola abierta a la vez
        }
    }
    return r;
}
/** ¿Da señal en la última vela cerrada? Devuelve el lado, o null. */
function senalAhora(velas, regla) {
    for (const l of regla.lado === 'ambos' ? ['compra', 'venta'] : [regla.lado]) if (senales(preparar(l === 'compra' ? velas : alReves(velas)), regla.entrada)[velas.length - 1]) return l;
    return null;
}
function cuentas(ops) {
    let gana = 0, pierde = 0, n = 0, ac = 0, alto = 0, cae = 0;
    for (const { R } of ops) { n++; ac += R; if (R > 0) gana += R; else pierde -= R; alto = Math.max(alto, ac); cae = Math.max(cae, alto - ac); }
    const r2 = x => +x.toFixed(3); return { n, media: n ? r2(ac / n) : 0, total: r2(ac), acierto: n ? Math.round(100 * ops.filter(o => o.R > 0).length / n) : 0, factor: pierde ? r2(gana / pierde) : n ? 99 : 0, caida: r2(cae) };
}
/** Entrar a lo loco con la misma salida y el mismo número de veces. Qué tanto por ciento de esos monos lo hace peor que la estrategia. */
function contraElAzar(velas, regla, k, ops, desde, hasta, comun, veces = 1000) {
    if (ops.length < 5) return null;
    const bolsa = {}, dia = comun.dia; let semilla = 7; const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647;
    for (const l of new Set(ops.map(o => o.lado))) { const p = comun[l], v = []; for (let i = 210; i < velas.length - 1; i++) { if (velas[i].t < desde || velas[i].t >= hasta) continue; if (v.length > 6000) break; const o = operar(p, velas, i, regla.salida, k, dia); if (o) v.push(o.R); } bolsa[l] = v; }
    const media = ops.reduce((a, o) => a + o.R, 0) / ops.length; let peor = 0;
    for (let q = 0; q < veces; q++) { let s = 0; for (const o of ops) { const v = bolsa[o.lado]; s += v[Math.floor(azar() * v.length)] || 0; } if (s / ops.length < media) peor++; }
    return +(100 * peor / veces).toFixed(1);
}
/** Los tres tramos de la historia: con el primero se hace, con el segundo se elige y el tercero es el examen, que no se mira hasta el final. */
function tramos(velas) { const t = q => velas[Math.min(velas.length - 1, Math.floor(velas.length * q))].t; return { hacer: [velas[0].t, t(.6)], elegir: [t(.6), t(.8)], examen: [t(.8), Infinity] }; }
function examinar(velas, regla, k, intentos = 1, comun = {}) {
    const T = tramos(velas), q = {}; for (const n in T) q[n] = simular(velas, regla, k, ...T[n], comun);
    const e = { hacer: cuentas(q.hacer), elegir: cuentas(q.elegir), examen: cuentas(q.examen) }, azar = contraElAzar(velas, regla, k, q.examen, T.examen[0], Infinity, comun);      // solo con el examen: lo demás ya se miró para elegir
    let suma = 0; const curva = [...q.hacer, ...q.elegir, ...q.examen].map(o => [o.fin, +(suma += o.R).toFixed(2)]);
    return { ...e, azar, curva: curva.filter((_, i) => i % Math.ceil(curva.length / 160) === 0 || i === curva.length - 1), desde: velas[0].t, examenDesde: T.examen[0], ...dictamen(e, azar, intentos) };
}
/** Cuantas más cosas se prueban, más fácil es que una salga bien por suerte: por eso el listón sube con los intentos. */
function dictamen({ hacer, elegir, examen }, azar, intentos = 1) {
    const total = hacer.n + elegir.n + examen.n, fuera = elegir.n + examen.n, liston = +(100 - 10 / Math.min(10, Math.max(1, intentos))).toFixed(1);
    if (total < 50 || fuera < 20 || examen.n < 8) return { nota: 'pocas', porque: `solo ${total} operaciones en toda la historia, ${examen.n} en el examen: no se puede saber`, liston };
    if (hacer.media <= 0) return { nota: 'no', porque: 'ya pierde en la parte con la que se hizo', liston };
    if (examen.media <= 0) return { nota: 'no', porque: 'iba bien al hacerla, pero pierde en los meses que no había visto', liston };
    if (azar == null || azar < liston) return { nota: 'no', porque: `gana, pero no lo bastante más que entrar al azar: supera al ${azar == null ? '?' : String(azar).replace('.', ',')} % y pedimos el ${String(liston).replace('.', ',')} %`, liston };
    if (examen.factor < 1.1) return { nota: 'no', porque: 'en el examen gana tan justo que cualquier gasto de más se lo come', liston };
    return { nota: 'papel', porque: 'pasa el examen y gana al azar: merece probarse en papel, con velas nuevas', liston };
}

// --- Buscar entre las clásicas --------------------------------------------------------------------------------------------------------
const e = (i, n) => i === 'numero' ? { i, x: n } : n ? { i, n } : { i }, si = (a, op, b) => ({ a, op, b });
const CLASICAS = [
    ['Retroceso en tendencia', 'Compra cuando afloja un poco dentro de una subida larga', [si(e('cierre'), 'mayor', e('ema', 200)), si(e('rsi', 2), 'menor', e('numero', 10))]],
    ['Retroceso suave', 'Dentro de una subida, compra cuando el RSI vuelve a girar', [si(e('cierre'), 'mayor', e('ema', 200)), si(e('rsi', 14), 'cruza_arriba', e('numero', 40))]],
    ['Ruptura de 20', 'Compra cuando rompe el máximo de las últimas 20 velas', [si(e('cierre'), 'cruza_arriba', e('max_previo', 20)), si(e('cierre'), 'mayor', e('ema', 200))]],
    ['Ruptura de 55', 'Las rupturas largas de los tortugas', [si(e('cierre'), 'cruza_arriba', e('max_previo', 55))]],
    ['Ruptura con fuerza', 'Rompe y además hay mucha actividad', [si(e('cierre'), 'cruza_arriba', e('max_previo', 20)), si(e('volumen_rel', 20), 'mayor', e('numero', 1.5))]],
    ['Rebote en la banda', 'Compra el exceso hacia abajo si la tendencia es buena', [si(e('cierre'), 'cruza_arriba', e('banda_baja', 20)), si(e('cierre'), 'mayor', e('ema', 200))]],
    ['Cruce 9 y 21', 'La media rápida adelanta a la lenta', [si(e('ema', 9), 'cruza_arriba', e('ema', 21)), si(e('cierre'), 'mayor', e('ema', 200))]],
    ['Cruce 20 y 50', 'Cruce de medias tranquilo', [si(e('ema', 20), 'cruza_arriba', e('ema', 50))]],
    ['MACD a favor', 'El impulso gira hacia arriba dentro de una subida', [si(e('macd'), 'cruza_arriba', e('macd_senal')), si(e('cierre'), 'mayor', e('ema', 200))]],
    ['Susto y rebote', 'Compra el pánico corto y sale enseguida', [si(e('rsi', 2), 'menor', e('numero', 5))]],
    ['Caída fuera de banda', 'Una vela que cierra por debajo de la banda y vuelve', [si(e('cierre'), 'menor', e('banda_baja', 20)), si(e('rsi', 2), 'menor', e('numero', 10))]],
    ['Vela de empuje', 'Una vela grande que cierra arriba y sigue', [si(e('cuerpo_atr'), 'mayor', e('numero', 1.2)), si(e('cierre'), 'mayor', e('ema', 50))]]
];
const SALIDAS = [[1.5, 3, 60], [2, 2, 40], [1, 2, 30], [2.5, 5, 100], [2, 1.5, 6]];
/** Lo segura que es una ganancia: la media, comparada con lo que saltan los resultados y con cuántos hay. */
function firmeza(ops) { const n = ops.length; if (n < 10) return -9; const m = ops.reduce((a, o) => a + o.R, 0) / n, d = Math.sqrt(ops.reduce((a, o) => a + (o.R - m) ** 2, 0) / (n - 1)) || 1; return m / d * Math.sqrt(n); }
/**
 * Prueba las clásicas en todos los marcos, con los dos primeros tramos. No se queda con el número más alto, que suele ser suerte, sino con la señal
 * que funciona con casi cualquier salida. Solo esa pasa por el examen, una vez.
 */
function buscar(porMarco, k, sesion, intentosPrevios = 0) {
    const familias = []; let probadas = 0;
    for (const [marco, velas] of Object.entries(porMarco)) {
        if (velas.length < 1200) continue;
        const T = tramos(velas), comun = {};
        for (const [nombre, idea, entrada] of CLASICAS) for (const lado of LADOS) {
            const f = [];
            for (const [stop, objetivo, n] of SALIDAS) {
                const regla = repasar({ nombre, idea, marco, lado, entrada, salida: { stop, objetivo, velas: n, cierraSesion: sesion && ['5m', '15m'].includes(marco) } }), a = simular(velas, regla, k, ...T.hacer, comun), b = simular(velas, regla, k, ...T.elegir, comun);
                probadas++; f.push({ regla, a: cuentas(a), b: cuentas(b), fa: firmeza(a), fb: firmeza(b), f: firmeza([...a, ...b]) });
            }
            const buenas = f.filter(x => x.a.n >= 30 && x.a.media > 0 && x.b.media > 0);
            if (buenas.length >= 3) familias.push({ puntos: f.reduce((s, x) => s + Math.min(x.f, 1.5 * Math.max(0, x.fa), 2.5 * Math.max(0, x.fb)), 0) / f.length, mejor: buenas.sort((x, y) => y.f - x.f)[0] });
        }
    }
    familias.sort((x, y) => y.puntos - x.puntos);
    if (!familias.length) return { probadas, pasan: 0, mejor: null };
    const { regla } = familias[0].mejor;
    return { probadas, pasan: familias.length, mejor: { regla, examen: examinar(porMarco[regla.marco], regla, k, intentosPrevios + 1) }, otras: familias.slice(1, 4).map(({ mejor: x }) => ({ nombre: x.regla.nombre, marco: x.regla.marco, lado: x.regla.lado, hacer: x.a.media, elegir: x.b.media })) };
}

// --- Fuera del hilo del motor: aquí nunca se le roba tiempo a las operaciones --------------------------------------------------------------
let cola = Promise.resolve();
function aparte(trabajo, plazoMs = 90000) {
    const p = cola.then(() => new Promise((ok, mal) => {
        const { Worker } = require('worker_threads'), w = new Worker(path.join(__dirname, 'estrategias_obrero.js'), { workerData: trabajo, resourceLimits: { maxOldGenerationSizeMb: 160 } }), t = setTimeout(() => { w.terminate(); mal(new Error('La prueba tardaba demasiado.')); }, plazoMs);
        w.once('message', m => { clearTimeout(t); w.terminate(); m.error ? mal(new Error(m.error)) : ok(m.dato); }); w.once('error', x => { clearTimeout(t); mal(x); });
    }));
    cola = p.catch(() => { });
    return p;
}

module.exports = { COSAS, SIGNOS, MARCOS, LADOS, HISTORIA, costes, repasar, enPalabras, simular, senalAhora, cuentas, examinar, buscar, aparte, _test: { dictamen, firmeza, contraElAzar, tramos, alReves, CLASICAS } };
