# Anastasia · la app nueva (diseño)

Pedro y Claude son los arquitectos. Anastasia es la gerente. El motor es el obrero que mira cada vela.
El Kraken (Piso 2) se queda como está; esta app es nueva, limpia y solo con lo que pasó los exámenes.

## Principios
1. **Solo Pepperstone** (permite vender en corto). Las estrategias ven el **mismo precio que ejecuta el broker**
   (velas de cTrader; en EE. UU. también Alpaca, que coincide).
2. **Solo casillas aprobadas** (estrategia × marco × activo × lado) que ganaron en sep–oct **y** en el examen de noviembre.
3. **Sigue al sol**: Australia → Japón (índice) → Hong Kong → Europa → EE. UU. → cripto 24 h (`turnos.js`).
4. **Fantasma primero**, luego cuenta demo nueva de Pepperstone (separada del Kraken), luego los €200 con reglas de riesgo.
5. **El dinero que cuenta es el del broker** (euros con comisiones y swaps), no el R que calcula el motor.

## Piezas
| Archivo | Qué hace |
|---|---|
| `turnos.js` | Mapa de mercados abiertos por hora (Italia). |
| `vertex.js` | Gemini en **Vertex AI** (pagado con los créditos de Google Cloud), con contador de gasto y tope diario. |
| `gerente.js` | Anastasia: **veto** antes de cada entrada (15m/1H/4H), **semáforo** cada hora, **parte** del día, **minería** semanal. |
| *(siguiente)* `casillas.js` | Las casillas aprobadas por el examen, con su configuración y su salida. |
| *(siguiente)* `motor.js` | Lazo vela a vela: velas → estrategias → veto → fantasma/broker → gestión → registro. |
| *(siguiente)* `public/` | Panel nuevo: turnos, casillas, posiciones, euros del broker, decisiones de Anastasia, gasto de créditos. |

## Reglas de Anastasia
- **Puede frenar sola**: vetar una entrada, pausar una casilla una hora, bajar el riesgo.
- **No puede acelerar sola**: prender casillas o subir riesgo lo decide Pedro.
- **Se examina**: cada operación vetada se sigue en el fantasma; si sus vetos no ahorran dinero en un mes, pasa a solo consejera.
- Si Vertex no responde, el motor sigue sus reglas (nunca se bloquea por un fallo técnico).

## Riesgo (para la cuenta real de €200)
1 % por operación (2 €), máx. 3 posiciones a la vez, −3 % en el día = pausa hasta mañana, −10 % en el mes = todo parado y revisión.

## Costes de Google Cloud (créditos de 300 $ / 90 días)
Tope diario de Vertex configurable (`VERTEX_TOPE_DIA_USD`, 6 $ por defecto). El panel muestra el gasto acumulado y lo que devuelve la app.
Antes del día 90: pasar la cuenta a pago (la VM pequeña sigue gratis) o todo se detiene.

## Requisito único en la consola de Google Cloud
Dar a la cuenta de servicio del motor el rol **Vertex AI User** (`roles/aiplatform.user`) en el proyecto `kraken-trading-cloud`.
