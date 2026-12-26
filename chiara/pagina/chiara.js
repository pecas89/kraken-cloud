// CHIARA dentro del Radar: su conversación (a un lado, en cualquier pestaña) y «Su día» (su propia pestaña).
// Piensa con Claude y con la cuenta de quien abre la página. Nada se pone en marcha con un reloj: trabaja cuando él la llama o pulsa un botón, y de noche si tiene puesto su turno.
import { caracter, ventas, abrirMemoria, crearElla } from './cerebro.js';
import { manos, correoDe } from './manos.js';
import { crearVoz } from './voz.js';

const R = window.radar, $ = s => document.querySelector(s), VALE = .02, YO = Math.random().toString(36).slice(2);
/** Todo entra como texto, nunca como HTML: viene de internet, de los correos y de Claude. */
const el = (t, p = {}, ...h) => { const e = document.createElement(t); for (const [k, v] of Object.entries(p)) if (k === 'c') e.className = v; else if (k === 'x') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...h.filter(x => x != null && x !== false)); return e; };
const espera = (p, ms, si) => Promise.race([p, new Promise(ok => setTimeout(() => ok(si), ms))]), usa = n => (window.claude?.use ? window.claude.use(n) : Promise.resolve(null)).catch(() => null);
const enlace = (u, t) => /^https:\/\//.test(u || '') ? el('a', { href: u, target: '_blank', rel: 'noopener', x: t }) : el('span', { x: t });
const FALLOS = { not_granted: 'No le has dado permiso para pensar. Recarga la página y acéptalo.', rate_limited: 'Se ha llegado al límite de uso de tu plan de Claude. Prueba dentro de un rato.', session_expired: 'Tu sesión ha caducado. Vuelve a entrar en Claude.', refused: 'A eso no ha querido contestar. Dilo de otra manera.' };
const dice = e => FALLOS[e?.code] || String(e?.message || e?.code || 'Algo ha fallado. Prueba otra vez.');

// ---------- Su panel ----------
/** Su foto está solo en el artefacto. Si no llega, queda su letra. */
const cara = c => { const f = el('img', { src: 'chiara/cara.jpg', alt: '', onerror: () => f.remove() }); return el('span', { c: 'ch-cara ' + (c || ''), 'aria-hidden': 'true' }, 'C', f); };
const hilo = el('div', { id: 'ch-hilo', role: 'log', 'aria-live': 'polite', tabindex: '0' }), linea = el('p', { id: 'ch-estado', role: 'status', x: 'Un momento…' }), texto = el('textarea', { id: 'ch-texto', rows: '1', maxlength: '4000', placeholder: 'Escríbele a Chiara', 'aria-label': 'Escríbele a Chiara', enterkeyhint: 'send' });
const bHablar = el('button', { type: 'button', id: 'ch-hablar', c: 'btn ghost', x: 'Hablar', hidden: true }), bEnvia = el('button', { type: 'submit', c: 'btn', x: 'Enviar' }), bVoz = el('button', { type: 'button', id: 'ch-otra', c: 'ch-mini', x: 'Otra voz', hidden: true });
const ideas = el('div', { id: 'ch-ideas' }), punto = el('i', { hidden: true });
const panel = el('aside', { id: 'ch', 'aria-label': 'Conversación con Chiara', hidden: true }, el('header', {}, cara(), el('div', {}, el('h2', { x: 'Chiara' }), linea), bVoz, el('button', { type: 'button', c: 'x', 'aria-label': 'Cerrar', x: '×', onclick: () => cerrar() })), hilo, ideas, el('form', { id: 'ch-form', onsubmit: e => { e.preventDefault(); enviar(); } }, texto, el('div', {}, bHablar, bEnvia)));
const abridor = el('button', { type: 'button', id: 'ch-abre', onclick: () => abrir() }, cara(), el('span', { x: 'Chiara' }), punto);
document.body.append(panel, abridor);
const di = t => { linea.textContent = t; };

let piensa = null, enchufes = null, limites = null, memoria = null, ella = null, voz = null, lista = false, guardaBien = false, turnos = [];
let charla = [], repasado = 0, turno = 0, corte = null, llamada = false, pensando = false, nombradas = [], tarea = null;

function burbuja(quien, t = '') { const b = el('div', { c: 'ch-b ' + quien }, el('p', { x: t })); hilo.append(b); baja(); return b; }
const baja = () => { hilo.scrollTop = hilo.scrollHeight; };
function aviso(t) { hilo.append(el('p', { c: 'ch-aviso', x: t })); baja(); if (panel.hidden) punto.hidden = false; charla.push({ quien: 'App', texto: t }); pintaDia(); }

