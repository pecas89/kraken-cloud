// Vivir en la casa: a quién llamas, dónde está, su agenda y la llamada sin salir de aquí.
// La llamada es la de siempre (llamada.html, con sus gráficos, su cámara y su diario), abierta dentro. Mientras habláis, la casa en 3D se para: el móvil respira.
const $ = id => document.getElementById(id), clave = () => localStorage.getItem('kraken_token') || '';
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
// Dónde se pone cada una en cada sitio: junto a lo que está haciendo y a la vista de quien entra
// Si está en su cuarto, no se la ve: su puerta está cerrada
const PUESTOS = { salon: { a: [2.05, 9.35] }, estudio: { a: [-10.0, 9.7] } };
const CARAS = { anastasia: '/assets/casa3d/anastasia.webp' };
const NOMBRES = { anastasia: 'Anastasia', valentina: 'Valentina', lucero: 'Lucero', fiona: 'Fiona', amira: 'Amira', chiara: 'Chiara' };
const SITIO = { salon: 'En el salón', estudio: 'En el estudio', cuarto: 'En su cuarto' };
/** Sin haber entrado con la cuenta no se cuenta nada de nadie: solo que Anastasia está en casa. */
const sinCuenta = noche => Object.keys(NOMBRES).map(id => ({ id, nombre: NOMBRES[id], lista: id === 'anastasia', enlace: id === 'anastasia' ? '/llamada' : '', sitio: id === 'anastasia' ? (noche ? 'salon' : 'estudio') : null, puerta: false, que: '', agenda: [] }));

/** La que tiene su propia página fuera (un artefacto de Claude) no se puede abrir dentro de la casa: su puerta abre otra pestaña. */
const fuera = g => { try { return !!g && !!g.enlace && new URL(g.enlace, location.origin).origin !== location.origin; } catch (e) { return false; } };

