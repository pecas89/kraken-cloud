/**
 * CUENTAS DEL GRÁFICO — indicadores sobre velas { t, o, h, l, c, v }, sin red ni estado. Lo comparten mercado.js, estrategias.js y su obrero.
 * Todas las series miden lo mismo que las velas; donde todavía no hay datos suficientes hay NaN, nunca un valor inventado.
 */
'use strict';

const serie = n => new Float64Array(n).fill(NaN);

function ema(x, n) {
    const r = serie(x.length), k = 2 / (n + 1); let s = 0, e = NaN, van = 0;
    for (let i = 0; i < x.length; i++) {
        if (Number.isNaN(x[i])) continue;
        if (van < n) { s += x[i]; if (++van === n) r[i] = e = s / n; } else r[i] = e = x[i] * k + e * (1 - k);
    }
    return r;
}
function sma(x, n) {
    const r = serie(x.length); let s = 0;
    for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) r[i] = s / n; }
    return r;
}
function desviacion(x, n) {
    const r = serie(x.length); let s = 0, q = 0;
    for (let i = 0; i < x.length; i++) { s += x[i]; q += x[i] * x[i]; if (i >= n) { s -= x[i - n]; q -= x[i - n] ** 2; } if (i >= n - 1) r[i] = Math.sqrt(Math.max(0, q / n - (s / n) ** 2)); }
    return r;
}
function rsi(x, n) {
    const r = serie(x.length); let g = 0, p = 0;
    for (let i = 1; i < x.length; i++) {
        const d = x[i] - x[i - 1], a = Math.max(d, 0), b = Math.max(-d, 0);
        if (i <= n) { g += a / n; p += b / n; } else { g = (g * (n - 1) + a) / n; p = (p * (n - 1) + b) / n; }
        if (i >= n) r[i] = g + p === 0 ? 50 : 100 * g / (g + p);
    }
    return r;
}
function atr(b, n = 14) {
    const r = serie(b.length); let a = 0;
    for (let i = 0; i < b.length; i++) {
        const tr = i ? Math.max(b[i].h - b[i].l, Math.abs(b[i].h - b[i - 1].c), Math.abs(b[i].l - b[i - 1].c)) : b[i].h - b[i].l;
        if (i < n) { a += tr / n; if (i === n - 1) r[i] = a; } else r[i] = a = (a * (n - 1) + tr) / n;
    }
    return r;
}
/** Máximo (o mínimo) de las n velas anteriores, sin contar la actual: así se sabe si la rompe. */
function extremoPrevio(x, n, mayor) {
    const r = serie(x.length), cola = [];
    for (let i = 0; i < x.length; i++) {
        if (i >= n) r[i] = x[cola[0]];
        while (cola.length && (mayor ? x[cola[cola.length - 1]] <= x[i] : x[cola[cola.length - 1]] >= x[i])) cola.pop();
        cola.push(i);
        if (cola[0] <= i - n) cola.shift();
    }
    return r;
}
function macd(x) {
    const a = ema(x, 12), b = ema(x, 26), m = x.map((_, i) => a[i] - b[i]);
    return { linea: m, senal: ema(m, 9) };
}

module.exports = { serie, ema, sma, desviacion, rsi, atr, extremoPrevio, macd };
