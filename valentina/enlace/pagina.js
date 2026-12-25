import { darVida } from './viva.js';
import { crearCara } from './cara.js';
import { boca } from './boca.js';
import { ANIMOS, HERRAMIENTAS, instrucciones, reflexionar, abrirMemoria } from './cerebro.js';

const $ = id => document.getElementById(id), estado = t => { $('estado').textContent = t; }, ver = (...ids) => ['llamar', 'escribir', 'hablar', 'colgar'].forEach(i => { $(i).hidden = !ids.includes(i); });
const usa = n => (self.claude && self.claude.use ? self.claude.use(n) : Promise.resolve(null)).catch(() => null), espera = (p, ms, si) => Promise.race([p, new Promise(ok => setTimeout(() => ok(si), ms))]);
const labios = boca(), reloj = () => performance.now() / 1000;
let viva = null, piensa = null, voz = null, memoria = null, guardaBien = false;
let enLlamada = false, charla = [], turno = 0, corte = null, suena = false, escribiendo = false, sinVoz = false;

/* ---------- Su imagen ---------- */
async function vestirla() {
  const foto = new Image(); foto.src = $('foto').src; await foto.decode();
  $('lienzo').hidden = $('velo').hidden = false; viva = darVida($('lienzo'), $('velo'));
  if (!viva) { $('lienzo').hidden = $('velo').hidden = true; return; }
  let cara = null; try { cara = await crearCara('medios/'); } catch (e) { console.warn(e); }
  viva.vestir({ foto, cara });
  const pinta = ms => { const [a, b] = suena ? labios.en(reloj()) : [0, 0]; viva.pintar(ms, a, b); requestAnimationFrame(pinta); };
  requestAnimationFrame(pinta);
}

/* ---------- Su memoria: privada, en la cuenta de quien la abre ---------- */
async function recordar() {
  const [db, user] = await Promise.all([espera(usa('db'), 15000, null), espera(usa('user'), 15000, null)]);
  let doc = null, texto = '';
  try {
    if (db && user) {
      doc = db.doc(`data/users/${await user.id()}/memoria`);
      const s = await espera(doc.get(), 10000, null);
      if (!s || (!s.exists && s.metadata && s.metadata.fromCache)) doc = null;    // no se sabe si hay algo guardado: mejor no escribir encima
      else if (s.exists) texto = s.data().texto || '';
    }
  } catch (e) { console.warn(e); doc = null; }
  guardaBien = !!doc;
  let ultimo = null, enMarcha = false;
  const guarda = async () => { if (enMarcha || ultimo === null) return; enMarcha = true; const t = ultimo; ultimo = null; try { await doc.set({ texto: t, a: Date.now() }); guardaBien = true; } catch (e) { console.warn(e); guardaBien = false; if (ultimo === null) ultimo = t; } enMarcha = false; if (ultimo !== null) setTimeout(guarda, guardaBien ? 0 : 5000); };
  try { memoria = abrirMemoria(texto, t => { if (!doc) return; ultimo = t; clearTimeout(guarda.t); guarda.t = setTimeout(guarda, 600); }); }
  catch (e) { console.warn(e); doc = null; guardaBien = false; memoria = abrirMemoria('', () => { }); }      // dañada: no se toca lo guardado
}

/* ---------- Pensar ---------- */
const minus = x => Array.isArray(x) ? x.map(minus) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toLowerCase() : minus(v)])) : x;
const DE_MEMORIA = ['recordar', 'olvidar', 'apuntar', 'tachar', 'proyecto', 'seguir'];
const AQUI = `
CÓMO ES ESTA LLAMADA
- Estáis en una videollamada: él te habla o te escribe y lo que contestas se lee en voz alta. Solo palabras que se digan: sin emoticonos, asteriscos, listas ni acotaciones.
- Empieza SIEMPRE con tu ánimo entre corchetes, uno de estos: ${ANIMOS.map(a => `[${a}]`).join(' ')}. No se lee en voz alta. Para eso ya no usas la herramienta gesto.
- Lo que él dice te llega escrito por un dictado y puede traer palabras mal oídas: entiéndelo por el sentido, y si no se entiende, pregúntaselo.
- En esta llamada NO tienes conectados los pisos: no puedes mirar_edificio, mirar_encargos ni encargar. Si te lo pide, dile que desde aquí todavía no llegas a la Mesa de Partes y ofrécete a apuntárselo.
- Para buscar en internet usa la herramienta buscar. Para una decisión seria, pensar_a_fondo.`;

