/**
 * Copia de public/assets/anastasia-viva.js (rama claude/great-darwin-or9n26) con las medidas de Valentina. Los cambios de fondo, allí.
 * Pinta a Valentina en la GPU, de pie en su cuarto (medios/foto.jpg, 810 × 1200).
 * La cabeza sale de clips ya dibujados (cara.js) y esto le añade respiración, hombros y el leve vaivén de una cámara.
 * Cuando baila, saluda o hace un gesto con las manos, el fotograma entero sale de un vídeo que empieza y acaba en esa misma foto.
 */
// Tamaño de la foto, recorte de la cabeza (x, y, lado), altura a la que empieza la mesa y centro del encuadre. Aquí no hay mesa: queda fuera. Los mismos números, divididos entre 1,5, están en valentina/retrato/clips.py
export const ESCENA = { ancho: 810, alto: 1200, cabeza: [132, 99, 540], mesa: 1500, centro: 400 };

const VERTICES = `attribute vec2 a; varying vec2 v; void main(){ v = a * .5 + .5; v.y = 1. - v.y; gl_Position = vec4(a, 0., 1.); }`;
const PIXELES = `
precision highp float;
varying vec2 v;
uniform sampler2D uFoto, uCuerpo, uC0, uC1;   // la foto, el vídeo de cuerpo entero, y la cabeza: clip que se va y clip que llega
uniform vec4 uMarco, uCab;        // lo que se ve de la foto (x, y, ancho, alto); cabeza: x, y, lado y altura de la mesa
uniform vec2 uTam, uTc0, uTc1;    // tamaño de la foto y de los clips
uniform float uAliento, uHombros, uCara, uCruce, uB4, uEntero;
uniform vec4 uBocas;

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

void main() {
  vec2 p = uMarco.xy + v * uMarco.zw;
  if (uEntero > .999) { gl_FragColor = vec4(texture2D(uCuerpo, p / uTam).rgb, 1.); return; }

  // El cuerpo se mide en lados de cabeza desde su esquina: el pecho sube al respirar y los hombros acompañan; la mesa y el fondo no
  vec2 o = (p - uCab.xy) / uCab.z, d = vec2(0.);
  float mesa = (uCab.w - uCab.y) / uCab.z, suyo = (1. - smoothstep(mesa - .33, mesa, o.y)) * (1. - smoothstep(.58, .83, abs(o.x - .5)));
  d.y += uAliento * .0096 * smoothstep(.79, 1.23, o.y);
  d.x += uHombros * .0019 * smoothstep(.97, 1.43, o.y) - (o.x - .5) * uAliento * .006 * smoothstep(.89, 1.35, o.y);
  p += d * uCab.z * suyo * (1. - uEntero);

  vec3 c = texture2D(uFoto, p / uTam).rgb;
  vec2 l = (p - uCab.xy) * (512. / uCab.z);
  float borde = min(min(l.x, 512. - l.x), min(l.y, 512. - l.y));
  if (borde > 4. && uCara > .001) {
    vec3 k = cabezaDe(uC1, uTc1, l, step(800., uTc1.x));
    if (uCruce < .999) k = mix(cabezaDe(uC0, uTc0, l, step(800., uTc0.x)), k, uCruce);
    c = mix(c, k, smoothstep(4., 48., borde) * uCara);
  }
  if (uEntero > .001) c = mix(c, texture2D(uCuerpo, p / uTam).rgb, uEntero);
  gl_FragColor = vec4(c, 1.);
}`;

