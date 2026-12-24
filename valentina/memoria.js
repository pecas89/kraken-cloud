/** Memoria privada de Valentina: un archivo en la máquina, fuera del repositorio. No guarda conversaciones, solo lo que ella anota. */
'use strict';

const fs = require('fs');
const path = require('path');

const ARCHIVO = process.env.VALENTINA_ARCHIVO || path.join(__dirname, '..', 'functions', 'valentina_memoria.json');
const vacia = () => ({ version: 1, serie: 0, ficha: '', recuerdos: [], pendientes: [], diario: [], ultima: null, gasto: { dia: '', usd: 0 } });
const normal = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9ñ ]/g, '').trim();
const limpio = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

class Memoria {
    constructor(archivo = ARCHIVO) {
        this.archivo = archivo;
        this.d = vacia();
        let crudo = null;
        try { crudo = fs.readFileSync(archivo, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        if (crudo !== null) this.d = { ...vacia(), ...JSON.parse(crudo) };   // si está dañado, falla aquí: mejor eso que empezar de cero encima
    }
    guardar() {
        fs.writeFileSync(this.archivo + '.tmp', JSON.stringify(this.d), { mode: 0o600 });
        fs.renameSync(this.archivo + '.tmp', this.archivo);
    }
    poner(lista, letra, dato, tope) {
        const l = this.d[lista], ya = l.find(x => normal(x.texto) === normal(dato.texto));
        if (!dato.texto) return null;
        if (ya) { Object.assign(ya, dato); this.guardar(); return ya; }
        const nuevo = { id: letra + (++this.d.serie), a: new Date().toISOString(), ...dato };
        l.push(nuevo); if (l.length > tope) l.shift();
        this.guardar(); return nuevo;
    }
    quitar(lista, id) {
        const l = this.d[lista], i = l.findIndex(x => x.id === String(id).trim());
        if (i < 0) return false;
        l.splice(i, 1); this.guardar(); return true;
    }
    // Contesta a una herramienta con lo que ha pasado de verdad, para que ella no diga «apuntado» si no lo está
    usar(nombre, a = {}) {
        const no = motivo => ({ ok: false, motivo });
        if (nombre === 'recordar') { const r = this.poner('recuerdos', 'r', { texto: limpio(a.texto, 300) }, 150); return r ? { ok: true, id: r.id } : no('vacío'); }
        if (nombre === 'apuntar') {
            const fecha = limpio(a.fecha, 16);
            if (fecha && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(fecha)) return no('la fecha no se entiende; pregúntasela');
            const p = this.poner('pendientes', 'p', { texto: limpio(a.texto, 200), fecha }, 100);
            return p ? { ok: true, id: p.id } : no('vacío');
        }
        if (nombre === 'olvidar' || nombre === 'tachar') return this.quitar(nombre === 'olvidar' ? 'recuerdos' : 'pendientes', a.id) ? { ok: true } : no('no existe ese código');
        if (nombre === 'resumir') { const t = limpio(a.texto, 500); if (!t) return no('vacío'); this.d.diario = [...this.d.diario, { a: new Date().toISOString(), texto: t }].slice(-40); this.guardar(); return { ok: true }; }
        return no('no existe esa herramienta');
    }
    gastar(usd) {
        const dia = new Date().toISOString().slice(0, 10), g = this.d.gasto;
        this.d.gasto = { dia, usd: (g.dia === dia ? g.usd : 0) + usd };
        return this.d.gasto.usd;
    }
}

module.exports = { Memoria };
