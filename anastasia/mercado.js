/**
 * LOS OJOS DE ANASTASIA EN EL MERCADO — mira las velas de Pepperstone en cinco marcos de tiempo, encuentra los niveles, conoce lo que cobra cada bróker
 * y vigila los gráficos que le interesan mientras nadie mira. Solo lectura: aquí no se abre, cierra ni cambia ninguna operación.
 */
'use strict';

const broker = require('./pepperstone');
const catalogo = require('./catalogo');
const calc = require('./calculo');

const MARCOS = { '5m': { ms: 3e5, dura: 60e3 }, '15m': { ms: 9e5, dura: 90e3 }, '1H': { ms: 36e5, dura: 180e3 }, '4H': { ms: 144e5, dura: 300e3 }, '1D': { ms: 864e5, dura: 600e3 } };
const VELAS = 400;
const num = (x, d = 2) => x == null || !Number.isFinite(x) ? null : +x.toFixed(d);
const es = (x, d = 2) => x == null || !Number.isFinite(x) ? '?' : x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true });
const plazo = (p, ms, si = null) => Promise.race([Promise.resolve(p).catch(() => si), new Promise(ok => { const t = setTimeout(ok, ms, si); if (t.unref) t.unref(); })]);

// --- Qué empresa es ----------------------------------------------------------------------------------------------------
const APODOS = { NVIDIA: 'NVDA', TESLA: 'TSLA', GOOGLE: 'GOOGL', ALPHABET: 'GOOGL', GOOG: 'GOOGL', AMAZON: 'AMZN', APPLE: 'AAPL', PALANTIR: 'PLTR', ALIBABA: 'BABA', TAIWAN: 'TSM', TSMC: 'TSM', SANTANDER: 'SAN', ORO: 'XAUUSD', GOLD: 'XAUUSD', SOLANA: 'SOLUSD', SOL: 'SOLUSD', DAX: 'GER40', NASDAQ: 'NAS100', SP500: 'US500', NIKKEI: 'JPN225', HANGSENG: 'HK50', FTSE: 'UK100', MICROSOFT: 'MSFT', META: 'META', FACEBOOK: 'META', NETFLIX: 'NFLX', BITCOIN: 'BTCUSD', ETHEREUM: 'ETHUSD', ETHERIUM: 'ETHUSD', ETHER: 'ETHUSD', ETH: 'ETHUSD', BTC: 'BTCUSD' };
const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 .]/g, '').trim();
const deFuera = new Map();      // empresas que no están en el laboratorio: solo para mirarlas
const mapa = () => { let s = {}; try { s = require('./motor').paraMirar(); } catch (e) { } return catalogo.mapaActivos(s); };
async function resolver(texto) {
    const q = plano(texto).replace(/^((EL|LA|LOS|LAS|DE|DEL|UN|UNA|ACCION|ACCIONES|EMPRESA|GRAFICO) )+/, ''), junto = q.replace(/[ .]/g, ''), m = mapa();
    if (!junto) return null;
    for (const k of [junto, APODOS[junto], APODOS[q.split(' ')[0]]]) { if (k && m[k]) return m[k]; if (k && deFuera.has(k)) return deFuera.get(k); }
    const casa = Object.values(m).find(a => plano(a.nombre) === q || plano(a.desc).split(' ').includes(q.split(' ')[0]) && q.length > 3);
    if (casa) return casa;
    const busco = APODOS[junto] || junto, lista = await plazo(broker.listaSimbolos(), 12000, []) || [], limpio = x => plano(x.nombre).split('.')[0];
    const f = lista.find(x => limpio(x) === busco) || lista.find(x => plano(x.nombre) === q) || (q.length > 3 && lista.find(x => plano(x.desc).startsWith(q))) || (q.length > 3 && lista.find(x => plano(x.desc).includes(q)));
    if (!f) return null;
    const { clave, cfg } = catalogo.inferirConfigSimbolo({ id: f.id, nombre: f.nombre, desc: f.desc || f.nombre }), sym = m[clave] || { ...cfg, clave, fuera: true };
    if (sym.fuera) { deFuera.set(clave, sym); if (deFuera.size > 60) deFuera.delete(deFuera.keys().next().value); }
    return sym;
}

