/**
 * EL RELOJ DE ANASTASIA — a qué hora abre y cierra cada bolsa en hora de Italia, qué días es fiesta y cuáles cierran antes.
 * Los festivos salen de las reglas de cada bolsa (NYSE, Xetra, BME, Euronext y Londres) y de los que manda Pepperstone para cada activo.
 * Son cuentas, no IA. Con dos avisos de «cerrado» manda el más prudente.
 */
'use strict';

const broker = require('./pepperstone');
const catalogo = require('./catalogo');

const MIN = 60e3, DIA = 864e5, ROMA = 'Europe/Rome';
const iso = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10), mas = (f, n) => new Date(Date.parse(f) + n * DIA).toISOString().slice(0, 10), semana = f => new Date(f).getUTCDay();
const lunes = (y, m, n) => { const d = 1 + (8 - semana(iso(y, m, 1))) % 7; return iso(y, m, d + 7 * (n - 1)); };      // el n-ésimo lunes del mes
const ultimoLunes = (y, m) => { const f = iso(y, m + 1, 0); return mas(f, -((semana(f) + 6) % 7)); };
function pascua(y) {      // domingo de Pascua (Meeus)
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
    return iso(y, Math.floor(n / 31), n % 31 + 1);
}
// Estados Unidos: si cae en domingo se pasa al lunes y si cae en sábado al viernes, salvo Año Nuevo
const usa = (f, nuevo) => semana(f) === 0 ? mas(f, 1) : semana(f) === 6 ? (nuevo ? null : mas(f, -1)) : f;
const FIESTAS = {
    US: y => { const g = 1 + (11 - semana(iso(y, 11, 1))) % 7 + 21, gracias = iso(y, 11, g), cuatro = semana(iso(y, 7, 4)), nochebuena = semana(iso(y, 12, 24)); return {
        cierra: [[usa(iso(y, 1, 1), true), 'Año Nuevo'], [lunes(y, 1, 3), 'Martin Luther King'], [lunes(y, 2, 3), 'Día de los Presidentes'], [mas(pascua(y), -2), 'Viernes Santo'], [ultimoLunes(y, 5), 'Memorial Day'], [usa(iso(y, 6, 19)), 'Juneteenth'], [usa(iso(y, 7, 4)), 'Día de la Independencia'], [lunes(y, 9, 1), 'Labor Day'], [gracias, 'Acción de Gracias'], [usa(iso(y, 12, 25)), 'Navidad']],
        antes: [[mas(gracias, 1), 'día después de Acción de Gracias', '13:00'], ...(cuatro >= 2 && cuatro <= 5 ? [[iso(y, 7, 3), 'víspera de la Independencia', '13:00']] : []), ...(nochebuena >= 1 && nochebuena <= 4 ? [[iso(y, 12, 24), 'Nochebuena', '13:00']] : [])] }; },
    DE: y => ({ cierra: [[iso(y, 1, 1), 'Año Nuevo'], [mas(pascua(y), -2), 'Viernes Santo'], [mas(pascua(y), 1), 'Lunes de Pascua'], [iso(y, 5, 1), 'Primero de Mayo'], [iso(y, 12, 24), 'Nochebuena'], [iso(y, 12, 25), 'Navidad'], [iso(y, 12, 26), 'San Esteban'], [iso(y, 12, 31), 'Nochevieja']], antes: [] }),
    ES: y => ({ cierra: [[iso(y, 1, 1), 'Año Nuevo'], [mas(pascua(y), -2), 'Viernes Santo'], [mas(pascua(y), 1), 'Lunes de Pascua'], [iso(y, 5, 1), 'Primero de Mayo'], [iso(y, 12, 25), 'Navidad'], [iso(y, 12, 26), 'San Esteban']], antes: [[iso(y, 12, 24), 'Nochebuena', '14:00'], [iso(y, 12, 31), 'Nochevieja', '14:00']] }),
    UK: y => { const n = semana(iso(y, 1, 1)), v = semana(iso(y, 12, 25)); return {
        cierra: [[n === 6 ? iso(y, 1, 3) : n === 0 ? iso(y, 1, 2) : iso(y, 1, 1), 'Año Nuevo'], [mas(pascua(y), -2), 'Viernes Santo'], [mas(pascua(y), 1), 'Lunes de Pascua'], [lunes(y, 5, 1), 'fiesta de mayo'], [ultimoLunes(y, 5), 'fiesta de primavera'], [ultimoLunes(y, 8), 'fiesta de verano'], [v === 6 || v === 0 ? iso(y, 12, 27) : iso(y, 12, 25), 'Navidad'], [v === 5 || v === 6 ? iso(y, 12, 28) : v === 0 ? iso(y, 12, 26) : iso(y, 12, 26), 'Boxing Day']],
        antes: [[iso(y, 12, 24), 'Nochebuena', '12:30'], [iso(y, 12, 31), 'Nochevieja', '12:30']] }; },
    ORO: y => ({ cierra: [[iso(y, 1, 1), 'Año Nuevo'], [mas(pascua(y), -2), 'Viernes Santo'], [iso(y, 12, 25), 'Navidad']], antes: [] })
};
const BOLSAS = {
    DE: { nombre: 'Fráncfort', zona: 'Europe/Berlin', abre: '09:00', cierra: '17:30', region: 'EU' }, ES: { nombre: 'Madrid', zona: 'Europe/Madrid', abre: '09:00', cierra: '17:30', region: 'EU' }, FR: { nombre: 'París', zona: 'Europe/Paris', abre: '09:00', cierra: '17:30', region: 'EU', fiestas: 'ES' },
    UK: { nombre: 'Londres', zona: 'Europe/London', abre: '08:00', cierra: '16:30', region: 'EU' }, US: { nombre: 'Wall Street', zona: 'America/New_York', abre: '09:30', cierra: '16:00', region: 'US' }
};
const REGIONES = { EU: { nombre: 'Europa', bolsas: ['DE', 'ES', 'UK'] }, US: { nombre: 'Wall Street', bolsas: ['US'] } };
const memo = new Map();
function fiestas(k, y) { const c = k + y; if (!memo.has(c)) { const f = FIESTAS[(BOLSAS[k] || {}).fiestas || k](y); memo.set(c, { cierra: new Map(f.cierra.filter(x => x[0])), antes: new Map(f.antes.map(([a, b, h]) => [a, { nombre: b, hora: h }])) }); } return memo.get(c); }

