/**
 * Da vida al retrato de Anastasia (anastasia-casa.jpg, 936 × 1248) deformando la foto en la GPU:
 * respiración, balanceo, parpadeo, mirada, gesto según el ánimo y boca movida por el sonido real de su voz.
 * Con su ropa de siempre se la ve en el escritorio, por la cámara del PC (anastasia-pc.jpg): la cabeza sale de clips ya dibujados
 * (anastasia-cara.js) y esto le añade respiración, hombros y cámara. Cuando baila, el fotograma entero sale del vídeo del baile.
 * La ropa es una segunda foto con el mismo encuadre: la cara sale siempre de la original.
 * Los números del sombreador son píxeles de esa foto; si cambia el retrato, hay que volver a medirlos.
 */
const ANCHO = 936, ALTO = 1248;
// La escena del PC: tamaño de la foto, recorte de la cabeza (x, y, lado) y altura a la que empieza la mesa. También están en deploy/estudio/cara.py
export const ESCENA = { ancho: 768, alto: 1328, cabeza: [192, 254, 420], mesa: 1070, centro: 398 };

const VERTICES = `attribute vec2 a; varying vec2 v; void main(){ v = a * .5 + .5; v.y = 1. - v.y; gl_Position = vec4(a, 0., 1.); }`;
const PIXELES = `
precision highp float;
varying vec2 v;
uniform sampler2D uFoto, uAntes, uAhora;
uniform vec4 uMarco;              // recorte visible: x, y, ancho, alto (en píxeles de la foto)
uniform vec3 uAjAntes, uAjAhora;  // alineado de la ropa: dx, dy, escala
uniform float uT, uBoca, uAncha, uCierre, uAliento, uGiro, uLado, uSonrisa, uCeja, uMezcla;
uniform vec2 uMira;
uniform sampler2D uC0, uC1;       // cabeza en movimiento: clip que se va y clip que llega
uniform vec2 uTc0, uTc1;          // tamaño de esos vídeos
uniform float uViva, uCruce, uHombros, uB4, uBaila;
uniform vec4 uBocas;
uniform sampler2D uEscena, uBaile;
uniform vec4 uMarcoE, uCab;       // lo que se ve de la escena; cabeza: x, y, lado y altura de la mesa
uniform vec2 uTamE;
const vec2 TAM = vec2(936., 1248.);

float bulto(vec2 p, vec2 c, vec2 r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }

// Baja el párpado: estira la piel de encima del ojo hasta la línea de cierre y deja las pestañas en el borde.
vec2 parpado(vec2 p, vec2 c, float inclina, float w, float sube, float baja) {
  float dx = (p.x - c.x) / w; if (abs(dx) >= 1. || uCierre <= .01) return p;
  float arco = 1. - dx * dx, eje = c.y + (p.x - c.x) * inclina;
  float techo = eje - sube * arco, linea = mix(techo, eje + baja * arco, uCierre), piel = techo - 6.5;   // solo el párpado: más arriba arrastraría la ceja
  if (p.y > piel && p.y < linea) {
    float k = (p.y - piel) / (linea - piel);
    p.y = mix(piel, techo + 2.5 * arco, pow(k, mix(1., 1.6, uCierre)));
  }
  return p;
}

vec3 prenda(sampler2D t, vec2 p, vec3 aj) { return texture2D(t, ((p - vec2(412., 330.)) * aj.z + vec2(412., 330.) + aj.xy) / TAM).rgb; }

// Un fotograma de la cabeza (512 × 512) y, encima, la forma de la boca que pide el sonido (240 × 200 cada una, a la derecha)
vec3 cabezaDe(sampler2D t, vec2 tam, vec2 l, float conBoca) {
  vec3 c = texture2D(t, clamp(l, .5, 511.5) / tam).rgb;
  vec2 q = l - vec2(136., 252.);
  float borde = min(min(q.x, 240. - q.x), min(q.y, 200. - q.y)), pesa = (dot(uBocas, vec4(1.)) + uB4) * conBoca;
  if (borde > 1. && pesa > .004) {
    vec3 b = uBocas.x * texture2D(t, (q + vec2(512., 0.)) / tam).rgb + uBocas.y * texture2D(t, (q + vec2(752., 0.)) / tam).rgb
           + uBocas.z * texture2D(t, (q + vec2(512., 200.)) / tam).rgb + uBocas.w * texture2D(t, (q + vec2(752., 200.)) / tam).rgb
           + uB4 * texture2D(t, (q + vec2(512., 400.)) / tam).rgb;
    c = mix(c, b * conBoca / pesa, min(1., pesa) * smoothstep(1., 20., borde));
  }
  return c;
}
// Ella en el escritorio. Los gestos del cuerpo se miden como en el retrato original, con la cabeza en (158, 58) y 520 de lado.
vec3 enMovimiento() {
  vec2 p = uMarcoE.xy + v * uMarcoE.zw, o = (p - uCab.xy) * (520. / uCab.z) + vec2(158., 58.), d = vec2(0.);
  float mesa = (uCab.w - uCab.y) * (520. / uCab.z) + 58., cuerpo = 1. - smoothstep(mesa - 170., mesa, o.y);
  float ancho = 1. - smoothstep(300., 430., abs(o.x - 418.));   // el fondo no respira
  d.y += uAliento * 5. * smoothstep(470., 700., o.y) * cuerpo * ancho;
  d.x -= (o.x - 418.) * uAliento * .006 * smoothstep(520., 760., o.y) * cuerpo * ancho;
  d.x += uHombros * smoothstep(560., 800., o.y) * cuerpo * ancho;
  p += d * (uCab.z / 520.) * (1. - uBaila);

  vec3 foto = texture2D(uEscena, p / uTamE).rgb;
  if (uBaila > .999) return texture2D(uBaile, p / uTamE).rgb;
  vec2 l = (p - uCab.xy) * (512. / uCab.z);
  float borde = min(min(l.x, 512. - l.x), min(l.y, 512. - l.y));
  if (borde > 4.) {
    vec3 c = cabezaDe(uC1, uTc1, l, step(800., uTc1.x));
    if (uCruce < .999) c = mix(cabezaDe(uC0, uTc0, l, step(800., uTc0.x)), c, uCruce);
    foto = mix(foto, c, smoothstep(4., 48., borde));
  }
  return uBaila > .001 ? mix(foto, texture2D(uBaile, p / uTamE).rgb, uBaila) : foto;
}

void main() {
  vec3 viva = vec3(0.);
  if (uViva > .001) { viva = enMovimiento(); if (uViva > .999) { gl_FragColor = vec4(viva, 1.); return; } }

  vec2 p = uMarco.xy + v * uMarco.zw;

  // Cuerpo: el pecho sube al respirar
  p.y += uAliento * 5. * smoothstep(470., 760., p.y);
  p.x -= (p.x - 440.) * uAliento * .006 * smoothstep(520., 800., p.y);

  // Mechones sueltos
  float pelo = smoothstep(330., 560., p.y) * (1. - smoothstep(700., 860., p.y)) * (bulto(p, vec2(220., 560.), vec2(110., 260.)) + bulto(p, vec2(640., 560.), vec2(120., 260.)));
  p.x += sin(uT * .9 + p.y * .008) * 3.2 * pelo;

  // Cabeza: gira sobre el cuello y la cara se adelanta un poco al pelo, como en un giro de verdad
  float cabeza = 1. - smoothstep(.55, 1.25, length((p - vec2(425., 290.)) / vec2(330., 330.)));
  vec2 q = p - vec2(425., 520.);
  float c = cos(uGiro), s = sin(uGiro);
  p = mix(p, vec2(c * q.x + s * q.y, -s * q.x + c * q.y) + vec2(425., 520.), cabeza);
  p.x -= uLado * (4. * cabeza + 5. * bulto(p, vec2(412., 350.), vec2(95., 130.)));

  vec2 fuera = p;   // la ropa no lleva los gestos de la cara

  // Cejas y sonrisa
  p.y += uCeja * 5. * (bulto(p, vec2(345., 283.), vec2(42., 17.)) + bulto(p, vec2(458., 264.), vec2(42., 17.)));
  float ladoIzq = bulto(p, vec2(362., 419.), vec2(24., 22.)), ladoDer = bulto(p, vec2(465., 407.), vec2(24., 22.));
  p += uSonrisa * vec2(4. * ladoIzq - 4. * ladoDer, 5. * (ladoIzq + ladoDer));

  // Boca: el labio de abajo y la mandíbula bajan, el de arriba sube apenas
  float x = p.x - 412., media = 420. - .115 * x - .0008 * x * x, semi = 47. * (1. + .12 * uAncha), hueco = 0., prof = 0.;
  float arcoB = max(0., 1. - (x * x) / (semi * semi)), abre = uBoca * 19. * pow(arcoB, .7);
  float arriba = media - abre * .16, abajo = media + abre * .84;
  p.x = 412. + x * (1. - .10 * uAncha * uBoca * bulto(p, vec2(412., 424.), vec2(58., 34.)));
  if (p.y > arriba && p.y < abajo) {
    hueco = smoothstep(0., 2.4, p.y - arriba) * smoothstep(0., 2.4, abajo - p.y) * smoothstep(.03, .16, arcoB);
    prof = (p.y - arriba) / max(1., abajo - arriba);
    p.y = media;
  } else if (p.y >= abajo) {
    float mand = uBoca * 16. * exp(-x * x / 9000.) * (1. - smoothstep(media + 34., 528., p.y));
    p.y -= mix(abre * .84, mand, smoothstep(0., 26., p.y - abajo)) * (1. - smoothstep(500., 540., p.y));
  } else p.y += abre * .16 * smoothstep(media - 26., media, p.y);

  // Ojos
  float ojos = bulto(p, vec2(350., 311.), vec2(15., 9.)) + bulto(p, vec2(459., 299.), vec2(15., 9.));
  vec2 ojo = parpado(parpado(p, vec2(347., 313.), -.02, 34., 15., 12.), vec2(459., 301.), -.13, 34., 15., 14.);
  p = ojo - uMira * 3.2 * ojos * step(distance(ojo, p), .001);

  vec3 foto = texture2D(uFoto, p / TAM).rgb;

  // Interior de la boca: dientes de arriba y sombra
  float dientes = smoothstep(.06, .16, prof) * (1. - smoothstep(.34, .5, prof)) * smoothstep(.25, .75, arcoB) * smoothstep(.22, .5, uBoca);
  vec3 dentro = mix(vec3(.20, .075, .075), vec3(.74, .66, .61), dientes * .85);
  dentro = mix(dentro, vec3(.46, .20, .20), smoothstep(.62, 1., prof) * .55);
  foto = mix(foto, dentro, hueco);

  // Ropa: todo menos la cara y el cuello alto de la foto original
  float cara = 1. - smoothstep(.80, 1.06, length((fuera - vec2(412., 318.)) / vec2(132., 186.)));
  vec3 ropa = mix(prenda(uAntes, fuera, uAjAntes), prenda(uAhora, fuera, uAjAhora), uMezcla);
  gl_FragColor = vec4(mix(mix(ropa, foto, cara), viva, uViva), 1.);
}`;