export function montarHogar(casa) {
  let gente = [], aqui = 'entrada', visita = null, enPuerta = '', viene = ''; const puesta = new Map(), de = id => gente.find(g => g.id === id);
  const donde = g => g.sitio === 'cuarto' ? g.id : g.sitio, puesto = g => PUESTOS[g.sitio];

  async function traer() {
    const hora = +new Date().toLocaleString('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' }); let l = null;
    if (clave()) try { const r = await fetch('/anastasia/casa/hogar', { headers: { 'x-kraken-token': clave() }, cache: 'no-store' }); if (r.ok) l = (await r.json()).gente; } catch (e) { }
    gente = l || sinCuenta(hora >= 20 || hora < 7); $('sin-cuenta').hidden = !!l;
    for (const g of gente) { const p = g.lista && CARAS[g.id] && puesto(g), antes = puesta.get(g.id), k = p ? JSON.stringify(p) : ''; if (antes === k) continue; puesta.set(g.id, k); if (p) casa.moverPersona({ id: g.id, nombre: g.nombre, imagen: CARAS[g.id], ...p }); else casa.quitarPersona(g.id); }
    tarjeta(); if ($('gente').open) lista();
  }
  /** La tarjeta de abajo: quién hay donde estás, o de quién es el cuarto en el que has entrado. */
  function tarjeta() {
    const f = fuera(de(viene)) ? de(viene) : fuera(de(aqui)) ? de(aqui) : null; if (f) { $('ella').hidden = false; $('t-ella').textContent = f.id === viene ? `${f.nombre} te espera en su despacho.` : `El cuarto de ${f.nombre}. Está trabajando en su despacho.`; const b = $('con-ella'); b.hidden = false; b.textContent = `Hablar con ${f.nombre}`; b.onclick = () => llamar(f.id); return; }
    const g = gente.find(x => x.id === enPuerta && x.puerta) || gente.find(x => x.lista && x.sitio && !x.puerta && donde(x) === aqui), suyo = !g && de(aqui), t = $('ella'); t.hidden = !g && !suyo; if (t.hidden) return;
    $('t-ella').textContent = g ? g.puerta ? `${g.nombre} está en su cuarto, con la puerta cerrada.` : `${g.nombre}${g.que ? ': ' + g.que + '.' : ' está aquí.'}` : suyo.lista ? `El cuarto de ${suyo.nombre}. Ahora no está.` : `El cuarto de ${suyo.nombre}. Todavía no ha llegado.`;
    const b = $('con-ella'); b.hidden = !g; if (g) { b.textContent = g.puerta ? 'Llamar a su puerta' : `Hablar con ${g.nombre}`; b.onclick = () => llamar(g.id); }
  }
  function lista() {
    $('l-gente').replaceChildren(...gente.map(g => {
      const li = el('li', g.lista ? '' : 'falta'), cara = el('span', 'cara', CARAS[g.id] ? '' : g.nombre[0]), tx = el('div', 'quien'); if (CARAS[g.id]) cara.style.backgroundImage = `url(${CARAS[g.id]})`;
      tx.append(el('b', '', g.nombre), el('span', '', g.lista ? `${fuera(g) ? 'En su despacho' : SITIO[g.sitio] || 'En casa'}${g.que ? ', ' + g.que : ''}.` : g.que || 'Todavía no ha llegado.')); li.append(cara, tx);
      if (g.lista) { const b = el('button', 'boton si', g.puerta ? 'Llamar a su puerta' : 'Llamar'); b.type = 'button'; b.onclick = () => { $('gente').close(); llamar(g.id); }; li.append(b); }
      if (g.agenda.length) { const d = el('details'), u = el('ul', 'agenda'), sig = g.agenda.find(x => !x.hecho && !x.pasada); d.append(el('summary', '', sig ? `Su agenda de hoy. Lo próximo: ${sig.hora}, ${sig.que}` : 'Su agenda de hoy')); for (const x of g.agenda) { const q = el('li', x.hecho || x.pasada ? 'hecho' : ''); q.append(el('b', '', x.hora), ` ${x.que}${x.hecho ? ' ✓' : x.pasada ? ' (no llegó a hacerlo)' : ''}`); u.append(q); } d.append(u); li.append(d); }
      return li;
    }));
  }

  // --- La visita: vas hasta ella y la llamada se abre dentro
  const espera = ms => new Promise(r => setTimeout(r, ms));
  async function llamar(id) {
    const g = de(id); if (!g || !g.lista || visita) return; if (fuera(g)) { viene = ''; window.open(g.enlace, '_blank', 'noopener'); aviso(`${g.nombre} te atiende en su despacho, en otra pestaña.`); return tarjeta(); } const v = visita = { id }; enPuerta = ''; $('ella').hidden = true;
    // Si está en su cuarto, se llama a la puerta y sale ella: su cuarto es suyo
    const a = g.sitio === 'cuarto' ? 'salon' : g.sitio, va = PUESTOS[a]; if (g.puerta) { aviso(`Has llamado a la puerta de ${g.nombre}. Sale al salón.`); if (CARAS[id] && va) { casa.moverPersona({ id, nombre: g.nombre, imagen: CARAS[id], ...va }); puesta.set(id, 'fuera'); } }
    abrir(g, g.puerta); if (a) { casa.viajar(a); const t0 = Date.now(); await espera(300); while (casa.andando && Date.now() - t0 < 6000) await espera(120); }
    if (visita === v) { v.llegado = true; enseñar(); }
  }
  /** Se carga mientras caminas, para que al llegar ya esté. Solo se abre dentro lo que es de esta casa; lo de fuera, en su propia página. */
  function abrir(g, puerta) {
    const u = new URL(g.enlace, location.origin), m = document.createElement('iframe'); u.searchParams.set('casa', puerta ? 'puerta' : 'si'); const q = new URLSearchParams(location.search).get('api'); if (q) u.searchParams.set('api', q);
    m.title = `Llamada con ${g.nombre}`; m.allow = 'microphone; camera; autoplay; screen-wake-lock; fullscreen'; m.src = u.href; visita.marco = m; $('t-visita').textContent = `Con ${g.nombre}`; $('visita').append(m);
  }
  function enseñar() { const v = visita; if (!v || !v.llegado) return; $('visita').hidden = false; requestAnimationFrame(() => $('visita').classList.add('dentro')); setTimeout(() => { if (visita === v) casa.pausa(true); }, 700); v.marco.focus(); }
  function volver(pasa) {
    const v = visita; if (!v) return; visita = null; casa.pausa(false); $('visita').classList.remove('dentro'); $('visita').hidden = !pasa ? $('visita').hidden : true;
    setTimeout(() => { v.marco.remove(); if (!visita) $('visita').hidden = true; }, 450); puesta.delete(v.id); traer().then(() => { if (!pasa || !de(pasa) || !de(pasa).lista) return; if (fuera(de(pasa))) { viene = pasa; tarjeta(); } else llamar(pasa); });      // otra pestaña solo se abre con un toque suyo
  }
  addEventListener('message', e => { if (!visita || e.origin !== location.origin || e.source !== visita.marco.contentWindow || !e.data) return; if (e.data.casa === 'colgado') volver(); else if (e.data.casa === 'pasa') volver(String(e.data.id || '')); });
  $('b-volver').onclick = () => { const w = visita && visita.marco.contentWindow; try { w.postMessage({ casa: 'cuelga' }, location.origin); } catch (e) { } volver(); };
  let quita = 0; function aviso(t) { $('donde').textContent = t; clearTimeout(quita); quita = setTimeout(() => { if ($('donde').textContent === t) $('donde').textContent = ''; }, 5000); }

  $('b-gente').onclick = () => { lista(); $('gente').showModal(); traer(); }; $('x-gente').onclick = () => $('gente').close(); $('gente').onclick = e => { if (e.target === $('gente')) $('gente').close(); };
  setInterval(() => { if (!document.hidden && !visita) traer(); }, 60e3); addEventListener('storage', e => { if (e.key === 'kraken_token') traer(); }); traer();
  /** Ir a un sitio. A un cuarto con su dueña dentro no se entra: te quedas en la puerta. */
  function ir(s) { const g = de(s); enPuerta = g && g.puerta ? s : ''; if (enPuerta) return tarjeta(); casa.viajar(s); }
  /** Si has entrado andando sin llamar, sales. */
  function enSitio(s) { if (s !== aqui) viene = ''; aqui = s; const g = de(s); if (g && g.puerta && !visita) { enPuerta = s; aviso(`La puerta de ${g.nombre} está cerrada.`); casa.viajar('salon'); } else if (s !== 'salon') enPuerta = ''; tarjeta(); }
  return { ir, enSitio, tocada: p => llamar(p.id), llamar, volver, traer, get gente() { return gente; }, get visita() { return visita; } };
}