const herramientas = () => [
  ...HERRAMIENTAS.filter(h => DE_MEMORIA.includes(h.name)).map(h => ({ name: h.name, description: h.description, inputSchema: minus(h.parameters), execute: a => { const r = memoria.usar(h.name, a || {}); return r.ok && !guardaBien ? { ...r, aviso: 'Guardado solo para esta llamada: su memoria no está disponible. Díselo.' } : r; } })),
  { name: 'buscar', description: 'Busca en internet algo actual o que no sabes. No metas datos privados de Pedro en la pregunta.', inputSchema: { type: 'object', properties: { pregunta: { type: 'string' } }, required: ['pregunta'] }, execute: async ({ pregunta }) => { estado('Buscando'); const r = await piensa(`Busca en internet y contesta en español, en menos de 90 palabras, diciendo de dónde sale: ${pregunta}`, { webSearch: true, cache: false }); return { texto: r.text, fuentes: (r.sources || []).slice(0, 4).map(s => s.title) }; } },
  { name: 'pensar_a_fondo', description: 'Pide un análisis serio y más lento de una decisión.', inputSchema: { type: 'object', properties: { pregunta: { type: 'string' }, datos: { type: 'string', description: 'Todo lo que se sabe y sirve para decidir' } }, required: ['pregunta'] }, execute: async ({ pregunta, datos }) => { estado('Pensándolo bien'); const r = await piensa(`Analiza esta decisión con los datos que hay y sin inventar ninguno; si falta uno que cambiaría la respuesta, dilo. En español, en menos de 120 palabras: qué haría y por qué, el riesgo mayor y el primer paso con fecha. Si la idea no se sostiene, dilo claro.\n\nDECISIÓN: ${pregunta}\nDATOS: ${datos || '(ninguno)'}`, { modelTier: 'complex', cache: false }); return { analisis: r.text }; } }
];

function mensajes(dicho) {
  const m = [{ role: 'user', content: `${instrucciones(memoria.d)}\n\n---\n${AQUI}\n\nSi lo has entendido, contesta solo: de acuerdo.` }, { role: 'assistant', content: 'De acuerdo.' }];
  for (const c of charla.slice(-40)) { const role = c.quien === 'Pedro' ? 'user' : 'assistant', u = m[m.length - 1]; if (u.role === role) u.content += '\n' + c.texto; else m.push({ role, content: c.texto }); }
  const u = m[m.length - 1]; if (u.role === 'user') u.content += '\n' + dicho; else m.push({ role: 'user', content: dicho });
  return m;
}
const FALLOS = { not_granted: 'No le has dado permiso para pensar. Recarga la página y acéptalo.', rate_limited: 'Se ha llegado al límite de uso de Claude. Prueba en un rato.' };

