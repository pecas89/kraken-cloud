/**
 * LA CABEZA DE VALENTINA — conversación en directo con Gemini Live. No sabe nada del cuerpo: el que sea (MetaHuman en
 * Unreal u otro) le da el micrófono y obedece a lo que ella emite.
 *
 *   const c = new Cabeza({ clave });  await c.conectar();
 *   c.oir(pcm16)      micrófono: PCM de 16 bits, mono, 16 kHz
 *   c.escribir(texto) lo que Pedro escribe por el chat
 *   c.silencio()      lleváis un rato callados: que diga algo
 *   c.colgar()        cierra ya, y después repasa la conversación y ordena su memoria (la promesa acaba cuando termina)
 *
 *   'voz' (Buffer PCM 16 bits, mono, 24 kHz) · 'callate' (él ha interrumpido: vaciar el altavoz) · 'gesto' ({ animo, accion })
 *   'dice' y 'oye' (texto según llega) · 'fin' (ha terminado su turno) · 'aviso' (texto) · 'cerrada' (motivo)
 */
'use strict';

const { EventEmitter } = require('events');
const { HERRAMIENTAS, ANIMOS, ACCIONES, instrucciones } = require('./caracter');
const { Memoria } = require('./memoria');
const { Edificio } = require('./edificio');
const { pensador } = require('./pensar');
const { reflexionar } = require('./reflexion');

const SERVIDOR = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MODELO = process.env.VALENTINA_MODELO || 'gemini-live-1';
const VOZ = process.env.VALENTINA_VOZ || 'Aoede';
const TOPE_DIA = +(process.env.VALENTINA_TOPE_DIA_USD || 1.5);
// $ por millón de tokens de gemini-live-1 (ai.google.dev, diciembre de 2026): [entrada, entrada repetida, salida]
const PRECIO = { TEXT: [.75, .0375, 4.5], AUDIO: [+(process.env.VALENTINA_PRECIO_IN || 3), .15, +(process.env.VALENTINA_PRECIO_OUT || 12)], IMAGE: [1, .05, 12], VIDEO: [1, .05, 12] };
const ANALISTA = 'Eres quien piensa a fondo para Valentina, la directora general de Pedro. Analiza la decisión con los datos que te dan y sin inventar ninguno: si falta un dato que cambiaría la respuesta, dilo. Contesta en español y para ser leído en voz alta, en menos de 120 palabras: qué haría y por qué, el riesgo mayor, y el primer paso con fecha. Si la idea no se sostiene, dilo claro.';
const ESPERAS = [300, 1000, 3000, 8000];