function abrir(id) {
  panel.hidden = false; punto.hidden = true; abridor.hidden = true; document.body.classList.add('con-chiara'); pintaIdeas(id);
  if (!hilo.children.length) burbuja('ella', saludo()); if (matchMedia('(min-width:900px)').matches) texto.focus(); baja();
}
function cerrar() { cuelga(); panel.hidden = true; abridor.hidden = false; document.body.classList.remove('con-chiara'); abridor.focus(); repasa(); }
/** El primer saludo lo hacen las cuentas, sin gastar una consulta. */
function saludo() {
  const h = +new Date().toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23' }), hola = h < 6 || h >= 20 ? 'Buenas noches' : h < 14 ? 'Buenos días' : 'Buenas tardes'; if (!R.cargado) return `${hola}, Pedro. Dame un segundo, que abro el radar.`;
  const v = ve(), g = v.filter(x => x.grave && x.id), p = v.find(x => x.clave === 'nadie');
  return `${hola}, Pedro. ${g.length ? g[0].texto + (g.length > 1 ? ` Y hay ${g.length - 1} más esperando.` : '') : p ? 'Tenemos el radar lleno y todavía no hemos escrito a nadie.' : 'No hay nada urgente.'} ¿Por dónde empezamos?`;
}
function pintaIdeas(id) {
  const e = R.una(id || R.sel), l = e ? [[`¿Qué opinas de ${e.nombre.slice(0, 26)}?`, `¿Qué opinas de ${e.nombre} (código ${e.id})? Lee su ficha y dime si vale la pena.`], ['Estúdiala', `Estudia ${e.nombre} (código ${e.id}) y cuéntame qué has encontrado.`], ['Prepárale un mensaje', `Prepara un mensaje para ${e.nombre} (código ${e.id}).`]] : [['¿Qué toca hoy?', '¿Qué toca hoy? Dime solo lo primero y por qué.'], ['¿A quién estudiamos?', '¿A quién estudiamos ahora y por qué?'], ['Busca clientes nuevos', 'Quiero buscar clientes nuevos. ¿Qué país y qué producto me propones?'], ['¿Ha contestado alguien?', 'Mira en mi correo si ha contestado alguna empresa.']];
  ideas.replaceChildren(...l.map(([t, q]) => el('button', { type: 'button', c: 'chip', x: t, onclick: () => responde(q, t) })));
}

