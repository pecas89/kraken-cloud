/**
 * La casa en 3D: un paseo por dentro. La construye deploy/estudio/casa3d con Blender y aquí solo se pinta: la luz ya viene horneada
 * en una imagen por zona, así que va fluida en el móvil. Blender usa (x este, y norte, z arriba); three.js, (x, z, -y).
 */
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, BackSide, EquirectangularReflectionMapping, Group, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  MirroredRepeatWrapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Raycaster, Scene, ShaderChunk, ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer, GLTFLoader, HDRLoader, MeshoptDecoder
} from '/assets/casa3d/three.min.js?v=1';

const D = '/assets/casa3d/', V = '?v=1', OJOS = 1.62, ARRIBA = 3.62;
const v3 = (x, y, z) => new Vector3(x, z, -y);
/** Sitios: dónde te pones, adónde miras (coordenadas de Blender) y en qué planta. */
export const SITIOS = {
  entrada: { nombre: 'Entrada', a: [0, -18.6], mira: [0, 2, 3.1] },
  salon: { nombre: 'Salón', a: [0, 1.4], mira: [0, 9.5, 2.0] },
  cocina: { nombre: 'Cocina', a: [8.3, 4.6], mira: [12.4, 8.2, 1.2] },
  estudio: { nombre: 'Estudio', a: [-8.3, 6.6], mira: [-12.6, 10.2, 1.3] },
  cine: { nombre: 'Cine', a: [-8.1, .7], mira: [-15.4, 3.2, 1.6] },
  terraza: { nombre: 'Terraza', a: [-6.6, -3.2], mira: [-11.4, -7.6, .6] },
  suite: { nombre: 'Tu suite', a: [10.8, 4.1], mira: [16.6, 2.2, 4.5], alto: true },
  anastasia: { nombre: 'Anastasia', a: [-14.0, 4.0], mira: [-10.0, 1.7, 4.4], alto: true },
  chiara: { nombre: 'Chiara', a: [-19.0, 4.0], mira: [-23.0, 1.7, 4.4], alto: true },
  valentina: { nombre: 'Valentina', a: [-14.0, 7.0], mira: [-10.0, 9.4, 4.4], alto: true },
  fiona: { nombre: 'Fiona', a: [-19.0, 7.0], mira: [-23.0, 9.4, 4.4], alto: true },
  amira: { nombre: 'Amira', a: [14.0, 7.0], mira: [10.0, 9.4, 4.4], alto: true },
  lucero: { nombre: 'Lucero', a: [19.0, 7.0], mira: [23.0, 9.4, 4.4], alto: true }
};
/** Cuartos, en orden: planta, x0, x1, y0, y1, nombre y, si tiene botón, su sitio. */
const CUARTOS = [
  [0, -7.2, 7.2, 0, 11.2, 'Salón', 'salon'], [0, 7.2, 15.8, 0, 11.2, 'Cocina', 'cocina'], [0, -15.8, -7.2, 5.6, 11.2, 'Estudio', 'estudio'], [0, -15.8, -7.2, 0, 5.6, 'Cine', 'cine'], [0, -20, -5.6, -12, 0, 'Terraza', 'terraza'], [0, -60, 60, -14, 0, 'Piscina', ''], [0, -60, 60, -60, -14, 'Entrada', 'entrada'],
  [1, -14.6, -9.2, 0, 4.75, 'Habitación de Anastasia', 'anastasia'], [1, -24, -18.4, 0, 4.75, 'Habitación de Chiara', 'chiara'], [1, -14.6, -9.2, 6.25, 11, 'Habitación de Valentina', 'valentina'], [1, -24, -18.4, 6.25, 11, 'Habitación de Fiona', 'fiona'], [1, 9.2, 14.6, 6.25, 11, 'Habitación de Amira', 'amira'], [1, 18.4, 24, 6.25, 11, 'Habitación de Lucero', 'lucero'],
  [1, 9.2, 17.6, 0, 4.75, 'Tu suite', 'suite'], [1, 17.6, 20.6, 0, 4.75, 'Tu vestidor', 'suite'], [1, 20.6, 24, 0, 4.75, 'Tu baño', 'suite'], [1, -18.4, -14.6, 0, 11, 'Baño', ''], [1, 14.6, 18.4, 6.25, 11, 'Baño', ''], [1, -9.2, 9.2, 0, 11, 'Galería', ''], [1, -24, 24, 0, 11, 'Pasillo', ''], [1, -60, 60, -9, 0, 'Balcón', '']
];
const ASCENSORES = [{ x: -6.3, y: 5.45, abajo: [-5.3, 5.5], arriba: [-8.1, 5.45] }, { x: 6.3, y: 9.05, abajo: [5.2, 8.7], arriba: [8.1, 9.05] }];
const LUZ = { salon: 1, muebles: 1, cocina: 1, alas: 1, dorm_o: 1, dorm_e: 1, fuera: 1, jardin: 1 };

