/**
 * Lo que Anastasia hace con el cuerpo: los gestos de anastasia-gestos.json, grabados de antemano con deploy/estudio/baile.ipynb.
 * Cada vídeo empieza y acaba en una de las dos fotos del conjunto (sentada o de pie), así que se encadenan sin corte:
 * para lo que se hace de pie, se levanta, lo hace y vuelve a sentarse.
 */
const VERSION = 1;   // súbela al cambiar los vídeos o la música: el móvil los guarda
export const MUSICA = '/assets/anastasia/musica.webm?v=' + VERSION;

export async function crearCuerpo(viva) {
  const GESTOS = await (await fetch('/assets/anastasia-gestos.json')).json();
  let ropa = '', suyos = [], videos = {}, parar = null;

  function traer(n) {
    return videos[n] = videos[n] || (async () => {
      const r = await fetch(`/assets/anastasia/${ropa}/${n}.webm?v=${VERSION}`);
      if (!r.ok) throw new Error('No está el vídeo ' + n);
      const v = document.createElement('video');
      v.muted = v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
      v.src = URL.createObjectURL(await r.blob());
      await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error('Este móvil no abre ' + n)); setTimeout(() => mal(new Error('Tarda demasiado ' + n)), 25000); v.load(); });
      return v;
    })().catch(e => { delete videos[n]; throw e; });
  }
  return {
    /** gestos: los que ese conjunto tiene grabados, según el servidor. */
    vestir(id, gestos) {
      if (parar) parar();
      Object.values(videos).forEach(p => p.then(v => { v.pause(); URL.revokeObjectURL(v.src); }, () => { }));
      ropa = id; suyos = gestos || []; videos = {};
    },
    /** Uno al azar de los que tenga, o vacío. */
    alguno: (...ids) => { const hay = ids.filter(g => suyos.includes(g)); return hay[Math.floor(Math.random() * hay.length)] || ''; },
    /** Los vídeos de un gesto; si tiene varias series, cada vez en otro orden. */
    pasos(g) {
      if (!suyos.includes(g)) return [];
      const ns = (GESTOS[g].series || [Object.keys(GESTOS[g].clips)]).map(n => [Math.random(), n]).sort((p, q) => p[0] - q[0]).flatMap(x => x[1]);
      return GESTOS[g].de === 'pie' ? ['levanta', ...ns, 'sienta'] : ns;
    },
    conMusica: g => !!(GESTOS[g] || {}).musica,
    traer: ns => Promise.all(ns.map(traer)),
    get ocupado() { return !!parar; },
    parar() { if (parar) parar(); },
    /** Pone los vídeos seguidos y espera a que acaben o a que alguien lo pare. */
    async poner(ns) {
      const de = ropa, lista = await Promise.all(ns.map(traer));
      if (parar || de !== ropa || !lista.length) return;
      let i = 0, v = lista[0];
      v.currentTime = 0;
      await v.play();
      viva.poner(v);
      await new Promise(fin => {
        const reloj = setInterval(() => {
          const falta = v.duration - v.currentTime, sigue = lista[i + 1];
          if (sigue && (v.ended || falta < .06)) {
            const antes = v; i++; v = sigue; v.currentTime = 0;
            v.play().then(() => { viva.poner(v); antes.pause(); }, () => parar && parar());
          } else if (!sigue && (v.ended || falta < .3)) parar();   // el final se funde con la foto
        }, 20);
        parar = () => { clearInterval(reloj); parar = null; viva.parar(); const ultimo = v; setTimeout(() => { if (!viva.deCuerpoEntero) ultimo.pause(); }, 400); fin(); };
      });
    }
  };
}
