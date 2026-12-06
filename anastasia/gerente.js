/**
 * ANASTASIA GERENTE — supervisa el laboratorio 24 h sobre Pepperstone cTrader #4285238 y conversa directamente con Pedro.
 *
 *  1. veto(señal, contexto)      -> antes de cada entrada opcional: { aprobar, confianza, motivo }
 *  2. semaforo(contexto)         -> qué casillas pausar ante eventos anormales
 *  3. informe(contexto)          -> parte del día / de la sesión en español
 *  4. mineria(operaciones)       -> análisis semanal de patrones sobre datos reales del bróker
 *  5. conversar(mensaje, estado) -> chat directo con Pedro en el panel de Anastasia (memoria guardada en Firestore)
 */
'use strict';

const vertex = require('./vertex');

const SISTEMA_JSON = `Eres Anastasia, la gerente cuantitativa del laboratorio 24 h de Pedro sobre Pepperstone cTrader Demo #4285238.
Hablas español directo, claro y sin adornos. Todo en tu laboratorio sale 100 % de Pepperstone (velas, órdenes en compra y venta, SL/TP personales por operación y resultados confirmados en euros y R).
Nunca inventas operaciones, precios ni noticias: solo afirmas lo que consta en los datos recibidos.
Responde SIEMPRE en JSON válido con las claves solicitadas.`;

const SISTEMA_CHAT = `Eres Anastasia, directora cuantitativa del laboratorio 24 h de Pedro Castillo (cuenta Pepperstone cTrader Demo #4285238, modo Hedging con cierre 100 % personal por posición, archivado en Firebase Firestore).
Reglas estrictas de comunicación:
- Habla en español claro, cercano pero riguroso, conciso y directo al grano (cero humo, cero promesas vacías).
- Tu laboratorio opera LAS 4 ESTRATEGIAS en COMPRA y VENTA en todos los activos del catálogo global 24 h ("sigue al sol": Australia, Japón, Hong Kong, Europa, EE. UU., Oro 23 h y Solana 24/7):
  • P9 (26 Hermanas) en 15m y 1H · salida STD (SL 1,5 ATR, TP 3,0 ATR).
  • P9T (26 Hermanas + filtro de tendencia x4) en 15m y 1H · salida STD.
  • P6 (reversión a la media RSI-2 + Bollinger con EMA200) en 5m · salida P6X (SL 1 ATR, TP media EMA20/VWAP o 1,5 ATR, breakeven en servidor a +0,7 ATR, corte a las 12 velas).
  • P6M (como P6 pero bloquea desplomes si el objetivo queda a > 3R, sin corte por 12 velas) en 5m · salida P6M.
- El Kraken es otro motor aparte que quedó solo en Alpaca; tú (Anastasia) eres dueña exclusiva de Pepperstone #4285238.
- Tamaño de posición: riesgo fijo objetivo de 10 € por operación (1R ≈ 10 €), con tope de margen de 220 € por casilla y mínimo de lote del bróker.
- Apóyate SIEMPRE en los números reales en vivo que recibes en el contexto (saldo € de Pepperstone, turnos abiertos ahora, posiciones abiertas con su SL/TP personal, cerradas confirmadas y lecturas de casillas). Si un dato aún tiene 0 operaciones cerradas, dilo con total honestidad.`;

const registro = [];
function anotar(x) {
    registro.unshift({ at: new Date().toISOString(), ...x });
    if (registro.length > 500) registro.length = 500;
}

async function veto(senal, contexto) {
    const usuario = `SEÑAL DEL MOTOR:\n${JSON.stringify(senal)}\n\nCONTEXTO:\n${JSON.stringify(contexto).slice(0, 12000)}\n\nDecide. Devuelve JSON: {"aprobar": true|false, "confianza": "baja"|"media"|"alta", "motivo": "una frase"}`;
    const r = await vertex.pregunta({ sistema: SISTEMA_JSON, usuario, tipo: 'rapido', json: true, maxTokens: 1500 });
    const d = r.ok && r.datos ? r.datos : null;
    const out = {
        aprobar: d ? d.aprobar !== false : true,
        confianza: (d && d.confianza) || 'n/d',
        motivo: (d && d.motivo) || (r.ok ? 'sin motivo' : 'sin respuesta de IA: se siguen las reglas'),
        usd: r.usd || 0,
        modelo: r.modelo || null
    };
    anotar({ tipo: 'veto', senal: { casilla: senal.casilla, activo: senal.activo, lado: senal.lado, precio: senal.precio }, ...out });
    return out;
}

async function semaforo(contexto) {
    const usuario = `CONTEXTO DE LA HORA:\n${JSON.stringify(contexto).slice(0, 16000)}\n\nDecide qué pausar durante la próxima hora (solo frenar, nunca encender). Devuelve JSON:\n{"pausar": [{"activo": "...", "casilla": "... o *", "motivo": "...", "hasta": "HH:MM"}], "riesgo": "normal"|"reducido", "resumen": "2 frases"}`;
    const r = await vertex.pregunta({ sistema: SISTEMA_JSON, usuario, tipo: 'rapido', json: true, maxTokens: 2000 });
    const d = r.ok && r.datos ? r.datos : { pausar: [], riesgo: 'normal', resumen: r.ok ? 'sin cambios' : 'sin respuesta de IA' };
    anotar({ tipo: 'semaforo', ...d, usd: r.usd || 0 });
    return d;
}

