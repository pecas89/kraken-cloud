/** La voz de Claude no deja oír su sonido a la página, así que la boca sale de las letras: qué suena más o menos a cada momento. */
const VOCAL = { a: [.78, 0], á: [.85, 0], e: [.5, .42], é: [.56, .45], i: [.34, .5], í: [.4, .55], y: [.3, .45], o: [.56, -.5], ó: [.62, -.5], u: [.34, -.6], ú: [.4, -.6], ü: [.3, -.5] };
const POR_SEGUNDO = 14.5;   // letras por segundo en español hablado, contando espacios
const PAUSA = { ',': .22, ';': .25, ':': .25, '.': .38, '!': .38, '?': .38, '…': .45, '\n': .3 };

export function boca() {
  let marcas = [], total = 0, desde = 0, hablando = false;
  return {
    linea(texto, ahora) {
      marcas = []; let t = 0;
      for (const c of texto.toLowerCase()) {
        if (PAUSA[c]) { marcas.push([t, 0, 0]); t += PAUSA[c]; continue; }
        marcas.push([t, ...(VOCAL[c] || (/[mpbv]/.test(c) ? [0, 0] : c === ' ' ? [.08, 0] : [.2, .05]))]); t += 1 / POR_SEGUNDO;
      }
      total = t; desde = ahora; hablando = true;
    },
    va(ms, ahora) { desde = ahora - ms / 1000; },     // el lector dice por dónde va
    calla() { hablando = false; marcas = []; },
    en(ahora) {
      if (!hablando || !marcas.length) return [0, 0];
      let t = ahora - desde; if (t < 0) return [0, 0];
      if (t > total) t = total * .3 + (t - total) % Math.max(.6, total * .6);   // va más lento de lo calculado: que no se quede con la boca cerrada
      let a = 0, b = marcas.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (marcas[m][0] <= t) a = m; else b = m - 1; }
      return [marcas[a][1], marcas[a][2]];
    }
  };
}
