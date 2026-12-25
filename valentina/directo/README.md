# Valentina en directo

Página para hablar con Valentina desde el móvil: ella oye, contesta con la voz de Gemini Live y mueve la boca.

- `servidor.js` — sirve la página y une el navegador con `../cabeza.js`. Pide una llave; la clave de Gemini no sale de aquí. Una sola llamada a la vez, 55 minutos como máximo.
- `web/` — la página. `viva.js` y `cara.js` son copias de las de Anastasia con las medidas de Valentina.
- `medios/` (fuera de git) — `foto.jpg`, `icono.jpg` y los cinco clips `.webm` que hace `../retrato/clips.py`. Están en `medios.tar.enc`, con la misma clave que `../estudio/foto.png.enc`.

    npm ci
    VALENTINA_LLAVE=… GEMINI_API_KEY=… node servidor.js      # PORT, 8080 si no se dice
    node --test
    VALENTINA_LLAVE=… node prueba.js https://…       # habla con ella de verdad por escrito y dice si contesta; gasta céntimos

El micrófono del móvil solo funciona con https. Gasto: lo corta `VALENTINA_TOPE_DIA_USD` (1,5 $ al día).

**Probado** en Chromium con una cabeza de mentira y sus clips: habla, escucha y se ríe. **Sin probar:** con Gemini de verdad, en un móvil de verdad y publicada en internet.
