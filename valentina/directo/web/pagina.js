import { darVida } from './viva.js';
import { crearCara } from './cara.js';
import { altavoz } from './voz.js';

const $ = id => document.getElementById(id), estado = t => { $('estado').textContent = t; };
const ver = (...ids) => ['entrar', 'llamar', 'escribir', 'micro', 'colgar'].forEach(i => { $(i).hidden = !ids.includes(i); });
const guardada = { get: () => { try { return localStorage.getItem('valentina') || ''; } catch (e) { return ''; } }, set: v => { try { v ? localStorage.setItem('valentina', v) : localStorage.removeItem('valentina'); } catch (e) { } } };
let llave = guardada.get(), viva = null, ctx = null, voz = null, ws = null, pista = null, dentro = false, frase = '', nueva = true, pantalla = null;

const lista = () => { if (llave) { ver('llamar'); estado('Te está esperando.'); } else { ver('entrar'); estado('Escribe tu llave. Solo hace falta la primera vez.'); } };

async function vestirla() {
  const foto = new Image(); foto.src = $('foto').src; await foto.decode();
  $('lienzo').hidden = $('velo').hidden = false;
  viva = darVida($('lienzo'), $('velo'));
  if (!viva) { $('lienzo').hidden = $('velo').hidden = true; return; }       // sin tarjeta gráfica se queda la foto
  let cara = null; try { cara = await crearCara('medios/'); } catch (e) { console.warn(e); }
  viva.vestir({ foto, cara });
  let hablaba = false;
  const pinta = ms => {
    const habla = !!voz && voz.suena, [abre, ancha] = habla ? voz.boca() : [0, 0];
    if (habla !== hablaba) { hablaba = habla; viva.estado(habla ? 'habla' : 'calla'); if (dentro) estado(habla ? 'Hablando' : 'Te escucha'); }
    viva.pintar(ms, abre, ancha); requestAnimationFrame(pinta);
  };
  requestAnimationFrame(pinta);
}

async function llamar() {
  ver('colgar'); estado('Llamando…'); $('dice').textContent = ''; frase = '';
  ctx = ctx || new AudioContext(); ctx.resume(); voz = altavoz(ctx);
  if (viva) viva.estado('llamando');
  let sinMicro = false;
  try {
    pista = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    await ctx.audioWorklet.addModule('micro.js');
  } catch (e) { sinMicro = true; pista = null; }
  ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/voz'); ws.binaryType = 'arraybuffer';
  const este = ws; let motivo = 'Se ha cortado. Vuelve a llamarla.';
  ws.onopen = () => este.send(JSON.stringify({ tipo: 'llave', llave }));
  ws.onmessage = e => {
    if (este !== ws) return;
    if (typeof e.data !== 'string') return voz.anadir(e.data);
    const m = JSON.parse(e.data);
    if (m.tipo === 'dentro') {
      dentro = true; ver('escribir', 'colgar', ...(sinMicro ? [] : ['micro'])); estado(sinMicro ? 'No tengo permiso para el micrófono: escríbele.' : 'Te escucha');
      if (!sinMicro) { const n = new AudioWorkletNode(ctx, 'micro', { numberOfOutputs: 0 }); n.port.onmessage = p => { if (este.readyState === 1 && $('micro').ariaPressed !== 'true') este.send(p.data); }; ctx.createMediaStreamSource(pista).connect(n); }
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { pantalla = w; }, () => { });
    }
    if (m.tipo === 'callate') { voz.callar(); nueva = true; }
    if (m.tipo === 'dice') { if (nueva) { frase = ''; nueva = false; } frase += m.texto; $('dice').textContent = frase.trim(); }
    if (m.tipo === 'fin') nueva = true;
    if (m.tipo === 'gesto' && viva) { viva.animo(m.accion === 'rie' ? 'alegre' : m.accion === 'beso' ? 'tierna' : m.animo); }
    if (m.tipo === 'fuera') { motivo = m.motivo || 'Hasta luego.'; if (/llave/.test(motivo)) { llave = ''; guardada.set(''); } }
  };
  ws.onclose = () => {
    if (este !== ws) return;
    ws = null; dentro = false; voz.callar(); if (pista) pista.getTracks().forEach(t => t.stop()); pista = null; if (pantalla) pantalla.release().catch(() => { }); pantalla = null;
    $('micro').ariaPressed = 'false'; $('micro').textContent = 'Silenciar'; if (viva && motivo === 'Hasta luego.') viva.despedida();
    lista(); estado(motivo);
  };
}

$('entrar').onsubmit = e => { e.preventDefault(); llave = $('llave').value.trim(); if (!llave) return; guardada.set(llave); $('llave').value = ''; lista(); };
$('escribir').onsubmit = e => { e.preventDefault(); const t = $('texto').value.trim(); if (t && ws && dentro) { ws.send(JSON.stringify({ tipo: 'escribe', texto: t })); $('texto').value = ''; } };
$('llamar').onclick = llamar;
$('colgar').onclick = () => { if (ws && dentro) { estado('Colgando…'); ver(); voz.callar(); const w = ws; w.send('{"tipo":"colgar"}'); setTimeout(() => w.close(), 6000); } else if (ws) ws.close(); };
$('micro').onclick = () => { const no = $('micro').ariaPressed !== 'true'; $('micro').ariaPressed = String(no); $('micro').textContent = no ? 'Silenciado' : 'Silenciar'; };

lista(); vestirla();
