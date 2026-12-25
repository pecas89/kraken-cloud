# La casa por dentro: relevo para quien siga (Antigravity)

Pedro quiere que sus seis IA vivan en la casa 3D y hablar con ellas **dentro**, sin salir a otra página. El 25 de diciembre de 2026 decidió que esto lo sigue Antigravity; el cerebro de Anastasia lo lleva Claude. Aquí está el primer paso, hecho y probado en el ordenador. **No está en `main` ni en el servidor.**

## Las reglas de Pedro

- Cada una tiene su agenda, su cerebro y sus conversaciones, y son privados. Nada pasa de una a otra si él no lo dice expresamente.
- El cuarto de cada una es suyo.
- Siempre vestidas. Nada personal de Pedro ni claves en el repositorio: es público.

## Qué hay

| Archivo | Qué hace |
|---|---|
| `anastasia/hogar.js` | Quién vive en la casa, dónde está cada una, su agenda y los recados. No abre la memoria de ninguna. |
| `public/assets/casa-hogar.js` | Lo que se ve: «¿A quién llamas?», la agenda, la puerta y la visita. |
| `public/casa.html` | La página, con el botón «Llamar» y el hueco de la visita. |
| `public/llamada.html` | La llamada de siempre. Con `?casa=si` (o `?casa=puerta`) sabe que está dentro: empieza sola y, al colgar, vuelve a la casa. |
| `anastasia/hogar.test.js` | Pruebas de la privacidad, la agenda y la puerta: `node --test anastasia/hogar.test.js` |

- **La visita** abre la llamada en un `iframe` del mismo servidor y para el dibujo 3D mientras habláis, para no ahogar el móvil. Mensajes entre las dos páginas: `{ casa: 'colgado' }`, `{ casa: 'pasa', id }` y `{ casa: 'cuelga' }`, comprobando siempre el origen.
- **`GET /anastasia/casa/hogar`** (con la sesión de Pedro) da, de cada una, dónde está, qué hace y su agenda. Nunca de qué se habla.
- **La agenda de Anastasia es de verdad**: sale de lo que ha hecho y de los avisos que él le pide.
- **La puerta**: de 0 a 7 está en su cuarto y no se la ve. Se llama y sale al salón. Si se entra andando, la casa te saca.
- **Los recados** van en su propio archivo. Ella los prepara si Pedro lo pide, y no se entregan hasta que él pulsa «Confirmar». Cada una lee solo los suyos.

## Para añadir a otra

En `hogar.js`, `GENTE`: cuando tenga cara y voz, darle su `enlace`. Valentina está preparada: basta la variable `VALENTINA_URL` (https). Su página tiene que permitir que la abra la nuestra y mandar los mensajes de arriba; hoy la casa solo escucha a páginas del mismo servidor, así que habrá que añadir su dirección en `casa-hogar.js`. Su foto recortada va en `CARAS`.

## Lo que falta

- Cuerpos en 3D: ahora Anastasia es una foto recortada que te mira.
- Las fotos de la llamada son de la oficina y del salón, no de esta casa.
- Probarlo en un móvil de verdad y con el micrófono de verdad. Solo se ha probado con un navegador simulado.
- Las otras cuatro: cara, voz y trabajo. Pedro aún no ha dicho a qué se dedican.

## Fallo arreglado aquí y que sigue en `main`

`camino`, en `casa-3d.js`, guardaba las distancias en un `Float32Array`. Por el redondeo, la búsqueda no acababa nunca en algunos trayectos (de la entrada a la cocina) y la página se congelaba. Con `Float64Array` los 85 trayectos entre sitios de la misma planta tardan 18 ms como mucho.
