/**
 * LA MESA en pantalla: el gráfico de la empresa que analizáis, con sus marcos de tiempo, noticias, bróker y estrategias.
 * crearMesa({ raiz, pedir, decir, alCambiar }) -> { abrir({ activo, marco }), refrescar(), cerrar(), abierta }
 * Los textos que llegan de fuera (noticias, nombres) se ponen siempre como texto, nunca como HTML.
 */
const MARCOS = ['5m', '15m', '1H', '4H', '1D'], PARTES = [['grafico', 'Gráfico'], ['noticias', 'Noticias'], ['broker', 'Bróker'], ['estrategias', 'Estrategias'], ['diario', 'Diario']];
const C = { sube: '#2fae83', baja: '#e2604c', m20: '#c98500', m50: '#3987e5', m200: '#cfc3b4', fondo: '#1b1511', red: '#f4ebe014', tinta: '#f4ebe0', tenue: '#b8a898', examen: '#f4ebe00d' };
const el = (t, clase, texto) => { const x = document.createElement(t); if (clase) x.className = clase; if (texto != null) x.textContent = texto; return x; };
const num = (x, d = 2) => x == null ? '–' : x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
const hora = (t, marco) => new Date(t).toLocaleString('es-ES', { timeZone: 'Europe/Rome', ...(marco === '1D' ? { day: 'numeric', month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) });

export function crearMesa({ raiz, pedir, decir, alCambiar }) {
  let datos = null, parte = 'grafico', pide = 0, fuera = 0, dedo = null, mira = -1, reloj = 0;
  const cabeza = el('div', 'mesa-cabeza'), titulo = el('div', 'mesa-titulo'), nombre = el('h2'), precio = el('p', 'mesa-precio'), cierra = el('button', 'mesa-x', 'Cerrar');
  const marcos = el('div', 'mesa-marcos'), cuerpo = el('div', 'mesa-cuerpo'), partes = el('div', 'mesa-partes'), lienzo = el('canvas'), dato = el('p', 'mesa-dato'), leyenda = el('p', 'mesa-leyenda'), aviso = el('p', 'mesa-aviso');
  cierra.type = 'button'; aviso.setAttribute('role', 'status'); lienzo.tabIndex = 0; lienzo.setAttribute('role', 'img');
  for (const [t, c] of [['Media 20', C.m20], ['Media 50', C.m50], ['Media 200', C.m200]]) { const s = el('span', '', t), r = el('i'); r.style.background = c; s.prepend(r); leyenda.append(s); }
  leyenda.append(el('span', '', 'Vela hueca: sube · rellena: baja'));
  titulo.append(nombre, precio); cabeza.append(titulo, cierra); raiz.replaceChildren(cabeza, marcos, cuerpo, partes); marcos.setAttribute('role', 'group'); marcos.setAttribute('aria-label', 'Marco de tiempo'); partes.setAttribute('role', 'group'); partes.setAttribute('aria-label', 'Qué ver');
  const boton = (t, alPulsar, si) => { const b = el('button', 'boton', t); b.type = 'button'; if (si != null) b.setAttribute('aria-pressed', si); b.onclick = alPulsar; return b; };

  // --- El dibujo
  function dibujar() {
    const d = datos, x = lienzo.getContext('2d'), dpr = devicePixelRatio || 1, W = lienzo.clientWidth, H = lienzo.clientHeight; if (!d || !W || parte !== 'grafico') return;
    lienzo.width = Math.round(W * dpr); lienzo.height = Math.round(H * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = C.fondo; x.fillRect(0, 0, W, H); x.font = '500 11px Inter,system-ui,sans-serif'; x.textBaseline = 'middle';
    const dig = d.digitos, ancho = Math.max(44, Math.ceil(x.measureText(num(d.precio * 1.1, dig)).width) + 12), an = W - ancho, conRsi = H > 300, abajo = 18, hr = conRsi ? 46 : 0, hp = H - abajo - hr - (conRsi ? 10 : 0), n = Math.min(d.velas.length, Math.max(30, Math.floor(an / 5.2)));
    fuera = Math.max(0, Math.min(d.velas.length - n, fuera)); const i0 = d.velas.length - n - Math.round(fuera), v = d.velas.slice(i0, i0 + n), paso = an / n;
    let lo = Math.min(...v.map(q => q[3])), hi = Math.max(...v.map(q => q[2])); const aire = (hi - lo) * .08 || 1;
    for (const o of d.operaciones) for (const p of [o.entrada, o.stop, o.objetivo]) if (p && p > lo - (hi - lo) * .6 && p < hi + (hi - lo) * .6) { lo = Math.min(lo, p); hi = Math.max(hi, p); }
    lo -= aire; hi += aire; const Y = p => 6 + (hi - p) / (hi - lo) * (hp - 12), X = i => (i + .5) * paso;
    x.textAlign = 'left'; const bruto = (hi - lo) / 5, pot = 10 ** Math.floor(Math.log10(bruto)), cada = [1, 2, 2.5, 5, 10].map(m => m * pot).find(m => m >= bruto);
    for (let p = Math.ceil(lo / cada) * cada; p < hi; p += cada) { x.strokeStyle = C.red; x.beginPath(); x.moveTo(0, Y(p)); x.lineTo(an, Y(p)); x.stroke(); x.fillStyle = C.tenue; x.fillText(num(p, dig), an + 6, Y(p)); }
    x.textAlign = 'center'; let ult = -99; for (let i = 0; i < n; i++) { const a = new Date(v[i][0]), b = i ? new Date(v[i - 1][0]) : a, corte = d.marco === '1D' ? a.getMonth() !== b.getMonth() : d.marco === '4H' ? a.getDate() !== b.getDate() && a.getDay() === 1 : a.getDate() !== b.getDate(); if (corte && X(i) - ult > 52 && X(i) < an - 16) { ult = X(i); x.fillStyle = C.tenue; x.fillText(a.toLocaleDateString('es-ES', d.marco === '1D' ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }), X(i), H - 8); } }
    const rotulos = [], raya = (p, color, texto, guion = [5, 4]) => { if (p <= lo || p >= hi) return; x.setLineDash(guion); x.strokeStyle = color; x.lineWidth = 1; x.beginPath(); x.moveTo(0, Y(p)); x.lineTo(an, Y(p)); x.stroke(); x.setLineDash([]); if (texto && !rotulos.some(y => Math.abs(y - Y(p)) < 15)) { rotulos.push(Y(p)); x.textAlign = 'left'; const w = x.measureText(texto).width + 8; x.fillStyle = C.fondo + 'e0'; x.fillRect(4, Y(p) - 14, w, 13); x.fillStyle = C.tinta; x.fillText(texto, 8, Y(p) - 7.5); } };
    if (d.precio > lo && d.precio < hi) rotulos.push(Y(d.precio) + 7);
    d.resistencias.forEach(q => raya(q.precio, '#f4ebe05c', 'Resistencia')); d.soportes.forEach(q => raya(q.precio, '#f4ebe05c', 'Soporte'));
    d.operaciones.forEach(o => { raya(o.entrada, C.tinta, o.suya ? `${o.lado === 'compra' ? 'Compra' : 'Venta'} de Anastasia` : `${o.lado === 'compra' ? 'Compra' : 'Venta'} del laboratorio`, []); if (o.stop) raya(o.stop, C.baja, 'Stop'); if (o.objetivo) raya(o.objetivo, C.sube, 'Objetivo'); });
    const g = Math.max(1, Math.min(9, paso * .68));
    v.forEach((q, i) => { const [, o, h, l, c] = q, s = c >= o, px = Math.round(X(i)) + .5; x.strokeStyle = x.fillStyle = s ? C.sube : C.baja; x.lineWidth = 1; x.beginPath(); x.moveTo(px, Y(h)); x.lineTo(px, Y(Math.max(o, c))); x.moveTo(px, Y(Math.min(o, c))); x.lineTo(px, Y(l)); x.stroke(); const a = Y(Math.max(o, c)), b = Math.max(1, Y(Math.min(o, c)) - a); if (s && g >= 3) x.strokeRect(px - g / 2 + .5, a + .5, g - 1, Math.max(.5, b - 1)); else x.fillRect(px - g / 2, a, g, b); });
    const curva = (s, color, w) => { x.strokeStyle = color; x.lineWidth = w; x.lineJoin = 'round'; x.beginPath(); let va = false; s.slice(i0, i0 + n).forEach((p, i) => { if (p == null) { va = false; return; } const y = Math.max(-20, Math.min(hp + 20, Y(p))); va ? x.lineTo(X(i), y) : x.moveTo(X(i), y); va = true; }); x.save(); x.stroke(); x.restore(); };
    x.save(); x.beginPath(); x.rect(0, 0, an, hp); x.clip(); curva(d.ema200, C.m200, 2); curva(d.ema50, C.m50, 2); curva(d.ema20, C.m20, 2); x.restore();
    if (d.precio > lo && d.precio < hi) { x.setLineDash([2, 3]); x.strokeStyle = C.tinta; x.lineWidth = 1; x.beginPath(); x.moveTo(0, Y(d.precio)); x.lineTo(an, Y(d.precio)); x.stroke(); x.setLineDash([]); x.fillStyle = C.tinta; x.beginPath(); x.roundRect(an + 1, Y(d.precio) - 9, ancho - 2, 18, 4); x.fill(); x.fillStyle = '#15110e'; x.textAlign = 'left'; x.fillText(num(d.precio, dig), an + 6, Y(d.precio) + .5); }
    if (conRsi) { const t = hp + 10, R = p => t + (100 - p) / 100 * hr; x.strokeStyle = C.red; for (const p of [30, 70]) { x.beginPath(); x.moveTo(0, R(p)); x.lineTo(an, R(p)); x.stroke(); x.fillStyle = C.tenue; x.textAlign = 'left'; x.fillText('RSI ' + p, an + 6, R(p)); } x.strokeStyle = C.tenue; x.lineWidth = 1.5; x.beginPath(); let va = false; d.rsi.slice(i0, i0 + n).forEach((p, i) => { if (p == null) return; va ? x.lineTo(X(i), R(p)) : x.moveTo(X(i), R(p)); va = true; }); x.stroke(); }
    const k = mira >= 0 ? Math.max(0, Math.min(n - 1, mira)) : n - 1, q = v[k];
    if (mira >= 0) { x.strokeStyle = '#f4ebe080'; x.lineWidth = 1; x.beginPath(); x.moveTo(Math.round(X(k)) + .5, 0); x.lineTo(Math.round(X(k)) + .5, H - abajo); x.stroke(); }
    const m = s => s[i0 + k]; dato.replaceChildren(el('b', '', num(q[4], dig)), ` ${hora(q[0], d.marco)} · abre ${num(q[1], dig)} · máx. ${num(q[2], dig)} · mín. ${num(q[3], dig)} · RSI ${num(m(d.rsi), 0)}`);
    lienzo.setAttribute('aria-label', `Gráfico de ${d.nombre} en velas de ${d.marco}. Precio ${num(d.precio, dig)}. ${MARCOS.filter(t => d.marcos[t]).map(t => `${t}: ${d.marcos[t].tendencia}`).join(', ')}.`); lienzo.dataset.n = n; lienzo.dataset.paso = paso;
  }
  lienzo.onpointerdown = e => { dedo = { x: e.clientX, fuera, movido: false }; lienzo.setPointerCapture(e.pointerId); apunta(e); };
  const apunta = e => { mira = Math.floor((e.clientX - lienzo.getBoundingClientRect().left) / (+lienzo.dataset.paso || 6)); dibujar(); };
  lienzo.onpointermove = e => { if (dedo && Math.abs(e.clientX - dedo.x) > 6) dedo.movido = true; if (dedo && dedo.movido) { mira = -1; fuera = dedo.fuera + (e.clientX - dedo.x) / (+lienzo.dataset.paso || 6); dibujar(); } else apunta(e); };
  lienzo.onpointerup = lienzo.onpointercancel = () => { dedo = null; }; lienzo.onpointerleave = () => { mira = -1; dibujar(); };
  lienzo.onkeydown = e => { const n = +lienzo.dataset.n || 0, s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return; e.preventDefault(); mira = Math.max(0, Math.min(n - 1, (mira < 0 ? n - 1 : mira) + s)); dibujar(); };

  // --- Lo demás, en palabras
  function curvita(e) {      // cómo habría ido, en R; la parte clara es el examen
    const c = el('canvas', 'mesa-curva'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Resultado acumulado: ${num(e.curva.length ? e.curva[e.curva.length - 1][1] : 0, 1)} R`);
    requestAnimationFrame(() => {
      const W = c.clientWidth, H = c.clientHeight, dpr = devicePixelRatio || 1, x = c.getContext('2d'), p = e.curva; if (!W || p.length < 2) return; c.width = W * dpr; c.height = H * dpr; x.scale(dpr, dpr); x.font = '500 11px Inter,system-ui,sans-serif';
      const fin = `${p[p.length - 1][1] > 0 ? '+' : ''}${num(p[p.length - 1][1], 1)} R`; x.font = '500 11px Inter,system-ui,sans-serif'; const mg = Math.ceil(x.measureText(fin).width) + 10; const t0 = p[0][0], t1 = p[p.length - 1][0], lo = Math.min(0, ...p.map(q => q[1])), hi = Math.max(0, ...p.map(q => q[1])), X = t => (t - t0) / (t1 - t0 || 1) * (W - mg), Y = r => 8 + (hi - r) / (hi - lo || 1) * (H - 16), xe = X(e.examenDesde);
      x.fillStyle = C.examen; x.fillRect(xe, 0, W - mg - xe, H); x.fillStyle = C.tenue; if (W - mg - xe > 48) x.fillText('Examen', xe + 5, 12); x.strokeStyle = '#f4ebe033'; x.beginPath(); x.moveTo(0, Y(0)); x.lineTo(W - mg, Y(0)); x.stroke();
      x.strokeStyle = C.m50; x.lineWidth = 2; x.lineJoin = 'round'; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(X(q[0]), Y(q[1])) : x.moveTo(X(q[0]), Y(q[1]))); x.stroke(); x.fillStyle = C.tinta; x.textBaseline = 'middle'; x.fillText(fin, W - mg + 5, Math.max(8, Math.min(H - 8, Y(p[p.length - 1][1]))));
    }); return c;
  }
  // Lo que opera ella: interruptor, cuentas de Pepperstone, lo abierto y por qué, y su diario
  const signo = (x, k = 2) => x == null ? '–' : (x > 0 ? '+' : '') + num(x, k);
  let abiertas = new Set(['Lo que tiene abierto']);      // qué secciones dejaste abiertas
  function suDiario(s) {
    if (!s) return [el('p', '', 'Ahora no se puede leer su diario.')];
    const n = s.nota, r = [], hm = t => new Date(t).toLocaleTimeString('es-ES', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }), R = { AS: 'Asia', EU: 'Europa', US: 'Wall Street' }, coma = x => String(x).replace('.', ',');
    const enlaces = l => { const f = el('p'); for (const q of l || []) if (/^https:\/\//.test(q.url)) f.append(Object.assign(el('a', '', q.titulo), { href: q.url, target: '_blank', rel: 'noopener noreferrer' })); return f.childNodes.length ? [f] : []; };
    const lista = (t, l) => { if (!l || !l.length) return []; const u = el('ul', 'mesa-lista'); for (const x of l) u.append(el('li', '', x)); return [el('p', 'mesa-tenue', t), u]; }, tarjeta = (...x) => { const a = el('article', 'mesa-apunte'); a.append(...x); return a; };
    const parte2 = (t, resumen, ...x) => { const d = el('details', 'mesa-seccion'), h = el('summary', 'mesa-apartado', t); if (resumen) h.append(el('span', '', resumen)); d.append(h, ...x.flat(9)); d.open = abiertas.has(t); d.ontoggle = () => { d.open ? abiertas.add(t) : abiertas.delete(t); }; r.push(d); };
    const ajuste = (t, si, j) => { const b = boton(t, async () => { b.disabled = true; try { await pedir('/anastasia/casa/accion', j); await refrescar(); } catch (e) { b.disabled = false; b.textContent = e.message; } }, si); return b; };
    for (const x of s.salud || []) r.push(el('p', x.grave ? 'mesa-mal' : 'mesa-tenue', (x.grave ? 'Algo va mal: ' : 'Aviso: ') + x.texto + '.'));
    r.push(ajuste(s.activa ? 'Opera sola en la demo: sí' : 'Opera sola en la demo: no', s.activa, { accion: 'operarSola', si: !s.activa }), el('p', 'mesa-cifra', `${signo(n.total, 1)} R`), el('p', '', n.n ? `${n.n} cerradas, ${n.ganadas} ganadas, ${signo(n.eur)} €. Por operación, ${signo(n.media)} R de media, con ${num(n.error)} de margen de error.` : 'Todavía no ha cerrado ninguna operación.'), el('p', 'mesa-tenue', n.texto),
      el('p', 'mesa-tenue', `Hoy: ${s.hoy.aperturas} aperturas, ${signo(s.hoy.eur)} €, y ${num(s.hoy.enRiesgo, 0)} € en riesgo de ${s.limites.perderDiaEur} como mucho. Arriesga ${num(s.riesgo && s.riesgo.eur, 0)} € por operación: ${s.riesgo ? s.riesgo.porque : ''}.${s.impide ? ` Ahora no puede abrir: ${s.impide}.` : ''}`));
    parte2('Lo que tiene abierto', s.abiertas.length ? String(s.abiertas.length) : 'nada', s.abiertas.length ? s.abiertas.map(o => { const a = tarjeta(el('h3', '', `${o.lado === 'compra' ? 'Compra' : 'Venta'} de ${o.activo}${o.de === 'pedro' ? ', la pediste tú' : o.de === 'auto' ? ', automática' : ''}: ${signo(o.R)} R`), el('p', 'mesa-dato', `Entrada ${num(o.entrada, 2)} · stop ${num(o.stop, 2)} · objetivo ${num(o.objetivo, 2)} · arriesga ${num(o.eur, 0)} €${o.maxR ? ` · llegó a ${signo(o.maxR)} R` : ''}`), el('p', '', o.plan && o.plan.razon || o.razon || '')); if (o.plan && (o.plan.desoye || []).length) a.append(el('p', 'mesa-tenue', `Le sugerían cuidado: ${o.plan.desoye.join('; ')}. Ella: ${o.plan.respuesta || 'sigo'}`)); if (o.plan && o.plan.invalida) a.append(el('p', 'mesa-tenue', 'Se equivoca si: ' + o.plan.invalida)); a.append(boton('Ver el gráfico', () => { parte = 'grafico'; fuera = 0; abrir({ activo: o.activo, marco: '1H' }); })); return a; }) : el('p', '', 'Ahora mismo, nada.'), s.cuidado ? el('p', 'mesa-tenue', `Cada minuto, sin gastar: ${s.cuidado}.`) : []);
    const i = (s.informes || [])[0], v = s.vara;
    parte2('Informe de la semana', i ? new Date(i.a).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : 'los domingos', i ? [el('p', '', i.resumen), el('p', 'mesa-dato', `${i.cerradas} cerradas · ${i.ganadas} ganadas · ${signo(i.R)} R · ${signo(i.eur)} €${i.saldo ? ` · saldo ${num(i.saldo)} €` : ''}`), ...[['Bien', i.bien], ['Mal', i.mal], ['La próxima', i.cambio]].filter(x => x[1]).map(([a, b]) => el('p', '', `${a}: ${b}`))] : el('p', '', 'Lo escribe los domingos por la tarde y te avisa.'),
      v ? [el('p', 'mesa-tenue', '¿Vale lo que hace?'), el('p', '', `${v.media == null ? `Lleva ${v.n} para comparar. ` : `De media, ${signo(v.media)} R; entrando al azar, ${signo(v.monos)} R. Gana al ${v.percentil} % de las rachas al azar. `}${s.varaTexto}`), v.cuentaPct == null ? [] : el('p', '', `Su parte de la cuenta: ${signo(v.cuentaPct)} %.${v.indicePct == null ? '' : ` Comprar el S&P 500 y esperar: ${signo(v.indicePct)} %.`}`)] : [], boton('Hazme el informe ahora', () => decir('Hazme el informe de la semana')));
    const G2 = s.normas || []; parte2('Lo que le sugieres', G2.length ? String(G2.length) : 'nada', G2.map(x => tarjeta(el('p', '', x.texto), el('p', 'mesa-tenue', x.acuerdo ? `${{ si: '✓ De acuerdo', 'en parte': '~ En parte', no: '✕ No lo ve' }[x.acuerdo]}: ${x.porque} Hará: ${x.hare}` : 'Todavía lo está pensando.'))), el('p', 'mesa-tenue', 'Sugiérele algo hablando. Lo analiza, te contesta y decide ella.'));
    const m = s.metodo;
    parte2('Su método', m ? `versión ${m.version}` : 'sin escribir', !m ? [el('p', '', 'Todavía no lo ha escrito. Lo saca de todo lo que se ha operado.'), boton('Que lo escriba ahora', () => decir('Repasa todo lo operado y escribe tu método'))] : [el('p', '', m.resumen), ...lista('Lo que ha concluido', m.conclusiones),
      ...m.entradas.map(e => { const w = (s.enVivo || []).find(x => x.k === e.nombre), a = el('article', 'mesa-estrategia'); a.append(el('h3', '', e.nombre), el('p', '', e.cuando), el('p', 'mesa-tenue', `${e.mercados} · ${e.marco} · en vivo: ${w ? `${w.n} operaciones, ${signo(w.media)} R de media` : 'aún ninguna'}`)); const q = e.historia; if (q) a.append(el('p', q.juicio === 'pierde' ? 'mesa-mal' : 'mesa-tenue', q.n ? `Con ${num(q.anos, 1)} años de precios en ${q.mercados} mercados: ${q.n} operaciones, ${signo(q.media)} R de media (±${num(q.error)}). ${{ gana: '✓ Aguanta', pierde: '✕ Pierde; ella decide si la mantiene', suerte: '? No se distingue de la suerte', pocas: '? Sale pocas veces' }[q.juicio]}.` : 'No se ha podido probar con historia.')); return a; }),
      ...lista('Cómo sale', m.salidas), ...lista('Lo que no hace', m.evitar), ...lista('Los avisos de las cuatro estrategias', m.avisos.map(x => `${x.estrategia} en ${x.marco}: ${{ sigo: 'los sigue', miro: 'los mira', ignoro: 'los ignora' }[x.caso]}, ${x.porque}`)), el('p', 'mesa-tenue', 'Lo cambiaría si: ' + m.meEquivoco), boton('Que lo revise', () => decir('Revisa tu método con todo lo que se ha operado'))]);
    const A = s.autos || { lista: [] }, solas = A.lista.filter(x => x.sola), papel = A.lista.filter(x => !x.sola);
    parte2('Estrategias que operan solas', solas.length ? String(solas.length) : 'ninguna aún', ajuste(A.si ? 'Las que se lo ganan operan solas: sí' : 'Las que se lo ganan operan solas: no', !!A.si, { accion: 'autos', si: !A.si }), solas.map(x => tarjeta(el('h3', '', `${x.nombre} en ${x.activo}`), el('p', 'mesa-tenue', `${x.marco} · en vivo: ${x.vivo.n} operaciones, ${signo(x.vivo.total)} R`))), papel.length ? [el('p', 'mesa-tenue', 'En papel, ganándoselo'), ...papel.map(x => el('p', '', `${x.nombre} en ${x.activo}: ${x.papel.n} de 30, ${signo(x.papel.media)} R de media`))] : el('p', '', 'Suben las que aprueban el examen y además ganan 30 operaciones en papel.'));
    const planes = s.planes || [], abre = (s.reloj || []).filter(x => x.abierta).length;
    const reloj = el('ul', 'mesa-reloj'); for (const x of s.reloj || []) { const q = el('li', x.abierta ? 'si' : ''); q.append(el('b', '', x.nombre), ' ' + x.texto); reloj.append(q); }
    parte2('Su reloj', `${abre} abiertos`, reloj, (s.fiestas || []).length ? el('p', 'mesa-tenue', 'Fiestas cerca: ' + s.fiestas.map(x => x.texto.replace(/^./, y => y.toUpperCase())).join('. ') + '.') : []);
    parte2('Su plan de hoy', planes.length ? planes.map(p => R[p.region]).join(' y ') : 'sin escribir', planes.length ? planes.map(p => { const a = tarjeta(el('p', 'mesa-tenue', `${R[p.region]} · ${hm(p.a)}`), el('p', '', p.resumen)); if (p.agenda.length) { const g = el('ul', 'mesa-agenda'); for (const x of p.agenda) { const q = el('li'); q.append(el('b', '', x.hora), ` ${x.que}${x.importante ? ' · importante' : ''}`); g.append(q); } a.append(g); } if (p.evitar.length) a.append(el('p', 'mesa-tenue', 'Hoy no toca: ' + p.evitar.map(x => `${x.activo} (${x.porque})`).join('; '))); a.append(...enlaces(p.fuentes)); return a; }) : el('p', '', 'Lo escribe antes de cada apertura, después de leer las noticias.'),
      (s.niveles || []).length ? [el('p', 'mesa-tenue', 'Dónde espera una entrada'), ...s.niveles.flatMap(x => [boton(`${x.activo} en ${coma(x.nivel)}, ${x.lado}${x.hecho ? ' · ya ha llegado' : ''}`, () => { parte = 'grafico'; fuera = 0; abrir({ activo: x.activo, marco: '1H' }); }), el('p', 'mesa-tenue', x.idea)])] : []);
    const E = s.estudios || [], V = s.videos || [], G = s.mejoras || [];
    const Me = s.memoria || { casos: [], causas: [], sumas: [], lecciones: [] };
    parte2('Sus fallos y lo que aprende', Me.estudiadas ? `${Me.estudiadas} estudiadas` : 'ninguna aún',
      Me.lecciones.length ? [el('p', 'mesa-tenue', 'Sus lecciones'), ...Me.lecciones.map(l => tarjeta(el('p', '', l.texto), el('p', 'mesa-tenue', `${l.fuerza[0].toUpperCase() + l.fuerza.slice(1)}.${l.desde.n ? ` Desde que la apuntó, de ${l.desde.n} que ha cerrado, ${l.desde.otra} con el mismo fallo.` : ''}`)))] : [],
      Me.causas.length ? el('p', '', `Por qué ha perdido: ${Me.causas.map(x => `${x.texto} (${x.n})`).join(', ')}.`) : [],
      Me.casos.length ? Me.casos.map(x => { const a = tarjeta(el('h3', '', `${x.activo}, ${x.lado}: ${signo(x.R)} R`), el('p', '', x.porque)); if (x.R < 0) a.append(el('p', 'mesa-tenue', { si: 'Se podía evitar.', 'en parte': 'Se podía evitar en parte.', no: 'No se podía evitar: el plan era bueno.' }[x.evitable] || '')); if (x.evitar && x.evitable !== 'no') a.append(el('p', '', `La próxima vez: ${x.evitar}`)); if (x.luego) a.append(el('p', 'mesa-tenue', x.luego)); return a; }) : el('p', '', Me.porEstudiar ? 'Acaba de cerrar una. Espera a ver qué hace el precio después y la estudia.' : 'Cuando cierre una suya, mirará qué pasó después, por qué salió así y si se podía evitar.'),
      Me.pasado ? [el('p', 'mesa-tenue', `Las ${Me.pasado.n} de antes, repasadas con las velas`), el('p', '', Me.pasado.texto)] : [],
      Me.sumas.length ? [el('p', 'mesa-tenue', 'Qué habría cambiado, sumándolas todas'), ...Me.sumas.map(x => el('p', '', `${x.texto[0].toUpperCase() + x.texto.slice(1)}: ${signo(x.dif)} R por operación (±${num(x.error)}). ${x.juicio[0].toUpperCase() + x.juicio.slice(1)}.`))] : []);
    parte2('Lo que ha aprendido', E.length + V.length ? `${E.length + V.length} cosas` : 'nada aún',
      V.length ? [el('p', 'mesa-tenue', 'Vídeos que ha visto'), ...V.map(x => { const a = tarjeta(/^https:\/\/www\.youtube\.com\//.test(x.url) ? Object.assign(el('a', '', x.titulo), { href: x.url, target: '_blank', rel: 'noopener noreferrer' }) : el('p', '', x.titulo), el('p', '', x.ensena), el('p', 'mesa-tenue', `${x.canal ? x.canal + '. ' : ''}Humo: ${x.humo} de 10, ${x.porque}`)); if (x.resultado) a.append(el('p', 'mesa-tenue', x.resultado)); return a; })] : [],
      E.length ? [el('p', 'mesa-tenue', 'Estrategias que ha estudiado'), ...E.map(x => tarjeta(el('p', '', `${{ papel: '✓', no: '✕', pocas: '?', nada: '–' }[x.nota]} ${x.nombre || x.tema} (${x.activo})`), el('p', 'mesa-tenue', (x.porque ? x.porque + '.' : 'No encontró reglas claras.') + ((x.otros || []).length ? ` También probada en ${x.otros.map(y => y.activo + (y.nota === 'papel' ? ' (aprueba)' : '')).join(', ')}.` : '')), ...enlaces(x.fuentes)))] : el('p', '', 'Estudia al acabar el día, los fines de semana y los festivos.'),
      G.length ? [el('p', 'mesa-tenue', 'Cómo quiere mejorar, sin demostrar'), ...G.map(x => { const a = tarjeta(el('p', '', x.idea), el('p', 'mesa-tenue', `Para: ${x.flojo} Lo sabrá así: ${x.comoSabre}`)); if (x.herramienta) a.append(el('p', '', 'Pide que le construyan: ' + x.herramienta)); a.append(...enlaces(x.fuentes)); return a; })] : [], boton('Que busque cómo mejorar', () => decir('Busca en internet cómo puedes mejorar')));
    const T = { aprende: 'Aprende', opina: 'Te contesta', salud: 'Aviso', informe: 'Informe', auto: 'Automática', video: 'Vídeo', mejora: 'Mejorar', metodo: 'Método', plan: 'Plan', repaso: 'Repaso del día', estudio: 'Estudio', abre: 'Abre', cierra: 'Cierra', mueve: 'Protege', resultado: 'Resultado', espera: 'Espera', fuera: 'Se echa atrás', ajuste: 'Cambio' };
    parte2('Su diario', s.diario.length ? `último, ${hm(s.diario[0].a)}` : 'vacío', s.diario.length ? s.diario.map(x => tarjeta(el('p', 'mesa-tenue', `${T[x.tipo] || ''} · ${hora(x.a, '1H')}`), el('p', '', x.texto))) : el('p', '', 'Vacío. Escribe cada vez que mira el mercado, de día y de noche.'));
    return r;
  }
  function pintar() {
    const d = datos; if (!d) return;
    nombre.textContent = d.nombre; precio.replaceChildren(el('b', '', num(d.precio, d.digitos)), d.cambioDia == null ? '' : el('span', d.cambioDia >= 0 ? 'mas' : 'menos', ` ${d.cambioDia >= 0 ? '▲' : '▼'} ${num(Math.abs(d.cambioDia))} %`), d.abierto ? '' : ' · mercado cerrado');
    marcos.replaceChildren(...MARCOS.map(t => { const m = d.marcos[t], b = boton(t, () => { fuera = 0; mira = -1; abrir({ activo: d.activo, marco: t }); }, d.marco === t); const s = el('small', '', m ? { alcista: '▲ sube', bajista: '▼ baja' }[m.tendencia] || '– lateral' : 'sin datos'); b.append(s); return b; }));
    partes.replaceChildren(...PARTES.map(([k, t]) => boton(t, () => { parte = k; pintar(); }, parte === k)));
    if (parte === 'grafico') { cuerpo.replaceChildren(dato, lienzo, leyenda); requestAnimationFrame(dibujar); return; }
    const caja = el('div', 'mesa-texto');
    if (parte === 'noticias') {
      const n = d.noticias; if (n && n.texto) { caja.append(el('p', 'mesa-tenue', `Buscadas el ${hora(n.a, '1H')}`), ...n.texto.split(/\n+/).map(t => el('p', '', t.replace(/\*\*/g, '')))); const f = el('p'); for (const q of n.fuentes || []) if (/^https:\/\//.test(q.url)) f.append(Object.assign(el('a', '', q.titulo), { href: q.url, target: '_blank', rel: 'noopener noreferrer' })); caja.append(f); }
      else caja.append(el('p', '', 'Todavía no ha buscado noticias de esta empresa.')); caja.append(boton(n && n.texto ? 'Que busque las últimas' : 'Que las busque', () => decir(`Búscame las últimas noticias de ${d.nombre}`)));
    } else if (parte === 'broker') caja.append(el('p', '', d.broker || 'Pepperstone no ha contestado ahora. Prueba en un momento.'), boton('¿Cómo están nuestras cuentas?', () => decir('¿Cómo están nuestras cuentas en los brókers?')));
    else if (parte === 'diario') caja.append(...suDiario(d.suyo));
    else {
      if (!d.estrategias.length) caja.append(el('p', '', 'Aquí aún no habéis probado ninguna.'));
      for (const e of d.estrategias) {
        const a = el('article', 'mesa-estrategia'), nota = { papel: '✓ En papel', no: '✕ Suspende', pocas: '? No se sabe' }[e.nota]; a.append(el('h3', '', e.nombre), el('p', 'mesa-nota ' + e.nota, `${nota}: ${e.porque}.`), el('p', 'mesa-tenue', e.texto), curvita(e), el('p', 'mesa-tenue', `En el examen: ${e.examen.n} operaciones, ${num(e.examen.media, 2)} R de media, acierta el ${e.examen.acierto} %.${e.papel ? ` En papel lleva ${e.papel.n}${e.papel.n ? `, ${num(e.papel.total, 1)} R` : ''}. Hacen falta unas 30.` : ''}`)); caja.append(a);
      }
      const f = el('div', 'fila'); f.append(boton('Inventa una', () => decir(`Invéntate una estrategia para ${d.nombre} y pruébala`)), boton('Prueba las clásicas', () => decir(`Prueba las estrategias clásicas en ${d.nombre}`))); caja.append(f);
    }
    cuerpo.replaceChildren(caja);
  }

  async function abrir({ activo, marco, ver } = {}) {
    const yo = ++pide; raiz.hidden = false; if (ver) parte = ver; alCambiar(true); if (!datos || datos.activo !== activo) { datos = null; fuera = 0; mira = -1; nombre.textContent = activo || ''; precio.textContent = ''; marcos.replaceChildren(); partes.replaceChildren(); aviso.textContent = 'Abriendo el gráfico…'; cuerpo.replaceChildren(aviso); }
    clearInterval(reloj); reloj = setInterval(() => { if (!document.hidden && !dedo && parte === 'grafico') refrescar(); }, 60000);
    try { const d = await pedir(`/anastasia/casa/mesa?activo=${encodeURIComponent(activo || '')}&marco=${encodeURIComponent(marco || '')}`); if (yo !== pide || raiz.hidden) return; datos = d; pintar(); }
    catch (e) { if (yo !== pide || raiz.hidden) return; aviso.textContent = e.message; if (!datos) cuerpo.replaceChildren(aviso, boton('Probar otra vez', () => abrir({ activo, marco }))); }
  }
  const refrescar = () => datos && !raiz.hidden ? abrir({ activo: datos.activo, marco: datos.marco }) : null;
  function cerrar() { pide++; clearInterval(reloj); raiz.hidden = true; alCambiar(false); }
  cierra.onclick = cerrar; new ResizeObserver(() => dibujar()).observe(cuerpo);
  return { abrir, refrescar, cerrar, get abierta() { return !raiz.hidden; } };
}