class Cabeza extends EventEmitter {
    constructor({ clave = process.env.GEMINI_AI_STUDIO_KEY || process.env.GEMINI_API_KEY, memoria = new Memoria(), Enchufe = globalThis.WebSocket, saluda = true, edificio = new Edificio(), preguntar = pensador({ clave }) } = {}) {
        super();
        Object.assign(this, { clave, memoria, Enchufe, saluda, edificio, preguntar, charla: [], canceladas: new Set(), ws: null, lista: false, hilo: null, fallos: 0, colgando: false, muda: false, viva: false });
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
                tools: [{ googleSearch: {} }, { functionDeclarations: HERRAMIENTAS }],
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
                if (primera && this.saluda) this.nota('Pedro acaba de conectarse a tu directo. Salúdale tú con una frase corta y tuya, según la hora y cómo quedasteis. Todavía nada de trabajo.');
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
    escribir(t) { t = String(t || '').trim().slice(0, 2000); if (!t || !this.lista || this.colgando || !this.mandar({ realtimeInput: { text: t } })) return false; this.apunta('Pedro', t); return true; }
    /** La conversación vive aquí mientras dura la llamada, para repasarla al colgar. No se escribe en ningún sitio. */
    apunta(quien, texto) { const u = this.charla[this.charla.length - 1]; if (u && u.quien === quien) u.texto += texto; else this.charla.push({ quien, texto }); if (this.charla.length > 1500) this.charla.shift(); }
    silencio() { return this.lista && !this.colgando && this.nota('Lleváis un rato callados. Di tú algo breve que nazca de lo hablado, sin reprochar el silencio.'); }

    recibir(m) {
        const s = m.serverContent;
        if (s) {
            if (s.interrupted) this.emit('callate');
            for (const p of (s.modelTurn && s.modelTurn.parts) || []) if (p.inlineData && /^audio\/pcm/.test(p.inlineData.mimeType || '') && !this.muda) this.emit('voz', Buffer.from(p.inlineData.data, 'base64'));
            if (s.outputTranscription && s.outputTranscription.text && !this.muda) { this.apunta('Valentina', s.outputTranscription.text); this.emit('dice', s.outputTranscription.text); }
            if (s.inputTranscription && s.inputTranscription.text) { this.apunta('Pedro', s.inputTranscription.text); this.emit('oye', s.inputTranscription.text); }
            if (s.turnComplete) this.emit('fin');
        }
        if (m.toolCall) this.herramientas(m.toolCall.functionCalls || []);
        for (const id of (m.toolCallCancellation && m.toolCallCancellation.ids) || []) this.canceladas.add(id);
        const r = m.sessionResumptionUpdate;
        if (r && r.resumable && r.newHandle) this.hilo = r.newHandle;
        if (m.goAway && !this.colgando) this.cambiar();
        if (m.usageMetadata) this.contar(m.usageMetadata);
    }
    herramientas(llamadas) {
        const ya = [];
        for (const { id, name, args = {} } of llamadas) {
            const lenta = this.lenta(name, args);
            // Lo lento no la deja callada: sigue hablando y el resultado llega cuando está
            if (lenta) { const ws = this.ws; lenta.catch(() => ({ ok: false, error: 'ha fallado' })).then(response => this.contesta(ws, { id, name, response })); continue; }
            let response = { ok: true };
            if (name === 'gesto') this.emit('gesto', { animo: ANIMOS.includes(args.animo) ? args.animo : 'tranquila', accion: ACCIONES.includes(args.accion) ? args.accion : 'ninguna' });
            else {
                try { response = this.memoria.usar(name, args); }
                catch (e) { response = { ok: false, motivo: 'no se ha podido guardar' }; this.emit('aviso', `Memoria: ${e.message}`); }
            }
            // Si ha salido bien, sigue hablando como si nada; si no, se entera en cuanto acabe la frase
            ya.push({ id, name, response, scheduling: response.ok ? 'SILENT' : 'WHEN_IDLE' });
        }
        if (ya.length) this.mandar({ toolResponse: { functionResponses: ya } });
    }
    contesta(ws, { id, name, response }) {
        if (this.canceladas.delete(id) || this.colgando) return;
        if (ws === this.ws) return this.mandar({ toolResponse: { functionResponses: [{ id, name, response, scheduling: 'WHEN_IDLE' }] } });
        this.nota(`Ha llegado lo que habías pedido con ${name}: ${JSON.stringify(response).slice(0, 4000)}`);   // la conexión se renovó por el camino
    }
    /** Lo que tarda. Devuelve una promesa, o nada si no es cosa suya. */
    lenta(name, a) {
        if (name === 'mirar_edificio') return this.edificio.parte();
        if (name === 'mirar_encargos') return this.edificio.tramites(a.estado || 'TODOS').then(r => { if (r.ok) for (const t of r.tramites) if (this.memoria.d.encargos.some(e => e.recibo === t.recibo)) this.memoria.encargado(t); return r; });
        if (name === 'encargar') return this.edificio.encargar(a).then(r => { if (r.ok) this.memoria.encargado({ ...r, estado: 'PENDIENTE_CONTROL' }); return r; });
        if (name === 'pensar_a_fondo') return this.preguntar({ sistema: ANALISTA, texto: `DECISIÓN: ${a.pregunta}\n\nDATOS: ${a.datos || '(ninguno)'}` }).then(r => { this.sumar(r.usd || 0); return r.ok ? { ok: true, analisis: r.texto } : { ok: false, error: r.error }; });
    }
    // Google limita cuánto dura una conexión y avisa antes: se abre otra que sigue la misma conversación
    cambiar() {
        const viejo = this.ws;
        this.lista = false;
        this.abrir();
        try { viejo.close(1000); } catch (e) { }
    }
    contar(u) {
        const suma = (detalle, total, k, repetido) => {   // sin detalle, se cuenta todo como sonido: la cuenta sale por arriba, nunca por abajo
            const l = (detalle && detalle.length) ? detalle : [{ modality: 'AUDIO', tokenCount: total || 0 }], rep = Object.fromEntries((repetido || []).map(x => [x.modality, x.tokenCount || 0]));
            return l.reduce((t, x) => { const p = PRECIO[x.modality] || PRECIO.AUDIO, r = Math.min(rep[x.modality] || 0, x.tokenCount || 0); return t + ((x.tokenCount || 0) - r) * p[k] + r * p[1]; }, 0);
        };
        this.sumar((suma(u.promptTokensDetails, u.promptTokenCount, 0, u.cacheTokensDetails) + suma(u.responseTokensDetails, u.responseTokenCount, 2) + (u.thoughtsTokenCount || 0) * PRECIO.TEXT[2]) / 1e6);
    }
    sumar(usd) {
        const hoy = this.memoria.gastar(usd);
        this.memoria.guardar();   // para que un reinicio no olvide lo gastado
        if (hoy < TOPE_DIA || this.colgando) return;
        this.emit('aviso', `Se ha llegado al tope de gasto de hoy (${TOPE_DIA} $).`);
        this.colgar();
    }
    async colgar() {
        if (this.colgando) return;
        this.colgando = this.muda = true; clearTimeout(this.reintento); this.emit('callate');
        this.memoria.d.ultima = new Date().toISOString(); this.memoria.guardar();
        if (this.ws) this.ws.close(1000); else this.emit('cerrada', 'colgada');
        const charla = this.charla; this.charla = [];
        if (!this.viva) return;
        const r = await reflexionar({ charla, memoria: this.memoria, preguntar: this.preguntar }).catch(e => ({ ok: false, error: e.message }));
        this.emit('repasada', r);
        return r;
    }
}

module.exports = { Cabeza };
