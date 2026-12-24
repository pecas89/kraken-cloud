/**
 * Enlaza los vídeos de Anastasia según el momento de la llamada. Dos <video> superpuestos: el nuevo aparece encima del
 * anterior, así no se ve el corte ni el salto al repetirse.
 */
const FUNDIDO = 350, CALLADA = ['escucha', 'quieta'], HABLANDO = ['habla', 'animada'];

export function crearCine(caja, alCambiar) {
  const capas = [0, 1].map(() => {
    const v = document.createElement('video');
    v.muted = v.playsInline = true; v.disablePictureInPicture = true; v.preload = 'auto';
    caja.append(v); return v;
  });
  const clips = {};
  let arriba = 0, suena = '', habla = false, animo = 'tranquila', saluda = false, ultimoBeso = -1e9, turno = 0, ocupado = false, pendiente = '', visto = false, cerrado = false;

  const tiene = n => !!clips[n];
  const primero = (...ns) => ns.find(tiene);
  function siguiente() {
    if (!habla) { turno++; return primero(CALLADA[turno % 2], 'quieta'); }
    if (saluda) { saluda = false; if (tiene('saluda')) return 'saluda'; }
    turno++;
    return primero(HABLANDO[(turno + (/alegre|picara/.test(animo) ? 1 : 0)) % 2], 'habla');
  }
  async function pon(n) {
    if (!n || cerrado) return;
    if (ocupado) { pendiente = n; return; }
    ocupado = true;
    const nuevo = capas[1 - arriba], viejo = capas[arriba];
    try {
      if (nuevo.src !== clips[n]) nuevo.src = clips[n];
      nuevo.currentTime = habla && n !== 'saluda' ? .4 : 0;   // al hablar se salta la postura quieta del principio
      nuevo.style.transition = 'none'; nuevo.style.opacity = 0; nuevo.style.zIndex = 2; viejo.style.zIndex = 1;
      await nuevo.play();
      void nuevo.offsetWidth;
      nuevo.style.transition = `opacity ${visto ? FUNDIDO : 0}ms linear`; nuevo.style.opacity = 1;
      await new Promise(r => setTimeout(r, visto ? FUNDIDO : 0));
      viejo.pause(); viejo.style.transition = 'none'; viejo.style.opacity = 0;
      arriba = 1 - arriba; suena = n;
      if (!visto) { visto = true; alCambiar(true); }
    } catch (e) {   // el navegador no deja reproducir todavía: se ve la foto animada
      if (visto) { visto = false; alCambiar(false); }
      suena = '';
    } finally { ocupado = false; }
    if (pendiente) { const p = pendiente; pendiente = ''; if (p !== suena) return pon(p); }
  }
  return {
    tiene,
    get visible() { return visto; },
    get clip() { return suena; },
    cargar(n, blob) { clips[n] = URL.createObjectURL(blob); if (n === 'quieta' && !suena) pon('quieta'); },
    arrancar() { if (!visto) pon(primero('quieta')); },
    antesDeHablar(a, saludo) { animo = a; saluda = saludo; },
    estado(e) {
      const antes = habla;
      habla = e === 'habla';
      if (habla === antes) return;
      const beso = !habla && tiene('beso') && (animo === 'tierna' || e === 'inicio') && performance.now() - ultimoBeso > 60000;
      if (beso) ultimoBeso = performance.now();
      pon(beso ? 'beso' : siguiente());
    },
    despedida() { if (tiene('beso') && performance.now() - ultimoBeso > 3000) { ultimoBeso = performance.now(); pon('beso'); } },
    tic() {
      const v = capas[arriba];
      if (visto && !ocupado && v.duration && v.duration - v.currentTime < (habla ? .8 : .45)) pon(siguiente());
    },
    cerrar() { cerrado = true; capas.forEach(v => { v.pause(); v.remove(); }); Object.values(clips).forEach(u => URL.revokeObjectURL(u)); if (visto) { visto = false; alCambiar(false); } }
  };
}
