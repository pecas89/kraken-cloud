/**
 * LA CABEZA DE VALENTINA — conversación en directo con Gemini Live. No sabe nada del cuerpo: el que sea (MetaHuman en
 * Unreal u otro) le da el micrófono y obedece a lo que ella emite.
 *
 *   const c = new Cabeza({ clave });  await c.conectar();
 *   c.oir(pcm16)      micrófono: PCM de 16 bits, mono, 16 kHz
 *   c.escribir(texto) lo que Pedro escribe por el chat
 *   c.silencio()      lleváis un rato callados: que diga algo
 *   c.colgar()        resume la conversación y cierra
 *
 *   'voz' (Buffer PCM 16 bits, mono, 24 kHz) · 'callate' (él ha interrumpido: vaciar el altavoz) · 'gesto' ({ animo, accion })
 *   'dice' y 'oye' (texto según llega) · 'fin' (ha terminado su turno) · 'aviso' (texto) · 'cerrada' (motivo)
 */
'use strict';

const { EventEmitter } = require('events');
const { HERRAMIENTAS, ANIMOS, ACCIONES, instrucciones } = require('./caracter');
const { Memoria } = require('./memoria');

const SERVIDOR = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MODELO = process.env.VALENTINA_MODELO || 'gemini-4-live';
const VOZ = process.env.VALENTINA_VOZ || 'Aoede';
const TOPE_DIA = +(process.env.VALENTINA_TOPE_DIA_USD || 1.5);
// $ por millón de tokens, contando todo como si fuera audio: la cuenta sale por arriba, nunca por abajo
const PRECIO = [+(process.env.VALENTINA_PRECIO_IN || 3.5), +(process.env.VALENTINA_PRECIO_OUT || 21)];
const ESPERAS = [300, 1000, 3000, 8000];

class Cabeza extends EventEmitter {
    constructor({ clave = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY, memoria = new Memoria(), Enchufe = globalThis.WebSocket, saluda = true } = {}) {
        super();
        Object.assign(this, { clave, memoria, Enchufe, saluda, ws: null, lista: false, hilo: null, fallos: 0, colgando: false, muda: false, viva: false });
    }

