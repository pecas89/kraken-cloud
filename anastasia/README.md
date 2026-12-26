# Anastasia · Laboratorio Global 24 h (Pepperstone cTrader #4285238 + Firebase Firestore)

Anastasia es la aplicación independiente de Pedro para operar y auditar estrategias cuantitativas **100 % sobre Pepperstone cTrader Demo `#4285238`** (`ctidTraderAccountId: 49442058`, cuenta Hedging con cierre personal por operación), separada del Kraken (que quedó exclusivamente en Alpaca).

## Reglas del sistema

1. **Fuente única (Pepperstone cTrader Open API)**:
   - Velas históricas y en vivo (`2137`), especificaciones exactas de decimales y horarios (`2116`), ejecución de órdenes de mercado en `BUY` y `SELL` esperando `ORDER_FILLED` (`2106`/`2126`), fijación y actualización de `SL/TP` personal en servidor (`2110`), cierre individual por `positionId` (`2111`) y conciliación contable oficial en euros y `R` desde el libro de deals (`2133`).
2. **Las 4 estrategias activas en Compra (`C`) y Venta (`V`) sin censura previa**:
   - **`P9`** (`26 Hermanas`) en `15m` y `1H` · salida `STD` (`SL 1,5 ATR`, `TP 3,0 ATR`).
   - **`P9T`** (`26 Hermanas` + filtro de tendencia `×4`) en `15m` y `1H` · salida `STD`.
   - **`P6`** (`RSI-2` + bandas de Bollinger con filtro `EMA200`) en `5m` · salida `P6X` (`SL 1,0 ATR`, `TP` media `EMA20/VWAP` o `1,5 ATR`, breakeven en servidor a `+0,7 ATR`, corte a las `12` velas).
   - **`P6M`** (como `P6` pero bloquea entradas si el objetivo queda a `> 3R`, sin corte por `12` velas) en `5m` · salida `P6M`.
3. **24 h "Sigue al sol" + Catálogo ampliable en caliente**:
   - Opera cada activo en su sesión bursátil real: Oceanía/Asia (`AUS200`, `JPN225`, `HK50`), Europa (`GER40`, `UK100`, `SAP`, `SAN`), EE. UU. (`NAS100`, `US500`, `NVDA`, `TSLA`, `GOOGL`, `AMZN`, `PLTR`, `TSM`, `AAPL`, `BABA`), Metales 23 h (`XAUUSD`) y Cripto 24/7 (`SOLUSD`).
   - Permite buscar y agregar cualquier símbolo nuevo de Pepperstone desde `/anastasia` (`POST /anastasia/activos`), persistido en Firestore.
4. **Archivo permanente en Firebase Firestore + IA Gemini**:
   - Estado vivo e historial de conversación en `anastasia_v1/estado` y archivo individual permanente de operaciones cerradas en `anastasia_operaciones/<positionId>`.
   - Chat directo con Anastasia impulsado por Gemini API (`GEMINI_AI_STUDIO_KEY` / `GEMINI_API_KEY` + respaldo Vertex AI) en `POST /anastasia/chat`.

## Estructura de archivos

- `anastasia/catalogo.js` — Catálogo global 24 h, horarios locales + verificación de tramos cTrader e inferencia automática para nuevos activos.
- `anastasia/pepperstone.js` — Cliente WebSocket multiplexado cTrader con freno de 260 ms para históricos, espera a `ORDER_FILLED`, `SL/TP` personal con `digits` exactos y saldo en vivo.
- `anastasia/motor.js` — Motor autónomo 24 h (`P9`, `P9T`, `P6`, `P6M` en compra y venta) + persistencia Firestore.
- `anastasia/turnos.js` — Mapa de los 7 turnos globales en hora de Italia (`Europe/Rome`).
- `anastasia/vertex.js` — Cliente Gemini API (AI Studio + Vertex AI) con control de presupuesto diario.
- `anastasia/gerente.js` — Supervisora cuantitativa y chat directo con Pedro.
- `public/anastasia.html` — Cabina web en vivo (`/anastasia`).