// ---------- Pensar ----------
const pantalla = () => { const e = R.una(R.sel); return e ? `la ficha de ${e.nombre} [código ${e.id}]` : ({ mapa: 'el mapa y la lista', agenda: 'la agenda', embudo: 'el embudo', buscar: 'la búsqueda de empresas nuevas', metodo: 'el método', chiara: 'tu día' }[R.tab] || 'el radar'); };
const datos = () => ({ cuando: new Date().toISOString(), empresas: R.filas() }), ve = () => ventas.revisar(datos());
function mensajes(dicho) {
  const m = [{ role: 'user', content: caracter.instrucciones({ ella, d: memoria.d, resumen: `${ventas.resumen(R.filas())}\nTU META: ${ventas.meta(R.filas(), R.PAISES).texto}`, ve: ve(), pantalla: pantalla(), reglas: R.REGLAS_MENSAJE, remitente: R.REMITENTE, turnos, voz: llamada }) + '\n\nSi lo has entendido, contesta solo: de acuerdo.' }, { role: 'assistant', content: 'De acuerdo.' }];
  const pon = (role, t) => { const u = m[m.length - 1]; if (u.role === role) u.content += '\n' + t; else m.push({ role, content: t }); };
  for (const c of charla.slice(-30)) pon(c.quien === 'Chiara' ? 'assistant' : 'user', c.quien === 'App' ? `(${c.texto})` : c.texto); pon('user', dicho); return m;
}
const limpia = t => t.replace(/\*\*|__|^#+\s*/gm, '').replace(/^\s*[-•]\s+/gm, '').trim();
async function responde(dicho, visible) {
  if (!lista) return di('Todavía estoy abriendo el radar. Un segundo.'); if (!piensa) return di('Aquí no puedo contestarte. Abre la página en claude.ai con tu cuenta.');
  const este = ++turno; if (corte) corte.abort(); corte = new AbortController(); if (voz) voz.calla(); if (panel.hidden) abrir();
  burbuja('el', visible || dicho); const m = mensajes(dicho); charla.push({ quien: 'Pedro', texto: dicho }); nombradas = []; pensando = true; bEnvia.textContent = 'Parar'; di('Pensando');
  const b = burbuja('ella', ''), p = b.firstChild; b.classList.add('espera'); let leido = 0;
  // La primera frase la dice ya; el resto, junto, al final
  const entra = (t, fin) => { if (este !== turno) return; const x = limpia(t); if (x) b.classList.remove('espera'); p.textContent = x; baja(); if (!llamada || !voz) return; if (!leido) { const f = /^[\s\S]*?[.!?…]+["»)]?(?=\s)/.exec(x); if (f && f[0].length > 8) { leido = f[0].length; habla(f[0]); } } if (fin && x.slice(leido).trim()) { habla(x.slice(leido)); leido = x.length; } };
  try {
    const hay = limites?.tools, r = await piensa(m, { onText: ({ text }) => entra(text, false), signal: corte.signal, cache: false, modelTier: 'default', ...(hay ? { tools: susManos(hay.maxCount) } : {}) });
    if (este !== turno) return; entra(r.text, true); charla.push({ quien: 'Chiara', texto: limpia(r.text) }); memoria.d.permiso = true; if (r.truncated) burbuja('nota', 'Se ha cortado a medias. Dile que siga.'); di(estadoLibre());
  } catch (e) {
    if (este !== turno) { if (!p.textContent) b.remove(); return; } if (e.code === 'refused') p.textContent = ''; const q = p.textContent; if (q) charla.push({ quien: 'Chiara', texto: q }); else b.remove(); if (e.code !== 'cancelled') hilo.append(el('p', { c: 'ch-aviso', x: dice(e) })); di(estadoLibre()); baja();
  } finally { if (este === turno) { pensando = false; bEnvia.textContent = 'Enviar'; b.classList.remove('espera'); const l = [...new Set(nombradas)].map(R.una).filter(Boolean).slice(0, 5); if (l.length && b.isConnected) b.append(el('div', { c: 'ch-fichas' }, ...l.map(e => el('button', { type: 'button', c: 'chip', x: `${e.nombre.slice(0, 34)}${e.aprox == null ? '' : ` · ${e.score == null ? '~' : ''}${e.aprox}`}`, onclick: () => R.abrir(e.id) })))); baja(); sigueLlamada(); if (charla.slice(repasado).filter(x => x.quien === 'Pedro').length >= 10) repasa(); } }
}
const estadoLibre = () => tarea ? tarea.dice : llamada ? 'Te escucha' : guardaBien ? 'Contigo' : 'Contigo, pero hoy sin memoria';
function enviar() { if (pensando) { turno++; corte.abort(); pensando = false; bEnvia.textContent = 'Enviar'; if (voz) voz.calla(); di(estadoLibre()); return; } const t = texto.value.trim(); if (!t) return; texto.value = ''; crece(); responde(t); }
const crece = () => { texto.style.height = 'auto'; texto.style.height = Math.min(140, texto.scrollHeight + 2) + 'px'; };
texto.addEventListener('input', crece); texto.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!pensando) enviar(); } });

/** Al cerrar, repasa la conversación una vez, se queda con lo que vale y tira el resto. */
async function repasa() { const c = charla.slice(repasado); if (!piensa || !memoria || c.filter(x => x.quien === 'Pedro').map(x => x.texto).join(' ').split(/\s+/).length < 8) return; const hasta = charla.length; repasado = hasta; try { caracter.repasar(memoria, await piensa.json(caracter.pideRepaso(c, memoria.d), { cache: false, modelTier: 'default' })); pintaDia(); } catch (e) { repasado = hasta - c.length; console.warn('repaso', e); } }

// ---------- Hablar de viva voz ----------
let parcial = null;
const habla = t => voz.di(t).then(sigueLlamada);
function sigueLlamada() { if (llamada && !pensando && voz && !voz.ocupada && voz.estado === 'quieta' && !panel.hidden) { di(voz.sola ? 'Te escucha' : 'Toca «Seguir» y dime'); if (voz.sola) voz.escucha(true); else bHablar.textContent = 'Seguir'; } }
function cuelga() { llamada = false; if (parcial) { parcial.remove(); parcial = null; } if (voz) { voz.deja(); voz.calla(); } bHablar.textContent = 'Hablar'; bVoz.hidden = true; if (ella) di(estadoLibre()); }
bHablar.onclick = () => { if (!lista) return; if (!llamada) { llamada = true; bVoz.hidden = !voz.puedeHablar; bHablar.textContent = 'Colgar'; voz.escucha(); } else if (!voz.sola && voz.estado === 'quieta' && !pensando) { bHablar.textContent = 'Colgar'; voz.escucha(); } else cuelga(); };
bVoz.onclick = () => voz.otra();
function preparaVoz() {
  voz = crearVoz({ usa, oido: t => { if (parcial) { parcial.remove(); parcial = null; } if (llamada) responde(t); }, parcial: t => { if (!llamada) return; parcial = parcial || burbuja('el duda'); parcial.firstChild.textContent = t; baja(); },
    cambia: (e, nota) => { bHablar.hidden = !voz?.puedeOir; if (nota) aviso(nota); if (!voz?.puedeOir && llamada) cuelga(); if (!llamada) return; if (e === 'oye') di('Te escucha'); if (e === 'habla') di('Hablando'); if (e === 'quieta' && !pensando) setTimeout(sigueLlamada, 120); } });
  bHablar.hidden = !voz.puedeOir;
}

