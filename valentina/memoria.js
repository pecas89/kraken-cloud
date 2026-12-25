/**
 * Memoria privada de Valentina: un archivo en la máquina, fuera del repositorio. No guarda conversaciones: solo lo que ella anota
 * y lo que saca en claro al colgar (reflexion.js).
 *
 *   recuerdos  lo que sabe de él                      pendientes  lo que él tiene que hacer
 *   proyectos  sus negocios: cómo van y qué toca      encargos    lo que ha mandado a cada piso, con el recibo de la Mesa de Partes
 *   hilos      cosas por las que preguntar otro día   diario      una o dos frases por conversación
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ARCHIVO = process.env.VALENTINA_ARCHIVO || path.join(__dirname, '..', 'functions', 'valentina_memoria.json');
const vacia = () => ({ version: 2, serie: 0, ficha: '', recuerdos: [], proyectos: [], pendientes: [], hilos: [], encargos: [], diario: [], ultima: null, gasto: { dia: '', usd: 0 } });
const normal = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9ñ ]/g, '').trim();
const limpio = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
// Nada que parezca una contraseña, una clave o un número de tarjeta, cuenta o documento
const SECRETO = /(contraseñ|password|\bpin\b|\bcvv\b|\biban\b|\bclave (?:de|del|para)\b[^.]{0,30}(?:\bes\b|:)|\b(?:\d[ -]?){12,}\d\b|\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}|\b(?:sk|AIza|ghp)[-_A-Za-z0-9]{12,})/i;
const LISTAS = { recuerdos: ['r', 150], proyectos: ['y', 30], pendientes: ['p', 100], hilos: ['h', 20] };
const DE_LETRA = { r: 'recuerdos', y: 'proyectos', p: 'pendientes', h: 'hilos' };
const no = motivo => ({ ok: false, motivo });
const FECHA = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, DIA = /^\d{4}-\d\d-\d\d$/;

class Memoria {
    constructor(archivo = ARCHIVO) {
        this.archivo = archivo;
        this.d = vacia();
        let crudo = null;
        try { crudo = fs.readFileSync(archivo, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        if (crudo !== null) this.d = { ...vacia(), ...JSON.parse(crudo), version: 2 };   // si está dañado, falla aquí: mejor eso que empezar de cero encima
    }
    guardar() {
        fs.writeFileSync(this.archivo + '.tmp', JSON.stringify(this.d), { mode: 0o600 });
        fs.renameSync(this.archivo + '.tmp', this.archivo);
    }
    /** Añade algo a una lista. Si ya estaba (mismo texto o mismo nombre), lo pone al día en vez de repetirlo. */
    poner(lista, dato) {
        const [letra, tope] = LISTAS[lista], titulo = lista === 'proyectos' ? 'nombre' : 'texto', l = this.d[lista], a = new Date().toISOString();
        if (!dato[titulo]) return null;
        const ya = l.find(x => normal(x[titulo]) === normal(dato[titulo]));
        if (ya) { for (const [k, v] of Object.entries(dato)) if (v) ya[k] = v; ya.a = a; this.guardar(); return ya; }
        const nuevo = { id: letra + (++this.d.serie), a, ...dato };
        l.push(nuevo); if (l.length > tope) l.shift();
        this.guardar(); return nuevo;
    }
    quitar(id) {
        const l = this.d[DE_LETRA[String(id).trim()[0]]], i = l ? l.findIndex(x => x.id === String(id).trim()) : -1;
        if (i < 0) return false;
        l.splice(i, 1); this.guardar(); return true;
    }
    corregir(id, texto) {
        const l = this.d[DE_LETRA[String(id).trim()[0]]], x = l && l.find(y => y.id === String(id).trim());
        if (!x || !('texto' in x) || !texto) return false;
        x.texto = texto; x.a = new Date().toISOString(); this.guardar(); return true;
    }
    /** Un encargo a un piso solo existe si la Mesa de Partes ha dado su recibo. */
    encargado({ recibo, receptor, asunto, estado }) {
        const ya = this.d.encargos.find(x => x.recibo === recibo);
        if (ya) ya.estado = estado || ya.estado; else this.d.encargos.push({ recibo, receptor, asunto: limpio(asunto, 200), estado, a: new Date().toISOString() });
        this.d.encargos = this.d.encargos.slice(-40); this.guardar();
    }
    // Contesta a una herramienta con lo que ha pasado de verdad, para que ella no diga «apuntado» si no lo está
    usar(nombre, a = {}) {
        if (Object.values(a).some(v => SECRETO.test(String(v)))) return no('parece una clave o un número privado: eso no se guarda');
        if (nombre === 'recordar') { const r = this.poner('recuerdos', { texto: limpio(a.texto, 300) }); return r ? { ok: true, id: r.id } : no('vacío'); }
        if (nombre === 'seguir') { const h = this.poner('hilos', { texto: limpio(a.texto, 200) }); return h ? { ok: true, id: h.id } : no('vacío'); }
        if (nombre === 'proyecto') {
            const fecha = limpio(a.fecha, 10);
            if (fecha && !DIA.test(fecha)) return no('la fecha no se entiende; pregúntasela');
            const y = this.poner('proyectos', { nombre: limpio(a.nombre, 80), estado: limpio(a.estado, 300), siguiente: limpio(a.siguiente, 200), riesgo: limpio(a.riesgo, 200), fecha });
            return y ? { ok: true, id: y.id } : no('falta el nombre');
        }
        if (nombre === 'apuntar') {
            const fecha = limpio(a.fecha, 16);
            if (fecha && !FECHA.test(fecha)) return no('la fecha no se entiende; pregúntasela');
            const p = this.poner('pendientes', { texto: limpio(a.texto, 200), fecha });
            return p ? { ok: true, id: p.id } : no('vacío');
        }
        if (nombre === 'olvidar' || nombre === 'tachar') return this.quitar(a.id) ? { ok: true } : no('no existe ese código');
        return no('no existe esa herramienta');
    }
    diario(texto) { const t = limpio(texto, 500); if (!t || SECRETO.test(t)) return false; this.d.diario = [...this.d.diario, { a: new Date().toISOString(), texto: t }].slice(-60); this.guardar(); return true; }
    secreto(t) { return SECRETO.test(String(t)); }
    gastar(usd) {
        const dia = new Date().toISOString().slice(0, 10), g = this.d.gasto;
        this.d.gasto = { dia, usd: (g.dia === dia ? g.usd : 0) + usd };
        return this.d.gasto.usd;
    }
}

module.exports = { Memoria, SECRETO };