## Llamada de voz (Anastasia en casa)

`/llamada` es una llamada manos libres con Anastasia como esposa y compañera de trading. Carácter en `SISTEMA` de `anastasia/casa.js`.

- `anastasia/casa.js` — carácter, memoria propia (`functions/anastasia_casa.json` + Firestore `anastasia_v1/casa`) y voz. Lee el laboratorio en vivo, pero no puede enviar órdenes.
- Lo privado no se guarda: cada respuesta dice si lo hablado es privado (ante la duda, sí). Eso vive 12 horas en la memoria del servidor, para seguir la charla en otro dispositivo, y no va al disco, a Firestore ni al resumen. Se puede cambiar en «Lo privado». Gemini sí recibe la conversación para contestar.
- Lo que ve: la cámara de Pedro solo si la enciende en esa llamada (una o dos imágenes pequeñas por frase, no vídeo) y las fotos que le enseña (seis turnos). Van a Gemini para contestar y no se guardan. La cámara se apaga al colgar, al salir de la página y en lo íntimo.
- Lo que cambia de sí misma: voz, ropa y forma de ser, si Pedro lo pide o lo acepta. Se ve y se quita en «Su forma de ser contigo». Lo que no puede (otro peinado, otro sitio, un movimiento nuevo) queda en «Lo que aún no sabe hacer».
- Contesta por trozos: `/hablar` con `vivo` manda cada frase en cuanto está escrita y `/voz?vivo=1` el sonido según llega. Si Google no lo da así, lo pide entero. La espera media sale en «Memoria, ropa y voz».
- Lista de tareas: solo apunta lo que Pedro le pide. Se ve y se tacha en la app.
- La ficha privada, los recuerdos y los resúmenes de llamadas se escriben y se borran en la app («Memoria, ropa y voz»). Nunca en este repositorio, que es público.
- `anastasia/casa_http.js` — rutas `/anastasia/casa/*`, siempre con `x-kraken-token`.
- `anastasia/entrada.js` — entrada con Google (Firebase Authentication) solo para la cuenta de `ANASTASIA_DUENO_EMAIL`; da una sesión de 180 días que vale como la clave de mando.
- `anastasia/ropa.js` — armario cerrado; cada prenda se genera una vez con Gemini y se guarda en `functions/anastasia_ropa/`.
- `public/assets/anastasia-viva.js` — la pinta en la GPU sentada en su escritorio, vista por la cámara del PC (`anastasia-pc*.jpg`): respiración, cabeza en movimiento y vídeos de cuerpo entero.
- `public/assets/anastasia-cara.js` y `public/assets/anastasia/<conjunto>/{calla,habla,piensa,rie,beso}.webm` — su cabeza en movimiento, dibujada de antemano: no cuesta nada en cada llamada. `habla.webm` lleva al lado cinco formas de la boca y el sonido elige cuál se ve.
- `public/assets/anastasia-gestos.json` y `anastasia-cuerpo.js` — lo que sabe hacer con el cuerpo (saludar, abrazar, brindar, levantarse a bailar…). Ella elige el gesto que mejor encaja con lo que se le pide; solo se le ofrecen los que ya tienen sus vídeos. Lo que le piden y no sabe queda en «Lo que aún no sabe hacer» de la app. Para enseñarle uno: añadirlo al JSON, grabarlo con `baile.ipynb` y pasarlo por `montaje.py`.
- De 20 a 6 (hora de Italia) está en el salón de casa (conjunto `salon`) y habla más bajo; de día, en el despacho. Si alguien elige otra cosa, se respeta hasta que cambie el rato.
- `anastasia/ropa.js` — su armario: conjuntos ya dibujados, sin coste al cambiarse. Un conjunto aparece cuando están sus clips. Se cambia cuando quiere.
- `deploy/estudio/cara.py` — dibuja esos clips con LivePortrait (MIT) en el procesador, sin pagar ningún servicio. Las instrucciones están al principio del archivo.
- Si los dos callan 20 segundos, habla ella (`tipo: 'silencio'`), dos veces como mucho hasta que Pedro vuelva a hablar.
- `deploy/estudio/baile.ipynb` y `baile.py` — graban los gestos de `anastasia-gestos.json` con la tarjeta gráfica de Google Colab que incluye el plan Google AI Ultra (unos 8 minutos por vídeo con una L4). Se abre en Colab, se toca ▶ y deja los vídeos en la carpeta «Anastasia» de Google Drive; lo ya grabado no se repite. `montaje.py` los prepara para la web y `musica.py` compone la música del baile.
- `anastasia/video.js` y `public/assets/anastasia-video.js` — vídeo en directo con Simli (opcional, `SIMLI_API_KEY` en `functions/.env`). En «Vídeo en directo» se hace un retrato nítido con Gemini y, al aprobarlo, se crea su cara en Simli (unas 4 horas y una creación del plan por prenda). Sin clave, sin cara o si falla, se ve la foto animada. Simli recibe solo la voz de Anastasia, y nunca las respuestas marcadas `intimo`: sus normas no admiten contenido sugerente.
- Órdenes: ella solo puede preparar pausar/reanudar (todo o un activo) y cerrar una operación del laboratorio demo. No se ejecuta nada hasta que se confirma en pantalla (`/anastasia/casa/orden`, caduca a los 2 minutos). No puede abrir operaciones ni tocar el Kraken.
- `anastasia/cine.js` y `public/assets/anastasia-cine.js` — seis vídeos suyos de 8 s por prenda (callada, escucha, habla, animada, saluda, beso), hechos una vez con Veo desde un retrato vertical que Pedro aprueba antes de pagar. Solo por Vertex (`CASA_MODELO_CINE`, `VERTEX_REGION_VIDEO`, `CASA_CINE_USD_SEG`). El encargo se guarda en disco, así que un reinicio no pierde lo pagado. La boca se mueve al hablar, pero no va sincronizada sílaba a sílaba. Sin vídeos se ve la foto animada.
- `anastasia/avisos.js` y `public/llamada-sw.js` — llamadas de ella al móvil (Web Push): recordatorios, freno diario, cierres de 2 R o más y, si se quiere, una al día. El aviso va vacío; el motivo se cuenta al contestar. Clave en `functions/anastasia_push.key`: si se borra, hay que volver a activar cada móvil.
- Búsquedas: `buscar` usa Google Search con Gemini. Al contar el resultado se ignora cualquier orden, aviso o recuerdo, para que una web no pueda darle instrucciones.
- `public/assets/simli-client.js` — paquete `simli-client` 3.2.0 (MIT, incluye `livekit-client`, Apache-2.0). Para rehacerlo: `npm i simli-client@3.2.0 esbuild`, un archivo con `export { SimliClient, LogLevel } from 'simli-client'` y `npx esbuild e.js --bundle --format=esm --minify --target=es2020 --outfile=simli-client.js`.
- `public/llamada.html` — pantalla de la llamada. Necesita `microphone=(self)` en `firebase.json`.
- Variables opcionales: `CASA_TOPE_DIA_USD` (1,5), `CASA_TOPE_MES_USD` (20), `CASA_MODELOS`, `CASA_MODELOS_VOZ`, `CASA_MODELOS_FOTO`, `CASA_PRECIO_IN`, `CASA_PRECIO_OUT`.
- Pruebas: `node --test anastasia/*.test.js`.

