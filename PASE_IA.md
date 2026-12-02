# PASE A OTRA IA — Proyecto Kraken + Anastasia (Pedro)
Estado al 2 dic 2026, 15:45 hora de Roma. Pega este archivo entero a la IA que siga el trabajo.

## Quién es y cómo trabajar con él
- Pedro. Habla español (peruano) e italiano y no sabe inglés, así que respóndele siempre en español, directo y honesto.
- Para fiarse de un dato quiere **dos fuentes**. Odia los errores: si algo está mal, dilo claro y corrígelo.
- Trabaja de 8 a 18. A las 15:30 (apertura de Nueva York) no puede operar ni tocar el PC.
- Meta: encontrar una ventaja real antes de poner **200 € reales en Pepperstone**. Hoy todo está en **demo**.

## Reglas que NO se rompen
1. **Nunca** abrir, imprimir ni copiar `.env`, `functions/secrets/` ni la service account.
2. **Ningún merge ni deploy** sin que Pedro escriba exactamente "ok merge".
3. **Cada merge reinicia la VM**, y eso mata cualquier backtest que esté corriendo. Espera a que termine antes de hacer el merge.
4. Nunca dos motores a la vez. Backtests, auditorías y endpoints de Pepperstone son **solo lectura**.
5. La IA no opera, no crea cuentas ni claves y no usa contraseñas de Pedro. Los cambios de IAM o facturación en Google Cloud solo se hacen con Pedro presente.
6. **Anastasia no hace nada en Alpaca**: solo lee velas de `data.alpaca.markets`. Pedro no quiere órdenes en Alpaca, porque no permite ventas en corto de acciones fraccionadas.
7. **La cancha manda:** el backtest sirve para elegir; lo que decide son las operaciones reales.

## Infraestructura
- **Repo:** `pecas89/kraken-cloud` (GitHub). Para el merge vía REST: `gh api -X PUT repos/pecas89/kraken-cloud/pulls/N/merge -f merge_method=squash`. GraphQL está bloqueado.
- **VM:** GCP e2-micro, `https://34-24-255-179.sslip.io`.
  - Corre el servicio systemd "kraken" (Node).
  - Se **autoactualiza desde main cada 5 minutos**.
- **Panel del Kraken:** `kraken-trading-cloud.web.app` (Firebase). El deploy es manual desde Antigravity en el PC de Pedro:
  ```
  git pull origin main
  firebase deploy --only hosting --project kraken-trading-cloud
  ```
  Sin imprimir el `.env`.
- **Panel de Anastasia,** servido por la propia VM y sin deploy: `https://34-24-255-179.sslip.io/anastasia`. También estará en `kraken-trading-cloud.web.app/anastasia.html` tras el próximo deploy.

## Endpoints útiles de la VM
- `/anastasia/estado`: JSON del motor fantasma (turnos, casillas, abiertas, cerradas, log).
- `/backtest/resumen?script=p9|p6&min=N`: resumen corto, legible con WebFetch.
- `/backtest?run=1&script=p9|p6|top10&lado=C|V|CV&marcos=5m,15m,1H&activos=...&desde=YYYY-MM-DD`: lanza un examen. Tarda; **no hagas merge mientras corre**.
- `/pep/simbolos?q=TEXTO` y `/pep/velas?id=&tf=&dias=`: Pepperstone en solo lectura (cTrader). Ejemplos de id: 9988.HK = 4631, JPN225 = 2545.

