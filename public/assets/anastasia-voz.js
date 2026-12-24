/**
 * La voz de Anastasia según llega del servidor: PCM de 16 bits que empieza a sonar con los primeros 0,2 segundos, sin esperar al resto.
 */
export function vozQueLlega(respuesta) {
  let hay;
  const v = { hz: 24000, trozos: [], fin: false, avisa: () => { }, hay: new Promise(ok => { hay = ok; }) };
  v.lista = (async () => {
    const r = await respuesta;
    if (!r.ok) throw new Error('sin voz');
    v.hz = +((/rate=(\d+)/.exec(r.headers.get('content-type')) || [])[1] || 24000);
    const lector = r.body.getReader();
    let suelto = new Uint8Array(0);      // un número son dos bytes, y pueden llegar partidos
    for (; ;) {
      const { done, value } = await lector.read();
      if (done) return;
      const b = new Uint8Array(suelto.length + value.length); b.set(suelto); b.set(value, suelto.length);
      const n = b.length >> 1, d = new DataView(b.buffer), x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = d.getInt16(i * 2, true) / 32768;
      suelto = b.slice(n * 2);
      if (n) { v.trozos.push(x); hay(true); v.avisa(); }
    }
  })().catch(() => { }).then(() => { v.fin = true; hay(v.trozos.length > 0); v.avisa(); });
  return v;
}

const juntar = xs => { const t = new Float32Array(xs.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of xs) { t.set(x, p); p += x.length; } return t; };
export function enBuffer(ctx, hz, xs) { const x = juntar(xs), b = ctx.createBuffer(1, Math.max(1, x.length), hz); b.copyToChannel(x, 0); return b; }

/** La hace sonar en salida. labios.anadir(muestras) recibe cada trozo; en(ahora) dice por qué segundo de la frase va. */
export function sonar(v, ctx, salida, labios) {
  const tramos = [], suenan = new Set();
  let puestos = 0, hasta = 0, largo = 0, acabado = false, acabar;
  const fin = new Promise(ok => { acabar = ok; }), acaba = () => { acabado = true; v.avisa = () => { }; acabar(); };
  function seguir() {
    if (acabado) return;
    const nuevos = v.trozos.slice(puestos), segundos = nuevos.reduce((a, x) => a + x.length, 0) / v.hz;
    if (!v.fin && segundos < (tramos.length ? .05 : .2)) return;
    if (!nuevos.length) { if (!suenan.size) acaba(); return; }
    puestos = v.trozos.length;
    const s = ctx.createBufferSource(), en = Math.max(hasta, ctx.currentTime + .03);
    s.buffer = enBuffer(ctx, v.hz, nuevos); s.connect(salida);
    s.onended = () => { suenan.delete(s); if (v.fin && puestos === v.trozos.length && !suenan.size && !acabado) acaba(); };
    suenan.add(s); s.start(en);
    tramos.push([en, largo, segundos]); hasta = en + segundos; largo += segundos;
    if (labios) labios.anadir(juntar(nuevos));
  }
  v.avisa = seguir; seguir();
  return {
    fin,
    parar() { if (acabado) return; suenan.forEach(s => { s.onended = null; try { s.stop(); } catch (e) { } }); acaba(); },
    en(ahora) { for (let i = tramos.length - 1; i >= 0; i--) { const [en, desde, dura] = tramos[i]; if (ahora >= en) return desde + Math.min(ahora - en, dura); } return -1; }
  };
}
