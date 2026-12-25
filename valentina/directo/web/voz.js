/** Lo que dice Valentina, según llega: suena seguido y dice en cada momento cómo va la boca. */
import { labiosVivos } from './cara.js';
const HZ = 24000;

export function altavoz(ctx) {
  let tramos = [], suenan = new Set(), hasta = 0, largo = 0, labios = labiosVivos(HZ);
  return {
    get suena() { return suenan.size > 0; },
    anadir(pcm) {
      const d = new Int16Array(pcm), x = new Float32Array(d.length);
      if (!d.length) return;
      for (let i = 0; i < d.length; i++) x[i] = d[i] / 32768;
      const ahora = ctx.currentTime;
      if (!suenan.size && ahora > hasta + .4) { tramos = []; largo = 0; labios = labiosVivos(HZ); }   // frase nueva
      const b = ctx.createBuffer(1, x.length, HZ), s = ctx.createBufferSource(), en = Math.max(hasta, ahora + .08);
      b.copyToChannel(x, 0); s.buffer = b; s.connect(ctx.destination); s.onended = () => suenan.delete(s);
      suenan.add(s); s.start(en); tramos.push([en, largo, b.duration]); hasta = en + b.duration; largo += b.duration; labios.anadir(x);
    },
    callar() { suenan.forEach(s => { try { s.stop(); } catch (e) { } }); suenan.clear(); hasta = 0; tramos = []; largo = 0; labios = labiosVivos(HZ); },
    boca() {
      const t = ctx.currentTime;
      for (let i = tramos.length - 1; i >= 0; i--) { const [en, desde, dura] = tramos[i]; if (t >= en) return t - en < dura ? labios.en(desde + t - en) : [0, 0]; }
      return [0, 0];
    }
  };
}
