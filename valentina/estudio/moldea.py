"""Moldea la cara base de MetaHuman sobre la cabeza 3D de Valentina y conserva el orden de sus puntos, que es lo que pide Unreal.

  python moldea.py BASE CABEZA.npz PUNTOS.task SALIDA
    BASE     prefijo de los .v y .i que saca ue_base.py (coordenadas de Unreal: X derecha, Y hacia la cámara, Z arriba, en cm)
    CABEZA   v (n×3: x derecha, y arriba, z hacia la cámara) y f (caras)
    SALIDA   escribe SALIDA.v y SALIDA.png (antes, objetivo y después, de frente y de lado)
"""
import json
import sys
import numpy as np
from PIL import Image
from scipy import sparse
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

LADO = 720
# Puntos de MediaPipe que caen en rasgos claros: ojos, cejas, nariz, labios. El contorno depende del punto de vista y pesa menos
OVALO = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
OJOS = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]


def normales(v, f):
    n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def dibuja(v, f, giro=0, marco=None, lado=LADO, semilla=0):
    """Imagen gris y, por píxel, el punto 3D que se ve. Reparte puntos por la superficie y se queda con el más cercano a la cámara."""
    a = np.radians(giro); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    p = v @ R.T; c, r = marco if marco else ((p[:, :2].max(0) + p[:, :2].min(0)) / 2, np.ptp(p[:, :2], axis=0).max() * .55)
    n = normales(p, f); t = (p[f][..., :2] - c) / r * .5 * [1, -1] + .5; t *= lado
    area = -((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])) / 2   # en píxeles; positiva si mira a la cámara
    ve = np.where((area > 0) & (t.max(1) >= 0).all(1) & (t.min(1) < lado).all(1))[0]
    g = np.random.default_rng(semilla); k = np.repeat(ve, np.ceil(np.minimum(area[ve], lado * lado) * 7).astype(int) + 1)
    u, w = g.random((2, len(k))); m = u + w > 1; u[m], w[m] = 1 - u[m], 1 - w[m]; b = np.stack([1 - u - w, u, w], 1)[..., None]
    q = (t[k] * b).sum(1); z = (p[f[k], 2] * b[..., 0]).sum(1); o = np.where((q >= 0).all(1) & (q < lado).all(1))[0]; o = o[np.argsort(z[o])]; x, y = q[o].astype(int).T
    pos = np.full((lado, lado, 3), np.nan); pos[y, x] = (v[f[k[o]]] * b[o]).sum(1); nor = np.zeros((lado, lado, 3)); nor[y, x] = (n[f[k[o]]] * b[o]).sum(1)
    prof = np.full((lado, lado), -np.inf); prof[y, x] = z[o]      # tapa agujeros: el que está muy por detrás de sus vecinos copia al de delante
    for _ in range(2):
        vec = np.stack([np.roll(prof, d, (0, 1)) for d in ((0, 1), (0, -1), (1, 0), (-1, 0))]); j = np.argsort(vec, 0)[1]; med = np.take_along_axis(vec, j[None], 0)[0]
        yy, xx = np.where(med > prof + r * .03)
        for q0, d in enumerate(((0, 1), (0, -1), (1, 0), (-1, 0))):
            s = j[yy, xx] == q0; y1, x1 = yy[s], xx[s]; y2, x2 = (y1 - d[0]) % lado, (x1 - d[1]) % lado; pos[y1, x1], nor[y1, x1], prof[y1, x1] = pos[y2, x2], nor[y2, x2], prof[y2, x2]
    im = np.where(np.isfinite(prof), 45 + 195 * np.clip(nor @ np.array([.3, .4, .87]), 0, 1), 255.)
    return im.astype(np.uint8), pos, (c, r)


def busca_puntos(modelo):
    import mediapipe as mp
    from mediapipe.tasks import python as T
    from mediapipe.tasks.python import vision as V
    d = V.FaceLandmarker.create_from_options(V.FaceLandmarkerOptions(base_options=T.BaseOptions(model_asset_path=modelo), num_faces=1, min_face_detection_confidence=.2))
    def f(gris):
        r = d.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.repeat(gris[..., None], 3, 2).copy())).face_landmarks
        return np.array([[p.x, p.y] for p in r[0]]) * gris.shape[0] if r else None
    return f


