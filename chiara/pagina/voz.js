// Oír y hablar. Dos oídos: el del navegador, que escucha seguido, y el dictado de Claude, que hay que tocar cada vez. Sin ninguno, se escribe.
const VOCES = ['rounded', 'airy', 'buttery', 'glassy'], GUARDA = 'chiara-voz';
const idioma = t => (t.toLowerCase().match(/\b(ciao|sono|che|perché|grazie|della|anche|cosa|bene|oggi)\b/g) || []).length >= 2 ? 'it' : (t.match(/\b(você|não|obrigad[oa]|empresa[s]? do|uma|também|está bem|então)\b/gi) || []).length >= 2 ? 'pt-BR' : 'es';

/** con: { usa(nombre), oido(texto), parcial(texto), cambia(estado) }   estado: 'quieta' | 'oye' | 'habla' */
export function crearVoz(con) {
  let boca = null, dictado = null, oido = null, estado = 'quieta', cual = 0, serie = 0, sinBoca = false, vacios = 0, quiere = false, cola = 0;
  const Oido = self.SpeechRecognition || self.webkitSpeechRecognition; let sinOido = !Oido;
  try { cual = Math.max(0, VOCES.indexOf(localStorage.getItem(GUARDA))); } catch { }
  const pon = e => { if (e === estado) return; estado = e; con.cambia(e); };

  con.usa('tts').then(t => {
    boca = t; if (!t) return con.cambia(estado);
    t.onState(({ state }) => { if (state === 'speaking') pon('habla'); if (state === 'idle' && estado === 'habla') pon('quieta'); });
    con.cambia(estado);
  });
  con.usa('dictation').then(d => {
    if (!d) return; dictado = d; let dicho = '', t = 0;
    d.onPartial(({ text }) => { clearTimeout(t); con.parcial((dicho + ' ' + text).trim()); });
    d.onFinal(({ text }) => { dicho = (dicho + ' ' + text).trim(); con.parcial(dicho); clearTimeout(t); t = setTimeout(() => d.stop().catch(() => { }), 1200); });
    d.onState(({ state }) => { if (state === 'listening') { dicho = ''; pon('oye'); } if (state === 'idle') { const x = dicho; dicho = ''; if (estado === 'oye') pon('quieta'); if (x && quiere) con.oido(x); } });
    con.cambia(estado);
  });

  function prepara() {
    oido = new Oido(); oido.lang = 'es-ES'; oido.interimResults = true; oido.continuous = false; let dicho = '';
    oido.onstart = () => { dicho = ''; pon('oye'); };
    oido.onresult = e => { dicho = [...e.results].map(r => r[0].transcript).join(' ').trim(); con.parcial(dicho); };
    oido.onerror = e => { if (/not-allowed|audio-capture/.test(e.error)) { sinOido = true; con.cambia(estado, 'Aquí no puedo oírte. Escríbeme, o abre esta página en Chrome.'); } };
    oido.onend = () => {
      if (estado === 'oye') pon('quieta'); const x = dicho; dicho = ''; if (!quiere) return;
      if (x) { vacios = 0; con.oido(x); } else if (!sinOido && ++vacios < 4) setTimeout(() => quiere && estado === 'quieta' && api.escucha(true), 250); else vacios = 0;
    };
  }
  const api = {
    get puedeOir() { return !sinOido || !!dictado; }, get puedeHablar() { return !!boca && !sinBoca; }, get estado() { return estado; }, get sola() { return !sinOido; }, get ocupada() { return cola > 0 || estado === 'habla'; },
    /** seguida: la llama la página, no su dedo. El dictado de Claude solo arranca con un toque. */
    escucha(seguida = false) {
      quiere = true; if (document.hidden || estado === 'oye') return;
      if (!sinOido) { if (!oido) prepara(); try { oido.start(); } catch { } return; }
      if (dictado && !seguida) dictado.start().catch(e => { if (e.code === 'not_granted') { dictado = null; con.cambia(estado, 'El micrófono está apagado aquí. Escríbeme.'); } });
    },
    deja() { quiere = false; if (estado === 'oye') { if (oido) try { oido.abort(); } catch { } if (dictado) dictado.stop().catch(() => { }); pon('quieta'); } },
    /** Se apunta al final de lo que esté diciendo. Devuelve cuando lo ha dicho o se ha parado. */
    async di(texto) {
      const t = texto.replace(/https?:\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 1990); if (!t || !boca || sinBoca) return;
      cola++; try { await boca.add([{ text: t, id: 'c' + (++serie), voice: VOCES[cual], language: idioma(t) }]); }
      catch (e) { if (e.code === 'not_granted' || e.code === 'unavailable') { sinBoca = true; con.cambia(estado, 'La voz está apagada aquí: te contesto por escrito.'); } else if (e.code === 'rate_limited') con.cambia(estado, 'Se ha llegado al límite de voz por ahora: sigo por escrito.'); }
      finally { cola--; }
    },
    calla() { if (boca) Promise.resolve(boca.stop()).catch(() => { }); if (estado === 'habla') pon('quieta'); },
    otra() { cual = (cual + 1) % VOCES.length; try { localStorage.setItem(GUARDA, VOCES[cual]); } catch { } api.calla(); setTimeout(() => api.di('¿Así me oyes mejor?'), 150); }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && estado === 'oye') { const q = quiere; api.deja(); quiere = q; } });
  return api;
}
