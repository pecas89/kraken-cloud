/**
 * [CLAUDE v3.4] DATOS LIMPIOS — qué operaciones NO miden la estrategia.
 *
 * Una operación queda "sucia" (se ve aparte, no entra en las cuentas limpias) si:
 *   - apagon:        se abrió durante la caída del motor del 25-nov (11:00–23:05 UTC).
 *   - cruzo_cierre:  acción (TSLA/NVDA/oro) de 5m, 15m o 1H que siguió abierta después del cierre de Wall Street
 *                    y terminó otro día: su resultado lo decide el salto de la apertura, no la señal.
 *                    (4H es de varios días por diseño y SOL no cierra nunca: esas no cuentan como sucias.)
 *   - stop_tarde:    salió por stop más de 0,5R peor que el propio stop (retraso del broker).
 * Solo clasifica: no cambia ninguna operación ni toca brokers.
 */
'use strict';
const OUTAGE = [Date.parse('2026-11-25T11:00:00Z'), Date.parse('2026-11-25T23:05:00Z')];
const INTRADAY = new Set(['5m', '15m', '1H']);

const nyDay = ms => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date(ms));

function motivos({ ticker, tf, openedAt, closedAt, exitPrice, sl, risk, closeReason }) {
    const out = [];
    const o = Date.parse(openedAt || 0), c = Date.parse(closedAt || 0);
    if (o >= OUTAGE[0] && o <= OUTAGE[1]) out.push('apagon');
    const t = String(ticker || '').toUpperCase();
    if (!t.includes('SOL') && INTRADAY.has(tf) && o && c && nyDay(o) !== nyDay(c)) out.push('cruzo_cierre');
    if (/stop/i.test(closeReason || '') && risk > 0 && exitPrice > 0 && sl > 0 && exitPrice < sl - 0.5 * risk) out.push('stop_tarde');
    return out;
}

function deTrade(t) {
    return motivos({ ticker: t.symbol || t.ticker, tf: t.timeframe || '5m', openedAt: t.openedAt, closedAt: t.closedAt,
        exitPrice: +t.exitPrice, sl: +t.sl, risk: +t.initialRiskPerUnit, closeReason: t.closeReason });
}

function deFantasma(r) {
    return motivos({ ticker: r.ticker, tf: r.tf, openedAt: r.openedAt, closedAt: r.closedAt });
}

module.exports = { motivos, deTrade, deFantasma, OUTAGE };
