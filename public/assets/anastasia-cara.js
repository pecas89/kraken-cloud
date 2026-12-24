/**
 * La cabeza de Anastasia en movimiento, dibujada de antemano desde su foto (deploy/estudio/): no cuesta nada al hablar con ella.
 * Cada clip empieza y acaba en la postura de la foto. «habla» lleva al lado cinco formas de la boca; el sonido elige cuál se ve.
 * Aquí se decide qué clip toca y con qué mezcla; lo pinta anastasia-viva.js.
 */
const VERSION = 2,   // súbela al cambiar los clips: el móvil los guarda
  BUCLES = ['calla', 'habla'], GESTOS = ['piensa', 'rie', 'beso'];
const FUNDIDO = { habla: .13, piensa: .2, calla: .2, rie: .18, beso: .2 };

/** carpeta: la de los clips de un conjunto de ropa. */
export async function crearCara(carpeta) {
  const clips = {};
  let actual = '', anterior = '', cruce = 1, espera = '', previo = 0, estado = 'inicio', animo = 'tranquila', ultimo = { rie: -1e9, beso: -1e9 }, rota = false, cerrada = false;
  const boca = [0, 0, 0, 0, 0];

  async function cargar(n) {
    const r = await fetch(carpeta + n + '.webm?v=' + VERSION);
    if (!r.ok) throw new Error('No se ha podido cargar ' + n);
    const v = document.createElement('video');
    v.muted = v.playsInline = true; v.loop = BUCLES.includes(n); v.preload = 'auto'; v.disablePictureInPicture = true;
    v.src = URL.createObjectURL(await r.blob());
    await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error('Este móvil no abre ' + n)); setTimeout(() => mal(new Error('Tarda demasiado ' + n)), 20000); v.load(); });
    if (cerrada) return URL.revokeObjectURL(v.src);
    clips[n] = { v, nombre: n };
  }
  const arrancar = n => { const p = clips[n].v.play(); if (p) p.then(() => { rota = false; }).catch(e => { if (e.name === 'NotAllowedError') rota = true; }); };
  const toca = () => estado === 'habla' ? 'habla' : 'calla';

  function pon(n) {
    if (!clips[n]) n = toca();
    if (n === actual) { espera = ''; return; }
    if (cruce < 1) { espera = n; return; }     // primero termina el fundido en marcha
    const c = clips[n];
    espera = '';
    if (!c.v.loop) c.v.currentTime = 0;
    arrancar(n);
    anterior = actual; actual = n; cruce = anterior ? 0 : 1;
  }
  const rato = (n, s) => { const t = performance.now(); if (!clips[n] || t - ultimo[n] < s * 1000) return false; ultimo[n] = t; return true; };

  // Del sonido a la forma: abierta poco / medio / mucho, sonrisa (e, i) o redonda (o, u)
  function forma(abre, ancha) {
    const b = Math.min(1, abre / .78);
    if (b < .07) return [0, 0, 0, 0, 0];
    if (ancha > .3 && b > .16) return [0, 0, 0, Math.min(1, b * 2.4), 0];
    if (ancha < -.35 && b > .16) return [0, 0, 0, 0, Math.min(1, b * 2.2)];
    if (b < .22) return [b / .22, 0, 0, 0, 0];
    if (b < .55) { const k = (b - .22) / .33; return [1 - k, k, 0, 0, 0]; }
    const k = Math.min(1, (b - .55) / .35);
    return [0, 1 - k, k, 0, 0];
  }

  await Promise.all(BUCLES.map(cargar));
  Promise.all(GESTOS.map(n => cargar(n).catch(() => { })));   // si falta un gesto, no se hace
  pon('calla');

  return {
    get lista() { return !rota; },
    clips: () => Object.values(clips),
    cerrar() { cerrada = true; Object.values(clips).forEach(c => { c.v.pause(); URL.revokeObjectURL(c.v.src); }); },
    animo(a) { animo = a; },
    estado(e) {
      const antes = estado; estado = e;
      if (e === antes) return;
      if (e === 'piensa') return pon('piensa');
      if (e === 'llamando') { arrancar(actual); return pon('calla'); }   // con el toque de llamar, el navegador ya deja reproducir
      if (antes === 'habla' && e !== 'habla') {   // al acabar de hablar se le escapa el gesto de lo que ha dicho
        if (/alegre|picara/.test(animo) && rato('rie', 25)) return pon('rie');
        if (animo === 'tierna' && rato('beso', 60)) return pon('beso');
      }
      pon(toca());
    },
    despedida() { if (rato('beso', 3)) pon('beso'); },
    // Devuelve lo que hay que pintar ahora: uno o dos clips, cuánto pesa el nuevo y las cinco bocas
    tic(ms, abre, ancha) {
      const t = ms / 1000, dt = Math.min(.1, Math.max(0, t - previo)); previo = t;
      const v = clips[actual].v;
      if (cruce < 1) {
        if (!v.seeking && v.readyState >= 2) cruce = Math.min(1, cruce + dt / FUNDIDO[actual]);
        if (cruce === 1) { if (clips[anterior]) clips[anterior].v.pause(); anterior = ''; }
      }
      if (cruce === 1) {
        if (espera) pon(espera);
        else if (!v.loop && v.duration && v.duration - v.currentTime < .32) pon(toca());
        else if (v.paused && !v.ended && !document.hidden) arrancar(actual);
      }
      const meta = forma(abre, ancha);
      for (let i = 0; i < 5; i++) boca[i] += (meta[i] - boca[i]) * (1 - Math.exp(-(meta[i] > boca[i] ? 34 : 26) * dt));
      const k = cruce * cruce * (3 - 2 * cruce);
      return { nuevo: clips[actual], viejo: clips[anterior] || null, cruce: k, bocas: boca };
    }
  };
}

/** Labios de un audio entero: cada 10 ms, [apertura, anchura]. Con el audio ya descargado, la boca se adelanta un poco al sonido, como al hablar de verdad. */
export function labios(audio) {
  const x = audio.getChannelData(0), hz = audio.sampleRate, paso = Math.round(hz / 100), n = Math.floor(x.length / paso);
  const abre = new Float32Array(n), ancha = new Float32Array(n);
  const f = c => 1 - Math.exp(-2 * Math.PI * c / hz), g1 = f(250), g2 = f(900), a1 = f(1700), a2 = f(3600);
  let b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, grave = 0, agudo = 0;
    for (let k = i * paso; k < (i + 1) * paso; k++) {
      const v = x[k]; s += v * v;
      b1 += (v - b1) * g1; b2 += (v - b2) * g2; grave += (b2 - b1) ** 2;
      c1 += (v - c1) * a1; c2 += (v - c2) * a2; agudo += (c2 - c1) ** 2;
    }
    abre[i] = Math.sqrt(s / paso); ancha[i] = Math.log((agudo + 1e-9) / (grave + 1e-9));
  }
  const orden = [...abre].sort((p, q) => p - q), fuerte = Math.max(.02, orden[Math.floor(n * .95)] || 0), sonoras = [...ancha].filter((_, i) => abre[i] > fuerte * .25).sort((p, q) => p - q);
  const medio = sonoras[sonoras.length >> 1] || 0;
  const media = (v, i, r) => { let s = 0, c = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += v[k]; c++; } return s / c; };
  return {
    en(seg) {
      const i = Math.round((seg + .045) * 100);
      if (i < 0 || i >= n) return [0, 0];
      return [Math.max(0, Math.min(1, media(abre, i, 2) / fuerte - .08)) * .85, Math.max(-1, Math.min(1, (media(ancha, i, 3) - medio) * .55))];
    }
  };
}