// ---------- Lo que sale en pantalla y confirma él ----------
async function enchufe(servicio, herramienta, x) {
  enchufes = enchufes || await espera(usa('mcp'), 15000, null); if (!enchufes) throw Object.assign(new Error('sin conexión'), { humano: `Desde aquí no llego a tu ${servicio}. Abre la página en claude.ai.` });
  try { const r = await enchufes.callTool(servicio, herramienta, x); if (r.payload && typeof r.payload === 'object') return r.payload; for (const b of r.result?.content || r.content || []) try { return JSON.parse(b.text); } catch { } return {}; }
  catch (e) { throw Object.assign(new Error(e.message || e.code), { code: e.code, humano: { not_granted: `No le has dado permiso para usar tu ${servicio}.`, consent_required: `Falta que le des permiso para usar tu ${servicio}.`, needs_reauth: `La conexión con tu ${servicio} ha caducado: vuelve a conectarlo en los ajustes de Claude, en Conectores.`, server_not_connected: `Tu ${servicio} no está conectado a Claude. Se conecta en los ajustes, en Conectores.`, approval_required: `Falta tu permiso para usar ${servicio}.` }[e.code] || `${servicio} no ha contestado bien. Míralo antes de repetir, por si se hubiera guardado.` }); }
}
const fila = (...h) => el('div', { c: 'actions' }, ...h), caja = (t, ...h) => { const c = el('section', { c: 'ch-tarjeta' }, el('h3', { x: t }), ...h); hilo.append(c); baja(); return c; };
const apuntaNota = (id, t, mas = {}) => { const e = R.una(id); if (e) R.guardar(id, { ...mas, notas: [`${R.hoy()}: ${t}`, e.crudo.notas].filter(Boolean).join('\n') }); };
const TARJETAS = {
  mensaje({ id, necesita, asunto, cuerpo }) {
    const e = R.una(id), n = Date.now().toString(36), a = el('input', { id: 'ch-as-' + n, type: 'text', maxlength: '200' }), t = el('textarea', { id: 'ch-cu-' + n, rows: '9' }), para = el('input', { id: 'ch-pa-' + n, type: 'email', placeholder: 'No hay correo en su ficha' }), s = el('p', { c: 'status', role: 'status' }); a.value = asunto; t.value = cuerpo; para.value = correoDe(e);
    const falta = () => /\[[^\]]+\]/.test(t.value) ? 'Ojo: hay un hueco entre corchetes por rellenar antes de enviarlo, como tu WhatsApp.' : ''; s.textContent = falta();
    const ya = el('button', { type: 'button', c: 'btn ghost', x: 'Ya lo he enviado', onclick: () => { apuntaNota(id, `mensaje enviado: «${a.value}»`, { ultimo: R.hoy(), ...(R.una(id).etapa === 1 ? { etapa: '2-Contactado' } : {}) }); ya.disabled = true; s.textContent = 'Apuntado como contactada. Dile a Chiara para cuándo quieres el seguimiento.'; aviso(`Pedro ha enviado el mensaje a ${e.nombre}.`); } });
    const g = el('button', { type: 'button', c: 'btn', x: 'Dejarlo en mi Gmail', onclick: async () => { const p = para.value.trim(), mal = caracter.revisarMensaje(R.una(id), { asunto: a.value, cuerpo: t.value }, R.marca); if (mal) return void (s.textContent = mal); if (p && !para.checkValidity()) return void (s.textContent = 'Ese correo no está bien escrito.'); g.disabled = true; s.textContent = 'Guardando el borrador…'; try { const r = await enchufe('Gmail', 'create_draft', { subject: a.value.trim(), body: t.value.trim(), ...(p ? { to: [p] } : {}) }); s.replaceChildren('Está en tus borradores de Gmail, sin enviar. ', r.viewUrl ? enlace(r.viewUrl, 'Abrirlo') : '', falta() ? ' ' + falta() : ''); apuntaNota(id, `borrador en Gmail: «${a.value}»`, p && !correoDe(R.una(id)) ? { email: p } : {}); aviso(`El borrador para ${e.nombre} está en Gmail, sin enviar.`); } catch (x) { g.disabled = false; s.textContent = x.humano; } } });
    const c = el('button', { type: 'button', c: 'btn ghost', x: 'Copiar', onclick: () => navigator.clipboard?.writeText(`${a.value}\n\n${t.value}`).then(() => { c.textContent = 'Copiado'; }, () => { t.select(); }) });
    if (necesita && !String(e.crudo.necesita || '').trim()) R.guardar(id, { necesita });
    caja(`Mensaje para ${e.nombre}`, el('p', { c: 'ch-aviso', x: 'Lo que necesita: ' + necesita }), el('label', { c: 'f', for: para.id, x: 'Para' }), para, el('label', { c: 'f', for: a.id, x: 'Asunto' }), a, el('label', { c: 'f', for: t.id, x: 'Mensaje' }), t, fila(g, c, ya), s);
  },
  cita({ id, titulo, fecha, hora, minutos, nota }) {
    const e = R.una(id), s = el('p', { c: 'status', role: 'status' }), dia = new Date(fecha + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }), suma = (n, d) => { const x = new Date(`${fecha}T${d ? '00:00' : hora}`); d ? x.setDate(x.getDate() + n) : x.setMinutes(x.getMinutes() + n); const z = y => String(y).padStart(2, '0'); return `${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())}T${z(x.getHours())}:${z(x.getMinutes())}:00`; };
    const g = el('button', { type: 'button', c: 'btn', x: 'Ponerlo en mi calendario', onclick: async () => { g.disabled = true; s.textContent = 'Apuntando…'; try { const r = await enchufe('Google Calendar', 'create_event', { summary: titulo, startTime: hora ? `${fecha}T${hora}:00` : `${fecha}T00:00:00`, endTime: hora ? suma(minutos) : suma(1, true), ...(hora ? {} : { allDay: true }), ...(nota ? { description: nota } : {}) }); s.replaceChildren('Está en tu Google Calendar. ', r.htmlLink ? enlace(r.htmlLink, 'Verlo') : ''); if (e) R.guardar(id, { fecha, proximo: titulo }); aviso(`La cita «${titulo}» está en el calendario.`); } catch (x) { g.disabled = false; s.textContent = x.humano; } } });
    caja(titulo, el('p', { x: `${dia}${hora ? `, a las ${hora} (${minutos} min)` : ', todo el día'}` }), nota && el('p', { c: 'status', x: nota }), fila(g), s);
  },
  nuevas(l) { const c = caja(`${l.length} ${l.length === 1 ? 'empresa nueva' : 'empresas nuevas'}`); for (const x of l) { const ya = R.filas().some(e => e.nombre.toLowerCase() === String(x.empresa).toLowerCase()), b = el('button', { type: 'button', c: 'btn ghost', x: ya ? 'Ya está' : 'Añadir', disabled: ya, onclick: async () => { b.disabled = true; try { const e = await R.anadir(x); b.textContent = 'Añadida'; charla.push({ quien: 'App', texto: `Pedro ha añadido ${e.empresa} al radar, código ${e.id}` }); } catch (z) { b.disabled = false; b.textContent = 'Repetir'; aviso(dice(z)); } } }); c.append(el('div', { c: 'ch-nueva' }, el('div', {}, el('b', { x: x.empresa }), el('p', { x: [x.ciudad, x.total == null ? '' : `score ~${x.total}`].filter(Boolean).join(' · ') }), el('p', { x: x.senal || '' }), /^https:/.test(x.fuente || '') && enlace(x.fuente, 'Ver fuente')), b)); } baja(); },
  fuentes(l) { hilo.append(el('p', { c: 'ch-aviso' }, 'Fuentes: ', ...l.flatMap((f, i) => [i ? ', ' : '', enlace(f.url, f.title || f.url)]))); baja(); },
  apuntado({ id, pon, antes }) { const N = { necesita: 'qué necesita', proximo: 'próximo paso', fecha: 'fecha', personas: 'personas', decide: 'quién decide', tel: 'teléfono', email: 'correo', etapa: 'etapa', ultimo: 'último contacto', notas: 'nota' }, e = R.una(id), b = el('button', { type: 'button', c: 'ch-mini', x: 'Deshacer', onclick: () => { R.guardar(id, antes); b.disabled = true; b.textContent = 'Deshecho'; charla.push({ quien: 'App', texto: `Pedro ha deshecho lo apuntado en ${e.nombre}` }); } }); hilo.append(el('p', { c: 'ch-aviso' }, `Apuntado en ${e.nombre}: ${Object.keys(pon).map(k => N[k] || k).join(', ')}. `, b)); baja(); }
};