def puntos3d(v, f, busca, nombre):
    """Los 478 puntos de la cara sobre la malla. Mira dos veces: la segunda, de cerca."""
    marco = None
    for vuelta in range(2):
        im, pos, (c, r) = dibuja(v, f, marco=marco); p = busca(im)
        if p is None: sys.exit(f'No encuentro la cara en {nombre}')
        if vuelta == 0:
            m = (p.max(0) + p.min(0)) / 2; l = np.ptp(p, axis=0).max() * 1.05
            marco = (np.array([c[0] + (m[0] / LADO - .5) * 2 * r, c[1] - (m[1] / LADO - .5) * 2 * r]), l / LADO * 2 * r)
    ok = ~np.isnan(pos[..., 0]); yy, xx = np.where(ok); d, i = cKDTree(np.stack([xx, yy], 1)).query(p)
    q = pos[yy[i], xx[i]]; q[d > 6] = np.nan
    return q


def dentro_de(pol, p):
    r = np.zeros(len(p), bool)
    for (x1, y1), (x2, y2) in zip(pol, np.roll(pol, -1, 0)):
        if y1 != y2: r ^= ((y1 > p[:, 1]) != (y2 > p[:, 1])) & (p[:, 0] < (x2 - x1) * (p[:, 1] - y1) / (y2 - y1) + x1)
    return r


def piezas(f, n):
    """Unreal junta cabeza, dientes, ojos y pestañas en una sola malla, una detrás de otra. Dónde empieza cada una."""
    alto = np.zeros(n, int); np.maximum.at(alto, f.min(1), f.max(1)); alto = np.maximum.accumulate(alto)
    return [0] + [i + 1 for i in range(n - 1) if alto[i] <= i] + [n]


def semejanza(a, b):
    ma, mb = a.mean(0), b.mean(0); x, y = a - ma, b - mb; U, S, Vt = np.linalg.svd(y.T @ x); D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
    R = U @ D @ Vt; e = (S * np.diag(D)).sum() / (x ** 2).sum(); return e, R, mb - e * R @ ma


def moldea(v0, f0, vt, ft, busca, dice=print):
    pb, pt = puntos3d(v0, f0, busca, 'la base'), puntos3d(vt, ft, busca, 'la cabeza')
    vale = ~(np.isnan(pb[:, 0]) | np.isnan(pt[:, 0])); dentro = vale.copy(); dentro[OVALO] = False
    e, R, t = semejanza(pt[dentro], pb[dentro]); vt, pt = e * vt @ R.T + t, e * pt @ R.T + t
    dice(f'escala {e:.3f}, distancia entre rasgos al empezar {np.linalg.norm(pt - pb, axis=1)[dentro].mean():.3f} cm')
    nt = normales(vt, ft); arbol = cKDTree(vt)
    n = len(v0); ar = np.unique(np.sort(np.vstack([f0[:, [0, 1]], f0[:, [1, 2]], f0[:, [2, 0]]]), 1), axis=0)
    # Las piezas sueltas (ojos, dientes, pestañas) siguen a la piel que tienen al lado
    d, k = cKDTree(v0).query(v0, k=7); cerca = np.stack([np.repeat(np.arange(n), 6), k[:, 1:].ravel()], 1)[d[:, 1:].ravel() < 1.5]
    def lap(a, w): return sparse.csr_matrix((np.r_[np.ones(len(a)), -np.ones(len(a))] * w, (np.r_[np.arange(len(a)), np.arange(len(a))], np.r_[a[:, 0], a[:, 1]])), (len(a), n))
    L = sparse.vstack([lap(ar, 1.), lap(cerca, .3)]); LtL = (L.T @ L).tocsc()
    # Cada rasgo se ata a los tres puntos de la base que tiene más cerca
    dp, ip = cKDTree(v0).query(np.where(vale[:, None], pb, 1e6), k=3); wp = 1 / (dp + .05); wp /= wp.sum(1, keepdims=True); jj = np.where(vale & (dp[:, 0] < .8))[0]
    peso = np.ones(478); peso[OVALO] = .15
    P = sparse.csr_matrix(((wp[jj] * peso[jj, None]).ravel(), (np.repeat(np.arange(len(jj)), 3), ip[jj].ravel())), (len(jj), n)); dP = (pt - pb)[jj] * peso[jj, None]
    # Zona de la cara: dentro del óvalo, mirando al frente y sin contar los ojos, que en la cabeza 3D salen peor
    ov = pb[OVALO][~np.isnan(pb[OVALO][:, 0])][:, :2]; ov = ov.mean(0) + (ov - ov.mean(0)) * .97; nb = normales(v0, f0)
    zona = dentro_de(ov, v0[:, :2]) & (nb[:, 2] > .15); do = cKDTree(pb[OJOS][~np.isnan(pb[OJOS][:, 0])]).query(v0)[0]; fuerza = np.clip((do - .5) / .8, .03, 1)
    # Donde la base queda tapada (dentro de la boca, detrás de los párpados) no se toca
    im, pos, _ = dibuja(v0, f0); vis = pos[~np.isnan(pos[..., 0])]; zona &= cKDTree(vis).query(v0)[0] < .25
    dice(f'{len(jj)} rasgos, {zona.sum()} puntos de la cara de {n}')
    D = np.zeros_like(v0); quieto = sparse.identity(n, format='csc') * 1e-4
    for paso, (rig, wc, wl) in enumerate([(60, 0, 1), (20, .02, 1), (8, .06, 1), (4, .12, .7), (2, .2, .5), (1.2, .3, .4), (1.2, .3, .4)]):
        A = rig * LtL + wl * 20 * (P.T @ P) + quieto; b = wl * 20 * (P.T @ dP)
        if wc:
            v = v0 + D; i = np.where(zona)[0]; dc, ic = arbol.query(v[i]); nv = normales(v, f0)[i]
            ok = (dc < 1.2) & ((nv * nt[ic]).sum(1) > .5); i, ic, dc = i[ok], ic[ok], dc[ok]
            w = wc * fuerza[i] * 1 / (1 + (dc / .4) ** 2); h = ((vt[ic] - v[i]) * nt[ic]).sum(1, keepdims=True) * nt[ic]    # solo a lo largo de la normal: que resbale
            C = sparse.csc_matrix((w, (i, i)), (n, n)); obj = np.zeros_like(v0); obj[i] = (D[i] + h) * w[:, None]; A = A + C; b = b + obj
        D = splu(A.tocsc()).solve(np.asarray(b)); v = v0 + D; dc = arbol.query(v[zona])[0]
        dice(f'  paso {paso}: rasgos a {np.linalg.norm((P @ D - dP) / peso[jj, None], axis=1)[peso[jj] == 1].mean():.3f} cm, piel a {np.median(dc):.3f} cm')
    return v0 + D, vt