## Proyecto 1: KRAKEN (sigue funcionando, no tocar sin motivo)
- Motor con varias estrategias (P1, P2, P4, P6, P9, P10…), fantasmas más demo en Pepperstone.
- La auditoría del bróker recalcula la R con los precios de Pepperstone (#23).
- Costes por activo:
  - acciones de EE. UU.: 1 pb
  - GLD: 2 pb
  - SOL: 10 pb
- **Pendiente:** apagar **P6 en SOL 5m**, que pierde en todo (entre −28R y −49R en el examen).

## Proyecto 2: ANASTASIA (app nueva, empezó hoy)
**Idea de Pedro:** "minera y gerente" 24h que sigue al sol (Asia → Europa → EE. UU. → cripto), **solo Pepperstone**. La IA, en Vertex AI y pagada con los 300 $ de crédito de GCP, hace veto, semáforo, informe diario y minería semanal. Puede frenar, nunca acelerar.

**Hoy en producción (PR #31, #32):**
- `anastasia/motor.js` es el motor **FANTASMA** v1, solo para la sesión de EE. UU.:
  - Velas de Alpaca (solo lectura) y P9 sobre la última vela cerrada. Las ventas se calculan con el espejo de las barras.
  - Salida propia por casilla. Cierre de 5m y 15m a las 15:55 hora de NY. 1 pb por lado.
  - Estado en `functions/anastasia_estado.json`.
  - Se apaga con `ANASTASIA_OFF=1`.
- `anastasia/turnos.js` (mapa 24h), `vertex.js` (cliente con tope diario de gasto) y `gerente.js` (veto, semáforo, informe, minería) **todavía no están conectados al motor**.
- `public/anastasia.html` es el panel; la VM lo sirve en `/anastasia`.

**Casillas P9** (examen sep–nov con costes reales; positivas los 3 meses):
- **Titulares:**
  - NVDA 1H vende STD
  - GOOGL 1H vende STD
  - PLTR 1H vende STD
  - BVN 5m vende T2
  - ASML 5m vende STD
- **En observación:**
  - MSFT 5m vende T2
  - SONY, META y TSM 5m vende PE
  - AAPL 5m vende STD
  - AMD 5m compra PE
  - TSM 15m compra STD
  - AAPL 15m compra PE
  - BABA y TM 15m vende PE

**Examen de P6** (terminado hoy). Solo 3 casillas positivas los 3 meses, con pocas operaciones:
- SOL 15m vende STD: +6.7R en 24 operaciones
- NVDA 5m vende PE: +6.0R en 12
- TSLA 5m compra T2: +4.7R en 11

P6 sale bastante más débil que P9. Estas 3 pasan a **observación**.

**Salidas:**
- **STD:** stop 1.5 ATR, objetivo 3 ATR.
- **T2:** 1.5 / 2.
- **PE, "pescador":**
  - stop 1 ATR;
  - si en 3 velas no llega a +0.5R, sale;
  - en +1R protege +0.2R;
  - después, trailing de 1.5 ATR.

## Próximos pasos, en este orden
1. **Mañana:** revisar en `/anastasia` cómo le fue en la cancha el 2 de diciembre y compararlo con el examen.
2. Añadir las 3 casillas de P6 en observación a `CASILLAS` en `motor.js`.
3. **Regla de ascenso:**
   - tras unas 20 operaciones en vivo, si la casilla está positiva, pasa a la demo de Pepperstone;
   - si está negativa, baja a observación.
4. Cambiar las velas del motor de Alpaca a Pepperstone (`/pep/velas`).
5. Examen de P9 en acciones europeas y asiáticas con velas de Pepperstone, para abrir esos turnos.
6. Conectar las órdenes a la **demo** de Pepperstone, solo para las casillas ascendidas y siempre con "ok merge".
7. Vertex, **con Pedro presente**:
   - dar el rol "Vertex AI User" a la service account del motor;
   - conectar `gerente.js`: veto con filtro de noticias antes de la apertura e informe diario.
   - Si Vertex falla, el veto aprueba por defecto.
8. Añadir el panel de gasto del crédito GCP frente al retorno. Antes del día 90 hay que actualizar la facturación, o se apaga todo, incluida la VM.
9. Otros pendientes:
   - `KRAKEN_SHEET_ID` en el `.env` de la VM, vía Antigravity;
   - recrear el diario nocturno (preguntar a Pedro).

## Errores pasados que no deben repetirse
- **Costes:** el laboratorio cobraba 5 pb a todo y "mató" a P9 en 5m sin motivo. Corregido en #28 y #29.
- **R inflada de Pepperstone:** se corrigió recalculando con los precios del bróker.
- **Operaciones duplicadas:** se corrigió con un candado de ciclo.
- **Merges que mataban backtests en marcha.**
- Antes de afirmar algo, verifícalo con dos fuentes.