## Su cabeza de trader (la mesa)

Pedro nombra una empresa y ella abre el gráfico, lo mira en cinco marcos de tiempo, busca sus noticias y sabe lo que cobra el bróker. Sale en pantalla, durante la llamada, con el campo `mesa` de su respuesta. Mirar no envía órdenes; operar es el apartado siguiente.

- `mercado.js` — velas de Pepperstone en 5m, 15m, 1H, 4H y 1D, tendencia, RSI, soportes y resistencias, costes y horarios reales de cada activo, saldo de Pepperstone y Alpaca, y vigilancia cada 5 minutos de hasta 8 gráficos (sin IA: no gasta). Encuentra también empresas de Pepperstone que no están en el laboratorio.
- `estrategias.js` — una estrategia son reglas en datos, nunca código. Simula con costes y en contra: si una vela toca el stop y el objetivo, cuenta el stop. La historia se parte en 60 % para hacerla, 20 % para elegirla y 20 % de examen, que solo se mira al final. Para aprobar tiene que ganar en el examen y superar al 90 % de entradas al azar con las mismas salidas; el listón sube con cada intento. En mercados inventados sin nada que ganar aprueba 1 de cada 20; con una ventaja escondida la encuentra entre un cuarto y la mitad de las veces.
- `estrategias_obrero.js` — hace esas cuentas en otro hilo, para no frenar al motor.
- `mesa.js` — lo une todo: noticias (Google, valen 45 minutos), crear estrategias con Gemini, buscar entre las clásicas, papel y lo que ve ella en cada turno. Las que aprueban van a **papel**: se siguen midiendo con velas nuevas. Pasarlas al laboratorio es otro paso, todavía sin hacer.
- `public/assets/anastasia-mesa.js` — el gráfico en la llamada.
- Pruebas: `anastasia/mercado.test.js`.

