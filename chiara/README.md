# Chiara, secretaria de ventas

El experto en máquinas y en ventas es Pedro; ella le lleva el radar, le prepara los mensajes y le recuerda los seguimientos. Trato de trabajo, sin coqueteo.

Vive dentro del artefacto privado «Radar de clientes» de Pedro y piensa con Claude, con la cuenta de quien abre la página. No hay servidor, ni clave, ni cobro por uso. **El repositorio es público:** aquí va el personaje y el oficio; las empresas, quién firma los mensajes y las marcas que no se nombran están solo en el artefacto.

| Archivo | Qué hace |
|---|---|
| `../molde/fichas/chiara.js` | Quién es. El carácter se lo dio Pedro el 26-12-2026. |
| `../molde/oficios/ventas.js` | Las cuentas de vender, sin IA: qué toca hoy, a quién estudiar, quién contesta. |
| `../molde/ella.js` y `../anastasia/encargos.js` | Lo común a todas: propone, aprende de lo que sale mal, repasa el día y no suelta los encargos. |
| `caracter.js` | Cómo conversa, sus 14 herramientas, su memoria y lo que se comprueba antes de enseñar un mensaje. |
| `pagina/chiara.js` | El panel, «El día de Chiara» y las tarjetas que confirma Pedro. |
| `pagina/manos.js` | Lo que hace cada herramienta. |
| `pagina/voz.js` | Oír y hablar. |
| `turno.md` | Su turno de noche. **No está puesto en marcha.** |

Pruebas: `node --test chiara/chiara.test.js`.

## Publicar un cambio

1. `node chiara/construye.js CARPETA`. Deja listos `cerebro.js`, `chiara.js`, `manos.js`, `voz.js` y `chiara.css`.
2. Publicarlos en el artefacto dentro de `chiara/`. El `index.html` del Radar no está aquí: se lee del artefacto y se edita allí. Lo que Chiara usa de él está en `window.radar`, al final de su programa.

## Las reglas

- **Primero, qué necesitan.** No prepara un mensaje sin decir qué necesita esa empresa y en qué se nota; sale encima del correo y queda en su ficha.
- **Nada sale sin un botón de Pedro:** un correo se queda en borradores de Gmail, una cita la confirma él y una empresa nueva la añade él. Un borrador no cuenta como contactada.
- **A nadie se le escribe sin estudiarlo:** ficha de 5 partes y score de 70, salvo gremios, familia o quien ya está en conversación. Lo comprueba el programa, igual que las marcas y los precios.
- **Con menos de diez contactadas no se dice quién contesta.** Un fallo suelto es una sospecha; tres, un patrón.
- **No guarda conversaciones.** Al cerrar el panel saca lo que vale y tira el resto. Su memoria está en `chiara/memoria`, que solo puede leer el dueño.
- **No trabaja con un reloj dentro de la página:** estudia cuando él lo pide, dice cuántas y puede pararla. Al llegar al límite de uso del plan, para y lo cuenta. Por su cuenta hace 50 consultas al día como mucho.

## Google

- Usa el Gmail y el Calendar de Pedro por los conectores de Claude, con tres permisos: crear borradores, buscar correos y crear citas.
- Claude no va por Vertex a propósito: los créditos de Google Cloud que traen los planes de Google solo valen en Vertex para los modelos de Google (preguntas frecuentes del Google Developer Program, 26-12-2026). Sería un gasto aparte.

## Su puerta en la casa

`anastasia/hogar.js` lee su dirección de `CHIARA_URL` en el servidor (https, puede acabar en `#chiara`). Los artefactos no se dejan abrir dentro de otra página, así que su puerta abre otra pestaña.

## Lo que falta

- Probarla con Claude, Gmail y Calendar de verdad: aquí se ha probado con las empresas reales, pero con esos tres servicios de mentira.
- Una foto de cuerpo entero para la casa y los vídeos. Pedro paró aquí con la imagen el 26-12-2026. Su foto, que hizo en Google Flow, está solo en el artefacto (`chiara/cara.jpg`).
- Su piso.