// --- Velas --------------------------------------------------------------------------------------------------------------
const cache = new Map();
async function velas(sym, tf, n = VELAS) {
    const k = `${sym.clave}|${tf}|${n}`, ya = cache.get(k), M = MARCOS[tf];
    if (!M) throw Object.assign(new Error('Ese marco de tiempo no existe.'), { codigo: 400 });
    if (ya && Date.now() - ya.a < M.dura * (n > VELAS ? 60 : 1)) return ya.p;
    const p = broker.historia(sym.id, tf, n, n > VELAS ? 40 : 8).then(r => {
        if (!r || r.error || !r.bars || r.bars.length < 30) throw Object.assign(new Error(r && r.error ? 'Pepperstone no ha dado las velas: ' + r.error : 'Pepperstone casi no tiene velas de ese activo.'), { codigo: 502 });
        return r.bars;
    });
    cache.set(k, { a: Date.now(), p }); if (cache.size > 90) cache.delete(cache.keys().next().value);
    if (n > VELAS) { const largas = [...cache.keys()].filter(x => +x.split('|')[2] > VELAS); for (const x of largas.slice(0, -4)) cache.delete(x); }      // el ordenador tiene 1 GB: pocas historias largas a la vez
    p.catch(() => { if ((cache.get(k) || {}).p === p) cache.delete(k); });
    return p;
}
const cerradas = (b, tf) => Date.now() < b[b.length - 1].t + MARCOS[tf].ms ? b.slice(0, -1) : b;

// --- Leer un gráfico ------------------------------------------------------------------------------------------------------
function tendencia(c, e20, e50, e200, i) {
    const sube = e50[i] > e50[Math.max(0, i - 10)], l = Number.isNaN(e200[i]) ? e50[i] : e200[i];
    if (c[i] > e50[i] && e50[i] >= l && sube) return 'alcista';
    if (c[i] < e50[i] && e50[i] <= l && !sube) return 'bajista';
    return c[i] > l ? 'lateral, por encima de la media larga' : 'lateral, por debajo de la media larga';
}
function vela(b, i, a) {
    const { o, h, l, c } = b[i], r = h - l || 1e-9, cuerpo = Math.abs(c - o), p = b[i - 1], arriba = h - Math.max(o, c), abajo = Math.min(o, c) - l;
    if (p && c > o && p.c < p.o && c >= p.o && o <= p.c && cuerpo > .5 * a) return 'envolvente alcista';
    if (p && c < o && p.c > p.o && c <= p.o && o >= p.c && cuerpo > .5 * a) return 'envolvente bajista';
    if (cuerpo > 1.5 * a) return c > o ? 'vela verde muy grande' : 'vela roja muy grande';
    if (cuerpo < .12 * r) return 'indecisión (doji)';
    if (abajo > 2 * cuerpo && arriba < cuerpo) return 'martillo: compradores abajo';
    if (arriba > 2 * cuerpo && abajo < cuerpo) return 'estrella: vendedores arriba';
    return c > o ? 'verde normal' : 'roja normal';
}
/** Sitios donde el precio ya se dio la vuelta. Los giros que caen cerca cuentan como uno solo, con más peso. */
function giros(b, ancho = 4) {
    const r = [];
    for (let i = ancho; i < b.length - ancho; i++) {
        let alto = true, bajo = true;
        for (let k = i - ancho; k <= i + ancho; k++) { if (b[k].h > b[i].h) alto = false; if (b[k].l < b[i].l) bajo = false; }
        if (alto) r.push(b[i].h); if (bajo) r.push(b[i].l);
    }
    return r;
}
function niveles(puntos, precio, a) {
    const g = [];
    for (const p of puntos.sort((x, y) => x - y)) { const u = g[g.length - 1]; if (u && p - u.suma / u.toques < .5 * a) { u.suma += p; u.toques++; } else g.push({ suma: p, toques: 1 }); }
    const n = g.map(x => ({ precio: x.suma / x.toques, toques: x.toques })), cerca = (f, dir) => { const v = n.filter(f).sort((x, y) => dir * (x.precio - y.precio)), fuertes = v.filter(x => x.toques > 1); return (fuertes.length >= 2 ? fuertes : v).slice(0, 2); };
    return { resistencias: cerca(x => x.precio > precio + .15 * a, 1), soportes: cerca(x => x.precio < precio - .15 * a, -1) };
}
function leer(b, tf) {
    const q = cerradas(b, tf), c = q.map(x => x.c), i = q.length - 1, e20 = calc.ema(c, 20), e50 = calc.ema(c, 50), e200 = calc.ema(c, 200), a = calc.atr(q)[i], m = calc.sma(c, 20)[i], s = calc.desviacion(c, 20)[i], v = calc.sma(q.map(x => x.v), 20)[i], mm = calc.macd(c);
    const precio = b[b.length - 1].c, banda = s ? (c[i] - m) / (2 * s) : 0;
    return { precio, tendencia: tendencia(c, e20, e50, e200, i), ema20: e20[i], ema50: e50[i], ema200: Number.isNaN(e200[i]) ? null : e200[i], rsi: calc.rsi(c, 14)[i], atr: a, atrPct: 100 * a / precio, banda, macd: mm.linea[i] - mm.senal[i], volumen: v ? q[i].v / v : null, vela: vela(q, i, a), cerrada: new Date(q[i].t + MARCOS[tf].ms).toISOString() };
}