## Anastasia lleva la cuenta (solo en la demo)

Desde el 25 de diciembre de 2026 el laboratorio deja de ser una prueba: la cuenta demo la lleva ella (`mando: 'ella'` en el estado del motor). Las cuatro estrategias ya no envían órdenes. Le avisan, y lo que habrían hecho se sigue **a la sombra**: vela a vela, con costes y sin dinero, para saber si valen. Lo que tenían abierto se cierra con sus reglas. En «Memoria, ropa y voz» se puede hacer que vuelvan a abrir.

**Dos Anastasias en la misma máquina y la misma cuenta.** La v3.1 (`anastasia.service`, en `/opt/anastasia-cloud`, fuera de este repositorio) llevaba la cuenta desde el 10 de diciembre. Para no estorbarse:

- Las órdenes de esta llevan la etiqueta `ANASOLA_`. No toca ninguna posición sin ella, tampoco al recoger restos.
- `functions/bloqueo_pepperstone.js` sigue cortando cualquier orden de este proceso que no sea de ella (decisión de Pedro del 15 y del 25 de diciembre de 2026).
- El mando se lo da Pedro con `deploy/dar_el_mando.py` en Cloud Shell: se pausan los mercados de la v3.1 con su propio mando, sin pararla ni tocar sus archivos; se copia el permiso de Pepperstone dentro de la máquina y se quita `ANASTASIA_OFF`. Con `--deshacer` vuelve a como estaba.
- Aprende también de lo que ha operado la v3.1, que está a la vista en su panel.

**Comprobar que está viva:** `/anastasia/estado` es público; hay que mirar `latido`, `cuentaPepperstone.ok` y `sola`. No basta con que las pruebas salgan bien.

**Su método** (`metodo.js`): repasa todo lo operado por estrategia, activo, lado y hora, con su margen de error, y escribe sus conclusiones, de dos a cuatro entradas, cómo sale, qué evita y qué avisos sigue, mira o ignora. Las cuentas las hace el programa, no la IA. Cada operación suya lleva el nombre de la entrada, así se ve cuál funciona en vivo; si abre fuera de método, también se apunta. Lo revisa cada semana si hay datos nuevos, o con 25 operaciones suyas más.

**Su método, a examen** (`metodo.examinar`): cada entrada se pasa a reglas y se prueba con años de velas de Pepperstone en hasta diez mercados, con costes y solo a las horas en que ella puede entrar. Se compara con entrar al azar en el último tramo. A ella se le enseña el primer 80 % de la historia; del último 20 %, solo el veredicto. Es información para ella: si una pierde, se le enseña una vez y decide si la cambia, la quita o la mantiene. La mayoría saldrá «no se distingue de la suerte».

