/**
 * TELEGRAM — que Pedro pueda escribirle, mandarle notas de voz o fotos desde Telegram. Vale para cualquier IA de la casa: cada una con su bot y su llave.
 *
 *   - Solo contesta a Pedro. El bot se une a su chat con un enlace de un solo uso que sale en su página; a cualquier otro ni le responde.
 *   - La llave del bot vive en un archivo de este equipo, fuera de git y de la nube. No sale en la página, ni en los registros, ni en los errores.
 *   - Telegram es de otra empresa y guarda los mensajes en sus servidores: lo íntimo no va por aquí. Lo decide quien lo usa (c.recibir), que manda en su lugar un enlace a la app.
 *   - Pregunta él a Telegram (getUpdates): no hace falta abrir ninguna puerta en el servidor.
 */
'use strict';

const fs = require('fs'), crypto = require('crypto');
const API = 'https://api.telegram.org', LLAVE = /^\d{6,14}:[A-Za-z0-9_-]{30,60}$/, MAX_FOTO = 1.1e6, MAX_VOZ = 2e6, MAX_SEG = 180;
const fallo = (codigo, t) => Object.assign(new Error(t), { codigo });
const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
/** Trozos de menos de 4.096 letras, cortados por un espacio. */
function trozos(t, n = 3900) { const l = []; let x = String(t || '').trim(); while (x.length > n) { const i = Math.max(x.lastIndexOf('\n', n), x.lastIndexOf(' ', n)), k = i > n / 2 ? i : n; l.push(x.slice(0, k).trim()); x = x.slice(k).trim(); } if (x) l.push(x); return l; }