const fechaEn = (ms, zona) => new Date(ms).toLocaleDateString('sv', { timeZone: zona });
/** «2026-12-28», «09:30» en Nueva York -> instante */
function instante(fecha, hhmm, zona) {
    const [h, m] = hhmm.split(':').map(Number), quiero = Date.parse(fecha) + (h * 60 + m) * MIN; let t = quiero;
    for (let i = 0; i < 2; i++) { const { mins } = catalogo.partsEnZona(t, zona); t += quiero - (Date.parse(fechaEn(t, zona)) + mins * MIN); }
    return t;
}
/** La sesión de una bolsa en una fecha: { abre, cierra, antes } o { cerrada: 'Navidad' } */
function sesion(k, fecha) {
    const B = BOLSAS[k], f = fiestas(k, +fecha.slice(0, 4)), d = semana(fecha);
    if (d === 0 || d === 6) return { cerrada: 'fin de semana' };
    if (f.cierra.has(fecha)) return { cerrada: f.cierra.get(fecha) };
    const a = f.antes.get(fecha); return { abre: instante(fecha, B.abre, B.zona), cierra: instante(fecha, a ? a.hora : B.cierra, B.zona), antes: a ? a.nombre : null };
}
/** Cómo está ahora una bolsa y cuándo cambia. */
function bolsa(k, ahora = Date.now()) {
    const B = BOLSAS[k], hoy = fechaEn(ahora, B.zona), s = sesion(k, hoy), abierta = !s.cerrada && ahora >= s.abre && ahora < s.cierra;
    let f = hoy, p = s; while (p.cerrada || p.abre <= ahora) { f = mas(f, 1); p = sesion(k, f); }
    return { k, nombre: B.nombre, abierta, hoy: s, porque: abierta ? null : s.cerrada || (ahora < s.abre ? 'aún no ha abierto' : 'ya ha cerrado'), cierra: abierta ? s.cierra : null, antes: s.antes || null, siguiente: p.abre };
}
/** La sesión de hoy de una región: abre la primera y cierra la última. null si hoy no abre ninguna. */
function region(r, ahora = Date.now()) {
    const s = REGIONES[r].bolsas.map(k => sesion(k, fechaEn(ahora, BOLSAS[k].zona))).filter(x => !x.cerrada);
    return s.length ? { abre: Math.min(...s.map(x => x.abre)), cierra: Math.max(...s.map(x => x.cierra)) } : null;
}
const cual = sym => sym.turno === 'US' ? 'US' : sym.turno === 'EU' ? { 'Europe/London': 'UK', 'Europe/Madrid': 'ES', 'Europe/Paris': 'FR' }[sym.zona] || 'DE' : null;