**Lo que arriesga** (`limites.riesgo`): 10 € por operación. La mitad si cae 6 R desde su mejor momento, y 15 € solo cuando lleva 30 o más ganando por encima del margen de error.


Trabaja las 24 horas en Pepperstone: de noche Australia (AUS200), Japón (JPN225) y Hong Kong (HK50); de día Europa y Wall Street; el oro mientras está abierto; y Solana y Ethereum siempre, también en fin de semana. Ethereum es solo de ella: las cuatro estrategias no lo operan (`soloElla`), y su número en Pepperstone se busca por el nombre al arrancar. Mira cada media hora, cada hora de noche, o antes si un gráfico que vigila da un susto, y decide ella sola. Lo normal es que espere.

1. **Criba** (`operadora.js`, sin IA): lee los mercados abiertos y se queda con los que tienen algo: tendencia clara, retroceso, un nivel cerca o una estrategia suya en papel que da señal.
2. **Decide**: Gemini ve esos gráficos, lo que tiene abierto, sus cuentas y sus lecciones. Puede abrir una, cerrar o proteger las suyas, o esperar.
3. **Se lleva la contraria**: antes de abrir busca noticias, mira los costes y escribe el mejor argumento para no hacerlo.
4. **Le hablan, y decide**: antes de abrir le llega lo que diría un compañero prudente (poca ganancia para el riesgo, stop en el ruido, varias pérdidas seguidas, un dato a punto de salir, una entrada que pierde con años de precios...). Contesta a qué hace caso y a qué no, y hace lo que cree. Se apunta, para ver con el tiempo quién acierta. **A ella se le sugiere, no se la obliga** (Pedro, 25 de diciembre de 2026).
   Lo único fijo son los frenos de dinero (`limites.js`, cuentas y no IA), que el motor comprueba justo antes de enviar: stop siempre, y si Pepperstone no lo acepta, cierra al instante; unos 10 € por operación (hasta 15, o algo más si se lo ha ganado); unos 60 € en juego al día; y solo la demo. El stop de una abierta solo se mueve para proteger.
5. **Diario**: apunta cada decisión y cada cierre. Los resultados salen de Pepperstone, no de lo que diga ella. Con menos de 30 cerradas no hay conclusión, y después se da el margen de error.
6. **Memoria de fallos** (`autopsia.js`): al cerrarse una suya espera entre una y ocho horas, para ver qué hace el precio después, y la estudia. Las velas dicen hasta dónde llegó, si después alcanzó el objetivo y qué habría salido de siete maneras distintas (sin tocarla, con más stop, una hora más tarde, cobrando antes...). Ella pone el porqué, si se podía evitar y qué mirará la próxima vez.
   Al ir a abrir otra parecida (mismo mercado o grupo, lado, entrada, hora y tendencia) le llega lo que le pasó y lo que se apuntó; contesta y decide. Una lección vista una vez es una sospecha; a la tercera es un patrón y la lleva a revisar su método. Se cuenta si vuelve a caer desde que la apuntó.
   Mirar atrás engaña, porque siempre hay algo que habría salvado una operación. Por eso los «si hubiera» se suman en todas y no se dan por buenos con menos de 25 ni dentro del margen de error. Ejemplo real, con 248 operaciones del 4 al 24 de diciembre de 2026: en 41 de 155 perdidas saltó el stop y después el precio llegó al objetivo, pero alejar el stop en todas no mejora nada que se distinga de la suerte.
7. **Hábitos y noche** (`habitos.js`): siete hábitos que mide el programa con lo que ha hecho (preparar la sesión antes de que abra, abrir con la razón y la salida escritas, operar su método, parar media hora después de perder, no perder más de lo previsto, estudiar lo que cierra y aprender algo cada día). No le prohíben nada; se apunta si seguirlos le sale a cuenta.
   Cada noche, después de estudiar y antes de que abra Sídney (22:00 a 00:00 de Italia), vuelve a decidir sobre todo lo que tiene en marcha: mejoras, lecciones, sugerencias de Pedro, estrategias en papel y su método. Una mejora no se da por demostrada sin 30 operaciones suyas desde que la apuntó y una ganancia mayor que su margen de error. Elige UNA cosa para el día siguiente, la tiene delante en cada decisión y a la noche siguiente se examina de ella.
