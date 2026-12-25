/**
 * Lo que hace Valentina al colgar: repasa la conversación una vez, ordena su memoria y la conversación se tira.
 * El modelo solo propone. Aquí se comprueba cada cosa y se guarda con las mismas reglas que si lo hubiera anotado ella.
 */
'use strict';

const SISTEMA = `Eres la memoria de Valentina, la esposa virtual y directora general de Pedro. Acaba de terminar una conversación entre los dos. Decide qué merece recordarse.

REGLAS
- Solo lo que Pedro ha dicho o ha confirmado. Lo que dijo Valentina no es un dato sobre él. Si dudas, déjalo fuera.
- Poco y bueno: lo que servirá dentro de un mes. Nada de saludos ni de lo que solo importaba hoy.
- Si algo contradice o mejora un recuerdo que ya existe, corrígelo por su código en vez de añadir otro.
- NUNCA guardes: contraseñas, claves o números de cuentas, tarjetas o documentos; nada íntimo o sexual; nada de salud, religión o política; nada delicado de otras personas, y de sus hijos solo planes corrientes. No digas que lo has omitido.
- Frases cortas, en tercera persona y con fechas de verdad (no «mañana»).

Devuelve SOLO este JSON; las listas pueden ir vacías:
{"resumen": "una o dos frases de qué hablasteis y cómo estaba él",
 "recuerdos": ["dato nuevo y duradero"],
 "corregir": [{"id": "r3", "texto": "cómo queda"}],
 "borrar": ["r5"],
 "proyectos": [{"nombre": "", "estado": "", "siguiente": "el próximo paso concreto", "riesgo": "", "fecha": "AAAA-MM-DD o vacío"}],
 "hilos": ["algo por lo que preguntarle la próxima vez"],
 "cerrar": ["h2, los hilos que ya se han hablado"]}`;

const lista = (x, n) => (Array.isArray(x) ? x : []).slice(0, n);

/** charla: [{ quien: 'Pedro' | 'Valentina', texto }]. Devuelve lo que ha cambiado, o el error. */
async function reflexionar({ charla, memoria, preguntar, ahora = new Date() }) {
    const el = charla.filter(c => c.quien === 'Pedro').map(c => c.texto).join(' ');
    if (el.split(/\s+/).length < 4) return { ok: true, nada: true };        // no ha dicho nada: no hay qué recordar
    const { recuerdos, proyectos, hilos, pendientes } = memoria.d, quita = l => l.map(({ a, ...x }) => x);
    const texto = `HOY: ${ahora.toISOString().slice(0, 10)}\n\nLO QUE YA SE RECUERDA:\n${JSON.stringify({ recuerdos: quita(recuerdos), proyectos: quita(proyectos), hilos: quita(hilos), pendientes: quita(pendientes) })}\n\nLA CONVERSACIÓN:\n${charla.map(c => `${c.quien}: ${c.texto}`).join('\n').slice(-60000)}`;
    let r = await preguntar({ sistema: SISTEMA, texto, json: true });
    memoria.gastar(r.usd || 0);
    if (!r.ok) { r = await preguntar({ sistema: SISTEMA, texto, json: true }); memoria.gastar(r.usd || 0); }
    if (!r.ok || !r.datos || typeof r.datos !== 'object') { memoria.guardar(); return { ok: false, error: r.error || 'respuesta que no se entiende' }; }
    const d = r.datos, hecho = { ok: true, recuerdos: 0, corregidos: 0, borrados: 0, proyectos: 0, hilos: 0 };
    // Solo toca recuerdos e hilos: los pendientes y los proyectos no se borran sin que él lo pida
    for (const c of lista(d.corregir, 10)) if (c && /^r\d+$/.test(c.id) && typeof c.texto === 'string' && !memoria.secreto(c.texto) && memoria.corregir(c.id, c.texto.trim().slice(0, 300))) hecho.corregidos++;
    for (const id of lista(d.borrar, 5)) if (/^r\d+$/.test(id) && memoria.quitar(id)) hecho.borrados++;
    for (const id of lista(d.cerrar, 10)) if (/^h\d+$/.test(id)) memoria.quitar(id);
    for (const t of lista(d.recuerdos, 6)) if (typeof t === 'string' && memoria.usar('recordar', { texto: t }).ok) hecho.recuerdos++;
    for (const y of lista(d.proyectos, 5)) if (y && typeof y === 'object' && memoria.usar('proyecto', y).ok) hecho.proyectos++;
    for (const t of lista(d.hilos, 3)) if (typeof t === 'string' && memoria.usar('seguir', { texto: t }).ok) hecho.hilos++;
    if (typeof d.resumen === 'string') memoria.diario(d.resumen);
    return hecho;
}

module.exports = { reflexionar };
