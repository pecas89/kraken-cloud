#!/usr/bin/env python3
"""Lleva la cara de una mujer de Epic a los rasgos de Anastasia. Se ejecuta fuera de Unreal y no necesita tarjeta gráfica.

  python cara.py elige  CARPETA FRENTE.png TRESCUARTOS.png PUNTOS.task    ordena a las mujeres de Epic por parecido (<Nombre>.v y .i) y apunta la mejor en elegida.txt
  python cara.py moldea BASE FRENTE.png TRESCUARTOS.png PUNTOS.task SALIDA
     BASE     prefijo del .v y .i que saca ue_anastasia.py (X derecha, Y hacia la cámara, Z arriba, en cm)
     SALIDA   escribe SALIDA.v, SALIDA_piezas.json (dónde empieza cada una) y SALIDA.png (antes y después)
  python cara.py colores CARPETA FRENTE.png PELO.png PUNTOS.task        mide las fotos de prueba (piel_*, ojos_*, pelo_*) y apunta en colores.json los tonos que más se le acercan
  python cara.py parecido PUNTOS.task ARCFACE.onnx ELLA.jpg FOTO...       ¿es la misma cara? De 0 a 1. Sus propias fotos giradas dan de 0,70 a 0,89; otra persona, cerca de 0
     ARCFACE.onnx es w600k_r50.onnx de insightface (buffalo_l), solo para uso no comercial: no va en el repositorio. La idea y el modelo son del chat de Valentina (quien.py)

Tres diferencias con el primer intento de Valentina: la base ya es una mujer; las fotos son la suya girada (gira.py), no otra inventada;
y la cara solo sigue los rasgos (ojos, cejas, nariz, boca, mandíbula), sin pegarse a una cabeza 3D con bultos, que es de donde salían las arrugas.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import sparse
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

LADO = 720
OVALO = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
BARBILLA = [152, 148, 377, 176, 400, 149, 378, 150, 379, 136, 365, 172, 397]
LABIOS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 95, 88, 178, 87, 14, 317, 402, 318, 324]
JUNTOS = [(13, 14), (82, 87), (312, 317), (81, 178), (311, 402), (80, 88), (310, 318), (191, 95), (415, 324)]      # donde se tocan los labios
OJOS = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]
CENTRO = [168, 6, 197, 195, 5, 4, 1, 2, 164, 0, 17, 152]


def normales(v, f):
    n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def gira(lado, arriba=0):
    a, b = np.radians(lado), np.radians(arriba); return np.array([[1, 0, 0], [0, np.cos(b), -np.sin(b)], [0, np.sin(b), np.cos(b)]]) @ np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])


def dibuja(v, f, giro=0, marco=None, lado=LADO):
    """Imagen gris de la malla y, por píxel, el punto 3D que se ve. giro: grados hacia un lado, o (lado, arriba)."""
    R = gira(*(giro if isinstance(giro, tuple) else (giro, 0))); p = v @ R.T; c, r = marco if marco else ((p[:, :2].max(0) + p[:, :2].min(0)) / 2, np.ptp(p[:, :2], axis=0).max() * .55)
    n = normales(p, f); t = ((p[f][..., :2] - c) / r * .5 * [1, -1] + .5) * lado; area = -((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])) / 2
    ve = np.where((area > 0) & (t.max(1) >= 0).all(1) & (t.min(1) < lado).all(1))[0]; g = np.random.default_rng(0); k = np.repeat(ve, np.ceil(np.minimum(area[ve], lado * lado) * 7).astype(int) + 1)
    u, w = g.random((2, len(k))); m = u + w > 1; u[m], w[m] = 1 - u[m], 1 - w[m]; b = np.stack([1 - u - w, u, w], 1)[..., None]; q = (t[k] * b).sum(1); z = (p[f[k], 2] * b[..., 0]).sum(1)
    o = np.where((q >= 0).all(1) & (q < lado).all(1))[0]; o = o[np.argsort(z[o])]; x, y = q[o].astype(int).T; pos = np.full((lado, lado, 3), np.nan); pos[y, x] = (v[f[k[o]]] * b[o]).sum(1)
    nor = np.zeros((lado, lado, 3)); nor[y, x] = (n[f[k[o]]] * b[o]).sum(1); im = np.where(np.isfinite(pos[..., 0]), 45 + 195 * np.clip(nor @ np.array([.3, .4, .87]), 0, 1), 255.)
    return np.repeat(im.astype(np.uint8)[..., None], 3, 2), pos, (c, r)


def buscador(modelo):
    import mediapipe as mp
    from mediapipe.tasks import python as T
    from mediapipe.tasks.python import vision as V
    d = V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=T.BaseOptions(model_asset_path=modelo), num_faces=1, min_face_detection_confidence=.2))
    def f(im):
        r = d.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(im))).face_landmarks
        return np.array([[p.x * im.shape[1], p.y * im.shape[0], p.z * im.shape[1]] for p in r[0]]) if r else None
    return f


def abre(n): return np.asarray(Image.open(n).convert('RGB'))


def rasgos_malla(v, f, busca):
    """Los 478 puntos de la cara sobre la malla: mira de lejos, luego de cerca, y se queda con el punto 3D que hay debajo."""
    marco = None
    for vuelta in range(2):
        im, pos, (c, r) = dibuja(v, f, marco=marco); p = busca(im)
        if p is None: return None
        if vuelta == 0: p2 = p[:, :2]; m = (p2.max(0) + p2.min(0)) / 2; l = np.ptp(p2, axis=0).max() * 1.05; marco = (np.array([c[0] + (m[0] / LADO - .5) * 2 * r, c[1] - (m[1] / LADO - .5) * 2 * r]), l / LADO * 2 * r)
    q = np.full((len(p), 3), np.nan); yy, xx = np.mgrid[-7:8, -7:8]; r2 = np.hypot(xx, yy)
    for i, (x, y) in enumerate(p[:, :2]):      # la piel más cercana a la cámara alrededor del punto: si no, la comisura cae dentro de la boca y la barbilla, en el cuello
        X, Y = np.clip(np.round(x).astype(int) + xx, 0, LADO - 1), np.clip(np.round(y).astype(int) + yy, 0, LADO - 1); w = pos[Y, X]; ok = ~np.isnan(w[..., 0]) & (r2 <= 7)
        if ok.any(): ok &= w[..., 2] > np.nanmax(np.where(ok, w[..., 2], np.nan)) - .45; k = np.argmin(np.where(ok, r2, 1e9)); q[i] = w.reshape(-1, 3)[k]
    return q


def gemelos(q):
    """El punto del otro lado de la cara para cada uno."""
    x0 = q[CENTRO, 0].mean(); return cKDTree(q[:, :2]).query(q[:, :2] * [-1, 1] + [2 * x0, 0])[1], x0


def encaja(a, b, w):
    """Pone los puntos a encima de b (tamaño, giro y sitio, en el plano) sin hacer caso de los que se salen. Devuelve a ya puesto y lo que falta."""
    p = w.copy()
    for _ in range(6): ma, mb = (a * p[:, None]).sum(0) / p.sum(), (b * p[:, None]).sum(0) / p.sum(); x, y = a - ma, b - mb; z = ((p * (x[:, 0] * y[:, 0] + x[:, 1] * y[:, 1])).sum() + 1j * (p * (x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0])).sum()) / (p * (x ** 2).sum(1)).sum(); q = x @ np.array([[z.real, z.imag], [-z.imag, z.real]]) + mb; d = np.linalg.norm(q - b, axis=1); p = w / (1 + (d / (2.5 * np.median(d) + 1e-9)) ** 2)
    return q, float((p * d).sum() / p.sum())


def retrata(v, f, giro, busca, marco):
    """Le hace a la cabeza una «foto» con ese giro y mide sus rasgos, en cm."""
    p = busca(dibuja(v, f, giro, marco)[0]); return None if p is None else ((p[:, :2] / LADO - .5) * 2 * marco[1] * [1, -1] + marco[0])


def busca_giro(v, f, foto, busca, desde, w):
    """El giro con el que la cabeza se parece más a la foto."""
    m = v[v[:, 1] > v[:, 1].max() - 24]; mejor = (1e9, desde)
    for paso in (12, 6, 3):
        g0 = mejor[1]
        for g in {(g0[0] + a * paso, g0[1] + b * paso) for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))}:
            q = (m @ gira(*g).T)[:, :2]; p = retrata(v, f, g, busca, ((q.max(0) + q.min(0)) / 2, 13.5))
            if p is not None: mejor = min(mejor, (encaja(foto, p, w)[1], g))
    return mejor[1]


def diferencia(v, f, fotos, giros, busca, w):
    """Cuánto hay que mover cada rasgo (en 3D) para que la cabeza, con el mismo giro que cada foto, dé las mismas medidas. Medir igual las dos cosas anula los errores de medir."""
    m = v[v[:, 1] > v[:, 1].max() - 24]; A = np.zeros((478, 3, 3)); b = np.zeros((478, 3)); err = []; X = rasgos_malla(v, f, busca); ok = ~np.isnan(X[:, 0]); X[~ok] = np.nanmean(X, 0); nor = X - (X[OVALO].mean(0) - [0, 0, 6]); nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    for foto, g in zip(fotos, giros):
        R = gira(*g); q = (m @ R.T)[:, :2]; p = retrata(v, f, g, busca, ((q.max(0) + q.min(0)) / 2, 13.5)); d, e = encaja(foto, p, w); d = d - p; err.append(e); ve = np.clip((nor @ R[2] - .1) / .35, 0, 1) * w; A += ve[:, None, None] * (R[:2].T @ R[:2]); b += ve[:, None] * (d @ R[:2])
    D = np.linalg.solve(A + np.diag([.05, .05, 2.]), b[..., None])[..., 0];      # el fondo lo manda la base, que ya es una cara de verdad: en el examen, sacarlo de la foto de tres cuartos lo empeoraba
    par, _ = gemelos(X); D = .5 * D + .5 * D[par] * [-1, 1, 1]
    for a, z in JUNTOS: D[a] = D[z] = (D[a] + D[z]) / 2      # la boca se queda cerrada
    t = np.linalg.norm(D, axis=1); return X, ok, D * np.minimum(1, .8 / np.maximum(t, 1e-6))[:, None], err


def piezas(f, n):
    """Unreal junta cabeza, dientes, ojos y pestañas en una malla, una detrás de otra. Dónde empieza cada una."""
    alto = np.zeros(n, int); np.maximum.at(alto, f.min(1), f.max(1)); alto = np.maximum.accumulate(alto); return [0] + [i + 1 for i in range(n - 1) if alto[i] <= i] + [n]


def semejanza(a, b):
    ma, mb = a.mean(0), b.mean(0); x, y = a - ma, b - mb; U, S, Vt = np.linalg.svd(y.T @ x); D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))]); R = U @ D @ Vt; e = (S * np.diag(D)).sum() / (x ** 2).sum(); return e, R, mb - e * R @ ma


def arrugas(v0, v1, f, ar, piel=None):
    ar = ar if piel is None else ar[piel[ar].all(1)]; q = [np.degrees(np.arccos(np.clip((n[ar[:, 0]] * n[ar[:, 1]]).sum(1), -1, 1))) for n in (normales(v0, f), normales(v1, f))]; x = q[1] - q[0]; return float((x > 12).mean()), float(np.percentile(x, 99.8))


def moldea(todo, f0, frente, lado, busca, dice=print):
    cortes = piezas(f0, len(todo)); nc = cortes[1]; v0 = todo[:nc]; fc = f0[(f0 < nc).all(1)]; w = np.ones(478); w[OVALO] = .2; w[BARBILLA] = .7; fotos = [q[:, :2] * [1, -1] for q in (frente, lado)]; nb = normales(v0, fc)
    if rasgos_malla(todo, f0, busca) is None: sys.exit('No encuentro la cara en la base')
    ar = np.unique(np.sort(np.vstack([fc[:, [0, 1]], fc[:, [1, 2]], fc[:, [2, 0]]]), 1), axis=0); m = len(ar); g = np.bincount(ar.ravel(), minlength=nc); L = sparse.csr_matrix((np.r_[np.ones(m), -np.ones(m)], (np.r_[np.arange(m), np.arange(m)], np.r_[ar[:, 0], ar[:, 1]])), (m, nc)); LtL = (L.T @ L).tocsc(); K = sparse.diags(1 / np.maximum(g, 1)) @ LtL; KtK = (K.T @ K).tocsc()
    boca = rasgos_malla(todo, f0, busca)[LABIOS]; cerca = np.where(cKDTree(boca[~np.isnan(boca[:, 0])]).query(v0)[0] < .6)[0]; pares = cKDTree(v0[cerca]).query_pairs(.16, output_type='ndarray'); pares = cerca[pares] if len(pares) else np.zeros((0, 2), int); nt = normales(v0, fc); pares = pares[(nt[pares[:, 0]] * nt[pares[:, 1]]).sum(1) < -.1]      # labio de arriba y labio de abajo, donde se tocan
    k = len(pares); Lb = sparse.csr_matrix((np.r_[np.ones(k), -np.ones(k)], (np.r_[np.arange(k), np.arange(k)], np.r_[pares[:, 0], pares[:, 1]])), (k, nc)); cose = (Lb.T @ Lb).tocsc() * 6; dice(f'labios cosidos en {k} sitios')
    signo = 1 if (lambda p: p[4, 0] - p[[234, 454], 0].mean())(lado) > 0 else -1; giros = [busca_giro(todo, f0, fotos[0], busca, (0, 0), w), busca_giro(todo, f0, fotos[1], busca, (36 * signo, 0), w)]; dice(f'giros de las fotos: {giros}'); total = np.zeros_like(v0); act = todo.copy(); ac = cKDTree(v0)
    for vuelta in range(3):
        X, ok, D3, err = diferencia(act, f0, fotos, giros, busca, w); usa = np.where(ok)[0]; v = act[:nc]; dp, ip = cKDTree(v).query(X[usa], k=3); q = dp[:, 0] < .5; usa, dp, ip = usa[q], dp[q], ip[q]; wp = 1 / (dp + .05); wp /= wp.sum(1, keepdims=True); peso = w[usa]
        P = sparse.csr_matrix(((wp * peso[:, None]).ravel(), (np.repeat(np.arange(len(usa)), 3), ip.ravel())), (len(usa), nc)); lejos = cKDTree(X[ok]).query(v)[0]; ancla = np.clip((lejos - 3.5) / 3, 0, 1) ** 2      # nuca, orejas y cuello se quedan donde estaban
        rigidez = (90, 60, 40)[vuelta]; D = splu((.4 * LtL + rigidez * KtK + 8 * (P.T @ P) + cose + sparse.diags(ancla * .6 + 1e-4)).tocsc()).solve(np.asarray(8 * (P.T @ (D3[usa] * peso[:, None])) - .4 * (LtL @ total) * .3 - rigidez * .15 * (KtK @ total) - cose @ total))
        nuevo = total + .85 * D; piel = (lejos < 3) & (nb[:, 2] > .2) & (cKDTree(X[LABIOS + OJOS]).query(v)[0] > .45); a, peor = arrugas(v0, v0 + nuevo, fc, ar, piel); dice(f'vuelta {vuelta + 1}: se diferencia de las fotos en {err[0]:.3f} y {err[1]:.3f} cm; arrugas nuevas {a:.2%} (la peor, {peor:.0f} grados)')      # dentro de la boca y en el borde de los párpados siempre hay pliegues: no son arrugas
        if a > .012 or peor > 30: dice('me paro aquí: con otra vuelta saldrían arrugas'); break
        total = nuevo; act = todo.copy(); act[:nc] = v0 + total
        for x0, x1 in zip(cortes[1:], cortes[2:]):
            x = todo[x0:x1]
            if len(x) in (770, 4246): u = np.unique(ac.query(x, k=3)[1]); e, R, t = semejanza(v0[u], (v0 + total)[u]); act[x0:x1] = e * x @ R.T + t      # ojos y dientes son duros: se mueven, pero no se deforman
            else: d, k = ac.query(x, k=8); z = 1 / (d + .02) ** 2; z /= z.sum(1, keepdims=True); act[x0:x1] = x + (total[k] * z[..., None]).sum(1)
    fin = diferencia(act, f0, fotos, giros, busca, w)[3]; a, peor = arrugas(v0, v0 + total, fc, ar, (nb[:, 2] > .2)); return act, {'diferencia con las fotos (cm)': [round(x, 3) for x in fin], 'movimiento mayor (cm)': round(float(np.linalg.norm(total, axis=1).max()), 2)}


def carga(base, busca):
    """Lee una cabeza sacada de Unreal y la pone derecha, arriba y mirando a la cámara. Si está de espaldas, media vuelta."""
    ue = np.fromfile(base + '.v', np.float32).reshape(-1, 3).astype(float); f0 = np.fromfile(base + '.i', np.int32).reshape(-1, 3)
    for signo in ([1, 1, 1], [-1, 1, -1]):
        v0 = ue[:, [0, 2, 1]] * signo; f = f0 if (normales(v0, f0) * (v0 - v0.mean(0))).sum() > 0 else f0[:, ::-1]
        if busca(dibuja(v0, f)[0]) is not None: return v0, f, (signo, f0)
    raise ValueError('No encuentro la cara en ' + base)


def compara(v0, v1, f, salida, foto=None):
    alto = v0[:, 1].max(); c = np.array([0., alto - 13]); fs = []
    for g in (0, 40, 90):
        a = np.radians(g); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); m = v0[v0[:, 1] > alto - 26] @ R.T; c[0] = (m[:, 0].max() + m[:, 0].min()) / 2; fs.append(np.vstack([dibuja(v, f, g, (c.copy(), 14), 480)[0] for v in (v0, v1)]))
    im = np.hstack(fs)
    if foto is not None: h = im.shape[0]; q = Image.fromarray(foto); im = np.hstack([np.asarray(q.resize((round(q.width * h / q.height), h))), im])
    Image.fromarray(im).save(salida)


def forma(p):
    """Rasgos sin tamaño, sitio ni inclinación, para comparar caras entre sí."""
    q = p[:, :2] * [1, -1]; q = q - q.mean(0); a, b = q[[33, 133, 159, 145]].mean(0), q[[263, 362, 386, 374]].mean(0); g = np.arctan2(b[1] - a[1], b[0] - a[0]); R = np.array([[np.cos(g), np.sin(g)], [-np.sin(g), np.cos(g)]]); q = q @ R.T; return q / np.sqrt((q ** 2).sum(1).mean())


IRIS = ([469, 470, 471, 472], [474, 475, 476, 477]); PIEL = [50, 280, 101, 330, 118, 347, 205, 425, 151, 9, 108, 337]


def lab(c):
    c = np.asarray(c, float) / 255; c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); x = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / np.array([.9505, 1, 1.089]); f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def tonos(im, p):
    """Color (Lab) de su piel, su iris y su pelo en una foto."""
    p = p[:, :2]; an = np.ptp(p[:, 0]); L = lab(im); h, w = im.shape[:2]; r = {}; g = max(2, int(an * .022)); caja = lambda x, y, g: L[max(0, int(y) - g):int(y) + g + 1, max(0, int(x) - g):int(x) + g + 1].reshape(-1, 3)
    r['piel'] = np.median(np.vstack([np.median(caja(*p[i], g), 0) for i in PIEL]), 0); q = []
    for k in IRIS:
        c = p[k].mean(0); ra = np.linalg.norm(p[k] - c, axis=1).mean(); yy, xx = np.mgrid[0:h, 0:w]; d = np.hypot(xx - c[0], yy - c[1]); m = (d > ra * .45) & (d < ra * .85) & (np.abs(yy - c[1]) < ra * .45); q.append(L[m])      # el anillo de color, sin pupila, sin brillo y sin párpado
    q = np.vstack(q); r['ojos'] = np.median(q[(q[:, 0] > np.percentile(q[:, 0], 15)) & (q[:, 0] < np.percentile(q[:, 0], 85))], 0)
    y = p[[58, 288], 1].mean(); r['pelo'] = np.median(np.vstack([caja(x, y + dy * an, int(an * .06)) for x in (p[:, 0].min() - an * .10, p[:, 0].max() + an * .10) for dy in (0, .15, .3)]), 0); return r


def colores(carpeta, frente, melena, busca, dice=print):
    ella = tonos(abre(frente), busca(abre(frente))); m = tonos(abre(melena), busca(abre(melena))); ella['pelo'] = m['pelo'] + [ella['piel'][0] - m['piel'][0], 0, 0]; r = {}      # su foto con melena tiene otra luz: se corrige el brillo con el de la piel
    for que, pesos in (('piel', [.8, 1, 1]), ('ojos', [.4, 1.3, 1.3]), ('pelo', [.8, 1, 1])):
        t = []
        for n in glob.glob(f'{carpeta}/{que}_*.png'):
            im = abre(n); p = busca(im)
            if p is not None: t.append((float(np.linalg.norm((tonos(im, p)[que] - ella[que]) * pesos)), [float(x) for x in os.path.basename(n)[:-4].split('_')[1:]]))
        t.sort(); dice(f'{que}: ella {np.round(ella[que]).tolist()}; los mejores {t[:3]}')
        if t: r[que] = t[0][1]
    return r


def huella(red, busca, im):
    """Una cara en 512 números, después de ponerla derecha por ojos, nariz y boca."""
    im = im.convert('RGB'); k = max(1, 700 / max(im.size)); im = im.resize((round(im.width * k), round(im.height * k)), Image.BICUBIC); p = busca(np.asarray(im))
    if p is None: return None
    p = p[:, :2]; a = np.array([p[[33, 133, 159, 145]].mean(0), p[[362, 263, 386, 374]].mean(0), p[1], p[61], p[291]]); b = np.array([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]])
    M = np.zeros((10, 4)); M[::2] = np.c_[a[:, 0], -a[:, 1], np.ones(5), np.zeros(5)]; M[1::2] = np.c_[a[:, 1], a[:, 0], np.zeros(5), np.ones(5)]; c, s, x, y = np.linalg.lstsq(M, b.ravel(), rcond=None)[0]; T = np.linalg.inv(np.array([[c, -s, x], [s, c, y], [0, 0, 1]]))
    q = np.asarray(im.transform((448, 448), Image.AFFINE, tuple((T @ np.diag([.25, .25, 1]))[:2].ravel()), Image.BICUBIC).resize((112, 112), Image.BOX), np.float32); e = red.run(None, {red.get_inputs()[0].name: ((q - 127.5) / 127.5).transpose(2, 0, 1)[None]})[0][0]; return e / np.linalg.norm(e)


if __name__ == '__main__':
    if len(sys.argv) < 5: sys.exit(__doc__)
    if sys.argv[1] == 'elige':
        carpeta, frente, lado, modelo = sys.argv[2:6]; busca = buscador(modelo); a, b = (forma(busca(abre(n))) for n in (frente, lado)); r = []; w = np.ones(478); w[OVALO] = .5
        for n in sorted(glob.glob(carpeta + '/*.v')):
            try: v0, f, _ = carga(n[:-2], busca)
            except ValueError: print('sin cara a la vista:', os.path.basename(n)); continue
            m = v0[v0[:, 1] > v0[:, 1].max() - 24]; d = []
            for foto, giros in ((a, [(0, 0), (0, 8), (0, -8)]), (b, [(s_ * g, 0) for g in (32, 42) for s_ in (1, -1)])):      # se queda con el giro que mejor encaja en cada foto
                e = []
                for g in giros: q = (m @ gira(*g).T)[:, :2]; p = busca(dibuja(v0, f, g, ((q.max(0) + q.min(0)) / 2, 13.5))[0]); e.append(1e9 if p is None else float((np.linalg.norm(forma(p) - foto, axis=1) * w).mean()))
                d.append(min(e))
            r.append((d[0] + .5 * d[1], os.path.basename(n)[:-2], d))
        if not r: sys.exit('No hay ninguna cara que mirar en ' + carpeta)
        for t, n, d in sorted(r): print(f'{t:.4f}  {n}   (de frente {d[0]:.4f}, de lado {d[1]:.4f})')
        open(os.path.join(os.path.dirname(os.path.abspath(carpeta.rstrip('/'))), 'elegida.txt'), 'w').write(min(r)[1])
    elif sys.argv[1] == 'moldea':
        base, frente, lado, modelo, salida = sys.argv[2:7]; busca = buscador(modelo)
        try: v0, f, (signo, f0) = carga(base, busca)
        except ValueError as e: sys.exit(str(e))
        F = abre(frente); v1, info = moldea(v0, f, busca(F), busca(abre(lado)), busca); (v1 * signo)[:, [0, 2, 1]].astype(np.float32).tofile(salida + '.v'); json.dump(piezas(f0, len(v0)), open(salida + '_piezas.json', 'w')); compara(v0, v1, f, salida + '.png', F); print(json.dumps(info, ensure_ascii=False)); print('escrito', salida)
    elif sys.argv[1] == 'parecido':
        import onnxruntime
        red = onnxruntime.InferenceSession(sys.argv[3], providers=['CPUExecutionProvider']); busca = buscador(sys.argv[2]); ella = huella(red, busca, Image.open(sys.argv[4]))
        for n in sys.argv[5:]: e = huella(red, busca, Image.open(n)); print(f'{n}  ' + ('sin cara a la vista' if e is None else f'{float(e @ ella):.2f}'))
    elif sys.argv[1] == 'colores':
        carpeta, frente, melena, modelo = sys.argv[2:6]; r = colores(carpeta, frente, melena, buscador(modelo)); f = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ficha.json')))['colores']; f.update(r); json.dump(f, open(os.path.join(os.path.dirname(os.path.abspath(carpeta.rstrip('/'))), 'colores.json'), 'w')); print(f)
    else: sys.exit(__doc__)
    sys.stdout.flush(); os._exit(0)      # MediaPipe se queja al cerrarse, sin que importe