/** lienzo: donde se la ve. velo: un canvas encima, para que un cambio de ropa se funda con lo que había. */
export function darVida(lienzo, velo) {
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
  const sitio = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(sitio); gl.vertexAttribPointer(sitio, 2, gl.FLOAT, false, 0, 0);
  const u = new Proxy({}, { get: (c, n) => c[n] ?? (c[n] = gl.getUniformLocation(pr, n)) });
  ['uFoto', 'uCuerpo', 'uC0', 'uC1'].forEach((n, i) => gl.uniform1i(u[n], i));
  const negro = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
  const textura = im => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    return t;
  };
  const vacia = textura(negro);
  // Cada clip guarda su textura y solo se sube a la GPU cuando cambia el fotograma
  function capa(c, i) {
    if (!c.t) { c.t = textura(negro); c.en = -1; }
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, c.t);
    if (c.v.currentTime !== c.en && c.v.readyState >= 2 && !c.v.seeking) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.v); c.en = c.v.currentTime; }
  }
  const soltar = c => { if (c && c.t) { gl.deleteTexture(c.t); c.t = null; } };

  let foto = null, cara = null, hayCara = 0, cuerpo = null, entero = 0, siguiente = null, previo = 0, nitidez = 2, lentos = 0;

  function vestir({ foto: f, cara: c }) {
    if (foto) {   // foto fija de lo último que se ha visto, encima, que se va borrando
      velo.width = lienzo.width; velo.height = lienzo.height; velo.getContext('2d').drawImage(lienzo, 0, 0);
      velo.style.transition = 'none'; velo.style.opacity = 1; void velo.offsetWidth; velo.style.transition = 'opacity .9s'; velo.style.opacity = 0;
      gl.deleteTexture(foto); if (cara) { cara.clips().forEach(soltar); cara.cerrar(); }
    }
    foto = textura(f); cara = c; hayCara = c ? 1 : 0;
  }

  function pintar(ms, boca = 0, ancha = 0) {
    const t = ms / 1000, dt = Math.min(.1, t - previo || .016); previo = t;
    lentos = dt > .045 ? lentos + 1 : Math.max(0, lentos - 1);
    if (lentos > 25 && nitidez > 1) { nitidez = 1; lentos = 0; }   // móvil justo de potencia: menos resolución, más fluidez
    const w = Math.round(lienzo.clientWidth * Math.min(nitidez, devicePixelRatio || 1)), h = Math.round(lienzo.clientHeight * Math.min(nitidez, devicePixelRatio || 1));
    if (siguiente && !w) { vestir(siguiente); siguiente = null; }
    if (!w || !h || (!foto && !siguiente)) return;
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    gl.viewport(0, 0, w, h);
    if (!foto) { vestir(siguiente); siguiente = null; }

    const f = cara && cara.lista ? cara.tic(ms, boca, ancha) : null;
    hayCara = Math.max(0, Math.min(1, hayCara + (f ? dt : -dt) / .4));
    if (f) {
      const viejo = f.viejo || f.nuevo;
      capa(viejo, 2); capa(f.nuevo, 3);
      gl.uniform2f(u.uTc0, viejo.v.videoWidth, viejo.v.videoHeight); gl.uniform2f(u.uTc1, f.nuevo.v.videoWidth, f.nuevo.v.videoHeight);
      gl.uniform1f(u.uCruce, f.viejo ? f.cruce : 1); gl.uniform4f(u.uBocas, ...f.bocas.slice(0, 4)); gl.uniform1f(u.uB4, f.bocas[4]);
    }
    entero = Math.max(0, Math.min(1, entero + (cuerpo && cuerpo.sigue ? dt : -dt) / .3));
    if (cuerpo && entero > 0) capa(cuerpo, 1);
    else {
      if (cuerpo && !cuerpo.sigue) { soltar(cuerpo); cuerpo = null; }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vacia);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, foto);

    // Como en una videollamada, la imagen nunca está clavada del todo. Recorta como object-fit:cover, sin enseñar los bordes
    const { ancho, alto, centro } = ESCENA, z = Math.max(w / ancho, h / alto) * (1.035 + .012 * Math.sin(t * .23)), vw = w / z, vh = h / z;
    const x = centro - vw / 2 + Math.sin(t * .31) * 4 + Math.sin(t * .83) * 1.3, y = (alto - vh) * .3 + Math.sin(t * .27 + 1) * 3 + Math.sin(t * .71) * 1.1;
    gl.uniform4f(u.uMarco, Math.max(0, Math.min(ancho - vw, x)), Math.max(0, Math.min(alto - vh, y)), vw, vh);
    gl.uniform4f(u.uCab, ...ESCENA.cabeza, ESCENA.mesa); gl.uniform2f(u.uTam, ancho, alto);
    gl.uniform1f(u.uAliento, (Math.sin(t * 1.5) * .5 + .5) * 1.5); gl.uniform1f(u.uHombros, Math.sin(t * .63 + .6) * 3.2 + Math.sin(t * .37) * 2.6);
    gl.uniform1f(u.uCara, hayCara); gl.uniform1f(u.uEntero, entero);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (siguiente) { vestir(siguiente); siguiente = null; }   // justo después de pintar, que es cuando se puede copiar el lienzo
  }
  return {
    pintar,
    // conjunto: { foto, cara }. Sin cara se ve la foto respirando.
    vestir(conjunto) { if (siguiente && siguiente.cara) siguiente.cara.cerrar(); siguiente = conjunto; },
    estado(x) { if (cara) cara.estado(x); },
    animo(a) { if (cara) cara.animo(a); },
    despedida() { if (cara) cara.despedida(); },
    // Un vídeo de cuerpo entero sustituye al fotograma mientras no se pare
    poner(v) { if (cuerpo) soltar(cuerpo); cuerpo = { v, sigue: true }; },
    parar() { if (cuerpo) cuerpo.sigue = false; },
    get deCuerpoEntero() { return !!cuerpo && cuerpo.sigue; }
  };
}