// ---------- Trabajar ----------
const susManos = (() => { let m = null; return n => (m = m || manos({ get memoria() { return memoria; }, get ella() { return ella; }, guarda: () => guardaBien, piensa: (t, o) => piensa(t, { cache: false, ...o }), estado: di, aviso, tarjeta: (t, x) => { if (panel.hidden) abrir(); TARJETAS[t](x); }, nombra: id => nombradas.push(id), trabaja: n => { const v = trabaja(n); return v && v.map(e => e.nombre); }, empuja: () => encargos(), enchufe }))(n); })();
const apuntaDiario = (tipo, t) => { memoria.d.diario = [...memoria.d.diario, { a: new Date().toISOString(), tipo, texto: t.slice(0, 600) }].slice(-80); memoria.guardar(); };
/** Estudia las siguientes, una detrás de otra. La pone en marcha él, dice cuántas y puede pararla. Al primer límite de uso, para. */
function trabaja(n = 3) {
  if (tarea || !piensa || R.lectura) return null; const van = ventas.porEstudiar(R.filas()).slice(0, n); if (!van.length) return null; tarea = { dice: '', para: false, hechas: [] };
  (async () => {
    let fin = ''; for (const [i, e] of van.entries()) {
      if (tarea.para) { fin = 'La has parado tú.'; break; } tarea.dice = `Estudiando ${i + 1} de ${van.length}: ${e.nombre}`; if (!pensando) di(tarea.dice); pintaDia();
      try { await R.estudiar(e.id); const d = R.una(e.id); tarea.hechas.push(`${d.nombre}: score ${d.score ?? 'sin evaluar'}, ficha ${d.ficha} de 6${d.listo ? ', lista para escribirle' : ''}`); } catch (x) { fin = `Con ${e.nombre} he tenido que parar: ${dice(x)}`; if (['rate_limited', 'not_granted', 'sampling_disabled', 'session_expired'].includes(x.code)) break; }
    }
    const h = tarea.hechas; tarea = null; if (h.length) apuntaDiario('estudio', `He estudiado ${h.length}. ${h.join('. ')}`); aviso([h.length ? `He estudiado ${h.length}: ${h.join('; ')}.` : 'No he podido estudiar ninguna.', fin].filter(Boolean).join(' ')); di(estadoLibre());
  })(); return van;
}
async function una(texto_, f) { if (tarea || !ella || !piensa) return; tarea = { dice: texto_, para: false, sola: true, hechas: [] }; di(texto_); pintaDia(); let r; try { r = await f(); } catch (e) { tarea = null; aviso(dice(e)); } tarea = null; di(estadoLibre()); pintaDia(); return r; }
const mirar = () => una('Preparando el día', async () => { if (!memoria.d.propuestas.some(p => p.estado === 'pendiente')) memoria.d.hallazgos = []; const r = await ella.mirar(); if (r.resumen) { if (!r.nuevos.some(x => x.grave)) aviso(r.resumen); } else aviso('He mirado y sigue igual: lo que ya te propuse es lo que toca.'); });
const cierra = () => una('Repasando el día', async () => { const n = await ella.noche(); aviso(`Repaso del día: ${n.texto} Mañana: ${n.foco}`); });
const encargos = async () => { try { await ella.pasoEncargo(); } catch (e) { console.warn(e); } pintaDia(); };

