# El molde

Lo que aprendimos con Anastasia y vale para todas, hecho una sola vez. Cada IA es una **ficha** (quién es y qué hace) y un **oficio** (las cuentas de su trabajo). No está en ningún servidor todavía.

| Archivo | Qué hace |
|---|---|
| `ficha.js` | Comprueba la ficha: piso, proyecto de Google, trabajo, carácter, qué es un acierto y qué un fallo, agenda y tope de gasto. |
| `cabeza.js` | Con qué piensa: Gemini o Claude, las dos por Vertex y con el proyecto de esa IA. |
| `memoria.js` | Su memoria, en su archivo. No guarda conversaciones ni nada que parezca una clave. |
| `ella.js` | Cómo trabaja: contesta a lo que se le sugiere, mira sus datos, propone, aprende de lo que sale mal, sus hábitos, su noche y su agenda. |
| `../anastasia/encargos.js` | Los encargos: el mismo motor para todas, sin nada de trading. |
| `../anastasia/telegram.js` | Telegram, para la que lo quiera: un bot y una llave por IA. Solo contesta a Pedro. |
| `oficios/restaurante.js` | Las cuentas de un restaurante, sin IA. |
| `fichas/lucero.js` | Lucero, piso 1. El carácter es un borrador. |
| `oficios/ventas.js` | Las cuentas de vender, sin IA. |
| `fichas/chiara.js` | Chiara, la secretaria de ventas. Vive en un artefacto de Claude: ver `../chiara/README.md`. |

Una IA que vive en un artefacto lleva `vive: 'artefacto'` y `cabeza: { quien: 'plan' }`: piensa con la suscripción de Pedro, sin proyecto de Google, sin clave y sin factura.

Pruebas: `node --test molde/molde.test.js`.

## Las reglas

- **Propone y no toca nada.** Aceptar una propuesta no ejecuta nada: queda apuntada, y luego se pregunta cómo acabó.
- **Sin un dato detrás no hay propuesta.** Si la IA se inventa una, el programa la tira.
- **No repite durante 30 días** lo que Pedro ha rechazado.
- **Lo que Pedro le pide no lo suelta hasta conseguirlo** (26 de diciembre de 2026, para todas). Vale para cualquier cosa: es un principio, no una lista de casos. Prueba un camino distinto cada vez, pregunta lo que solo sabe él, le cuenta cada tres horas o lo que él diga, y no dice que lo tiene sin una fuente. Solo lo quita él.
- **Pedro elige cómo está con ella y cómo le busca:** viéndose, solo voz al oído o solo mensajes. Ella siempre sabe en cuál están, y cambia sola si él dice que no puede hablar. Por Telegram no va nada íntimo ni datos del negocio que no hagan falta.
- **Si nada ha cambiado, no gasta.** Fuera de su agenda, duerme, salvo que tenga un encargo. Al llegar a su tope, para.
- **Un caso suelto es una sospecha; tres, un patrón.** Con menos de diez propuestas terminadas no presume.
- La casa solo ve si está trabajando y su agenda.

## Para añadir a otra

1. Una ficha en `fichas/`. El repositorio es público: ni datos de Pedro, ni del negocio, ni claves.
2. Un oficio en `oficios/` con `revisar(datos)`, que devuelve `[{ clave, texto, cifra, grave }]`.
3. Los encargos: `buscar: cabeza.buscador(ficha)`. En su conversación, `ella.CAMPO` es el hueco donde contesta y `ella.dice()` cómo se le explica; lo que conteste va a `encargo(...)`. Gastan como mucho la mitad de su tope del día. Si no usa este molde, basta con `anastasia/encargos.js`: no depende de ningún otro archivo. **Ojo con Valentina:** su memoria ya tiene un `encargos`, que son los que ella manda a los pisos con recibo. Los de Pedro van aparte: `estado: () => memoria.d.dePedro` (un objeto propio), y al hablar se distinguen.
4. Su `datos()`: de dónde los lee, con una llave que **solo lea** y solo de su proyecto.

Con `cabeza: { quien: 'claude' }` hace falta `npm install @anthropic-ai/vertex-sdk` y activar Claude en Vertex en ese proyecto. Su modelo por defecto, `claude-opus-5-6`, pide aceptar que los datos se retengan 30 días. Los precios de `ficha.js` son para calcular el tope, no la factura: los de Vertex pueden ser otros.

## Lo que falta para que Lucero trabaje

- Conectarla con los datos de verdad de su aplicación, solo de lectura.
- Que Pedro dé por bueno su carácter, y su cara y su voz.
- Dónde vive: dormida hasta que la llamen o le toque su agenda.