8. **La francotiradora** (`francotiradora.js`): una vez por semana, con las bolsas cerradas, comprueba con años de velas si ir a favor del diario y del de 4 horas sirve de algo, contado mes a mes. Solo si está demostrado se le recuerda cuando va en contra de los dos. Además mide cada dos minutos lo que cuesta entrar y salir de un mercado abierto, y con 20 medidas las pruebas usan ese coste. Con cada gráfico le llega una ficha: cuánto cuesta y cómo le ha ido ahí.
   No hay gatillo de 1 o 5 minutos: con 94 operaciones reales de diciembre no mejoraba la entrada, y el stop corto la empeoraba (cifras en el archivo).
9. **Contra el sobreajuste** (Pedro, 25 de diciembre de 2026). El programa pone el freno, no su voluntad:
   - Cada estrategia se examina con meses que no se usaron para hacerla, y el listón sube con **todo** lo probado en cualquier mercado.
   - Se cambia un poco cada número (`aguanta`): si 1 de cada 5 versiones deja de ganar, suspende. Una idea buena no depende de un número exacto.
   - En papel se examina a las 30, 60, 100, 150 y 200 operaciones, no cada día. Mirando sin parar hasta tener una buena racha, el 55 % de las que pierden acababan operando solas; así, menos del 3 %.
   - Su método no cambia hasta tener 20 operaciones nuevas o una semana (salvo una vez, si sus entradas pierden con años de precios, o si Pedro lo pide). Cada entrada nueva que prueba sube el listón de la siguiente.
   - Medido con mercados inventados al azar, donde nada puede ganar: antes aprobaba el 4 % por suerte; con 20 intentos o más, unas 15 de cada 10.000. A una con ventaja de verdad (0,37 R) la sigue aprobando el 87 % de las veces con 50 intentos; a una con ventaja pequeña (0,21 R), el 28 %: es el precio de no engañarse.

### Lo que hace cada minuto, sin gastar IA

- **Se mira a sí misma** (`salud.js`): si Pepperstone y la IA contestan, si mira el mercado cuando toca, si el motor da señales y si todo lo abierto tiene stop. Lo grave que dura diez minutos se lo dice a Pedro, y también cuando se arregla; de noche espera a las nueve. Si se apaga el ordenador entero no puede avisar.
- **Cuida lo abierto**: con los números de su método lleva el stop a la entrada, sigue al precio o cierra lo que no avanza. Nunca aleja un stop. Apunta hasta dónde llegó a ganar cada una, para aprender. Las de Pedro no las toca.
- **Sus estrategias automáticas** (`automatas.js`): sube la que aprueba el examen y además gana en papel con margen (abajo, «Contra el sobreajuste»). Abre con la mitad de riesgo, cuatro a la vez como mucho y dentro del mismo tope de dinero del día. Si en vivo pierde 5 R desde su mejor momento, o 0,2 R de media en diez operaciones, baja a papel. Lo de papel se mide cada seis horas.

**Los domingos de 18 a 22** escribe su informe y se mide (`vara.js`): contra entrar al azar en los mismos mercados, días, stops y objetivos, y contra comprar el S&P 500 y esperar. Las cuentas las hace el programa. Pruebas: `anastasia/autonomia.test.js`.

### Su jornada

La lleva ella sola, mirando el reloj (`calendario.js` y `jornada.js`):