// Busca el desplazamiento y la escala con los que la cara de la foto nueva cae sobre la original.
export function alinear(base, nueva) {
  const W = 156, H = 208, lee = im => {
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
    return g;
  };
  const a = lee(base), b = lee(nueva), cx = 412 / 6, cy = 330 / 6;
  let mejor = { error: Infinity };
  const prueba = (dx, dy, z) => {
    let s = 0, n = 0;
    for (let y = 34; y < 82; y += 1) for (let x = 50; x < 88; x += 1) {
      const u = (x - cx) * z + cx + dx, w = (y - cy) * z + cy + dy, i = Math.floor(u), j = Math.floor(w);
      if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) { s += 60; n++; continue; }
      const f = u - i, g = w - j, k = j * W + i;
      s += Math.abs((b[k] * (1 - f) + b[k + 1] * f) * (1 - g) + (b[k + W] * (1 - f) + b[k + W + 1] * f) * g - a[y * W + x]); n++;
    }
    if (s / n < mejor.error) mejor = { error: s / n, dx, dy, z };
  };
  for (let z = .88; z <= 1.13; z += .04) for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) prueba(dx, dy, z);
  for (const paso of [1, .5, .25, .1]) { const m = mejor; for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) prueba(m.dx + i * paso, m.dy + j * paso, m.z + k * paso * .02); }
  return { ajuste: [mejor.dx * 6, mejor.dy * 6, mejor.z], error: mejor.error };
}

