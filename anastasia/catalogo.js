/**
 * ANASTASIA · CATÁLOGO GLOBAL 24 H ("SIGUE AL SOL")
 * Todos los activos operan 100 % en Pepperstone cTrader Demo #4285238 (cuenta hedging: cierre personal por posición).
 * Cada activo tiene su propio turno, huso horario, decimales (digits) y volumen mínimo verificado en cTrader (2116).
 * Además soporta agregar o pausar activos en caliente desde el panel (/anastasia/activos), persistidos en Firestore.
 */
'use strict';

// Catálogo base verificado contra ProtoOASymbolsListReq (2114) y ProtoOASymbolByIdReq (2116) en la cuenta 49442058 (#4285238)
const BASE_ACTIVOS = {
    // --- Turno Asia / Oceanía ---
    AUS200: { id: 123, nombre: 'AUS200', desc: 'Índice Australia ASX 200', turno: 'AU', zona: 'Australia/Sydney', abre: '10:05', cierra: '16:25', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'AUD', apalancamiento: 20 },
    JPN225: { id: 112, nombre: 'JPN225', desc: 'Índice Japón Nikkei 225', turno: 'JP', zona: 'Asia/Tokyo', abre: '09:05', cierra: '15:25', cierraFinSesion: true, digits: 1, vol: 1000, divisa: 'JPY', apalancamiento: 20 },
    HK50:   { id: 118, nombre: 'HK50',   desc: 'Índice Hong Kong Hang Seng 50', turno: 'HK', zona: 'Asia/Hong_Kong', abre: '09:35', cierra: '15:55', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'HKD', apalancamiento: 10 },

    // --- Turno Europa ---
    GER40:  { id: 110,  nombre: 'GER40',   desc: 'Índice DAX 40 Alemania', turno: 'EU', zona: 'Europe/Berlin', abre: '09:05', cierra: '17:25', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'EUR', apalancamiento: 20 },
    UK100:  { id: 113,  nombre: 'UK100',   desc: 'Índice FTSE 100 Reino Unido', turno: 'EU', zona: 'Europe/London', abre: '08:05', cierra: '16:25', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'GBP', apalancamiento: 20 },
    SAP:    { id: 2754, nombre: 'SAPd.DE', desc: 'SAP SE (Alemania)', turno: 'EU', zona: 'Europe/Berlin', abre: '09:05', cierra: '17:25', cierraFinSesion: true, digits: 2, vol: 100, divisa: 'EUR', apalancamiento: 5 },
    SAN:    { id: 4842, nombre: 'SAN.ES',  desc: 'Banco Santander (España)', turno: 'EU', zona: 'Europe/Madrid', abre: '09:05', cierra: '17:25', cierraFinSesion: true, digits: 4, vol: 100, divisa: 'EUR', apalancamiento: 5 },

    // --- Turno EE. UU. (Wall Street) ---
    NAS100: { id: 116,  nombre: 'NAS100',  desc: 'Índice Nasdaq 100 EE. UU.', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'USD', apalancamiento: 20 },
    US500:  { id: 115,  nombre: 'US500',   desc: 'Índice S&P 500 EE. UU.', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 1, vol: 10, divisa: 'USD', apalancamiento: 20 },
    NVDA:   { id: 338,  nombre: 'NVDA.US', desc: 'NVIDIA Corp', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    TSLA:   { id: 339,  nombre: 'TSLA.US', desc: 'Tesla Inc', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    GOOGL:  { id: 335,  nombre: 'GOOG.US', desc: 'Alphabet Inc (Google)', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    AMZN:   { id: 332,  nombre: 'AMZN.US', desc: 'Amazon.com Inc', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    PLTR:   { id: 416,  nombre: 'PLTR.US', desc: 'Palantir Technologies', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    TSM:    { id: 7168, nombre: 'TSM.US',  desc: 'Taiwan Semiconductor ADR', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    AAPL:   { id: 333,  nombre: 'AAPL.US', desc: 'Apple Inc', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },
    BABA:   { id: 330,  nombre: 'BABA.US', desc: 'Alibaba Group ADR', turno: 'US', zona: 'America/New_York', abre: '09:32', cierra: '15:55', cierraFinSesion: true, digits: 2, vol: 10, divisa: 'USD', apalancamiento: 5 },

    // --- Metales 23 h y Cripto 24/7 ---
    XAUUSD: { id: 41,   nombre: 'XAUUSD',  desc: 'Oro al contado (23 h)', turno: 'METAL', zona: 'America/New_York', es23h: true, cierraFinSesion: false, digits: 2, vol: 100, divisa: 'USD', apalancamiento: 20 },
    SOLUSD: { id: 1614, nombre: 'SOLUSD',  desc: 'Solana Cripto (24/7)', turno: 'CRYPTO', zona: 'UTC', siempre: true, cierraFinSesion: false, digits: 2, vol: 100, divisa: 'USD', apalancamiento: 2 }
};

const fmtCache = new Map();
function partsEnZona(ms, zona) {
    let f = fmtCache.get(zona);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
        fmtCache.set(zona, f);
    }
    const p = f.formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {});
    const h = +p.hour % 24, m = +p.minute, s = +p.second || 0;
    return { mins: h * 60 + m, secs: h * 3600 + m * 60 + s, wd: p.weekday };
}

const WD_IDX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const aMin = hhmm => { const [h, m] = String(hhmm || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

// Verifica contra el schedule exacto de cTrader (2116) si está cargado (evita subastas intradía como Xetra 13:00-13:04)
function enScheduleCTrader(symCfg, ms) {
    if (!symCfg || !Array.isArray(symCfg.schedule) || !symCfg.schedule.length) return true;
    const tz = symCfg.scheduleTimeZone || symCfg.zona || 'UTC';
    const { secs, wd } = partsEnZona(ms, tz);
    const dayIdx = WD_IDX[wd];
    if (dayIdx === undefined) return true;
    const weekSec = dayIdx * 86400 + secs;
    // Margen de seguridad de 45s tras apertura y 45s antes de cierre del tramo cTrader
    return symCfg.schedule.some(iv => weekSec >= (+iv.startSecond + 45) && weekSec <= (+iv.endSecond - 45));
}

// ¿Está abierto el mercado propio del activo en el instante ms?
function enSesionActivo(symCfg, ms = Date.now(), relojUS = null) {
    if (!symCfg) return false;
    if (symCfg.siempre) {
        // Cripto 24/7: pausa breve de mantenimiento diario de cTrader 23:58–00:02 UTC
        const { mins } = partsEnZona(ms, 'UTC');
        return mins >= 2 && mins < 1438;
    }
    if (symCfg.es23h) {
        // Oro / Forex 23h (domingo 18:05 NY -> viernes 16:55 NY, pausa diaria 16:55–18:05 NY)
        const { mins, wd } = partsEnZona(ms, 'America/New_York');
        if (wd === 'Sat') return false;
        if (wd === 'Sun') return mins >= 18 * 60 + 5;
        if (wd === 'Fri') return mins < 16 * 60 + 55;
        return mins < (16 * 60 + 55) || mins >= (18 * 60 + 5);
    }
    const { mins, wd } = partsEnZona(ms, symCfg.zona || 'America/New_York');
    if (wd === 'Sat' || wd === 'Sun') return false;
    // Respetar festivos de Wall Street cuando relojUS confirma cerrado en tiempo real
    if (symCfg.turno === 'US' && relojUS && relojUS.open === false && Math.abs(Date.now() - ms) < 20 * 60000) return false;
    const ab = aMin(symCfg.abre || '09:30'), ci = aMin(symCfg.cierra || '16:00');
    return mins >= ab && mins <= ci;
}

// ¿Se permiten NUEVAS entradas en este activo en el instante ms?
function enVentanaEntrada(symCfg, ms = Date.now(), relojUS = null) {
    if (!symCfg || symCfg.pausado) return false;
    if (!enSesionActivo(symCfg, ms, relojUS)) return false;
    if (!enScheduleCTrader(symCfg, ms)) return false;
    if (symCfg.siempre) {
        const { mins } = partsEnZona(ms, 'UTC');
        return mins >= 5 && mins < 1435;
    }
    if (symCfg.es23h) {
        const { mins, wd } = partsEnZona(ms, 'America/New_York');
        if (wd === 'Fri' && mins >= 16 * 60 + 25) return false;
        // Evitar entrar en los 20 min previos al rollover diario 17:00 NY (spreads amplios)
        if (mins >= 16 * 60 + 35 && mins < 18 * 60 + 10) return false;
        return true;
    }
    const { mins } = partsEnZona(ms, symCfg.zona || 'America/New_York');
    const ab = aMin(symCfg.abre || '09:30'), ci = aMin(symCfg.cierra || '16:00');
    if (symCfg.turno === 'US' && relojUS && relojUS.open && relojUS.nextCloseMs && (relojUS.nextCloseMs - ms) <= 25 * 60000) return false;
    // No abrir en los últimos 25 min antes del cierre de su bolsa
    return mins >= ab && mins < (ci - 25);
}

// ¿Toca cerrar por fin de sesión bursátil propia del activo?
function cercaCierreActivo(symCfg, ms = Date.now(), relojUS = null) {
    if (!symCfg) return false;
    if (symCfg.siempre) return false;
    if (symCfg.es23h) {
        // Oro 23h: cerrar el viernes antes del cierre semanal de las 17:00 NY (16:48–16:59 NY)
        const { mins, wd } = partsEnZona(ms, 'America/New_York');
        return wd === 'Fri' && mins >= (16 * 60 + 48);
    }
    if (!symCfg.cierraFinSesion) return false;
    if (symCfg.turno === 'US' && relojUS && relojUS.open && relojUS.nextCloseMs && (relojUS.nextCloseMs - ms) <= 6 * 60000 && ms <= relojUS.nextCloseMs + 15 * 60000) {
        return true;
    }
    const { mins, wd } = partsEnZona(ms, symCfg.zona || 'America/New_York');
    if (wd === 'Sat' || wd === 'Sun') return false;
    const ci = aMin(symCfg.cierra || '16:00');
    return mins >= (ci - 5) && mins <= (ci + 20);
}

// Infiere turno y horario por defecto cuando Pedro agrega un símbolo nuevo de Pepperstone
function inferirConfigSimbolo({ id, nombre, desc, digits, minVol }) {
    const n = String(nombre || '').toUpperCase();
    const clave = n.replace(/\.(US|DE|FR|ES|NL|UK|IT|AU|HK|JP)$/i, '').replace(/d$/i, '').replace(/[^A-Z0-9]/g, '').slice(0, 12) || ('SYM' + id);
    let turno = 'US', zona = 'America/New_York', abre = '09:32', cierra = '15:55', cierraFinSesion = true, siempre = false, es23h = false;
    let divisa = 'USD', apalancamiento = 5;

    if (/(BTC|ETH|SOL|XRP|ADA|DOGE|DOT|AVAX|LINK|LTC|BNB)/.test(n) && n.endsWith('USD')) {
        turno = 'CRYPTO'; zona = 'UTC'; abre = '00:00'; cierra = '24:00'; cierraFinSesion = false; siempre = true;
        divisa = 'USD'; apalancamiento = 2;
    } else if (/^(XAU|XAG|EUR|GBP|USD|AUD|NZD|CAD|CHF)/.test(n) && n.length === 6) {
        turno = 'METAL'; zona = 'America/New_York'; abre = '18:05'; cierra = '16:55'; cierraFinSesion = false; es23h = true;
        divisa = n.slice(3, 6) || 'USD'; apalancamiento = 20;
    } else if (n.endsWith('.DE') || n.includes('GER') || n.includes('EU50')) {
        turno = 'EU'; zona = 'Europe/Berlin'; abre = '09:05'; cierra = '17:25';
        divisa = 'EUR'; apalancamiento = (n.includes('GER') || n.includes('EU50')) ? 20 : 5;
    } else if (n.endsWith('.ES') || n.includes('SPA')) {
        turno = 'EU'; zona = 'Europe/Madrid'; abre = '09:05'; cierra = '17:25';
        divisa = 'EUR'; apalancamiento = n.includes('SPA') ? 20 : 5;
    } else if (n.endsWith('.FR') || n.includes('FRA') || n.endsWith('.NL') || n.endsWith('.IT')) {
        turno = 'EU'; zona = 'Europe/Paris'; abre = '09:05'; cierra = '17:25';
        divisa = 'EUR'; apalancamiento = n.includes('FRA') ? 20 : 5;
    } else if (n.endsWith('.UK') || n.includes('UK100')) {
        turno = 'EU'; zona = 'Europe/London'; abre = '08:05'; cierra = '16:25';
        divisa = 'GBP'; apalancamiento = n.includes('UK100') ? 20 : 5;
    } else if (n.endsWith('.AU') || n.includes('AUS')) {
        turno = 'AU'; zona = 'Australia/Sydney'; abre = '10:05'; cierra = '16:25';
        divisa = 'AUD'; apalancamiento = n.includes('AUS') ? 20 : 5;
    } else if (n.includes('HK')) {
        turno = 'HK'; zona = 'Asia/Hong_Kong'; abre = '09:35'; cierra = '15:55';
        divisa = 'HKD'; apalancamiento = 10;
    } else if (n.includes('JPN') || n.includes('NIK')) {
        turno = 'JP'; zona = 'Asia/Tokyo'; abre = '09:05'; cierra = '15:25';
        divisa = 'JPY'; apalancamiento = 20;
    } else if (n.includes('US500') || n.includes('NAS100') || n.includes('US30')) {
        divisa = 'USD'; apalancamiento = 20;
    }

    return {
        clave,
        cfg: {
            id: +id,
            nombre: String(nombre),
            desc: String(desc || nombre),
            turno,
            zona,
            abre,
            cierra,
            cierraFinSesion,
            ...(siempre ? { siempre: true } : {}),
            ...(es23h ? { es23h: true } : {}),
            digits: Number.isFinite(+digits) ? +digits : 2,
            vol: Number.isFinite(+minVol) && +minVol > 0 ? +minVol : 10,
            divisa,
            apalancamiento,
            extra: true
        }
    };
}

function mapaActivos(estado) {
    const out = {};
    const pausados = new Set((estado && Array.isArray(estado.activosPausados)) ? estado.activosPausados : []);
    for (const [k, v] of Object.entries(BASE_ACTIVOS)) {
        out[k] = { ...v, clave: k, pausado: pausados.has(k) };
    }
    if (estado && estado.activosExtra && typeof estado.activosExtra === 'object') {
        for (const [k, v] of Object.entries(estado.activosExtra)) {
            if (v && v.id > 0 && !out[k]) {
                out[k] = { ...v, clave: k, extra: true, pausado: pausados.has(k) };
            }
        }
    }
    return out;
}

module.exports = {
    BASE_ACTIVOS,
    mapaActivos,
    inferirConfigSimbolo,
    partsEnZona,
    enSesionActivo,
    enVentanaEntrada,
    cercaCierreActivo
};
