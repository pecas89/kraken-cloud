# Valentina

Segundo personaje de Pedro, separado de Anastasia: otro carácter, otra voz y otra memoria. Va en 3D (MetaHuman, de Epic Games) en su cuarto, como si hiciera un directo, y Unreal se ejecuta en una máquina de Google Cloud con tarjeta gráfica.

## Qué hay

- `caracter.js` — quién es, cómo habla y qué puede hacer mientras habla (gestos, recuerdos, pendientes). El repositorio es público: aquí no va nada personal de Pedro.
- `memoria.js` — su memoria, en `functions/valentina_memoria.json` (fuera de git). Guarda lo que ella anota y un resumen por conversación, no las conversaciones.
- `cabeza.js` — conversación en directo con Gemini Live. No depende del cuerpo: recibe el micrófono y emite voz, gestos y «cállate». Se reconecta sola y para al llegar al tope de gasto.

- `maquina/crear.sh` — crea la máquina con la L4 (cuesta dinero; pide `si-gastar`). Se apaga sola a las 4 horas o a los 30 minutos sin uso (`maquina/vigila.sh`). `maquina/instalar.sh` pone el controlador de NVIDIA y Docker.

Variables: `GEMINI_API_KEY`, `VALENTINA_MODELO` (`gemini-4-live`), `VALENTINA_VOZ` (`Aoede`), `VALENTINA_TOPE_DIA_USD` (1,5), `VALENTINA_PRECIO_IN` y `VALENTINA_PRECIO_OUT` ($ por millón de tokens).

Pruebas, sin red: `node --test valentina/cabeza.test.js`.

## Qué falta

1. Probar la cabeza con Gemini de verdad: hasta ahora solo se ha probado con un servidor simulado.
2. Crear la máquina. Google aprobó la cuota de una tarjeta el 24-12-2026 en `valentina-holding-p6`; los scripts solo se han probado con herramientas simuladas.
3. Unreal Engine 5.7 o posterior en ella. Pide la cuenta de Epic de Pedro unida a su GitHub.
4. La MetaHuman a partir de su foto y el cuarto.
5. El puente entre la cabeza y Unreal: voz a los labios, gestos y vídeo al móvil (Pixel Streaming).

Google tiene un avatar en directo que anima una foto (`avatarConfig.customizedAvatar` en Gemini Live), pero con foto propia solo lo abre a empresas que aprueba.