// ---------- Su día ----------
let pide = 0; function pintaDia() { clearTimeout(pide); pide = setTimeout(() => { if (R.tab === 'chiara') { if (!$('#p-chiara').contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') dibuja(); } }, 60); }
const HACER = { estudiar: ['Estudiarla ahora', e => responde(`Estudia ${e.nombre} (código ${e.id}) y cuéntame qué has encontrado.`)], escribir: ['Preparar el mensaje', e => responde(`Prepara un mensaje para ${e.nombre} (código ${e.id}).`)] };
const accion = clave => { const [, t, id] = /^([a-z]+)_(.+)$/.exec(clave) || [], e = id && R.una(id); if (!e) return []; return [HACER[t] && el('button', { type: 'button', c: 'btn ghost', x: HACER[t][0], onclick: () => HACER[t][1](e) }), el('button', { type: 'button', c: 'btn ghost', x: 'Abrir ficha', onclick: () => R.abrir(id) })]; };
function dibuja() {
  const P = $('#p-chiara'); if (!ella || !R.cargado) { P.replaceChildren(el('p', { c: 'count', x: 'Chiara está abriendo el radar…' })); return; }
  const d = memoria.d, v = ve(), pend = d.propuestas.filter(x => x.estado === 'pendiente'), si = d.propuestas.filter(x => x.estado === 'si'), F = R.filas(), n = ella.nota(), q = ventas.contestan(F), boton = (t, f, c = 'btn ghost') => el('button', { type: 'button', c, x: t, onclick: f, disabled: !!tarea || !piensa });
  const decide = (x, s) => { ella.decidir(x.id, s); charla.push({ quien: 'App', texto: `Pedro ${s ? 'acepta' : 'rechaza'} tu propuesta: ${x.que}` }); dibuja(); }, acaba = (x, s) => una('Aprendiendo de cómo acabó', async () => { const r = await ella.resultado(x.id, s); if (r.aprendido) aviso(`Lo que saco en claro: ${r.aprendido}`); });
  const lista_ = (t, h, no) => el('section', {}, el('h3', { x: t }), ...(h.length ? h : [el('p', { c: 'count', x: no })]));
  P.replaceChildren(
    el('div', { c: 'ch-dia' }, cara('grande'), el('div', {}, el('h2', { x: tarea ? tarea.dice : 'El día de Chiara' }), el('p', { c: 'count', x: `${F.filter(e => e.ficha >= 5 && e.temp !== 'CANAL').length} estudiadas, ${F.filter(e => e.listo && e.etapa === 1).length} listas para escribirles, ${F.filter(e => e.etapa >= 2 && e.etapa <= 6).length} en conversación.${guardaBien ? '' : ' Hoy no llego a mi memoria: lo que hablemos no quedará.'}` }), el('p', { c: 'count', x: ventas.meta(F, R.PAISES).texto }),
      fila(el('button', { type: 'button', c: 'btn', x: 'Hablar con ella', onclick: () => abrir() }), tarea && !tarea.sola ? el('button', { type: 'button', c: 'btn ghost', x: 'Parar', onclick: () => { if (tarea) { tarea.para = true; di('Acabo esta y paro'); } } }) : boton('Que estudie 3 empresas', () => trabaja(3)), boton('Que prepare el día', mirar), boton('Cerrar el día', cierra)))),
    el('div', { c: 'cols' },
      el('div', {},
        lista_('Te propone', pend.map(x => el('article', { c: 'ch-prop' }, el('p', {}, el('b', { x: x.que })), el('p', { x: x.porque }), x.comoSabre && el('p', { c: 'status', x: 'Se verá en: ' + x.comoSabre }), fila(el('button', { type: 'button', c: 'btn', x: 'Sí', onclick: () => decide(x, true) }), el('button', { type: 'button', c: 'btn ghost', x: 'No', onclick: () => decide(x, false) }), ...accion(x.clave)))), 'Nada todavía. Pulsa «Que prepare el día» y te dirá tres cosas como mucho.'),
        si.length ? lista_('Dijiste que sí. ¿Cómo acabó?', si.slice(-6).map(x => el('article', { c: 'ch-prop' }, el('p', { x: x.que }), fila(boton('Bien', () => acaba(x, 'bien')), boton('Igual', () => acaba(x, 'igual')), boton('Mal', () => acaba(x, 'mal')), ...accion(x.clave))))) : null,
        lista_('Lo que toca, según las cuentas', v.slice(0, 14).map(x => el(x.id ? 'button' : 'p', { c: 'ch-ve' + (x.grave ? ' grave' : ''), ...(x.id ? { type: 'button', onclick: () => R.abrir(x.id) } : {}), x: x.texto })), 'Todo en orden.')),
      el('div', {},
        turnos.length ? lista_('Su turno de noche', turnos.map(t => el('p', {}, el('b', { x: t.dia + ': ' }), t.texto))) : null,
        lista_('Encargos que no suelta', ella.encargos().slice(0, 6).map(x => el('div', {}, el('p', { x: x.texto }), x.sigue && fila(boton('Dar un paso ahora', () => una('Con tu encargo', async () => { const y = memoria.d.encargos.find(z => z.id === x.id); if (y) y.ultimo = 0; await ella.pasoEncargo(); aviso(`Encargo: ${ella.encargos().find(z => z.id === x.id)?.texto || 'sigue'}`); })), boton('Ya no lo quiero', () => { ella.encargo({ que: 'dejar', id: x.id }); dibuja(); })))), 'Pídele algo que haya que averiguar o vigilar, y no lo suelta hasta tenerlo.'),
        q.pais.length + q.linea.length ? lista_('Quién contesta', [...q.pais, ...q.linea].map(x => el('p', { x: `${x.nombre}: ${x.contestan} de ${x.escritas}` }))) : null,
        lista_('Lo que ha aprendido', [el('p', { c: 'count', x: n.texto + '.' }), ...d.lecciones.map(x => el('p', { x: `${x.texto} (${x.casos.length >= 3 ? 'ya es un patrón' : 'de momento, una sospecha'})` }))]),
        lista_('Lo que recuerda de ti', (d.recuerdos || []).slice(-8).reverse().map(x => el('p', {}, x.texto + ' ', el('button', { type: 'button', c: 'ch-mini', x: 'Olvidar', onclick: () => { caracter.olvidar(memoria, x.id); dibuja(); } }))), 'Todavía nada. Lo va guardando al terminar de hablar contigo.'),
        lista_('Su diario', d.diario.slice(-6).reverse().map(x => el('p', {}, el('b', { x: new Date(x.a).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' ' }), x.texto)), 'Vacío.'))));
}

// ---------- Su memoria: en la base de datos privada de esta página ----------
async function recordar() {
  const db = R.db; let doc = null, t = '', rev = 0, ultimo = null, enMarcha = false, reloj = 0;
  try { if (db) { doc = db.doc('chiara/memoria'); const s = await espera(doc.get(), 12000, null); if (!s || (!s.exists && s.metadata?.fromCache)) doc = null; else if (s.exists) { t = s.data().texto || ''; rev = s.data().rev || 0; } } } catch (e) { console.warn(e); doc = null; }     // si no se sabe qué hay guardado, no se escribe encima
  const guarda = async () => { if (enMarcha || ultimo === null || !doc) return; enMarcha = true; const x = ultimo; ultimo = null; try { await doc.set({ texto: x, rev: ++rev, de: YO, a: new Date().toISOString() }); guardaBien = true; } catch (e) { console.warn(e); guardaBien = false; if (ultimo === null) ultimo = x; } enMarcha = false; if (ultimo !== null) reloj = setTimeout(guarda, guardaBien ? 0 : 8000); };
  try { memoria = abrirMemoria(t, x => { if (!doc) return; ultimo = x; clearTimeout(reloj); reloj = setTimeout(guarda, 700); }); guardaBien = !!doc; } catch (e) { console.warn(e); doc = null; guardaBien = false; memoria = abrirMemoria('', () => { }); }     // dañada: no se toca lo guardado
  // Si la abre en otro sitio a la vez, aquí se pone al día con lo último
  if (doc) doc.onSnapshot(s => { if (!s.exists || s.metadata?.fromCache) return; const x = s.data(); if (x.de === YO || (x.rev || 0) <= rev || ultimo !== null) return; try { const n = JSON.parse(x.texto); for (const k of Object.keys(memoria.d)) delete memoria.d[k]; Object.assign(memoria.d, n); rev = x.rev; pintaDia(); } catch { } }, e => console.warn(e));
  try { if (db) turnos = (await espera(db.collection('chiara_turnos').orderBy('a', 'desc').limit(3).get(), 12000, { docs: [] })).docs.map(x => x.data()).filter(x => x && x.texto).map(x => ({ dia: String(x.dia || '').slice(0, 10), texto: String(x.texto).slice(0, 700) })); } catch (e) { console.warn(e); }
}

// ---------- Arranque ----------
addEventListener('radar', () => { if (lista || R.tab === 'chiara') pintaDia(); if (!panel.hidden) pintaIdeas(); });
document.addEventListener('click', e => { if (e.target.closest('#d-chiara')) abrir(R.sel); });
(async () => {
  preparaVoz(); if (R.tab === 'chiara') { dibuja(); if (matchMedia('(min-width:1100px)').matches) abrir(); }
  [piensa] = await Promise.all([espera(usa('sample'), 20000, null), new Promise(ok => { const t0 = Date.now(), m = () => R.cargado || Date.now() - t0 > 20000 ? ok() : setTimeout(m, 150); m(); })]);
  await recordar(); try { limites = piensa ? await piensa.limits() : null; } catch { }
  ella = crearElla({ memoria, datos, avisar: async t => aviso(t.replace(/^Chiara: /, '')),
    pensar: async ({ sistema, texto: t, esquema }) => ({ dato: await piensa.json(`${sistema}\n\n${t}\n\nDevuelve SOLO un objeto JSON con esta forma:\n${JSON.stringify(esquema)}`, { cache: false, modelTier: 'default' }), usd: VALE }),
    buscar: piensa && limites?.webSearch ? async q => { const r = await piensa(`Hoy es ${R.hoy()}. Busca en internet y contesta en español, en menos de 150 palabras, con datos concretos. Si no lo encuentras, dilo. Pregunta: ${q}`, { webSearch: true, cache: false }); return { texto: r.text, fuentes: (r.sources || []).slice(0, 4).map(s => ({ titulo: String(s.title || 'Fuente').slice(0, 60), url: s.url })), usd: VALE }; } : null });
  lista = true; const b = hilo.querySelector('.ch-b.ella p'); if (b && !charla.length) b.textContent = saludo(); di(!piensa ? 'Aquí no puede contestar: abre la página en claude.ai' : limites && !limites.tools ? 'Contigo, pero aquí no puede tocar el radar' : estadoLibre()); if (R.tab === 'chiara') dibuja();
  window.chiara = { abrir, cerrar, responde, get ella() { return ella; }, get memoria() { return memoria; } };
})();