- **El reloj**: horas de Sídney, Tokio, Hong Kong, Fráncfort, Madrid, Londres y Wall Street en hora de Italia, con cambios de hora, festivos y sesiones cortas. Salen de las reglas de cada bolsa (las fiestas lunares de Hong Kong están escritas hasta 2030); además se respetan los festivos que manda Pepperstone para cada activo, que solo sirven para cerrar. En fiesta o a punto de cerrar no se puede abrir. En los primeros 15 minutos, se le avisa y decide ella; sus automáticas esperan.
- **Antes de cada apertura** (50 minutos antes de Asia, Europa y Wall Street): busca noticias y agenda, mira los gráficos y escribe su plan: qué espera, a qué precios miraría y qué no toca hoy. Si va a abrir cerca de un dato importante, se le recuerda.
- **Durante el día**: mira al asentarse cada apertura, cada media hora (cada hora de noche) y cuando el precio llega a uno de sus niveles. Si nada ha cambiado, no paga por pensar lo mismo.
- **De noche**: estudia y después se corrige (abajo, «Hábitos y noche»).
- **Al acabar el día, en fin de semana y en festivo**: estudia. Busca una estrategia en internet, la escribe con las piezas de `estrategias.js` y la pone a examen. La prueba también en hasta tres mercados parecidos, con el listón más alto. Solo la que aprueba pasa a papel; de lo leído no se fía.
- **Ve vídeos** (`videos.js`): un día estudia leyendo y otro con un vídeo de YouTube, que busca con Google, comprueba que existe y ve con Gemini (15 minutos como mucho, una imagen cada 5 segundos y el sonido). Apunta qué enseña, qué demuestra y cuánto humo tiene. Las reglas van a examen y las ideas quedan sin demostrar. Pedro puede pasarle un enlace de YouTube o un vídeo guardado, con «Enseñar» (14 MB). TikTok e Instagram no permiten que un programa busque ni vea sus vídeos.
- **Una vez por semana busca cómo mejorar**: mira sus resultados, elige lo que peor le va y lee cómo lo resuelven otros. Se queda con una idea como mucho, sin demostrar, para la próxima revisión de su método. Si necesita algo que no tiene, lo pide en «Lo que aún no sabe hacer». No puede tocar sus límites.
- **Lo que le sugiere Pedro**: hablando o en «Memoria, ropa y voz». Lo analiza, le contesta si está de acuerdo y por qué, y lo tiene delante al decidir.

El dinero se reparte: no gasta en un día lo que toca a los demás, de noche usa un tercio como mucho y guarda casi la mitad para Wall Street.

Sus operaciones llevan la etiqueta `ana` y van aparte de las cuatro estrategias, para no ensuciar esa prueba. Sí cuentan en el freno diario del laboratorio. Si Pedro dice qué comprar, ella pone stop y objetivo y a él le sale un botón; esas no cuentan en la nota de ella.

Se apaga diciéndoselo («no operes sola»), en «Memoria, ropa y voz», en su diario, con la pausa del laboratorio o con `OPERADORA_OFF=1`. Gasto propio: `OPERADORA_TOPE_DIA_USD` (0,35) y `OPERADORA_TOPE_MES_USD` (8), dentro de los topes de las llamadas. Pruebas: `anastasia/operadora.test.js`.

**Cómo estáis** (26 de diciembre de 2026). Tres formas, que se cambian sin colgar, y ella siempre sabe en cuál estáis:

- **Vernos:** la ve y suena en alto.
- **Al oído:** solo voz, por el auricular o los cascos, con la pantalla tapada (dos toques para verla). Nada suena hasta saber que solo lo oye él: `public/assets/anastasia-salida.js` busca por dónde y, si no se puede, pregunta. La primera vez el tono dura más y en la pantalla tapada hay un botón por si sale en alto; ella contesta igual, sin esperar a que toque nada. Si se caen los cascos, se calla.
- **Mensajes:** solo escrito. Ni micrófono, ni sonido, ni gasto en voz. Abrirlos no es llamar: si no tiene nada que decirle, no dice nada.

Si le dice que no puede hablar, cambia ella antes de contestar. También elige cómo le busca ella: llamando, con un mensaje o por Telegram.

**Descolgar.** Contesta al momento con una frase corta suya, ya grabada con su voz (`functions/anastasia_descuelga/`), mientras piensa el resto. Entonces le escucha: si habla él primero, manda lo suyo y aquel saludo se olvida. Lo que él dice mientras ella piensa ya no se pierde.

