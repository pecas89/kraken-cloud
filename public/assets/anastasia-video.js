/**
 * Vídeo en directo de Anastasia: le mandamos su voz y Simli devuelve la imagen y el sonido ya sincronizados.
 * simli-client.js es el paquete simli-client 3.2.0 empaquetado con esbuild (ver anastasia/README.md).
 */
import { SimliClient, LogLevel } from './simli-client.js';

const pausa = ms => new Promise(r => setTimeout(r, ms));

async function aPcm16k(audio) {
  const o = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000), f = o.createBufferSource();
  f.buffer = audio; f.connect(o.destination); f.start();
  const x = (await o.startRendering()).getChannelData(0), v = new DataView(new ArrayBuffer(x.length * 2));
  for (let i = 0; i < x.length; i++) v.setInt16(i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Uint8Array(v.buffer);
}

export async function conectar({ sesion, video, audio, plazo, alCaer }) {
  const cliente = new SimliClient(sesion, video, audio, null, LogLevel.ERROR);
  let vivo = false, suena = false, cortada = false, hasta = 0;
  const caer = () => { if (vivo) { vivo = false; alCaer(); } };
  cliente.on('stop', caer); cliente.on('error', caer);
  cliente.on('speaking', () => { suena = true; }); cliente.on('silent', () => { suena = false; });
  let reloj;
  try {
    await Promise.race([cliente.start(), new Promise((_, mal) => { reloj = setTimeout(() => mal(new Error('el vídeo no contesta')), plazo); })]);
  } catch (e) {
    Promise.resolve(cliente.stop()).catch(() => { });
    throw e instanceof Error ? e : new Error(String(e));
  } finally { clearTimeout(reloj); }
  vivo = true;
  const desde = Date.now();
  return {
    get vivo() { return vivo; },
    segundos: () => (Date.now() - desde) / 1000,
    // Encola un trozo de su voz. Termina cuando ya se la oye.
    async decir(sonido) {
      const pcm = await aPcm16k(sonido);
      if (!vivo) return;
      cortada = false;
      try { for (let i = 0; i < pcm.length; i += 6000) cliente.sendAudioData(pcm.subarray(i, i + 6000)); } catch (e) { return caer(); }
      for (let t = 0; t < 2500 && vivo && !suena && !cortada; t += 40) await pausa(40);
      hasta = Math.max(hasta, performance.now()) + sonido.duration * 1000;
    },
    // Termina cuando ha dicho todo lo encolado, la interrumpen o se corta el vídeo.
    async fin() {
      while (vivo && !cortada) {
        const falta = hasta - performance.now();
        if (falta < -1500 || (!suena && falta < 500)) break;
        await pausa(50);
      }
      hasta = 0;
    },
    callar() { cortada = true; hasta = 0; suena = false; if (vivo) try { cliente.ClearBuffer(); } catch (e) { caer(); } },
    cerrar() { vivo = false; Promise.resolve(cliente.stop()).catch(() => { }); }
  };
}
