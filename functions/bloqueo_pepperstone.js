// [CLAUDE v3.22] 15-dic (Pedro): el Kraken es SOLO Alpaca. La cuenta de Pepperstone #4285238 es de Anastasia v3.1
// (otro servicio). Desde aquí no puede salir NINGUNA orden a cTrader: ni abrir (2106), ni cancelar (2108),
// ni modificar (2109/2110), ni cerrar (2111). Se bloquea en el punto más bajo (WebSocket.send) para cubrir
// todos los caminos del proceso: el motor del Kraken, la Anastasia antigua que corre dentro y los scripts.
// La lectura (velas, símbolos, historial de operaciones) sigue funcionando. No hay interruptor para quitarlo:
// para volver a operar en Pepperstone desde el Kraken hay que borrar este archivo con el OK de Pedro.
// No lanza excepciones (un throw dentro de un evento tumbaría el proceso): cierra el socket y el que llamó
// recibe un error/timeout, que el motor ya trata como «no se pudo».
'use strict';

const ESCRITURA = new Set([2106, 2107, 2108, 2109, 2110, 2111]);
let bloqueadas = 0;

function instalar() {
    const WS = globalThis.WebSocket;
    if (!WS || !WS.prototype || WS.prototype.__krakenPepBloqueo) return false;
    const original = WS.prototype.send;
    WS.prototype.send = function (data) {
        let tipo = null;
        try { const m = typeof data === 'string' ? JSON.parse(data) : null; tipo = m ? +m.payloadType : null; } catch (e) { tipo = null; }
        if (tipo !== null && ESCRITURA.has(tipo)) {
            bloqueadas++;
            console.warn(`⛔ [BLOQUEO PEPPERSTONE] Orden cTrader (payloadType ${tipo}) bloqueada: el Kraken no opera en Pepperstone.`);
            try { this.close(); } catch (e) { }
            return undefined;
        }
        return original.call(this, data);
    };
    Object.defineProperty(WS.prototype, '__krakenPepBloqueo', { value: true });
    return true;
}

instalar();

module.exports = { instalar, ESCRITURA, bloqueadas: () => bloqueadas };
