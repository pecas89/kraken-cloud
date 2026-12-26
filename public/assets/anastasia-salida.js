/**
 * POR DÓNDE SUENA — el altavoz, o al oído.
 * Los navegadores lo llevan cada uno a su manera: unos dejan elegir la salida (setSinkId) y Chrome en Android sigue al micrófono elegido («Headset earpiece»).
 * Si no hay forma segura de que suene en privado, elegir() devuelve null y la página no hace sonar nada: pregunta.
 */
const OREJA = /earpiece|receiver|\bauricular\b|ricevitore/i, CASCOS = /head(set|phone)|earphone|airpods|\bbuds\b|bluetooth|auriculares|cuffie|cascos/i, ALTO = /speaker|altavoz|altoparlante|manos libres|vivavoce|\bcoche\b|\bcar\b/i;

/** lista: la de enumerateDevices. Los auriculares puestos mandan sobre el del teléfono. → { tipo: 'cascos'|'oreja', via: 'salida'|'micro', id } o null */
export function elegir(lista, { sabeSalida, android }) {
  const uno = (clase, vale) => lista.find(d => d.kind === clase && d.deviceId && !ALTO.test(d.label) && vale(d.label));
  for (const [tipo, vale] of [['cascos', t => CASCOS.test(t) && !OREJA.test(t)], ['oreja', t => OREJA.test(t)]]) {
    const s = sabeSalida && uno('audiooutput', vale); if (s) return { tipo, via: 'salida', id: s.deviceId };
    const m = uno('audioinput', vale); if (m && (android || tipo === 'cascos')) return { tipo, via: 'micro', id: m.deviceId };
  }
  return null;
}
/** El altavoz del móvil, si tiene nombre y no hay cascos puestos: para volver a él después del auricular. */
export function altavoz(lista) { const e = elegir(lista, { android: true }), a = lista.find(d => d.kind === 'audioinput' && d.deviceId && /speakerphone/i.test(d.label)); return a && !(e && e.tipo === 'cascos') ? a.deviceId : ''; }
/** desde: el nodo por el que pasa toda su voz. audio: un <audio> solo para esto; al volver a darle el sonido, el móvil elige salida de nuevo. */
export function crearSalida(ctx, desde, audio) {
  const paso = ctx.createGain(); let destino = null; desde.connect(paso); paso.connect(ctx.destination);
  return {
    nodo: paso,
    callar(si) { paso.gain.value = si ? 0 : 1; },
    alto() { paso.disconnect(); paso.connect(ctx.destination); audio.pause(); audio.srcObject = null; },
    async privada(e) {
      destino = destino || ctx.createMediaStreamDestination(); paso.disconnect(); paso.connect(destino);
      audio.srcObject = null; if (e.via === 'salida') await audio.setSinkId(e.id); audio.srcObject = destino.stream; await audio.play();
    }
  };
}
