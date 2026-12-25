/** El micrófono en PCM de 16 bits a 16 kHz, en trozos de 40 ms. Corre fuera de la página para que no se corte. */
registerProcessor('micro', class extends AudioWorkletProcessor {
  constructor() { super(); this.paso = sampleRate / 16000; this.resto = 0; this.suma = 0; this.cuenta = 0; this.x = new Int16Array(640); this.n = 0; }
  process([[canal]]) {
    if (!canal) return true;
    for (const v of canal) {   // media de las muestras que caen en cada una de las de 16 kHz
      this.suma += v; this.cuenta++; this.resto++;
      if (this.resto < this.paso) continue;
      this.resto -= this.paso;
      this.x[this.n++] = Math.max(-1, Math.min(1, this.suma / this.cuenta)) * 32767; this.suma = this.cuenta = 0;
      if (this.n === 640) { this.port.postMessage(this.x.buffer, [this.x.buffer]); this.x = new Int16Array(640); this.n = 0; }
    }
    return true;
  }
});
