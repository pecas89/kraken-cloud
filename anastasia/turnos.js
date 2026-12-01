/**
 * ANASTASIA · MAPA DE TURNOS — qué mercado está abierto en cada momento (hora de Italia).
 * Anastasia "sigue al sol": se dedica al mercado abierto y nunca duerme.
 * Horarios aproximados de sesión regular; los exactos de cada símbolo los da cTrader (se afinan al conectar).
 * Rusia y Medio Oriente no están disponibles en Pepperstone.
 */
'use strict';

const TURNOS = [
    { id: 'AU', nombre: 'Australia (ASX)', zona: 'Australia/Sydney', abre: '10:00', cierra: '16:00', fuente: 'pepperstone' },
    { id: 'JP', nombre: 'Japón (índice Nikkei)', zona: 'Asia/Tokyo', abre: '09:00', cierra: '15:00', fuente: 'pepperstone' },
    { id: 'HK', nombre: 'Hong Kong', zona: 'Asia/Hong_Kong', abre: '09:30', cierra: '16:00', fuente: 'pepperstone' },
    { id: 'EU', nombre: 'Europa (Alemania, Reino Unido, UE)', zona: 'Europe/Berlin', abre: '09:00', cierra: '17:30', fuente: 'pepperstone' },
    { id: 'US', nombre: 'EE. UU. (Wall Street)', zona: 'America/New_York', abre: '09:30', cierra: '16:00', fuente: 'alpaca+pepperstone' },
    { id: 'CRYPTO', nombre: 'Cripto (SOL)', zona: 'UTC', abre: '00:00', cierra: '24:00', fuente: 'pepperstone', siempre: true }
];

function localParts(ms, zona) {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: zona, hour12: false, hour: '2-digit', minute: '2-digit', weekday: 'short' })
        .formatToParts(new Date(ms)).reduce((a, x) => (a[x.type] = x.value, a), {});
    return { mins: (+p.hour % 24) * 60 + (+p.minute), wd: p.weekday };
}
const aMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function abiertos(ms = Date.now()) {
    return TURNOS.filter(t => {
        if (t.siempre) return true;
        const { mins, wd } = localParts(ms, t.zona);
        if (wd === 'Sat' || wd === 'Sun') return false;
        return mins >= aMin(t.abre) && mins < aMin(t.cierra);
    }).map(t => t.id);
}

// Hora de Italia en que abre/cierra cada turno hoy (para el panel)
function horarioItalia(ms = Date.now()) {
    const fmt = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
    return TURNOS.map(t => {
        if (t.siempre) return { id: t.id, nombre: t.nombre, italia: '24 h' };
        // buscar el minuto de hoy en que la hora local es la de apertura/cierre
        const base = ms - (ms % 60000); let ab = null, ci = null;
        for (let k = -720; k <= 720 && (ab === null || ci === null); k++) {
            const x = base + k * 60000; const { mins } = localParts(x, t.zona);
            if (ab === null && mins === aMin(t.abre)) ab = fmt.format(new Date(x));
            if (ci === null && mins === aMin(t.cierra)) ci = fmt.format(new Date(x));
        }
        return { id: t.id, nombre: t.nombre, italia: `${ab || '?'} – ${ci || '?'}` };
    });
}

module.exports = { TURNOS, abiertos, horarioItalia };
