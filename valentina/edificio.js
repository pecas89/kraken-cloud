/**
 * EL EDIFICIO — el puente de Valentina con el holding: la Mesa de Partes, el Reloj Nocturno y las directoras de cada piso.
 * Son servicios que ya existen en valentina-holding-p6; aquí no se guarda nada ni se inventa nada.
 *
 * Regla Cero Mentiras de Pedro: ella solo puede decir que algo está hecho si vuelve un recibo. Si falla, vuelve el error tal cual.
 * Entra con su propia llave (x-reina-key), en VALENTINA_REINA_KEY. Esa llave abre casi todo: solo en el servidor, nunca en la página.
 *
 * Leído en el código de esas funciones (valentina-command-center/functions/index.js, 25-12-2026):
 * - Los fallos también llegan con HTTP 200 y ok:false. Repetir un «crear» hace otro trámite: aquí no se reintenta nunca.
 * - La lista se pide entera y se filtra aquí. (?estado= funciona desde el 25-12-2026, que se creó su índice; no hace falta.)
 * - En metricasReales, null es «no se pudo leer», no cero; en el texto sale «[sin leer]».
 * - Al Reloj solo se le pide fase=0800 con enviar=false, que solo lee. Las otras fases escriben, gastan o mandan Telegram.
 * - Crear no gasta, pero cada media hora, de 8:00 a 22:30, las directoras contestan los pendientes con Gemini y avisan por Telegram.
 */
'use strict';

const BASE = process.env.EDIFICIO_URL || 'https://europe-west1-valentina-holding-p6.cloudfunctions.net';
const PISOS = {
    lucero: 'Lucero, piso 1: el restaurante Zabor', anastasia: 'Anastasia, piso 2: trading', fiona: 'Fiona, piso 3: GMB, ingeniería y prensas',
    juanita: 'Juanita, piso 4: la familia', amira: 'Amira, piso 6: despacho, correo y mensajes'
};
const TIPOS = ['SOLICITUD_DATOS', 'PEDIDO_INSUMOS', 'ORDEN_OPERATIVA', 'INSPECCION'], PRIORIDADES = ['NORMAL', 'ALTA', 'URGENTE'];
const corto = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);

class Edificio {
    constructor({ llave = process.env.VALENTINA_REINA_KEY, base = BASE, pide = fetch, plazo = 20000 } = {}) { Object.assign(this, { llave, base, pide, plazo }); }

    async ir(ruta, cuerpo) {
        if (!this.llave) return { ok: false, error: 'No estoy conectada a El Edificio: falta mi llave.' };
        try {
            const r = await this.pide(`${this.base}/${ruta}`, {
                method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(this.plazo),
                headers: { 'x-reina-key': this.llave, ...(cuerpo && { 'Content-Type': 'application/json' }) }, ...(cuerpo && { body: JSON.stringify(cuerpo) })
            });
            const d = await r.json().catch(() => null);
            if (!r.ok || !d || d.ok === false) return { ok: false, codigo: r.status, error: corto((d && (d.mensaje || d.error)) || 'respuesta que no se entiende', 300) };
            return { ok: true, codigo: r.status, d };
        } catch (e) { return { ok: false, error: e.name === 'TimeoutError' ? 'Sin respuesta del destino a tiempo.' : 'Sin conexión con el destino.' }; }
    }
    /** Cómo está todo ahora, con los datos medidos por el Reloj Nocturno. No envía nada a nadie. */
    async parte() {
        const r = await this.ir('relojNocturno?fase=0800&enviar=false');
        return r.ok ? { ok: true, medido: new Date().toISOString(), parte: corto(r.d.despacho, 4000) || JSON.stringify(r.d.metricasReales || {}).slice(0, 4000) } : r;
    }
    async tramites(estado = 'TODOS') {
        const r = await this.ir('mesaDePartes?limite=50');
        if (!r.ok) return r;
        const l = (r.d.tramites || []).filter(t => estado === 'TODOS' || t.estado === estado).slice(0, 15).map(t => ({
            recibo: t.tramiteId || t.id, para: corto(t.receptor && t.receptor.nombre, 40), asunto: corto(t.asunto, 160), estado: t.estado,
            respuesta: corto(t.respuestaFactual, 400) || undefined, fuente: corto(t.fuenteVerificada, 120) || undefined, espera_a_pedro: t.requierePedro ? corto(t.notaReina, 300) || true : undefined
        }));
        return { ok: true, cuantos: l.length, tramites: l };
    }
    /** Encargo formal a un piso. Vale solo si vuelve el recibo. */
    async encargar({ receptor, asunto, detalle, tipo, prioridad } = {}) {
        receptor = corto(receptor, 20).toLowerCase(); asunto = corto(asunto, 160);
        if (!PISOS[receptor]) return { ok: false, error: `No existe ese destino. Están: ${Object.keys(PISOS).join(', ')}.` };
        if (!asunto) return { ok: false, error: 'Falta decir qué se encarga.' };
        const r = await this.ir('mesaDePartes', { accion: 'crear', reina: 'valentina', receptor, tipo: TIPOS.includes(tipo) ? tipo : 'ORDEN_OPERATIVA', prioridad: PRIORIDADES.includes(prioridad) ? prioridad : 'NORMAL', asunto, detalle: corto(detalle, 2000) });
        if (!r.ok) return r;
        return r.d.tramiteId ? { ok: true, recibo: String(r.d.tramiteId), receptor, asunto, codigo: r.codigo, cuando: 'Lo mirará en la próxima ronda: pasan cada media hora, de 8:00 a 22:30.' } : { ok: false, codigo: r.codigo, error: 'La Mesa de Partes no ha dado recibo: no se puede dar por hecho.' };
    }
}

module.exports = { Edificio, PISOS, TIPOS, PRIORIDADES };
