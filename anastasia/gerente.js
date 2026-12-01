/**
 * ANASTASIA GERENTE — supervisa al motor (el obrero que mira cada vela) y decide a nivel de jefa.
 *
 *  1. veto(señal, contexto)  -> antes de cada entrada en 15m/1H/4H: { aprobar, confianza, motivo }
 *  2. semaforo(contexto)     -> cada hora: qué casillas pausar (noticias, datos macro, mercado anormal)
 *  3. informe(contexto)      -> parte del día / de la sesión, en español, para Pedro
 *  4. mineria(operaciones)   -> una vez por semana: patrones y propuestas de mejora (modelo profundo)
 *
 * Regla de oro: Anastasia puede FRENAR sola (vetar, pausar, bajar riesgo). Para ACELERAR (prender casillas,
 * subir riesgo) solo propone: decide Pedro. Cada veto queda registrado y la operación vetada se sigue en el
 * fantasma, para medir con números si sus vetos ayudan o estorban.
 */
'use strict';
const vertex = require('./vertex');

const SISTEMA = `Eres Anastasia, la gerente de un laboratorio de trading automático (cuenta DEMO de Pepperstone).
Tu jefe es Pedro. Hablas español, directo y breve. El motor calcula las señales con reglas fijas y probadas;
tú no recalculas indicadores: juzgas el CONTEXTO (noticias, datos macro, saltos de apertura, comportamiento del día,
resultados recientes de esa estrategia) y decides si conviene dejar pasar la operación.
Eres prudente: si no hay un motivo claro para vetar, apruebas (las reglas ya pasaron un examen con datos).
Nunca inventas noticias ni datos: si algo no está en el contexto, no lo afirmas.
Responde SIEMPRE en JSON válido con las claves pedidas.`;

const registro = [];   // últimas decisiones (para el panel y para medir los vetos)
function anotar(x) { registro.unshift({ at: new Date().toISOString(), ...x }); if (registro.length > 500) registro.length = 500; }

async function veto(senal, contexto) {
    const usuario = `SEÑAL DEL MOTOR:
${JSON.stringify(senal)}

CONTEXTO (precios, noticias del radar, resultados recientes de esta casilla, posiciones abiertas, límites):
${JSON.stringify(contexto).slice(0, 12000)}

Decide. Devuelve JSON: {"aprobar": true|false, "confianza": "baja"|"media"|"alta", "motivo": "una frase"}`;
    const r = await vertex.pregunta({ sistema: SISTEMA, usuario, tipo: 'rapido', json: true, maxTokens: 300 });
    const d = r.ok && r.datos ? r.datos : null;
    // si Anastasia no responde, el motor sigue sus reglas (aprobado por defecto): nunca bloquea por un fallo técnico
    const out = { aprobar: d ? d.aprobar !== false : true, confianza: (d && d.confianza) || 'n/d', motivo: (d && d.motivo) || (r.ok ? 'sin motivo' : 'sin respuesta de Anastasia: se siguen las reglas'), usd: r.usd || 0, modelo: r.modelo || null };
    anotar({ tipo: 'veto', senal: { casilla: senal.casilla, activo: senal.activo, lado: senal.lado, precio: senal.precio }, ...out });
    return out;
}

async function semaforo(contexto) {
    const usuario = `CONTEXTO DE LA HORA (mercados abiertos, noticias y calendario macro del radar, movimiento de cada activo, resultados del día, límites de riesgo):
${JSON.stringify(contexto).slice(0, 16000)}

Decide qué pausar durante la próxima hora (solo frenar, nunca encender). Devuelve JSON:
{"pausar": [{"activo": "...", "casilla": "... o *", "motivo": "...", "hasta": "HH:MM"}], "riesgo": "normal"|"reducido", "resumen": "2 frases"}`;
    const r = await vertex.pregunta({ sistema: SISTEMA, usuario, tipo: 'rapido', json: true, maxTokens: 600 });
    const d = r.ok && r.datos ? r.datos : { pausar: [], riesgo: 'normal', resumen: r.ok ? 'sin cambios' : 'sin respuesta de Anastasia' };
    anotar({ tipo: 'semaforo', ...d, usd: r.usd || 0 });
    return d;
}

async function informe(contexto, titulo = 'Parte del día') {
    const usuario = `${titulo}. Con estos datos reales, escribe para Pedro un parte breve (máx. 12 líneas): qué pasó, qué ganó y perdió (en euros del broker),
qué vetaste o pausaste y por qué, y qué vigilar en la próxima sesión. Datos:
${JSON.stringify(contexto).slice(0, 20000)}
Devuelve JSON: {"texto": "..."}`;
    const r = await vertex.pregunta({ sistema: SISTEMA, usuario, tipo: 'rapido', json: true, maxTokens: 900 });
    const texto = r.ok && r.datos && r.datos.texto ? r.datos.texto : (r.ok ? r.texto : 'Anastasia no pudo escribir el parte: ' + r.error);
    anotar({ tipo: 'informe', titulo, texto, usd: r.usd || 0 });
    return texto;
}

async function mineria(operaciones) {
    const usuario = `Operaciones cerradas de la semana (con la foto de cada entrada y el resultado en R y en euros del broker):
${JSON.stringify(operaciones).slice(0, 120000)}

Busca patrones que separen ganadoras de perdedoras (marco, activo, lado, hora, familias, tendencias, noticias).
Propón como máximo 3 mejoras concretas y medibles. No propongas nada sin al menos 15 operaciones que lo apoyen.
Devuelve JSON: {"hallazgos": ["..."], "propuestas": [{"cambio": "...", "evidencia": "...", "riesgo": "..."}]}`;
    const r = await vertex.pregunta({ sistema: SISTEMA, usuario, tipo: 'profundo', json: true, maxTokens: 2000 });
    anotar({ tipo: 'mineria', ok: r.ok, usd: r.usd || 0 });
    return r.ok ? r.datos : { error: r.error };
}

module.exports = { veto, semaforo, informe, mineria, registro, estadoGasto: vertex.estadoGasto };