/** En festivo el reloj dice «abierto», pero no salen velas nuevas. */
const parado = m => !!m && Date.now() - Date.parse(m.cerrada) > 40 * 60e3;
/** Los cinco marcos de una empresa, de una vez. */
const lecturas = new Map(), recientes = new Map();
/** La última lectura, si no es vieja, sin esperar a nadie. */
const ultima = (clave, ms = 10 * 60e3) => { const r = recientes.get(clave); return r && Date.now() - Date.parse(r.a) < ms ? r : null; };
async function analizar(sym) {
    const ya = lecturas.get(sym.clave);
    if (ya && Date.now() - ya.a < 60e3) return ya.p;
    const p = (async () => {
        const tfs = Object.keys(MARCOS), bs = await Promise.all(tfs.map(tf => velas(sym, tf).catch(e => ({ error: e.message })))), marcos = {};
        tfs.forEach((tf, i) => { if (Array.isArray(bs[i])) marcos[tf] = leer(bs[i], tf); });
        const D = Array.isArray(bs[4]) ? bs[4] : null, H = Array.isArray(bs[2]) ? bs[2] : null, H4 = Array.isArray(bs[3]) ? bs[3] : null;
        if (!Object.keys(marcos).length) throw Object.assign(new Error(bs[0].error || 'Sin velas.'), { codigo: 502 });
        const base = marcos['5m'] || marcos['15m'] || marcos['1H'] || marcos['4H'] || marcos['1D'], precio = base.precio, a = (marcos['1H'] || base).atr;
        const n = niveles([...(H ? giros(H.slice(-250)) : []), ...(H4 ? giros(H4.slice(-150)) : []), ...(D ? giros(D.slice(-120), 3) : [])], precio, (marcos['4H'] || marcos['1H'] || base).atr || a);
        const r = { activo: sym.clave, nombre: sym.desc || sym.nombre, digitos: sym.digits == null ? 2 : sym.digits, precio, abierto: catalogo.enSesionActivo(sym) && !parado(marcos['5m']), marcos, ...n, a: new Date().toISOString() };
        if (D && D.length > 1) {
            const u = D[D.length - 1], y = D[D.length - 2], año = D.slice(-252);
            Object.assign(r, { cambioDia: 100 * (u.c / y.c - 1), ayer: { alto: y.h, bajo: y.l, cierre: y.c }, año: { alto: Math.max(...año.map(x => x.h)), bajo: Math.min(...año.map(x => x.l)), velas: año.length } });
        }
        return r;
    })();
    p.then(r => { recientes.set(sym.clave, r); if (recientes.size > 40) recientes.delete(recientes.keys().next().value); }, () => { });
    lecturas.set(sym.clave, { a: Date.now(), p }); if (lecturas.size > 40) lecturas.delete(lecturas.keys().next().value);
    p.catch(() => { if ((lecturas.get(sym.clave) || {}).p === p) lecturas.delete(sym.clave); });
    return p;
}
/** Lo mismo, contado para ella: corto y con todas las cifras que puede usar. */
function contar(r) {
    const d = r.digitos, dist = p => `${es(p, d)} (${es(100 * (p / r.precio - 1), 1)} %)`, nivel = x => `${dist(x.precio)}${x.toques > 1 ? `, tocado ${x.toques} veces` : ''}`;
    return [
        `${r.activo} · ${r.nombre}. Precio ${es(r.precio, d)}${r.cambioDia == null ? '' : `, ${r.cambioDia >= 0 ? '+' : ''}${es(r.cambioDia)} % respecto al cierre anterior`}. Mercado ${r.abierto ? 'abierto' : 'cerrado: es el último precio, no uno de ahora'}. Mirado a las ${new Date(r.a).toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })}.`,
        ...Object.entries(r.marcos).map(([tf, m]) => `${tf}: ${m.tendencia}; RSI ${es(m.rsi, 0)}${m.rsi > 70 ? ' (caliente)' : m.rsi < 30 ? ' (hundido)' : ''}; media 20 en ${es(m.ema20, d)}, 50 en ${es(m.ema50, d)}${m.ema200 ? `, 200 en ${es(m.ema200, d)}` : ''}; se mueve ${es(m.atrPct, 2)} % por vela; ${Math.abs(m.banda) >= 1 ? `fuera de la banda ${m.banda > 0 ? 'alta' : 'baja'}; ` : ''}MACD ${m.macd > 0 ? 'a favor' : 'en contra'}${m.volumen == null ? '' : `; actividad ${es(m.volumen, 1)} veces la normal`}; última vela cerrada: ${m.vela}.`),
        `Resistencias: ${r.resistencias.map(nivel).join('; ') || 'ninguna cerca'}. Soportes: ${r.soportes.map(nivel).join('; ') || 'ninguno cerca'}.`,
        r.ayer ? `Ayer: alto ${es(r.ayer.alto, d)}, bajo ${es(r.ayer.bajo, d)}. Último año: entre ${es(r.año.bajo, d)} y ${es(r.año.alto, d)}.` : ''
    ].filter(Boolean).join('\n');
}