    conectar() {
        if (!this.clave) return Promise.reject(new Error('Falta la clave de Gemini.'));
        if (this.memoria.gastar(0) >= TOPE_DIA) return Promise.reject(new Error(`Hoy ya se ha llegado al tope de gasto (${TOPE_DIA} $).`));
        return new Promise((ok, mal) => this.abrir(ok, mal));
    }
    abrir(ok = () => {}, mal = () => {}) {
        const ws = this.ws = new this.Enchufe(`${SERVIDOR}?key=${encodeURIComponent(this.clave)}`);
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => this.mandar({
            setup: {
                model: `models/${MODELO}`,
                generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOZ } } } },
                systemInstruction: { parts: [{ text: instrucciones(this.memoria.d) }] },
                tools: [{ functionDeclarations: HERRAMIENTAS }],
                inputAudioTranscription: {}, outputAudioTranscription: {},
                contextWindowCompression: { slidingWindow: {} },          // sin esto, la llamada se corta a los pocos minutos
                sessionResumption: this.hilo ? { handle: this.hilo } : {}
            }
        }, ws);
        ws.onmessage = e => {
            if (ws !== this.ws) return;
            let m;
            try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')); } catch (x) { return; }
            if (m.setupComplete) {
                const primera = !this.viva;
                this.lista = this.viva = true; this.fallos = 0;
                if (primera && this.saluda) this.nota('Pedro acaba de conectarse a tu directo. Salúdale tú con una frase, según la hora y lo que quedó pendiente.');
                return ok(this);
            }
            this.recibir(m);
        };
        ws.onclose = e => {
            if (ws !== this.ws) return;
            this.lista = false; this.ws = null;
            if (this.colgando) return this.emit('cerrada', 'colgada');
            // 1007 y 1008: Google rechaza la clave, el modelo o la petición. Repetir no lo arregla
            const motivo = `Google ha cerrado la conexión (${e.code}${e.reason ? ': ' + e.reason : ''}).`;
            if (!this.viva || e.code === 1007 || e.code === 1008 || this.fallos >= ESPERAS.length) { mal(new Error(motivo)); return this.emit('cerrada', motivo); }
            this.emit('callate');
            this.reintento = setTimeout(() => this.abrir(), ESPERAS[this.fallos++]);
        };
        ws.onerror = () => {};   // siempre llega después un onclose con el motivo
    }
    mandar(m, ws = this.ws) {
        if (!ws || ws.readyState !== 1) return false;
        ws.send(JSON.stringify(m)); return true;
    }
    nota(t) { return this.mandar({ realtimeInput: { text: `(${t})` } }); }

    oir(pcm) { return this.lista && !this.colgando && this.mandar({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: Buffer.from(pcm).toString('base64') } } }); }
    escribir(t) { t = String(t || '').trim().slice(0, 2000); return !!t && this.lista && !this.colgando && this.mandar({ realtimeInput: { text: t } }); }
    silencio() { return this.lista && !this.colgando && this.nota('Lleváis un rato callados. Di tú algo breve que nazca de lo hablado, sin reprochar el silencio.'); }

    recibir(m) {
        const s = m.serverContent;
        if (s) {
            if (s.interrupted) this.emit('callate');
            for (const p of (s.modelTurn && s.modelTurn.parts) || []) if (p.inlineData && /^audio\/pcm/.test(p.inlineData.mimeType || '') && !this.muda) this.emit('voz', Buffer.from(p.inlineData.data, 'base64'));
            if (s.outputTranscription && s.outputTranscription.text && !this.muda) this.emit('dice', s.outputTranscription.text);
            if (s.inputTranscription && s.inputTranscription.text) this.emit('oye', s.inputTranscription.text);
            if (s.turnComplete) this.emit('fin');
        }
        if (m.toolCall) this.herramientas(m.toolCall.functionCalls || []);
        const r = m.sessionResumptionUpdate;
        if (r && r.resumable && r.newHandle) this.hilo = r.newHandle;
        if (m.goAway && !this.colgando) this.cambiar();
        if (m.usageMetadata) this.contar(m.usageMetadata);
    }
    herramientas(llamadas) {
        const functionResponses = llamadas.map(({ id, name, args = {} }) => {
            let response = { ok: true };
            if (name === 'gesto') this.emit('gesto', { animo: ANIMOS.includes(args.animo) ? args.animo : 'tranquila', accion: ACCIONES.includes(args.accion) ? args.accion : 'ninguna' });
            else {
                try { response = this.memoria.usar(name, args); }
                catch (e) { response = { ok: false, motivo: 'no se ha podido guardar' }; this.emit('aviso', `Memoria: ${e.message}`); }
            }
            // Si ha salido bien, sigue hablando como si nada; si no, se entera en cuanto acabe la frase
            return { id, name, response, scheduling: response.ok ? 'SILENT' : 'WHEN_IDLE' };
        });
        if (functionResponses.length) this.mandar({ toolResponse: { functionResponses } });
        if (llamadas.some(l => l.name === 'resumir')) this.emit('resumida');
    }
    // Google limita cuánto dura una conexión y avisa antes: se abre otra que sigue la misma conversación
    cambiar() {
        const viejo = this.ws;
        this.lista = false;
        this.abrir();
        try { viejo.close(1000); } catch (e) { }
    }
    contar(u) {
        const usd = ((u.promptTokenCount || 0) * PRECIO[0] + ((u.responseTokenCount || 0) + (u.thoughtsTokenCount || 0)) * PRECIO[1]) / 1e6;
        const hoy = this.memoria.gastar(usd);
        this.memoria.guardar();   // para que un reinicio no olvide lo gastado
        if (hoy < TOPE_DIA || this.colgando) return;
        this.emit('aviso', `Se ha llegado al tope de gasto de hoy (${TOPE_DIA} $).`);
        this.colgar();
    }
    async colgar() {
        if (this.colgando) return;
        this.colgando = true; clearTimeout(this.reintento);
        if (this.lista) {
            this.muda = true; this.emit('callate');
            await new Promise(ok => {
                const t = setTimeout(ok, 5000);
                this.once('resumida', () => { clearTimeout(t); ok(); });
                if (!this.nota('Colgáis ya. No digas nada: usa solo la herramienta resumir.')) { clearTimeout(t); ok(); }
            });
        }
        this.memoria.d.ultima = new Date().toISOString(); this.memoria.guardar();
        if (this.ws) this.ws.close(1000); else this.emit('cerrada', 'colgada');
    }
}

module.exports = { Cabeza };
