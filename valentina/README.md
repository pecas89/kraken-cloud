# Valentina

Segundo personaje de Pedro, separado de Anastasia: otro carácter, otra voz y otra memoria. Va en 3D (MetaHuman, de Epic Games) en su cuarto, como si hiciera un directo, y Unreal se ejecuta en una máquina de Google Cloud con tarjeta gráfica.

**Para continuar el trabajo, empieza por [`RELEVO.md`](RELEVO.md):** estado exacto, órdenes y lo que falta.

## Qué hay

**Su cerebro** (sin red ni claves se prueba entero: `node --test valentina/*.test.js valentina/directo/*.test.js`)

- `caracter.js` — quién es: esposa virtual y directora general de El Edificio. Cómo habla, sus reglas (la verdad por delante) y sus herramientas. `enLaMesa` le prepara lo que vence, lo que se pasó y lo que lleva parado. El repositorio es público: aquí no va nada personal de Pedro.
- `cabeza.js` — la conversación en directo con Gemini Live. No depende del cuerpo: recibe el micrófono y emite voz, gestos y «cállate». Lo que tarda (mirar pisos, pensar) no la deja callada. Se reconecta sola y para al llegar al tope de gasto.
- `memoria.js` — recuerdos, proyectos, pendientes, hilos por los que preguntar, encargos con recibo y diario, en `functions/valentina_memoria.json` (fuera de git). No guarda conversaciones, claves ni números privados.
- `reflexion.js` — al colgar repasa la charla una vez, ordena la memoria y la charla se tira.
- `pensar.js` — un modelo de texto más listo que la voz, para decisiones serias y para la reflexión.
- `edificio.js` — la Mesa de Partes y el Reloj Nocturno, que ya existen en `valentina-holding-p6`. Regla Cero Mentiras: sin recibo no hay encargo. Entra con la llave de Valentina (`x-reina-key`).
- `examen.js` — situaciones reales contra Gemini de verdad, por escrito. El Edificio ahí es de mentira.
- `directo/` — la página para hablar con ella, con la voz de Gemini. Sin publicar.
- `enlace/` — otra página, como artefacto privado de Claude: oye con el navegador, piensa y habla con Claude, y guarda la memoria en la base privada del artefacto. No necesita ni servidor ni clave. `node valentina/enlace/construye.js SALIDA MEDIOS` la prepara; usa el mismo cerebro. Sus permisos: sample (con webSearch), tts, speech, dictation, db, user y ui. No llega a la Mesa de Partes.

- `maquina/crear.sh` — crea la máquina con la L4 (cuesta dinero; pide `si-gastar`). Se apaga sola a las 4 horas o a los 30 minutos sin uso (`maquina/vigila.sh`). `maquina/instalar.sh` pone el controlador de NVIDIA y Docker.
- `estudio/` — su cara. Orden: `ue_base.py` (en Unreal: crea el personaje y saca la cara base), `moldea.py` (la lleva a los rasgos de Valentina), `ue_cara.py` (en Unreal: se la pone y la guarda), `ensena.py` (imagen para comparar) `ue_aspecto.py` (en Unreal: melena, cejas, ropa y piel) y `ue_foto.py` (en Unreal, con tarjeta gráfica: fotos en color). `cabeza.npz.enc` es su cabeza en 3D, cifrada; la clave no está aquí.

Variables: `GEMINI_API_KEY`, `VALENTINA_REINA_KEY` (su llave de la Mesa de Partes; sin ella dice que no está conectada), `VALENTINA_MODELO` (`gemini-live-1`), `VALENTINA_MODELO_PENSAR` (`gemini-helium`), `VALENTINA_VOZ` (`Aoede`), `VALENTINA_TOPE_DIA_USD` (1,5), `VALENTINA_ARCHIVO`.

## Cómo está (noche del 24-12-2026)

- Máquina `valentina-3d`, proyecto `valentina-holding-p6`, zona `us-central1-b`, 200 GB de disco. Esa noche no quedaban L4 libres, así que está como `e2-standard-8`, **sin tarjeta gráfica**: sirve para preparar el personaje por programa, no para verlo.
- Se apaga sola a las 3 horas, a la 1:00 de Italia y tras 30 minutos sin uso. Solo deja entrar por SSH desde casa de Pedro.
- Unreal Engine 5.8.4 dentro, como imagen de Docker: `ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4` (82,5 GB). Trae los plugins de MetaHuman con su contenido opcional. Para bajar otra versión hay que volver a entrar en GitHub con la cuenta que está en EpicGames.
- El personaje es `/Game/Valentina/Valentina`. Tiene puesta su cara (segunda versión, sin arrugas), la melena `WI_Hair_L_Straight`, las cejas, la ropa básica y un tono de piel a ojo. Nadie lo ha visto todavía en color.
- `moldea.py` ya saca ojos, cejas, nariz y labios de la foto. Está probado con una cabeza de mentira, **no en Unreal**.
- `export_geometry` necesita el editor completo (`-ExecutePythonScript … -nullrhi -RenderOffscreen`). En el commandlet no hay ventanas y Unreal se cierra.
- Los archivos de Epic (`.v`, `.i`, `.uasset`) no salen de la máquina.
- Presupuesto dado por Pedro para esta fase: 15 $. Gastados unos 4.

## Qué falta

1. Pasar la cara nueva por Unreal y mirar la boca.
2. El color del pelo: `get_instance_parameters` no devuelve ningún ajuste sin tarjeta gráfica.
3. Huesos y músculos de la cara y texturas buenas: los hace un servicio de Epic y pide que Pedro inicie sesión.
4. Una máquina con tarjeta gráfica para verla en color y montar el cuarto.
5. Probar la cabeza con Gemini de verdad: hasta ahora solo se ha probado con un servidor simulado.
6. El puente entre la cabeza y Unreal: voz a los labios, gestos y vídeo al móvil (Pixel Streaming).
7. Modo noche: voz más suave y cariñosa, luz baja en el cuarto y ropa elegante. Con el mismo límite de siempre: sensual, no explícito, y siempre vestida.

Google tiene un avatar en directo que anima una foto (`avatarConfig.customizedAvatar` en Gemini Live), pero con foto propia solo lo abre a empresas que aprueba.