/** Los festivos que manda Pepperstone para ese activo: días desde 1970 y, a veces, segundos del día. Solo sirven para cerrar, nunca para abrir. */
function fiestaBroker(sym, ahora) {
    let l = []; try { l = broker.festivos(sym.id) || []; } catch (e) { }
    for (const h of l) {
        const zona = h.scheduleTimeZone || sym.zona || 'UTC', n = +h.holidayDate; if (!(n > 0)) continue;
        let fecha, seg; try { fecha = fechaEn(ahora, zona); seg = catalogo.partsEnZona(ahora, zona).secs; } catch (e) { continue; }
        const suya = new Date(n < 1e6 ? n * DIA : n).toISOString().slice(0, 10);
        if (h.isRecurring ? suya.slice(5) !== fecha.slice(5) : suya !== fecha) continue;
        const de = +h.startSecond || 0, a = +h.endSecond || 86400; if (seg >= de && seg < a) return String(h.name || 'festivo').slice(0, 60);
    }
    return null;
}
/** ¿Hay algún motivo de calendario para no abrir ahora en este activo? Texto o null. */
function impide(sym, ahora = Date.now(), espera = 15) {
    if (sym.siempre) return null;
    const b = fiestaBroker(sym, ahora); if (b) return `Pepperstone lo tiene cerrado hoy (${b})`;
    if (sym.es23h) { const f = fechaEn(ahora, 'America/New_York'), x = fiestas('ORO', +f.slice(0, 4)).cierra.get(f); return x ? `hoy es fiesta: ${x}` : null; }
    const k = cual(sym); if (!k) return null;
    const s = bolsa(k, ahora); if (!s.abierta) return `${s.nombre} está cerrada: ${s.porque}`;
    if (ahora - s.hoy.abre < espera * MIN) return `${s.nombre} acaba de abrir: los primeros ${espera} minutos son de locos y se espera`;
    if (s.cierra - ahora < 25 * MIN) return `${s.nombre} cierra ${s.antes ? `antes hoy (${s.antes})` : 'enseguida'}`;
    return null;
}

const hora = t => new Date(t).toLocaleTimeString('es-ES', { timeZone: ROMA, hour: '2-digit', minute: '2-digit' }), larga = t => new Date(t).toLocaleDateString('es-ES', { timeZone: ROMA, weekday: 'long', day: 'numeric', month: 'long' });
const dentro = ms => { const m = Math.max(1, Math.round(ms / MIN)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
function cuando(t, ahora) { const d = Math.round((Date.parse(fechaEn(t, ROMA)) - Date.parse(fechaEn(ahora, ROMA))) / DIA); return d === 0 ? `hoy a las ${hora(t)}, en ${dentro(t - ahora)}` : d === 1 ? `mañana a las ${hora(t)}` : `el ${larga(t)} a las ${hora(t)}`; }
/** Lo que pasa en las bolsas, en una línea por mercado. */
function reloj(ahora = Date.now()) {
    const l = Object.keys(BOLSAS).filter(k => k !== 'FR').map(k => { const b = bolsa(k, ahora); return { ...b, texto: b.abierta ? `abierta hasta las ${hora(b.cierra)}${b.antes ? ` (cierra antes: ${b.antes})` : ''}, quedan ${dentro(b.cierra - ahora)}` : `cerrada (${b.porque}); abre ${cuando(b.siguiente, ahora)}` }; });
    const f = fechaEn(ahora, 'America/New_York'), oro = catalogo.enSesionActivo(catalogo.BASE_ACTIVOS.XAUUSD, ahora) && !fiestas('ORO', +f.slice(0, 4)).cierra.get(f);
    return [...l, { k: 'ORO', nombre: 'Oro', abierta: oro, texto: oro ? 'abierto casi todo el día, de lunes a viernes' : 'cerrado ahora' }, { k: 'CRIPTO', nombre: 'Solana', abierta: true, texto: 'siempre abierta' }];
}
/** Fiestas y cierres tempranos de los próximos días. */
function proximas(ahora = Date.now(), dias = 12) {
    const r = new Map();
    for (let i = 0; i < dias; i++) for (const k of ['DE', 'ES', 'UK', 'US']) { const f = mas(fechaEn(ahora, ROMA), i), s = sesion(k, f), t = s.cerrada && s.cerrada !== 'fin de semana' ? `cerrada (${s.cerrada})` : s.antes ? `cierra a las ${hora(s.cierra)} (${s.antes})` : null; if (t) r.set(f, [...(r.get(f) || []), `${BOLSAS[k].nombre} ${t}`]); }
    return [...r].map(([f, x]) => ({ fecha: f, texto: `${larga(Date.parse(f) + 12 * 36e5)}: ${x.join('; ')}` }));
}
function contar(ahora = Date.now()) {
    const p = proximas(ahora); return `EL RELOJ: ${larga(ahora)}, ${hora(ahora)} en Italia.\n${reloj(ahora).map(x => `${x.nombre}: ${x.texto}.`).join('\n')}\nFIESTAS CERCA: ${p.map(x => x.texto).join('. ') || 'ninguna en doce días'}.`;
}
module.exports = { BOLSAS, REGIONES, pascua, sesion, bolsa, region, cual, impide, reloj, proximas, contar, hora, dentro, fechaEn, instante };