/** c: { archivo, estado() → un objeto solo suyo, guardar(), recibir({ tipo, texto?, audio?, mime?, foto? }, enviar), decidir(id, si) → { texto }, saludo, casa: dirección de su página } */
module.exports = function telegram(c) {
    const red = c.fetch || ((...a) => fetch(...a)), pausa = c.pausa || (ms => new Promise(r => setTimeout(r, ms).unref())), E = () => c.estado();
    let llave = null, mal = '', girando = null;
    const leer = () => { if (llave === null) { try { llave = fs.readFileSync(c.archivo, 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; llave = ''; } } return llave; };
    async function pedir(url, op, ms) { try { return await red(url, { redirect: 'error', signal: AbortSignal.timeout(ms), ...op }); } catch (e) { throw fallo(0, 'no hay conexión con Telegram'); } }      // el error de red llevaría la dirección, y la dirección lleva la llave
    async function api(metodo, datos = {}, ms = 15000, con = leer()) {
        const r = await pedir(`${API}/bot${con}/${metodo}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }, ms), j = await r.json().catch(() => ({}));
        if (!j.ok) throw Object.assign(fallo(j.error_code || r.status || 0, `Telegram no acepta ${metodo} (${j.error_code || r.status})`), { espera: (j.parameters || {}).retry_after }); return j.result;
    }
    const nuevoCodigo = () => { E().codigo = { v: crypto.randomBytes(24).toString('base64url'), hasta: Date.now() + 30 * 60e3 }; };
    const listo = () => !!(leer() && E().chat && !mal);

    /** La llave que da BotFather. Se comprueba antes de guardarla. */
    async function conectar(nueva) {
        const k = String(nueva || '').trim(); if (!LLAVE.test(k)) throw fallo(400, 'Eso no parece la llave de un bot. Cópiala entera de BotFather: son números, dos puntos y letras.');
        const yo = await api('getMe', {}, 15000, k).catch(e => { throw fallo(e.codigo === 401 || e.codigo === 404 ? 400 : 502, e.codigo === 401 || e.codigo === 404 ? 'Telegram dice que esa llave no vale. Cópiala otra vez.' : 'Ahora no contesta Telegram. Prueba en un momento.'); });
        const w = await api('getWebhookInfo', {}, 15000, k).catch(() => ({})); if (w.url) throw fallo(409, 'Ese bot ya lo usa otro programa. Crea uno nuevo en BotFather, solo para ella.');
        fs.writeFileSync(c.archivo + '.tmp', k, { mode: 0o600 }); fs.renameSync(c.archivo + '.tmp', c.archivo); llave = k; mal = '';
        const e = E(); Object.assign(e, { bot: yo.username, chat: null, desde: 0 }); nuevoCodigo(); c.guardar(); escuchar().catch(() => { }); return vista();
    }
    function desconectar() { try { fs.unlinkSync(c.archivo); } catch (e) { if (e.code !== 'ENOENT') throw e; } llave = ''; mal = ''; const e = E(); for (const k of Object.keys(e)) delete e[k]; c.guardar(); return vista(); }
    /** Lo que ve su página. Nunca la llave. */
    function vista() {
        const e = E(); if (!leer()) return { estado: 'no' }; if (mal) return { estado: 'mal', texto: mal }; if (e.chat) return { estado: 'listo', bot: e.bot };
        if (!e.codigo || Date.now() > e.codigo.hasta) { nuevoCodigo(); c.guardar(); } return { estado: 'enlazar', bot: e.bot, enlace: `https://t.me/${e.bot}?start=${e.codigo.v}` };
    }

    async function mandar(datos) { try { return await api('sendMessage', datos); } catch (e) { if (e.codigo !== 429) throw e; await pausa(Math.min(30, e.espera || 2) * 1000); return api('sendMessage', datos); } }
    /** m: { texto, orden: { id }, app: true } — orden pone los botones de Confirmar; app, el de abrir su página. */
    async function enviar(m) {
        const chat = E().chat; if (!chat) return false; const l = trozos(m.texto), teclas = m.orden ? [[{ text: 'Confirmar', callback_data: `s:${m.orden.id}` }, { text: 'No', callback_data: `n:${m.orden.id}` }]] : m.app && c.casa ? [[{ text: 'Abrir nuestra app', url: c.casa }]] : null;
        for (const [i, texto] of l.entries()) await mandar({ chat_id: chat, text: texto, link_preview_options: { is_disabled: true }, protect_content: true, ...(teclas && i === l.length - 1 ? { reply_markup: { inline_keyboard: teclas } } : {}) }); return l.length > 0;
    }
    async function bajar(id, tope) {
        const f = await api('getFile', { file_id: id }); if (!f.file_path || f.file_size > tope) throw fallo(413, 'pesa demasiado');
        const r = await pedir(`${API}/file/bot${leer()}/${f.file_path}`, {}, 20000); if (!r.ok) throw fallo(r.status, 'no se ha podido bajar'); const b = Buffer.from(await r.arrayBuffer()); if (b.length > tope) throw fallo(413, 'pesa demasiado'); return b.toString('base64');
    }
    /** Lo que ha mandado Pedro, como lo entiende ella. null: algo que por aquí no sabe abrir. */
    async function entender(m) {
        if (m.voice) { if (m.voice.duration > MAX_SEG) throw fallo(413, 'larga'); return { tipo: 'audio', audio: await bajar(m.voice.file_id, MAX_VOZ), mime: 'audio/ogg' }; }
        if (Array.isArray(m.photo) && m.photo.length) { const f = m.photo.filter(x => !(x.file_size > MAX_FOTO)).pop() || m.photo[0]; return { tipo: 'foto', foto: await bajar(f.file_id, MAX_FOTO), texto: m.caption || '' }; }
        const t = m.text || (m.sticker && m.sticker.emoji); return t ? { tipo: 'texto', texto: String(t).slice(0, 2000) } : null;
    }
    async function atender(u) {
        const e = E(), q = u.callback_query;
        if (q) {
            if (!e.chat || q.from.id !== e.chat) return; await api('answerCallbackQuery', { callback_query_id: q.id }).catch(() => { }); const d = /^([sn]):([\w-]{1,40})$/.exec(q.data || ''); if (!d) return;
            if (q.message) await api('editMessageReplyMarkup', { chat_id: e.chat, message_id: q.message.message_id }).catch(() => { }); const r = await c.decidir(d[2], d[1] === 's').catch(x => ({ texto: x.codigo ? x.message : 'No se ha podido hacer. Pídesela otra vez.' })); return enviar({ texto: r.texto });
        }
        const m = u.message; if (!m || !m.chat || m.chat.type !== 'private' || !m.from || m.from.is_bot) return;
        const entra = /^\/start(?:@\w+)? ([\w-]{10,64})$/.exec(m.text || '');
        if (entra) { if (!e.codigo || Date.now() > e.codigo.hasta || !igual(entra[1], e.codigo.v)) return; Object.assign(e, { chat: m.chat.id, codigo: null, unido: new Date().toISOString() }); c.guardar(); return enviar({ texto: c.saludo }); }      // un solo uso
        if (m.chat.id !== e.chat) return;      // cualquier otro: como si no existiera
        if (/^\/\w+/.test(m.text || '')) return enviar({ texto: 'Escríbeme normal, sin barras. Te leo.' });
        const escribe = () => api('sendChatAction', { chat_id: e.chat, action: 'typing' }).catch(() => { }); escribe(); const iv = setInterval(escribe, 4500);
        try {
            let x; try { x = await entender(m); } catch (f) { return await enviar({ texto: f.codigo === 413 ? 'Eso pesa demasiado o es muy largo para aquí. ¿Me lo mandas más corto?' : 'No me ha llegado bien. ¿Me lo mandas otra vez?' }); }
            if (!x) return await enviar({ texto: 'Eso por aquí no lo sé abrir. Mándame texto, una nota de voz o una foto.' });
            await c.recibir(x, enviar);
        } catch (f) { console.warn('[TELEGRAM]', f.message); await enviar({ texto: f.codigo && f.codigo !== 502 ? f.message : 'Se me ha ido un momento. ¿Me lo repites?' }).catch(() => { }); }
        finally { clearInterval(iv); }
    }
    /** Da vueltas mientras haya llave. Cada mensaje se da por visto antes de atenderlo: si algo falla con uno, no se atasca con él. */
    function escuchar() {
        if (girando || !leer()) return girando || Promise.resolve();
        return girando = (async () => {
            for (let falla = 0; leer();) {
                const con = leer();
                try { const l = await api('getUpdates', { offset: E().desde || 0, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40000); falla = 0; if (con !== leer()) continue; for (const u of l) { E().desde = u.update_id + 1; c.guardar(); await atender(u).catch(x => console.warn('[TELEGRAM]', x.message)); } if (c.unaVuelta) return; }
                catch (e) { if (con !== leer()) continue; if (e.codigo === 401 || e.codigo === 404) { mal = 'Telegram ya no acepta su llave. Pon una nueva.'; return; } if (c.unaVuelta) return; await pausa(Math.min(60, 2 ** ++falla) * 1000); }
            }
        })().finally(() => { girando = null; });
    }
    return { conectar, desconectar, vista, listo, enviar, escuchar, _test: { atender, trozos } };
};