const GESTOS = {   // sonrisa, ceja
  tranquila: [.15, 0], alegre: [.9, .35], picara: [.65, .8], tierna: [.45, .25], preocupada: [-.45, .55], seria: [-.3, -.35]
};

export function darVida(lienzo, foto) {
  const gl = lienzo.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return null;
  const pr = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, VERTICES], [gl.FRAGMENT_SHADER, PIXELES]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { console.warn(gl.getShaderInfoLog(s)); return null; }
  }
  gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = new Proxy({}, { get: (c, n) => c[n] ?? (c[n] = gl.getUniformLocation(pr, n)) });
  const textura = (im, i) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    return t;
  };
  const propia = { t: textura(foto, 0), aj: [0, 0, 1] };
  // Cada clip guarda su textura y solo se sube a la GPU cuando cambia el fotograma
  function capa(c, i) {
    gl.activeTexture(gl.TEXTURE0 + i);
    if (!c.t) { c.t = textura(Object.assign(document.createElement('canvas'), { width: 2, height: 2 }), i); c.en = -1; }
    gl.bindTexture(gl.TEXTURE_2D, c.t);
    if (c.v.currentTime !== c.en && c.v.readyState >= 2 && !c.v.seeking) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.v); c.en = c.v.currentTime; }
  }
  let antes = propia, ahora = propia, mezcla = 1, escena = null, baile = null, baila = 0;
  const e = { boca: 0, ancha: 0, sonrisa: .15, ceja: 0, mx: 0, my: 0, giro: 0, lado: 0 }, meta = { sonrisa: .15, ceja: 0, mx: 0, my: 0 };
  let parpadeo = -1, proximo = 1.5, proximaMirada = 2, estado = 'inicio', fijo = null, previo = 0, nitidez = 2, lentos = 0, cara = null, presencia = 0;
  const hacia = (k, v, ritmo, dt) => { e[k] += (v - e[k]) * (1 - Math.exp(-ritmo * dt)); };

  function pintar(ms, boca = 0, ancha = 0) {
    const t = ms / 1000, dt = Math.min(.1, t - previo || .016); previo = t;
    lentos = dt > .045 ? lentos + 1 : Math.max(0, lentos - 1);
    if (lentos > 25 && nitidez > 1) { nitidez = 1; lentos = 0; }   // móvil justo de potencia: menos resolución, más fluidez
    const w = Math.round(lienzo.clientWidth * Math.min(nitidez, devicePixelRatio || 1)), h = Math.round(lienzo.clientHeight * Math.min(nitidez, devicePixelRatio || 1));
    if (!w || !h) return;
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    gl.viewport(0, 0, w, h);

    if (t > proximo) { parpadeo = t; proximo = t + (Math.random() < .15 ? .35 : 2.2 + Math.random() * 3.8); }
    const k = (t - parpadeo) / .24, cierre = k >= 0 && k < 1 ? Math.sin(Math.PI * Math.min(1, k < .4 ? k / .8 : .5 + (k - .4) / 1.2)) : 0;
    if (t > proximaMirada) {   // te mira casi siempre; al pensar, se le va la vista
      const lejos = estado === 'piensa' ? 1 : Math.random() < .25 ? .5 : 0;
      meta.mx = (Math.random() - .5) * 2 * lejos + (Math.random() - .5) * .25; meta.my = estado === 'piensa' ? .7 : (Math.random() - .5) * .3 * lejos;
      proximaMirada = t + (lejos ? .6 + Math.random() * .9 : 1.2 + Math.random() * 2.6);
    }
    const habla = estado === 'habla' ? 1 : .55;
    hacia('boca', boca, boca > e.boca ? 28 : 16, dt); hacia('ancha', ancha, 10, dt);
    hacia('sonrisa', meta.sonrisa, 2.2, dt); hacia('ceja', meta.ceja + (estado === 'habla' ? e.boca * .35 : 0), 5, dt);
    hacia('mx', meta.mx, 22, dt); hacia('my', meta.my, 22, dt);
    hacia('giro', (Math.sin(t * .53) * .009 + Math.sin(t * 1.27 + 1) * .005) * habla * 1.5 + (estado === 'escucha' ? .013 : 0), 3, dt);
    hacia('lado', (Math.sin(t * .41 + 2) + Math.sin(t * .97) * .5) * habla + e.mx * .5, 3, dt);
    if (mezcla < 1) mezcla = Math.min(1, mezcla + dt / 1.4);

    // Su cara en movimiento solo encaja con la ropa de la foto original
    const f = cara && escena && cara.lista && !fijo ? cara.tic(ms, boca, ancha) : null;
    presencia = !f ? 0 : (antes === propia ? 1 - mezcla : 0) + (ahora === propia ? mezcla : 0);
    if (f && presencia > 0) {
      capa(f.nuevo, 4); if (f.viejo) capa(f.viejo, 3);
      const viejo = f.viejo || f.nuevo;
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, viejo.t);
      gl.uniform2f(u.uTc0, viejo.v.videoWidth, viejo.v.videoHeight); gl.uniform2f(u.uTc1, f.nuevo.v.videoWidth, f.nuevo.v.videoHeight);
      gl.uniform1f(u.uCruce, f.viejo ? f.cruce : 1); gl.uniform4f(u.uBocas, ...f.bocas.slice(0, 4)); gl.uniform1f(u.uB4, f.bocas[4]);
    }
    if (presencia > 0) {   // como en una videollamada: la imagen nunca está clavada del todo
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, escena); gl.uniform1i(u.uEscena, 5);
      baila = Math.max(0, Math.min(1, baila + (baile && baile.suena ? dt : -dt) / .35));
      if (baila > 0) { capa(baile, 6); gl.uniform1i(u.uBaile, 6); } else if (baile && !baile.suena) baile = null;
      const z = Math.max(w / ESCENA.ancho, h / ESCENA.alto) * (1.035 + .012 * Math.sin(t * .23)), vw = w / z, vh = h / z;
      const x = Math.min(ESCENA.ancho - vw, ESCENA.centro - vw / 2 + Math.sin(t * .31) * 4 + Math.sin(t * .83) * 1.3), y = (ESCENA.alto - vh) * .3 + Math.sin(t * .27 + 1) * 3 + Math.sin(t * .71) * 1.1;
      gl.uniform4f(u.uMarcoE, Math.max(0, x), Math.max(0, Math.min(ESCENA.alto - vh, y)), vw, vh);
      gl.uniform4f(u.uCab, ...ESCENA.cabeza, ESCENA.mesa); gl.uniform2f(u.uTamE, ESCENA.ancho, ESCENA.alto);
    }
    gl.uniform1f(u.uBaila, baila);
    gl.uniform1f(u.uViva, presencia); gl.uniform1i(u.uC0, 3); gl.uniform1i(u.uC1, 4);
    gl.uniform1f(u.uHombros, (Math.sin(t * .63 + .6) * 3.2 + Math.sin(t * .37) * 2.6) * presencia);

    const z = Math.max(w / ANCHO, h / ALTO), vw = w / z, vh = h / z;   // como object-fit:cover, sin enseñar los bordes
    const px = Math.max(0, Math.min(ANCHO - vw, 440 - vw / 2)), py = (ALTO - vh) * .12;
    const g = fijo || { boca: e.boca, ancha: e.ancha, cierre, aliento: Math.sin(t * 1.5) * .5 + .5, giro: e.giro, lado: e.lado, sonrisa: e.sonrisa, ceja: e.ceja, mx: e.mx, my: e.my };
    gl.uniform4f(u.uMarco, px + 6, py + 6, vw - 12, vh - 12);
    gl.uniform1f(u.uT, fijo ? 0 : t); gl.uniform1f(u.uBoca, g.boca); gl.uniform1f(u.uAncha, g.ancha); gl.uniform1f(u.uCierre, g.cierre);
    gl.uniform1f(u.uAliento, g.aliento * (1 + presencia * .5)); gl.uniform1f(u.uGiro, g.giro); gl.uniform1f(u.uLado, g.lado); gl.uniform1f(u.uSonrisa, g.sonrisa);
    gl.uniform1f(u.uCeja, g.ceja); gl.uniform2f(u.uMira, g.mx, g.my); gl.uniform1f(u.uMezcla, mezcla * mezcla * (3 - 2 * mezcla));
    gl.uniform3fv(u.uAjAntes, antes.aj); gl.uniform3fv(u.uAjAhora, ahora.aj);
    [propia, antes, ahora].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x.t); });
    gl.uniform1i(u.uFoto, 0); gl.uniform1i(u.uAntes, 1); gl.uniform1i(u.uAhora, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return {
    pintar,
    ponerCara(c, foto) { cara = c; escena = textura(foto, 5); },
    // El baile sustituye al fotograma entero mientras el vídeo suena; false si ahora no se la ve en el escritorio
    bailar(v) { if (presencia < 1) return false; baile = { v, suena: true }; return true; },
    parar() { if (baile) baile.suena = false; },
    despedida() { if (cara) cara.despedida(); },
    get enEscritorio() { return presencia === 1; },
    estado(x) { if (cara) cara.estado(x); if (x !== estado) { estado = x; proximaMirada = 0; } },
    animo(a) { if (cara) cara.animo(a); const g = GESTOS[a] || GESTOS.tranquila; meta.sonrisa = g[0]; meta.ceja = g[1]; },
    // Devuelve false si la foto no encaja con su cara; entonces se queda como estaba.
    vestir(im) {
      let nueva = propia;
      if (im) {
        const { ajuste, error } = alinear(foto, im);
        if (error > 22) return false;
        nueva = { t: textura(im, 2), aj: ajuste };
      }
      const vieja = antes;
      antes = ahora; ahora = nueva; mezcla = 0;
      if (vieja !== propia && vieja !== antes) gl.deleteTexture(vieja.t);
      return true;
    },
    fijar(x) { fijo = x; }
  };
}
