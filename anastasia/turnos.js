/**
 * ANASTASIA · MAPA DE TURNOS GLOBALES 24 H ("SIGUE AL SOL")
 * Muestra en hora de Italia (Europe/Rome) qué bolsas y mercados están abiertos en cada momento.
 * Todos los datos y órdenes salen 100 % de Pepperstone cTrader Demo #4285238.
 */
'use strict';

const catalogo = require('./catalogo');

const TURNOS = [
    { id: 'AU', nombre: 'Australia (ASX 200)', zona: 'Australia/Sydney', abre: '10:05', cierra: '16:25', fuente: 'pepperstone' },
    { id: 'JP', nombre: 'Japón (Nikkei 225)', zona: 'Asia/Tokyo', abre: '09:05', cierra: '15:25', fuente: 'pepperstone' },
    { id: 'HK', nombre: 'Hong Kong (HK50)', zona: 'Asia/Hong_Kong', abre: '09:35', cierra: '15:55', fuente: 'pepperstone' },
    { id: 'EU', nombre: 'Europa (DAX, FTSE, SAP, SAN)', zona: 'Europe/Berlin', abre: '09:05', cierra: '17:25', fuente: 'pepperstone' },
    { id: 'US', nombre: 'EE. UU. (Wall Street + Índices)', zona: 'America/New_York', abre: '09:32', cierra: '15:55', fuente: 'pepperstone' },
    { id: 'METAL', nombre: 'Metales · Oro (XAUUSD)', zona: 'America/New_York', es23h: true, fuente: 'pepperstone' },
    { id: 'CRYPTO', nombre: 'Cripto · Solana (24/7)', zona: 'UTC', siempre: true, fuente: 'pepperstone' }
];

const aMin = hhmm => { const [h, m] = String(hhmm || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

function abiertos(ms = Date.now()) {
    return TURNOS.filter(t => catalogo.enSesionActivo(t, ms)).map(t => t.id);
}

function horarioItalia(ms = Date.now()) {
    const fmt = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
    return TURNOS.map(t => {
        if (t.siempre) return { id: t.id, nombre: t.nombre, italia: '24/7 continuo' };
        if (t.es23h) return { id: t.id, nombre: t.nombre, italia: '00:05 – 22:55 (Lun–Vie)' };
        const base = ms - (ms % 60000);
        let ab = null, ci = null;
        for (let k = -720; k <= 720 && (ab === null || ci === null); k++) {
            const x = base + k * 60000;
            const { mins } = catalogo.partsEnZona(x, t.zona);
            if (ab === null && mins === aMin(t.abre)) ab = fmt.format(new Date(x));
            if (ci === null && mins === aMin(t.cierra)) ci = fmt.format(new Date(x));
        }
        return { id: t.id, nombre: t.nombre, italia: `${ab || '?'} – ${ci || '?'}` };
    });
}

module.exports = { TURNOS, abiertos, horarioItalia };