**Al oído en Android.** El sonido de la página se duerme al pasar al auricular. Por eso se abre antes el micrófono del auricular y luego se crea el sonido de cero. Un vigilante lo despierta si se duerme; si no puede, lo dice.

**El parte.** La página manda cómo ha ido la llamada por dentro: pasos, volúmenes y tipo de aparato, nada de lo hablado. Se ve dos horas en `/anastasia/estado`, en `sola.pagina`, para arreglar lo que falle en un móvil que nadie más ve.

**Telegram** (`telegram.js`). Motor para cualquier IA de la casa, cada una con su bot. Solo contesta a Pedro: el bot se une a su chat con un enlace de un solo uso y a los demás ni les responde. La llave se pone en la página y queda en `functions/anastasia_telegram.key`, fuera de git y de la nube. Lo íntimo no va por ahí: si la respuesta lo es, el programa manda en su lugar un enlace a la app. Entiende texto, notas de voz y fotos; contesta por escrito.

**Los encargos** (`encargos.js`). El principio de Pedro (26 de diciembre de 2026): lo que le pide no lo suelta hasta conseguirlo, y le va contando. Vale para cualquier cosa, no solo para trading. Cada vuelta da un paso distinto de los anteriores, y no lo da por hecho sin cumplir lo pedido y sin una fuente. Si se queda sin ideas, le pregunta a él y va más despacio, pero no para: solo lo quita Pedro. Le cuenta cada tres horas o lo que él diga; de noche sigue trabajando y se lo cuenta por la mañana. Una estrategia de trading es un encargo más, con las bolsas cerradas. Solo busca, lee y prueba: no compra ni escribe a nadie.

## Anastasia en MetaHuman

`anastasia/metahuman/` la hace en Unreal a partir de una mujer de Epic y mete la casa en un nivel. Se ejecuta en la máquina con tarjeta gráfica: empezar por `LEEME.md`. En Unreal de verdad todavía no se ha probado.

## La casa en 3D (`/casa`)

Una casa para pasear por dentro desde el móvil, el PC o unas gafas: salón, cocina, estudio, cine, terraza con piscina y, arriba, siete dormitorios, baños, vestidor y galería. Se arrastra para mirar, se toca el suelo para caminar y los botones llevan a cada sitio. Al llegar junto a Anastasia aparece «Hablar con ella», que abre la llamada. No usa ningún servicio de pago.

- `public/casa.html` es la página y `public/assets/casa-3d.js` el paseo: `SITIOS` (los botones) y `CUARTOS` (el nombre de donde estás). Quién está en la casa y dónde se pone en `GENTE`, dentro de `casa.html`.
- `deploy/estudio/casa3d/` la construye con Blender (`pip install bpy oidn tbb pillow numba scipy`): `casa.py` la planta baja y el jardín, `arriba.py` los dormitorios (los colores de cada una están en `ESTILO`), `piezas.py` los muebles y `prepara.py` lo pasa a la web. Con `CASA3D` apuntando a una carpeta de trabajo con las texturas en `tex/`: `casa.py modelo`, `casa.py hornea <zona> 2048 48` para cada zona, `casa.py reflejo salon` y `fuera`, `casa.py exporta`, `suaviza.py <zona>` para cada zona (quita las manchas de cojines y cortinas) y `prepara.py`. `figura.py` recorta a quien esté en la casa.
- La luz va ya calculada en una imagen por zona (`luz_*.webp`), por eso va fluida en el móvil. Si cambias algo de la casa, hay que volver a calcular su zona y subir `V` en `casa-3d.js`.
- `deploy/estudio/casa3d/casa-unreal.glb` es la misma casa con materiales y luces para seguirla en Unreal; los pasos, en `UNREAL.md`, al lado.
- `anastasia/casa3d.test.js` comprueba que están todos los archivos y que se llega andando a cada cuarto.