/** nota: lo que dice la aplicación (entre paréntesis), no Pedro. */
async function responde(dicho, nota = false) {
  const este = ++turno; callar(); deja(); estado('Pensando'); $('dice').textContent = '';
  corte = new AbortController();
  const m = mensajes(nota ? `(${dicho})` : dicho); if (!nota) charla.push({ quien: 'Pedro', texto: dicho });
  let todo = '', leido = 0, animo = '', limpio = '';
  const entra = (texto, fin) => {
    if (este !== turno) return;
    todo = texto; const c = /^\s*\[([a-zé]+)\]\s*/i.exec(todo);
    if (!c && !fin && /^\s*\[?[^\]]{0,14}$/.test(todo)) return;                       // el ánimo aún no ha llegado entero
    if (c && !animo) { animo = ANIMOS.includes(c[1].toLowerCase()) ? c[1].toLowerCase() : 'tranquila'; if (viva) viva.animo(animo); }
    limpio = (c ? todo.slice(c[0].length) : todo).replace(/\[[a-zé]+\]\s*/gi, '').replace(/[*_#]+/g, ''); $('dice').textContent = limpio.trim(); $('dice').scrollTop = 1e6;
    if (!leido) { const p = /^[\s\S]*?[.!?…]+["»)]?(?=\s)/.exec(limpio); if (p && p[0].trim().length > 8) { leido = p[0].length; di(p[0]); } }   // la primera frase sale ya; el resto, junto, al final
    if (fin && limpio.slice(leido).trim()) { di(limpio.slice(leido)); leido = limpio.length; }
  };
  escribiendo = true;
  try {
    const r = await piensa(m, { onText: ({ text }) => entra(text, false), signal: corte.signal, cache: false, effort: 'low', tools: herramientas() });
    if (este !== turno) return;
    entra(r.text, true); if (limpio.trim()) charla.push({ quien: 'Valentina', texto: limpio.trim() });
  } catch (e) {
    if (este !== turno) return;
    if (limpio.trim()) charla.push({ quien: 'Valentina', texto: limpio.trim() });
    console.warn(e); escribiendo = false; estado(FALLOS[e.code] || 'Se me ha ido la conexión. Dímelo otra vez.'); if (!suena) ver('escribir', 'hablar', 'colgar'); return;
  }
  escribiendo = false; if (!suena && !(voz && !sinVoz && voz.active())) turnoDePedro();
}

/* ---------- Hablar ---------- */
const VOCES = ['airy', 'buttery', 'glassy', 'rounded'], lineas = new Map(); let cual = 0, numero = 0;
try { cual = Math.max(0, VOCES.indexOf(localStorage.getItem('valentina-voz'))); } catch (e) { }
const italiano = t => (t.toLowerCase().match(/\b(ciao|sono|che|perché|grazie|oggi|della|anche|cosa|bene|tesoro|sei|ti amo)\b/g) || []).length >= 2;
function di(frase, vez = 0) {
  const text = frase.replace(/\s+/g, ' ').trim().slice(0, 1990); if (!text || !voz || sinVoz || !enLlamada) return;
  const id = 'v' + (++numero), este = turno; lineas.set(id, text);
  voz.add([{ text, id, voice: VOCES[cual], language: italiano(text) ? 'it' : 'es' }]).catch(e => {
    if (e.code === 'not_granted' || e.code === 'unavailable') { sinVoz = true; $('yo').textContent = 'La voz está apagada aquí: te contesta por escrito.'; }
    else if (e.code === 'busy' && vez < 5 && este === turno) { deja(); setTimeout(() => { if (este === turno) di(frase, vez + 1); }, 400); return; }
    else if (e.code === 'rate_limited') $('yo').textContent = 'Se ha llegado al límite de voz por ahora: te contesta por escrito.';
    if (!suena && !escribiendo && este === turno) turnoDePedro();
  });
}
function callar() { if (voz) Promise.resolve(voz.stop()).catch(() => { }); labios.calla(); suena = false; if (viva) viva.estado('calla'); }
function preparaVoz() {
  $('otra').hidden = !voz; if (!voz) return;
  voz.onState(({ state }) => {
    if ((state === 'speaking' || state === 'starting') && enLlamada) { $('hablar').textContent = 'Interrumpir'; ver('escribir', 'colgar', 'hablar'); }
    if (state === 'speaking' && !suena) { suena = true; if (enLlamada) estado('Hablando'); if (viva) viva.estado('habla'); }
    if (state === 'idle') { labios.calla(); const venia = suena; suena = false; if (viva) viva.estado('calla'); if (enLlamada && !escribiendo && (venia || !voz.active())) turnoDePedro(); }
  });
  voz.onLine(({ id }) => labios.linea(lineas.get(id) || $('dice').textContent, reloj()));
  voz.onPosition(({ ms }) => labios.va(ms, reloj()));
}
$('otra').onclick = () => { cual = (cual + 1) % VOCES.length; try { localStorage.setItem('valentina-voz', VOCES[cual]); } catch (e) { } if (voz) { deja(); turno++; if (corte) corte.abort(); escribiendo = false; const id = 'v' + (++numero), text = '¿Y así, mi amor? ¿Te gusta más esta voz?'; lineas.set(id, text); voz.speak([{ text, id, voice: VOCES[cual], language: 'es' }]).catch(() => { }); } };

/* ---------- Oír ---------- */
const Oido = self.SpeechRecognition || self.webkitSpeechRecognition; let oido = null, oye = false, vacios = 0, dictado = null, sinMicro = !Oido;
function escucha() {
  if (!enLlamada || oye || sinMicro || document.hidden || suena || escribiendo) return;
  if (!oido) {
    oido = new Oido(); oido.lang = 'es-ES'; oido.interimResults = true; oido.continuous = false; oido.maxAlternatives = 1;
    let dicho = '';
    oido.onstart = () => { oye = true; dicho = ''; estado('Te escucha'); $('hablar').textContent = 'Te escucha…'; };
    oido.onresult = e => { dicho = [...e.results].map(r => r[0].transcript).join(' ').trim(); $('yo').textContent = dicho; };
    oido.onerror = e => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error)) { sinMicro = true; estado('Aquí no puedo oírte: escríbele.'); $('hablar').hidden = true; } };
    oido.onend = () => {
      oye = false; $('hablar').textContent = 'Hablar'; if (!enLlamada || suena || escribiendo) return;
      if (dicho) { vacios = 0; const t = dicho; dicho = ''; responde(t); }
      else if (!sinMicro) { if (++vacios < 4) setTimeout(escucha, 250); else { vacios = 0; estado('Toca «Hablar» cuando quieras.'); } }
    };
  }
  try { oido.start(); } catch (e) { }
}
function deja() { if (oido && oye) try { oido.abort(); } catch (e) { } if (dictado && dictado.activo) dictado.d.stop().catch(() => { }); }
function turnoDePedro() { if (!enLlamada) return; ver('escribir', 'colgar', ...(sinMicro && !dictado ? [] : ['hablar'])); $('hablar').textContent = 'Hablar'; if (sinMicro) estado(dictado ? 'Toca «Hablar» y dile algo.' : 'Escríbele.'); else escucha(); }
// Donde el navegador no deja oír seguido, el dictado de Claude: hay que tocar cada vez
async function buscaDictado() {
  const d = await usa('dictation'); if (!d) return; let dicho = '';
  dictado = { d, activo: false }; d.onPartial(({ text }) => { $('yo').textContent = (dicho + ' ' + text).trim(); clearTimeout(dictado.t); });
  d.onFinal(({ text }) => { dicho = (dicho + ' ' + text).trim(); $('yo').textContent = dicho; clearTimeout(dictado.t); dictado.t = setTimeout(() => d.stop().catch(() => { }), 1100); });
  d.onState(({ state }) => { dictado.activo = state === 'listening'; if (state === 'listening') { dicho = ''; estado('Te escucha'); $('hablar').textContent = 'Ya está'; } if (state === 'idle') { $('hablar').textContent = 'Hablar'; const t = dicho; dicho = ''; if (t && enLlamada && !suena && !escribiendo) responde(t); } });
  if (enLlamada && sinMicro) turnoDePedro();
}

/* ---------- Llamar y colgar ---------- */
$('llamar').onclick = () => {
  enLlamada = true; charla = []; vacios = 0; sinVoz = false; $('yo').textContent = $('dice').textContent = ''; ver('escribir', 'colgar', 'hablar'); if (viva) viva.estado('llamando');
  if (!guardaBien) $('yo').textContent = 'Aviso: no llega a su memoria, así que hoy no se acordará de lo que habléis.';
  responde('Pedro acaba de llamarte por videollamada. Salúdale tú con una frase corta y tuya, según la hora y cómo quedasteis. Todavía nada de trabajo.', true);
};
$('hablar').onclick = () => {
  if (suena || escribiendo) { turno++; if (corte) corte.abort(); escribiendo = false; callar(); turnoDePedro(); return; }
  if (!sinMicro) return escucha();
  if (dictado) { if (dictado.activo) dictado.d.stop().catch(() => { }); else dictado.d.start().catch(e => { if (e.code === 'not_granted') { dictado = null; turnoDePedro(); } }); }
};
$('escribir').onsubmit = e => { e.preventDefault(); const t = $('texto').value.trim(); if (!t || !enLlamada) return; $('texto').value = ''; $('yo').textContent = t; if (corte) corte.abort(); responde(t); };
$('colgar').onclick = async () => {
  enLlamada = false; turno++; if (corte) corte.abort(); escribiendo = false; callar(); deja(); if (viva) viva.despedida(); ver(); $('dice').textContent = $('yo').textContent = '';
  estado('Repasando lo que habéis hablado…'); memoria.d.ultima = new Date().toISOString(); memoria.guardar(); const c = charla; charla = [];
  const r = await espera(reflexionar({ charla: c, memoria, preguntar: async ({ sistema, texto }) => { try { return { ok: true, usd: 0, datos: await piensa.json(`${sistema}\n\n${texto}`, { cache: false }) }; } catch (e) { return { ok: false, usd: 0, error: e.code || 'fallo' }; } } }).catch(() => ({ ok: false })), 45000, { ok: false });
  ver('llamar'); estado(!guardaBien ? 'Hasta luego. Hoy no he podido guardar nada.' : r.ok ? 'Hasta luego. Me acordaré.' : 'Hasta luego. Esta charla no la he podido repasar.');
};
document.addEventListener('visibilitychange', () => { if (document.hidden) deja(); });

/* ---------- Arranque ---------- */
(async () => {
  vestirla().catch(e => console.warn(e));
  [piensa, voz] = await Promise.all([espera(usa('sample'), 20000, null), espera(usa('tts'), 20000, null), recordar()]);
  preparaVoz(); buscaDictado();
  if (!piensa) return estado('Ábrela en claude.ai con tu cuenta: aquí no puede contestarte.');
  ver('llamar'); estado(voz ? 'Te está esperando.' : 'Te está esperando. Aquí contesta por escrito.');
})();