const RUIDO = `float azar(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y); }`;
const FUEGO = () => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { t: { value: 0 }, grande: { value: 1 } },
  vertexShader: `varying vec2 u; varying float s; void main(){ u = uv; vec4 w = modelMatrix * vec4(position, 1.); s = floor(w.x * 7. + w.z * 5.); gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform float t, grande; varying vec2 u; varying float s; ${RUIDO}
    void main(){ vec2 p = u; float k = mix(.35, 1., grande); p.x += (ruido(vec2(s + p.x * 3., p.y * 2.5 - t * 1.9 * k)) - .5) * .55 * p.y;
      float ancho = mix(.5, .02, pow(p.y, .75)), d = abs(p.x - .5) / ancho, n = ruido(vec2(p.x * 6. + s, p.y * 4. - t * 3.2 * k)); float f = smoothstep(1., .15, d) * smoothstep(1., .35, p.y + n * .35 * grande) * smoothstep(0., .12, p.y);
      gl_FragColor = vec4(mix(vec3(1., .25, .03), vec3(1., .82, .42), smoothstep(.2, .95, f * (1.15 - p.y * .7))) * f * mix(1.6, 2.2, grande), 1.); }`
});
const AGUA = reflejo => new ShaderMaterial({
  transparent: true, uniforms: { t: { value: 0 }, cielo: { value: reflejo } },
  vertexShader: `varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
  fragmentShader: `uniform float t; uniform sampler2D cielo; varying vec3 w; ${RUIDO}
    void main(){ vec2 p = w.xz; vec2 a = vec2(ruido(p * 1.7 + t * .35), ruido(p * 1.7 + 19. - t * .3)) - .5, b = vec2(ruido(p * 4.3 - t * .6), ruido(p * 4.3 + 7. + t * .5)) - .5; vec3 n = normalize(vec3(a.x * .10 + b.x * .06, 1., a.y * .10 + b.y * .06));
      vec3 v = normalize(w - cameraPosition), r = reflect(v, n); vec2 e = vec2(atan(r.z, r.x) * .15915494 + .5, asin(clamp(r.y, -1., 1.)) * .31830989 + .5); float f = .03 + .97 * pow(1. - max(0., dot(-v, n)), 5.);
      float c = pow(1. - abs(ruido(p * 2.2 + b * 1.6 + t * .25) * 2. - 1.), 5.) * .35; vec3 q = texture2D(cielo, e).rgb;
      gl_FragColor = vec4(mix(vec3(.02, .30, .36) + vec3(.35, .8, .8) * c, min(q, vec3(3.)), f), mix(.30, .96, f) + c * .2);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});

export async function abrirCasa({ lienzo, alAvanzar, alLlegar, alAndar }) {
  const gl = new WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
  gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = .92; gl.outputColorSpace = SRGBColorSpace;
  const escena = new Scene(), camara = new PerspectiveCamera(66, 1, .05, 400), yo = new Group(); yo.add(camara); escena.add(yo); escena.background = new Color(.004, .008, .02);

  // --- Cargar, avisando de cómo va
  let hechos = 0, total = 1; const cuenta = p => { total++; return p.then(x => { hechos++; alAvanzar(hechos / total); return x; }); };
  const datos = await (await fetch(D + 'casa.json' + V)).json(), imagenes = new TextureLoader(), textura = f => cuenta(imagenes.loadAsync(D + f + V));
  const usadas = [...new Set(Object.values(datos.materiales).map(m => m.textura).filter(Boolean))];
  const [glb, cieloFuera, cieloDentro, ...resto] = await Promise.all([
    cuenta(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(D + 'casa.glb' + V)), cuenta(new HDRLoader().loadAsync(D + 'reflejo_fuera.hdr' + V)), cuenta(new HDRLoader().loadAsync(D + 'reflejo_salon.hdr' + V)),
    ...usadas.map(t => textura(t + '.webp')), ...Object.keys(LUZ).map(z => textura(`luz_${z}.webp`))
  ]);
  const mapas = Object.fromEntries(usadas.map((t, i) => [t, resto[i]])), luces = Object.fromEntries(Object.keys(LUZ).map((z, i) => [z, resto[usadas.length + i]]));
  for (const t of Object.values(mapas)) { t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = MirroredRepeatWrapping; t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy()); t.flipY = false; }
  for (const t of Object.values(luces)) { t.colorSpace = SRGBColorSpace; t.channel = 1; t.flipY = false; }
  const pmrem = new PMREMGenerator(gl); for (const c of [cieloFuera, cieloDentro]) c.mapping = EquirectangularReflectionMapping;
  const brilloFuera = pmrem.fromEquirectangular(cieloFuera).texture, brilloDentro = pmrem.fromEquirectangular(cieloDentro).texture;

  // --- Materiales: el nombre viene de Blender, «base@zona»
  const hechosM = {}, animados = [], soloBrillo = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', ShaderChunk.lights_fragment_maps.replace(/iblIrradiance \+= getIBLIrradiance\([^;]*;/, '')); };   // la luz difusa ya está horneada: del entorno, solo el reflejo
  function material(nombre) {
    if (hechosM[nombre]) return hechosM[nombre];
    const [base, zona] = nombre.split('@'), d = datos.materiales[base], color = new Color().setRGB(...d.color, LinearSRGBColorSpace), fuera = zona === 'fuera' || zona === 'jardin'; let m;
    if (base === 'agua') { m = AGUA(cieloFuera); animados.push(m); }
    else if (base === 'fuego') { m = FUEGO(); animados.push(m); }
    else if (base === 'pantalla') m = new MeshBasicMaterial({ map: pantallaDeTrading(), toneMapped: false, side: DoubleSide });
    else if (base === 'cine') m = new MeshBasicMaterial({ map: mapas.ciudad, toneMapped: false, side: DoubleSide });
    else if (d.brilla) m = new MeshBasicMaterial({ color: base === 'estrella' ? new Color(.85, .92, 1) : base === 'ventana_luz' ? new Color(.95, .66, .38) : new Color(1, .84, .60), side: DoubleSide, toneMapped: false });
    else if (base === 'cristal') m = new MeshStandardMaterial({ color: 0x9fb4bd, transparent: true, opacity: .10, roughness: .03, metalness: .2, envMap: fuera ? brilloFuera : brilloDentro, envMapIntensity: .9, side: DoubleSide, depthWrite: false });
    else {
      if (d.textura && !(d.color[0] === 1 && d.color[1] === 1)) color.multiplyScalar(1.25);
      m = new MeshStandardMaterial({ color, map: d.textura ? mapas[d.textura] : null, roughness: d.rugoso, metalness: d.metal, lightMap: luces[zona], lightMapIntensity: datos.luz[zona] * Math.PI, envMap: fuera ? brilloFuera : brilloDentro, envMapIntensity: d.metal ? 1.1 : d.rugoso < .5 ? .55 : .18, side: DoubleSide });
      m.onBeforeCompile = base !== 'cesped' ? soloBrillo : k => { soloBrillo(k);      // el césped del norte acaba en un borde: detrás, la ladera y la ciudad
        k.vertexShader = k.vertexShader.replace('#include <common>', '#include <common>\nvarying float sur;').replace('#include <begin_vertex>', '#include <begin_vertex>\nsur = (modelMatrix * vec4(position, 1.)).z;'); k.fragmentShader = k.fragmentShader.replace('#include <common>', '#include <common>\nvarying float sur;').replace('void main() {', 'void main() {\n  if (sur < -21.) discard;'); };
    }
    return hechosM[nombre] = m;
  }
  glb.scene.traverse(o => { if (o.isMesh) { o.material = material(o.material.name); if (/llamita/.test(o.name) || /llamita/.test(o.parent && o.parent.name)) { o.material = o.material.clone(); o.material.uniforms.grande.value = .1; animados.push(o.material); } if (o.material.transparent) o.renderOrder = 2; } });
  escena.add(glb.scene);

  // --- Cielo, ciudad y resplandores
  const estrellas = new BufferGeometry(), pe = []; for (let i = 0; i < 1500; i++) { const a = Math.random() * 6.283, h = Math.asin(.06 + .94 * Math.random()), R = 330; pe.push(R * Math.cos(h) * Math.cos(a), R * Math.sin(h), R * Math.cos(h) * Math.sin(a)); }
  estrellas.setAttribute('position', new BufferAttribute(new Float32Array(pe), 3));
  escena.add(new Points(estrellas, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: `varying float b; void main(){ b = fract(sin(dot(position.xz, vec2(12.9, 78.2))) * 4375.5); gl_PointSize = 1. + 2.2 * b * b * b * 2.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying float b; void main(){ gl_FragColor = vec4(vec3(.8, .88, 1.) * (.25 + .75 * b) * smoothstep(.5, .1, length(gl_PointCoord - .5)), 1.); }` })));
  const boveda = new Mesh(new SphereGeometry(350, 48, 24), new ShaderMaterial({ side: BackSide, depthWrite: false, vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec3 d; void main(){ vec3 q = normalize(d); vec3 c = mix(vec3(.012, .021, .080), vec3(.003, .007, .030), pow(max(0., q.y), .55)) * smoothstep(-.10, .0, q.y); float l = dot(q, normalize(vec3(.62, .46, .64))); c += vec3(1.05, 1., .9) * smoothstep(.99962, .99978, l) + vec3(.10, .13, .22) * pow(max(0., l), 220.) * .8 + vec3(.02, .03, .06) * pow(max(0., l), 14.); gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    }` })); boveda.renderOrder = -2; escena.add(boveda);
  // La costa iluminada, al norte: la foto va dos veces, en espejo, y se funde arriba con el cielo
  const fondo = new Mesh(new CylinderGeometry(190, 190, 124, 60, 1, true, Math.PI * .5, Math.PI), new ShaderMaterial({ side: BackSide, transparent: true, depthWrite: false, uniforms: { m: { value: mapas.ciudad } }, vertexShader: `varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform sampler2D m; varying vec2 u; void main(){ vec3 c = texture2D(m, vec2(u.x * 2., 1. - u.y)).rgb; float a = smoothstep(.86, .50, u.y) * smoothstep(0., .10, u.y) * smoothstep(0., .06, u.x) * smoothstep(1., .94, u.x); gl_FragColor = vec4(c * 1.35, a);
    #include <colorspace_fragment>
    }` }));
  fondo.position.y = 17; fondo.renderOrder = -1; escena.add(fondo);
  const halo = document.createElement('canvas'); halo.width = halo.height = 64; { const c = halo.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,205,140,.85)'); g.addColorStop(.18, 'rgba(255,180,100,.32)'); g.addColorStop(.5, 'rgba(255,160,80,.08)'); g.addColorStop(1, 'rgba(255,150,70,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
  const gh = new BufferGeometry(); gh.setAttribute('position', new BufferAttribute(new Float32Array(datos.halos.flatMap(([x, y, z]) => [x, z, -y])), 3)); gh.setAttribute('tam', new BufferAttribute(new Float32Array(datos.halos.map(h => h[3])), 1));
  const halos = new Points(gh, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { m: { value: new CanvasTexture(halo) }, alto: { value: 800 }, t: { value: 0 } }, vertexShader: `attribute float tam; uniform float alto, t; varying float k; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); float d = max(.3, -p.z); k = min(1., d / 1.2) * (tam < .31 ? .75 + .25 * sin(t * 9. + position.x * 40.) * sin(t * 5.3 + position.z * 31.) : 1.); gl_PointSize = min(180., tam * alto / d); gl_Position = projectionMatrix * p; }`, fragmentShader: `uniform sampler2D m; varying float k; void main(){ gl_FragColor = texture2D(m, gl_PointCoord) * k; }` })); halos.renderOrder = 5; escena.add(halos);

  // --- Ella: una figura recortada que siempre te mira, con su sombra en el suelo
  const sombra = document.createElement('canvas'); sombra.width = sombra.height = 64; { const c = sombra.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(20,12,6,.62)'); g.addColorStop(.45, 'rgba(20,12,6,.30)'); g.addColorStop(1, 'rgba(20,12,6,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); } const mapaSombra = new CanvasTexture(sombra);
  const gente = [];
  function ponerPersona({ id, nombre, imagen, a, alto = 1.72, planta = 0 }) {
    const t = imagenes.load(imagen + V, x => { m.scale.set(alto * x.image.width / x.image.height, alto, 1); }); t.colorSpace = SRGBColorSpace;
    const m = new Mesh(new PlaneGeometry(1, 1, 1, 24).translate(0, .5, 0), new MeshBasicMaterial({ map: t, transparent: true, alphaTest: .35, color: new Color(1.0, .90, .78) })), reloj = { value: 0 };
    m.material.onBeforeCompile = k => { k.uniforms.t = reloj; k.vertexShader = k.vertexShader.replace('#include <common>', '#include <common>\nuniform float t;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += (sin(t * .7) * .012 + sin(t * .31 + 1.) * .008) * uv.y * uv.y; transformed.y += sin(t * 1.5) * .0022 * smoothstep(.45, .75, uv.y);'); };      // respira y se balancea
    animados.push({ uniforms: { t: reloj } }); m.position.copy(v3(a[0], a[1], planta)); m.renderOrder = 1; escena.add(m); const z = new Mesh(new PlaneGeometry(1.05, .72).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: mapaSombra, transparent: true, depthWrite: false, toneMapped: false })); z.position.copy(v3(a[0], a[1], planta + .035)); escena.add(z); gente.push({ id, nombre, m, a, planta, z });
  }
  function quitarPersona(id) { const i = gente.findIndex(g => g.id === id); if (i < 0) return; const [g] = gente.splice(i, 1); escena.remove(g.m, g.z); if (g.m.material.map) g.m.material.map.dispose(); g.m.material.dispose(); g.m.geometry.dispose(); }
  function moverPersona(p) { quitarPersona(p.id); ponerPersona(p); }

  // --- Andar: por dónde se puede y el camino más corto
  const plantas = datos.andar.map(p => ({ ...p, w: p.filas[0].length, h: p.filas.length })), celda = (p, x, y) => [Math.floor((x - p.x) / p.paso), Math.floor((y - p.y) / p.paso)], libre = (p, i, j) => i >= 0 && j >= 0 && i < p.w && j < p.h && p.filas[j][i] === '1', centro = (p, i, j) => [p.x + (i + .5) * p.paso, p.y + (j + .5) * p.paso];
  function cerca(p, x, y) { const [i, j] = celda(p, x, y); for (let r = 0; r < 26; r++) { let mejor = null, d = 1e9; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && libre(p, i + a, j + b) && a * a + b * b < d) { d = a * a + b * b; mejor = [i + a, j + b]; } if (mejor) return mejor; } return null; }
  function ve(p, a, b) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1; for (let k = 0; k <= n; k++) if (!libre(p, Math.round(a[0] + (b[0] - a[0]) * k / n), Math.round(a[1] + (b[1] - a[1]) * k / n))) return false; return true; }
  function camino(n, de, hasta) {
    const p = plantas[n], s = cerca(p, ...de), f = cerca(p, ...hasta); if (!s || !f) return null;
    const N = p.w * p.h, g = new Float64Array(N).fill(1e9), v = new Int32Array(N).fill(-1), cola = [[0, s[1] * p.w + s[0]]], meta = f[1] * p.w + f[0]; g[cola[0][1]] = 0;
    const sube = i => { while (i) { const q = (i - 1) >> 1; if (cola[q][0] <= cola[i][0]) break; [cola[q], cola[i]] = [cola[i], cola[q]]; i = q; } }, saca = () => { const x = cola[0], u = cola.pop(); if (cola.length) { cola[0] = u; let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= cola.length) break; if (c + 1 < cola.length && cola[c + 1][0] < cola[c][0]) c++; if (cola[i][0] <= cola[c][0]) break; [cola[i], cola[c]] = [cola[c], cola[i]]; i = c; } } return x; };
    while (cola.length) { const [, k] = saca(); if (k === meta) break; const i = k % p.w, j = (k / p.w) | 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { if (!a && !b || !libre(p, i + a, j + b) || !libre(p, i + a, j) || !libre(p, i, j + b)) continue; const q = (j + b) * p.w + i + a, c = g[k] + Math.hypot(a, b); if (c < g[q]) { g[q] = c; v[q] = k; cola.push([c + Math.hypot(f[0] - i - a, f[1] - j - b), q]); sube(cola.length - 1); } } }
    if (meta !== s[1] * p.w + s[0] && v[meta] < 0) return null;
    let ps = []; for (let k = meta; k >= 0; k = v[k]) ps.push([k % p.w, (k / p.w) | 0]); ps.reverse(); const corto = [ps[0]]; for (let i = 0; i < ps.length - 1;) { let j = ps.length - 1; while (j > i + 1 && !ve(p, ps[i], ps[j])) j--; corto.push(ps[j]); i = j; }
    return corto.map(c => [...centro(p, ...c), p.suelo]);
  }
  const pos = new Vector3(0, -18.6, 0); let planta = 0, giro = 0, altura = .02, ruta = [], alFinal = null, sitio = -1, velocidad = 0;      // pos en coordenadas de Blender: x, y, z del suelo
  const mirarA = ([x, y, z], de = pos) => { const dx = x - de.x, dy = y - de.y; return [Math.atan2(-dx, dy), Math.atan2(z - (de.z + OJOS), Math.hypot(dx, dy))]; };
  function ir(hasta, n, mira) {
    let r;
    if (n === planta) r = camino(n, [pos.x, pos.y], hasta);
    else for (const a of [...ASCENSORES].sort((p, q) => Math.hypot(p.x - hasta[0], p.y - hasta[1]) - Math.hypot(q.x - hasta[0], q.y - hasta[1]))) { const [b0, b1] = n ? [a.abajo, a.arriba] : [a.arriba, a.abajo], r1 = camino(planta, [pos.x, pos.y], b0), r2 = camino(n, b1, hasta); if (r1 && r2) { const z0 = plantas[planta].suelo, z1 = plantas[n].suelo; r = [...r1, [a.x, a.y, z0], [a.x, a.y, z1], ...r2]; break; } }
    if (!r) return false;
    ruta = r; planta = n; alFinal = mira || null; return true;
  }
  function viajar(id, deGolpe) {
    const s = SITIOS[id]; if (!s) return; const n = s.alto ? 1 : 0;
    if (deGolpe || !ir(s.a, n, s.mira)) { const p = plantas[n], c = cerca(p, ...s.a), q = centro(p, ...c); pos.set(q[0], q[1], p.suelo); planta = n; ruta = []; [giro, altura] = mirarA(s.mira); }
  }

  // --- Dedo, ratón y teclado
  const teclas = {}; let toque = null, meta = null;
  lienzo.addEventListener('pointerdown', e => { lienzo.setPointerCapture(e.pointerId); toque = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }; });
  lienzo.addEventListener('pointermove', e => { if (!toque) return; const k = camara.fov / 57.3 / innerHeight * 1.25; giro += (e.clientX - toque.x) * k; altura = Math.max(-1.25, Math.min(1.25, altura + (e.clientY - toque.y) * k)); toque.x = e.clientX; toque.y = e.clientY; if (Math.hypot(e.clientX - toque.x0, e.clientY - toque.y0) > 8) alFinal = null; });
  const rayo = new Raycaster(); let suelos = null;
  lienzo.addEventListener('pointerup', e => { const t = toque; toque = null; if (!t || Math.hypot(e.clientX - t.x0, e.clientY - t.y0) > 8 || performance.now() - t.t > 450) return; tocar(new Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)); });
  function tocar(p) { rayo.setFromCamera(p, camara); golpe(); }
  function golpe() {
    const q = rayo.intersectObjects(gente.map(g => g.m), false)[0]; if (q) { const g = gente.find(x => x.m === q.object), d = Math.hypot(pos.x - g.a[0], pos.y - g.a[1]); if (d < 2.6) return alLlegar({ persona: g }); const k = 1.5 / d; return ir([g.a[0] + (pos.x - g.a[0]) * k, g.a[1] + (pos.y - g.a[1]) * k], g.planta ? 1 : 0, [g.a[0], g.a[1], (g.planta || 0) + 1.5]); }
    suelos = suelos || (() => { const x = []; glb.scene.traverse(o => { if (o.isMesh && !/cristal|estrella|fuego|bombilla/.test(o.material.name || '') && !(o.material instanceof ShaderMaterial) && o.material.opacity === 1) x.push(o); }); return x; })();
    const h = rayo.intersectObjects(suelos, false)[0]; if (!h || h.distance > 45) return; const x = h.point.x, y = -h.point.z, z = h.point.y; ir([x, y], z > 2.9 && planta ? 1 : z > 3.3 ? 1 : 0);
  }
  addEventListener('keydown', e => { teclas[e.key.toLowerCase()] = true; }); addEventListener('keyup', e => { teclas[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; });
  function andarConTeclas(dt) {
    const f = (teclas.w || teclas.arrowup ? 1 : 0) - (teclas.s || teclas.arrowdown ? 1 : 0), l = (teclas.d ? 1 : 0) - (teclas.a ? 1 : 0), g = (teclas.arrowleft || teclas.q ? 1 : 0) - (teclas.arrowright || teclas.e ? 1 : 0); giro += g * dt * 1.8; if (!f && !l) return;
    ruta = []; alFinal = null; const k = dt * 2.6 / Math.hypot(f, l), dx = (-Math.sin(giro) * f + Math.cos(giro) * l) * k, dy = (Math.cos(giro) * f + Math.sin(giro) * l) * k, p = plantas[planta], ok = (x, y) => libre(p, ...celda(p, x, y));
    if (ok(pos.x + dx, pos.y + dy)) { pos.x += dx; pos.y += dy; } else if (ok(pos.x + dx, pos.y)) pos.x += dx; else if (ok(pos.x, pos.y + dy)) pos.y += dy;
  }
  function andar(dt) {
    if (gl.xr.isPresenting && ruta.length) { pos.set(...ruta[ruta.length - 1]); ruta = []; alFinal = null; return; }
    if (!ruta.length) { velocidad = 0; if (alFinal) { const [g, h] = mirarA(alFinal), d = Math.atan2(Math.sin(g - giro), Math.cos(g - giro)), k = 1 - Math.exp(-3.2 * dt); giro += d * k; altura += (h - altura) * k; if (Math.abs(d) < .01) alFinal = null; } return; }
    const falta = ruta.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - ruta[i - 1][0], p[1] - ruta[i - 1][1], p[2] - ruta[i - 1][2]) : Math.hypot(p[0] - pos.x, p[1] - pos.y, p[2] - pos.z)), 0); velocidad += (Math.min(falta > 14 ? 5.2 : 2.6, .5 + falta * 1.5) - velocidad) * (1 - Math.exp(-3 * dt)); let q = velocidad * dt;
    while (q > 0 && ruta.length) { const [x, y, z] = ruta[0], d = Math.hypot(x - pos.x, y - pos.y, z - pos.z); if (d <= q) { pos.set(x, y, z); q -= d; ruta.shift(); } else { pos.x += (x - pos.x) / d * q; pos.y += (y - pos.y) / d * q; pos.z += (z - pos.z) / d * q; q = 0; } }
    if (toque || gl.xr.isPresenting) return; const m = ruta[Math.min(1, ruta.length - 1)]; if (!m) return; const dx = m[0] - pos.x, dy = m[1] - pos.y; if (Math.hypot(dx, dy) > .5) { const g = Math.atan2(-dx, dy), d = Math.atan2(Math.sin(g - giro), Math.cos(g - giro)), k = 1 - Math.exp(-2.4 * dt); giro += d * k; altura += (0 - altura) * k * .6; }
  }
  const pasillo = CUARTOS.findIndex(c => c[5] === 'Pasillo'); function dondeEstoy() { let k = CUARTOS.findIndex(([n, x0, x1, y0, y1]) => n === planta && pos.x >= x0 && pos.x < x1 && pos.y >= y0 && pos.y < y1); if (planta && Math.abs(pos.x) > 9.2 && pos.y > 4.75 && pos.y < 6.25) k = pasillo; return k; }

  // --- Gafas: se mira con la cabeza, se apunta con el mando al suelo y se aparece allí (andar deslizándose marea)
  gl.xr.enabled = true;
  for (const k of [0, 1]) {
    const mando = gl.xr.getController(k); yo.add(mando); mando.add(new Mesh(new CylinderGeometry(.0015, .004, 5, 6, 1, true).translate(0, 2.5, 0).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xe6bd7c, transparent: true, opacity: .55, depthWrite: false })));
    mando.addEventListener('selectstart', () => { rayo.ray.origin.setFromMatrixPosition(mando.matrixWorld); rayo.ray.direction.set(0, 0, -1).transformDirection(mando.matrixWorld); golpe(); });
  }
  let palanca = false; function girarConPalanca() { let x = 0; for (const f of gl.xr.getSession().inputSources) if (f.gamepad && Math.abs(f.gamepad.axes[2] || 0) > Math.abs(x)) x = f.gamepad.axes[2]; if (Math.abs(x) > .7 && !palanca) { giro -= Math.sign(x) * Math.PI / 6; palanca = true; } else if (Math.abs(x) < .4) palanca = false; }      // la palanca gira de 30 en 30 grados
  const hayGafas = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
  async function gafas() {
    if (gl.xr.isPresenting) return gl.xr.getSession().end();
    const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] }); s.addEventListener('end', () => setTimeout(mide, 0)); await gl.xr.setSession(s);
  }

  // --- Pintar
  let nitidez = Math.min(devicePixelRatio || 1, 2), previo = 0, lentos = 0, quieto = false; const mide = () => { if (gl.xr.isPresenting) return; gl.setPixelRatio(nitidez); gl.setSize(innerWidth, innerHeight, false); camara.aspect = innerWidth / innerHeight; camara.fov = camara.aspect < .8 ? 78 : 64; camara.updateProjectionMatrix(); halos.material.uniforms.alto.value = innerHeight * nitidez * 1.1; }; addEventListener('resize', mide); mide();
  function cuadro(ms) {
    const t = ms / 1000, dt = Math.min(.1, t - previo || .016); previo = t;
    lentos = dt > .034 ? lentos + 1 : Math.max(0, lentos - 2); if (lentos > 40 && nitidez > .8) { nitidez = Math.max(.8, nitidez * .8); lentos = 0; mide(); }      // móvil justo: menos resolución, más fluidez
    andarConTeclas(dt); andar(dt); for (const m of animados) m.uniforms.t.value = t; halos.material.uniforms.t.value = t;
    yo.position.set(pos.x, pos.z + (gl.xr.isPresenting ? 0 : OJOS + (velocidad > .2 ? Math.sin(t * 8.5) * .012 : Math.sin(t * 1.3) * .004)), -pos.y); if (gl.xr.isPresenting) { yo.rotation.set(0, giro, 0); girarConPalanca(); } else { yo.rotation.set(0, 0, 0); camara.position.set(0, 0, 0); camara.rotation.set(altura, giro, 0, 'YXZ'); }
    for (const g of gente) { g.m.rotation.y = Math.atan2(pos.x - g.a[0], -(pos.y - g.a[1])) ; }
    const s = dondeEstoy(); if (s !== sitio && s >= 0) { sitio = s; alAndar({ nombre: CUARTOS[s][5], sitio: CUARTOS[s][6] }); }
    gl.render(escena, camara);
  }
  gl.setAnimationLoop(ms => { if (!quieto || gl.xr.isPresenting) cuadro(ms); });
  alAvanzar(1);
  return { viajar, ponerPersona, moverPersona, quitarPersona, gafas: hayGafas ? gafas : null, get sitio() { return sitio < 0 ? '' : CUARTOS[sitio][5]; }, get andando() { return ruta.length > 0; }, pausa(si) { quieto = si; }, _: { pos, gl, escena, cuadro, mira: (g, h) => { giro = g; altura = h; }, fija: (x, y, z, g, h) => { pos.set(x, y, z); planta = z > 2 ? 1 : 0; ruta = []; alFinal = null; giro = g; altura = h; } } };
}

// Las pantallas del estudio: velas de mentira, solo para ambientar
function pantallaDeTrading() {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 288 }), x = c.getContext('2d'); x.fillStyle = '#0b1016'; x.fillRect(0, 0, 512, 288); x.strokeStyle = '#1b2530'; for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(0, i * 48); x.lineTo(512, i * 48); x.stroke(); }
  let p = 170; for (let i = 0; i < 46; i++) { const o = p; p = Math.max(40, Math.min(250, p + (Math.sin(i * 1.7) + Math.sin(i * .6) - .35) * 9)); const s = p < o, a = 6 + (i * 37 % 11); x.fillStyle = x.strokeStyle = s ? '#35c48d' : '#e2604c'; x.fillRect(10 + i * 10.8, Math.min(o, p), 6.5, Math.max(2, Math.abs(p - o))); x.beginPath(); x.moveTo(13.2 + i * 10.8, Math.min(o, p) - a); x.lineTo(13.2 + i * 10.8, Math.max(o, p) + a * .8); x.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.flipY = false; return t;
}
