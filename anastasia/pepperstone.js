/**
 * ANASTASIA · PEPPERSTONE (demo 4285238, la que dejó el Kraken el 3-dic).
 * Copia en el bróker las posiciones del motor fantasma: abre a mercado (compra o venta) con comentario ANASTASIA_…,
 * pone el stop y el objetivo en el bróker como protección y cierra cuando el motor cierra.
 * El motor sigue mandando (sus salidas: pescador, tiempo, cierre de NY…); el bróker solo ejecuta.
 * Apagar con ANASTASIA_PEP=off. Máximo de posiciones reales a la vez: ANASTASIA_PEP_MAX (por defecto 20).
 */
'use strict';
const pep = require('../functions/pepperstone_centinela');

const ON = () => process.env.ANASTASIA_PEP !== 'off';
const MAX = () => parseInt(process.env.ANASTASIA_PEP_MAX || '20', 10);
const VOLUMEN_ACCIONES = 10;   // 0,10 lotes: el mínimo de Pepperstone en acciones de EE. UU. (igual que el Kraken)

let simbolos = null, simbolosAt = 0;
async function idDe(s) {
    if (!simbolos || Date.now() - simbolosAt > 6 * 3600e3) {
        const r = await pep.getSymbolsViaOpenAPI();
        if (r && r.symbols) { simbolos = r.symbols; simbolosAt = Date.now(); }
    }
    if (!simbolos) return null;
    const exacto = simbolos.find(x => x.name === `${s}.US` && x.enabled);
    return exacto ? exacto.id : null;
}

const enBroker = estado => estado.abiertas.filter(p => p.real && p.real.positionId).length;

async function abrir(pos, estado, nota) {
    if (!ON()) return;
    if (enBroker(estado) >= MAX()) { pos.real = { estado: 'no enviada', motivo: `máximo ${MAX()} en el bróker` }; return; }
    const id = await idDe(pos.s).catch(() => null);
    if (!id) { pos.real = { estado: 'no enviada', motivo: `${pos.s}.US no está en Pepperstone` }; nota(`pepperstone: ${pos.s}.US no existe, ${pos.casilla} sigue en fantasma`); return; }
    const lado = pos.dir < 0 ? 'SELL' : 'BUY';
    const comentario = ('ANASTASIA_' + pos.casilla).slice(0, 40);
    pos.real = { estado: 'enviando', symbolId: id, volumen: VOLUMEN_ACCIONES, lado };
    let r; try { r = await pep.executeOrderViaOpenAPI(id, lado, VOLUMEN_ACCIONES, comentario); } catch (e) { r = { error: e.message }; }
    const position = (r && r.position) || {};
    const positionId = position.positionId || (r && r.order && r.order.positionId);
    if (!positionId) {
        pos.real = { ...pos.real, estado: 'error', motivo: (r && (r.errorCode || r.description || r.error)) || (r && r.timeout ? 'timeout' : 'sin respuesta') };
        nota(`pepperstone: ERROR al abrir ${pos.casilla}: ${pos.real.motivo}`);
        return;
    }
    const precio = +position.price || null;
    pos.real = { ...pos.real, estado: 'abierta', positionId, precio, abierta: new Date().toISOString() };
    nota(`pepperstone: abre ${pos.casilla} ${lado === 'SELL' ? 'venta' : 'compra'} ${VOLUMEN_ACCIONES / 100} lotes a ${precio || '?'} (pos ${positionId})`);
    // Protección en el bróker: el stop y el objetivo iniciales (si el motor se cae, el bróker cierra solo)
    try {
        const a = await pep.amendPositionSLTPViaOpenAPI(positionId, +pos.sl.toFixed(2), pos.tp != null ? +pos.tp.toFixed(2) : undefined);
        if (a && a.errorCode) nota(`pepperstone: no aceptó stop/objetivo de ${pos.casilla}: ${a.errorCode}`);
    } catch (e) { }
}

async function cerrar(pos, registro, nota) {
    if (!pos.real || !pos.real.positionId) return;
    let r; try { r = await pep.closeOrderViaOpenAPI(pos.real.positionId, pos.real.volumen || VOLUMEN_ACCIONES); } catch (e) { r = { error: e.message }; }
    const err = r && (r.errorCode || r.error || (r.timeout ? 'timeout' : null));
    const position = (r && r.position) || {};
    const info = { ...pos.real, estado: err ? 'error al cerrar' : 'cerrada', cerrada: new Date().toISOString(), motivoError: err || null, precioCierre: +(position.price || 0) || null };
    if (registro) registro.real = info;
    // POSITION_NOT_FOUND = el bróker ya la cerró por su stop/objetivo: no es un problema
    nota(err ? `pepperstone: cerrar ${pos.casilla} → ${err}` : `pepperstone: cierra ${pos.casilla} (pos ${pos.real.positionId})`);
}

module.exports = { abrir, cerrar, ON };