def compara(v0, v1, f0, vt, ft, salida):
    c = v0.mean(0)[:2]; r = np.ptp(v0[:, :2], axis=0).max() * .55; fs = []
    for g in (0, 35, 90):
        a = np.radians(g)
        R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); cc = (v0 @ R.T)[:, :2].mean(0); fs.append(np.hstack([dibuja(v, f, g, (cc, r), 480)[0] for v, f in ((v0, f0), (vt, ft), (v1, f0))]))
    Image.fromarray(np.vstack(fs)).save(salida)


if __name__ == '__main__':
    base, cabeza, modelo, salida = sys.argv[1:5]
    ue = np.fromfile(base + '.v', np.float32).reshape(-1, 3).astype(float); f0 = np.fromfile(base + '.i', np.int32).reshape(-1, 3)
    busca = busca_puntos(modelo); z = np.load(cabeza); vt, ft = z['v'].astype(float), z['f']
    for signo in ([1, 1, 1], [-1, 1, -1]):             # de Unreal a derecha-arriba-cámara; si está de espaldas, media vuelta
        v0 = ue[:, [0, 2, 1]] * signo; f = f0 if (normales(v0, f0) * (v0 - v0.mean(0))).sum() > 0 else f0[:, ::-1]
        if busca(dibuja(v0, f)[0]) is not None: break
    else:
        Image.fromarray(np.hstack([dibuja(v0, f)[0], dibuja(v0, f, 90)[0]])).save(salida + '.png'); sys.exit('No encuentro la cara en la base; mira ' + salida + '.png')
    v1, vt = moldea(v0, f, vt, ft, busca)
    (v1 * signo)[:, [0, 2, 1]].astype(np.float32).tofile(salida + '.v'); json.dump(piezas(f0, len(ue)), open(salida + '.json', 'w'))
    compara(v0, v1, f, vt, ft, salida + '.png'); print('piezas', np.diff(piezas(f0, len(ue))).tolist()); print('escrito', salida)