/** Para pintarlo en la pantalla de Pedro. */
async function grafico(sym, tf, cuantas = 160) {
    const b = await velas(sym, tf), c = b.map(x => x.c), corta = x => Array.from(x).slice(-cuantas).map(v => Number.isNaN(v) ? null : num(v, 5));
    return { velas: b.slice(-cuantas).map(x => [x.t, x.o, x.h, x.l, x.c, x.v]), ema20: corta(calc.ema(c, 20)), ema50: corta(calc.ema(c, 50)), ema200: corta(calc.ema(c, 200)), rsi: corta(calc.rsi(c, 14)) };
}

// --- Los brókers -------------------------------------------------------------------------------------------------------------
function enItalia(zona, hhmm) {      // las 09:32 de Nueva York, en hora de Italia y hoy
    const [h, m] = hhmm.split(':').map(Number), hoy = Date.now(), p = catalogo.partsEnZona(hoy, zona), t = hoy + ((h * 60 + m) - p.mins) * 60e3;
    return new Date(t).toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
}
function explicaCostes(k = {}, precio) {
    const tipo = String(k.comisionTipo || ''), n = +k.comision, sw = String(k.swapTipo == null ? '' : k.swapTipo), pct = 'PERCENTAGE_OF_VALUE' === tipo || tipo === '3', lote = { USD_PER_MILLION_USD: 'USD por millón', 1: 'USD por millón', USD_PER_LOT: 'USD por lote', 2: 'USD por lote', QUOTE_CCY_PER_LOT: 'de su divisa por lote', 4: 'de su divisa por lote' }[tipo];
    const comision = !Number.isFinite(n) ? 'sin dato' : n === 0 ? 'sin comisión' : pct ? `${es(n / 1e5, 3)} % por lado` : lote ? `${es(n / 1e8, 2)} ${lote}, por lado` : 'sin dato';
    const noche = x => !Number.isFinite(+x) || x == null ? 'sin dato' : ['PERCENTAGE', '1'].includes(sw) ? `${es(+x, 2)} % al año` : `${es(+x, 2)} ${['POINTS', '2'].includes(sw) ? 'puntos' : 'pips'} por noche`;
    return { comision, comisionPct: pct && Number.isFinite(n) ? n / 1e5 : null, swapCompra: noche(k.swapCompra), swapVenta: noche(k.swapVenta) };
}
const tratos = new Map();
/** Lo que separa el precio de compra del de venta ahora, en puntos básicos (0,01 %). */
async function diferencia(sym) { const d = await plazo(broker.diferencial(sym.id), 6000); return d && d.venta > 0 ? 1e4 * (d.compra - d.venta) / d.venta : null; }
async function condiciones(sym) {
    const ya = tratos.get(sym.clave);
    if (ya && Date.now() - ya.a < 10 * 60e3) return ya.dato;
    await plazo(broker.cargarEspecificaciones([sym.id]), 8000);
    const spec = broker.obtenerSpec(sym), [d, b] = await Promise.all([plazo(broker.diferencial(sym.id), 6000), plazo(velas(sym, '5m'), 9000)]), precio = d ? (d.compra + d.venta) / 2 : b ? b[b.length - 1].c : null, tasa = broker.tasaDivisaAEur(spec.divisa || 'USD'), lev = spec.apalancamiento || 5, unidades = (spec.minVolume || spec.vol) / 100;
    const dato = {
        broker: 'Pepperstone (cTrader, cuenta demo)', activo: sym.clave, divisa: spec.divisa, apalancamiento: `1:${lev}`, minimo: unidades,
        margenMinimoEur: precio ? num(unidades * precio * tasa / lev) : null, spread: d ? d.compra - d.venta : null, spreadPct: d ? 100 * (d.compra - d.venta) / precio : null, ...explicaCostes(spec.costes),
        horario: sym.siempre ? 'abierto las 24 horas, todos los días' : sym.es23h ? 'casi 24 horas de lunes a viernes, con pausa de 23:00 a 00:00 en Italia, más o menos' : `de ${enItalia(sym.zona, sym.abre)} a ${enItalia(sym.zona, sym.cierra)}, hora de Italia, de lunes a viernes`, abierto: catalogo.enSesionActivo(sym)
    };
    if (d) tratos.set(sym.clave, { a: Date.now(), dato });
    return dato;
}
const contarCondiciones = k => `En ${k.broker}, ${k.activo}: apalancamiento ${k.apalancamiento}; mínimo ${es(k.minimo, k.minimo < 1 ? 2 : 0)} unidades${k.margenMinimoEur == null ? '' : ` (unos ${es(k.margenMinimoEur)} € de garantía)`}; diferencia entre compra y venta ${k.spreadPct == null ? 'sin dato ahora' : `${es(k.spreadPct, 3)} %`}; comisión: ${k.comision}; por dejarla abierta de noche: comprando ${k.swapCompra}, vendiendo ${k.swapVenta} (en negativo, lo pagas); horario ${k.horario}.`;
async function brokers() {
    const alpaca = process.env.ALPACA_API_KEY ? require('../functions/alpaca_service') : null;
    const [p, a, pos] = await Promise.all([plazo(broker.estadoCuenta(), 8000), alpaca ? plazo(alpaca.getAccount(), 6000) : null, alpaca ? plazo(alpaca.getPositions(), 6000) : null]);
    return [
        `PEPPERSTONE (cTrader, demo): es donde trabaja vuestro laboratorio. Son CFD: se puede comprar y vender en corto, con garantía, y se paga por dejar abierto de noche. ${p && p.ok ? `Saldo ${es(p.balanceEur)} €, garantía usada ${es(p.margenUsadoEur)} €, libre ${es(p.margenLibreAproxEur)} €, ${p.posicionesAbiertasBroker} posiciones abiertas, riesgo objetivo ${es(p.riesgoObjetivoEur, 0)} € por operación.` : 'Ahora mismo no contesta.'}`,
        `ALPACA (cuenta de papel): la usa el Kraken, el otro motor. Acciones y cripto de Estados Unidos de verdad, no CFD. ${a ? `Valor ${es(a.equity)} dólares, en efectivo ${es(a.cash)}, ${Array.isArray(pos) ? pos.length : '?'} posiciones abiertas${Array.isArray(pos) && pos.length ? `: ${pos.slice(0, 8).map(x => `${x.symbol} ${x.unrealizedPnl >= 0 ? '+' : ''}${es(x.unrealizedPnl)}`).join(', ')}` : ''}.` : 'Ahora mismo no tengo sus datos.'}`,
        'La cuenta REAL de Pedro de cien euros, también en Pepperstone, no la ves ni la tocas.'
    ].join('\n');
}

