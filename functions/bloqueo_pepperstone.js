// [CLAUDE v3.22] 15-dic (Pedro): el Kraken es SOLO Alpaca. Desde aquí no puede salir NINGUNA orden a cTrader: ni abrir (2106),
// ni cancelar (2108), ni modificar (2109/2110), ni cerrar (2111). Se bloquea en el punto más bajo (WebSocket.send) para cubrir
// todos los caminos del proceso: el motor del Kraken, las estrategias antiguas y los scripts. La lectura sigue funcionando.
// No lanza excepciones (un throw dentro de un evento tumbaría el proceso): cierra el socket y el que llamó recibe un error.
//
// 25-dic (Pedro: «le doy todo»): Anastasia lleva esa cuenta demo. Solo pasan SUS órdenes, y nada más:
//   · abrir (2106), si la orden lleva su etiqueta (ETIQUETA);
//   · modificar o cerrar (2110/2111), si es una posición que consta como suya.
// Las posiciones de la Anastasia v3.1 (otro servicio, etiqueta ANASTASIA_) no se pueden tocar desde aquí de ninguna manera.
'use strict';

const ESCRITURA = new Set([2106, 2107, 2108, 2109, 2110, 2111]), ETIQUETA = 'ANASOLA_';
const suyas = new Set();
let bloqueadas = 0;

/** ¿Es una orden de Anastasia? */
function permitida(m) {
    const p = m.payload || {};
    if (+m.payloadType === 2106) return typeof p.comment === 'string' && p.comment.startsWith(ETIQUETA);
    if (+m.payloadType === 2110 || +m.payloadType === 2111) return suyas.has(String(p.positionId));
    return false;
}
/** Apunta una posición como suya. Se niega si la etiqueta con la que se abrió no es la de ella. */
function esSuya(positionId, etiqueta) {
    if (!positionId || typeof etiqueta !== 'string' || !etiqueta.startsWith(ETIQUETA)) return false;
    suyas.add(String(positionId)); return true;
}

function instalar() {
    const WS = globalThis.WebSocket;
    if (!WS || !WS.prototype || WS.prototype.__krakenPepBloqueo) return false;
    const original = WS.prototype.send;
    WS.prototype.send = function (data) {
        let m = null;
        try { m = typeof data === 'string' ? JSON.parse(data) : null; } catch (e) { m = null; }
        const tipo = m ? +m.payloadType : null;
        if (tipo !== null && ESCRITURA.has(tipo) && !permitida(m)) {
            bloqueadas++;
            console.warn(`⛔ [BLOQUEO PEPPERSTONE] Orden cTrader (payloadType ${tipo}) bloqueada: no es de Anastasia.`);
            try { this.close(); } catch (e) { }
            return undefined;
        }
        return original.call(this, data);
    };
    Object.defineProperty(WS.prototype, '__krakenPepBloqueo', { value: true });
    return true;
}

instalar();

module.exports = { instalar, ESCRITURA, ETIQUETA, permitida, esSuya, bloqueadas: () => bloqueadas };
