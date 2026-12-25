/** Llama a la Valentina publicada, le escribe una frase y comprueba que contesta con voz. No enseña la llave.   VALENTINA_LLAVE=… node prueba.js https://… */
'use strict';
const url = (process.argv[2] || '').replace(/\/$/, ''), llave = process.env.VALENTINA_LLAVE;
if (!/^https?:/.test(url) || !llave) { console.error('Uso: VALENTINA_LLAVE=… node prueba.js https://…'); process.exit(2); }
(async () => {
    for (const r of ['/', '/pagina.js', '/medios/foto.jpg', '/medios/habla.webm']) { const x = await fetch(url + r); console.log(x.status, r, (await x.arrayBuffer()).byteLength); if (x.status !== 200) process.exitCode = 1; }
    const w = new WebSocket(url.replace(/^http/, 'ws') + '/voz'); w.binaryType = 'arraybuffer';
    let voz = 0, dicho = '', turno = 0, t0 = Date.now(), primera = 0, gestos = [];
    const acaba = (bien, por) => { console.log(bien ? 'BIEN' : 'MAL', '-', por); console.log(`voz: ${(voz / 48000).toFixed(1)} s · primera respuesta: ${primera} ms · gestos: ${gestos.join(', ') || 'ninguno'} · dijo: ${dicho.trim()}`); process.exit(bien ? process.exitCode || 0 : 1); };
    setTimeout(() => acaba(false, 'ha tardado más de 60 segundos'), 60000);
    w.onopen = () => w.send(JSON.stringify({ tipo: 'llave', llave }));
    w.onerror = () => acaba(false, 'no se puede abrir la conexión');
    w.onmessage = e => {
        if (typeof e.data !== 'string') { voz += e.data.byteLength; primera = primera || Date.now() - t0; return; }
        const m = JSON.parse(e.data);
        if (m.tipo === 'dentro') { console.log('dentro en', Date.now() - t0, 'ms'); t0 = Date.now(); }
        if (m.tipo === 'dice') dicho += m.texto;
        if (m.tipo === 'gesto') gestos.push(m.animo + '/' + m.accion);
        if (m.tipo === 'aviso') console.log('aviso:', m.texto);
        if (m.tipo === 'fin' && ++turno === 1) { dicho += ' | '; w.send(JSON.stringify({ tipo: 'escribe', texto: 'Hola, mi amor. Dime en una frase cómo estás.' })); }
        else if (m.tipo === 'fin') { w.send('{"tipo":"colgar"}'); }
        if (m.tipo === 'fuera') acaba(turno >= 2 && voz > 24000, m.motivo || 'ha colgado bien');
    };
})();