// --- Vigilar mientras nadie mira ---------------------------------------------------------------------------------------------------
const antes = new Map();
function sucesos(sym, r) {
    const h = r.marcos['1H'], q = r.marcos['15m'], f = { t: h && h.tendencia.split(',')[0], sobre200: h && h.ema200 ? r.precio > h.ema200 : null, rsi: h ? (h.rsi > 75 ? 1 : h.rsi < 25 ? -1 : 0) : 0, max: r.ayer ? (r.precio > r.ayer.alto ? 1 : r.precio < r.ayer.bajo ? -1 : 0) : 0, salto: q && /muy grande/.test(q.vela) ? q.cerrada : null }, a = antes.get(sym.clave), s = [], d = r.digitos;
    antes.set(sym.clave, f);
    if (!a) return s;
    if (a.sobre200 != null && f.sobre200 != null && a.sobre200 !== f.sobre200) s.push({ fuerte: true, texto: `${sym.clave} ha cruzado ${f.sobre200 ? 'por encima' : 'por debajo'} de la media de 200 en 1 hora, en ${es(r.precio, d)}` });
    if (a.t !== f.t && ['alcista', 'bajista'].includes(f.t)) s.push({ texto: `${sym.clave} se ha puesto ${f.t} en 1 hora (${es(r.precio, d)})` });
    if (f.max && f.max !== a.max) s.push({ fuerte: true, texto: `${sym.clave} ha roto el ${f.max > 0 ? 'máximo' : 'mínimo'} de ayer, va por ${es(r.precio, d)}` });
    if (f.rsi && f.rsi !== a.rsi) s.push({ texto: `${sym.clave} está ${f.rsi > 0 ? 'muy caliente' : 'muy hundido'} en 1 hora, RSI ${es(h.rsi, 0)}` });
    if (f.salto && f.salto !== a.salto) s.push({ texto: `${sym.clave} acaba de hacer una ${q.vela} en 15 minutos (${es(r.precio, d)})` });
    return s;
}
/** Un repaso a los gráficos vigilados que estén abiertos. Devuelve lo que ha pasado desde el anterior. */
async function vigilar(claves) {
    const r = [], a = new Date().toISOString();
    for (const k of claves) {
        const sym = await resolver(k);
        if (!sym || !catalogo.enSesionActivo(sym) || broker.enMantenimiento().activo) continue;
        try { r.push(...sucesos(sym, await analizar(sym)).map(x => ({ ...x, a }))); } catch (e) { }
    }
    return r;
}

module.exports = { MARCOS, resolver, velas, cerradas, analizar, ultima, contar, grafico, condiciones, diferencia, contarCondiciones, brokers, vigilar, es, _test: { leer, niveles, giros, sucesos, explicaCostes, limpiar: () => { cache.clear(); lecturas.clear(); recientes.clear(); tratos.clear(); antes.clear(); deFuera.clear(); } } };