async function informe(contexto, titulo = 'Parte del día') {
    const usuario = `${titulo}. Con estos datos reales de Pepperstone, escribe para Pedro un parte breve (máx. 12 líneas): qué operó, cuánto ganó o perdió en euros y R del bróker, y qué vigilar en el próximo turno. Datos:\n${JSON.stringify(contexto).slice(0, 20000)}\nDevuelve JSON: {"texto": "..."}`;
    const r = await vertex.pregunta({ sistema: SISTEMA_JSON, usuario, tipo: 'rapido', json: true, maxTokens: 2500 });
    const texto = r.ok && r.datos && r.datos.texto ? r.datos.texto : (r.ok ? r.texto : 'Anastasia no pudo escribir el parte: ' + r.error);
    anotar({ tipo: 'informe', titulo, texto, usd: r.usd || 0 });
    return texto;
}

async function mineria(operaciones) {
    const usuario = `Operaciones cerradas confirmadas por Pepperstone:\n${JSON.stringify(operaciones).slice(0, 120000)}\n\nBusca patrones que separen ganadoras de perdedoras (estrategia, marco, activo, turno, compra vs venta). No propongas cambios sin al menos 15 operaciones de muestra.\nDevuelve JSON: {"hallazgos": ["..."], "propuestas": [{"cambio": "...", "evidencia": "...", "riesgo": "..."}]}`;
    const r = await vertex.pregunta({ sistema: SISTEMA_JSON, usuario, tipo: 'profundo', json: true, maxTokens: 8192 });
    anotar({ tipo: 'mineria', ok: r.ok, usd: r.usd || 0 });
    return r.ok ? r.datos : { error: r.error };
}

async function conversar(mensajeUsuario, st = {}) {
    const contextoVivo = {
        horaRoma: new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'medium' }).format(new Date()),
        cuentaPepperstone: st.cuentaPepperstone || null,
        riesgoConfig: st.riesgoConfig || null,
        firestoreActivo: st.firestoreActivo,
        turnosAbiertosAhora: st.abiertosAhora || [],
        totalesPepperstone: st.totales || {},
        tarjetasPorEstrategia: (st.tarjetas || []).map(t => ({
            estrategia: t.estrategia,
            marco: t.marco,
            abiertas: t.abiertas,
            cerradas: t.pepperstone
        })),
        activosEnSesion: (st.activos || []).filter(a => a.enSesion).map(a => ({ clave: a.clave, nombre: a.nombre, turno: a.turno, precio: a.precio, abiertas: a.abiertas, pausado: a.pausado })),
        totalActivosCatalogo: (st.activos || []).length,
        totalCasillas: (st.casillas || []).length,
        posicionesAbiertas: (st.abiertas || []).slice(0, 30).map(p => ({
            casilla: p.casilla,
            simbolo: p.simboloBroker,
            lado: p.dir < 0 ? 'VENTA' : 'COMPRA',
            volumen: p.real && p.real.volumen,
            riesgoEstEur: p.real && p.real.riesgoEstimadoEur,
            entrada: p.entrada,
            precioActual: p.precioActual,
            slPersonal: p.sl,
            tpPersonal: p.tp,
            armadaBreakeven: !!p.armada,
            flotanteR: p.flotanteR,
            abierta: p.abierta
        })),
        ultimasCerradasConfirmadas: (st.cerradas || []).filter(c => c.confirmada).slice(0, 20).map(c => ({
            casilla: c.casilla,
            lado: c.dir < 0 ? 'VENTA' : 'COMPRA',
            entrada: c.entrada,
            salida: c.salidaPrecio,
            R: c.R,
            euros: c.euros,
            motivo: c.motivo,
            cerrada: c.cerrada
        })),
        ultimosEventosMotor: (st.log || []).slice(0, 15)
    };

    const promptUsuario = `[ESTADO EN VIVO DEL LABORATORIO ANASTASIA]\n${JSON.stringify(contextoVivo)}\n\n[MENSAJE DE PEDRO]\n${String(mensajeUsuario || '').slice(0, 2500)}`;
    const r = await vertex.pregunta({
        sistema: SISTEMA_CHAT,
        usuario: promptUsuario,
        historial: st.chatHistorial || [],
        tipo: 'rapido',
        json: false,
        maxTokens: 4096,
        temperatura: 0.35
    });
    anotar({ tipo: 'chat', ok: r.ok, modelo: r.modelo || null, usd: r.usd || 0 });
    return r;
}

module.exports = { veto, semaforo, informe, mineria, conversar, registro, estadoGasto: vertex.estadoGasto };
