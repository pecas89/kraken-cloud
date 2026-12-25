"""Moldea la cara base de MetaHuman sobre la cabeza 3D de Valentina y conserva el orden de sus puntos, que es lo que pide Unreal.

  python moldea.py BASE CABEZA.npz PUNTOS.task SALIDA [PESO]
    BASE     prefijo de los .v y .i que saca ue_base.py (coordenadas de Unreal: X derecha, Y hacia la cámara, Z arriba, en cm)
    CABEZA   v (n×3: x derecha, y arriba, z hacia la cámara) y f (caras); si trae «foto» (478×3, los puntos de su foto), los rasgos salen de ahí
    PESO     cuánto manda el volumen de la cabeza 3D: 1 es todo; con una base de mujer, 0.3 conserva su piel lisa y sus formas
    SALIDA   escribe SALIDA.v y SALIDA.png (antes, objetivo y después, de frente y de lado)
"""
import json
import sys
import numpy as np
from PIL import Image
from scipy import ndimage, sparse
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

LADO = 720
# Puntos de MediaPipe que caen en rasgos claros: ojos, cejas, nariz, labios. El contorno depende del punto de vista y pesa menos
OVALO = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
LABIOS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 146, 91, 181, 84, 17, 314, 405, 321, 375, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 95, 88, 178, 87, 14, 317, 402, 318, 324]
MEJILLAS = [50, 280, 117, 346, 205, 425, 187, 411]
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
        r = d.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=(gris if gris.ndim == 3 else np.repeat(gris[..., None], 3, 2)).copy())).face_landmarks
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


def piel_visible(vt, ft, pt, salto=.10, giro=.80):
    """Qué puntos de la cabeza 3D son piel. Crece desde los rasgos y se para donde hay un escalón: ahí empieza el pelo."""
    q = pt[~np.isnan(pt[:, 0])]; c = (q.max(0) + q.min(0))[:2] / 2; r = np.ptp(q[:, :2], axis=0).max() * .62
    im, pos, _ = dibuja(vt, ft, marco=(c, r)); z = pos[..., 2]; g = 2 * r / LADO; nv = normales(vt, ft); ar = cKDTree(vt)
    ok = ~np.isnan(z); nor = np.zeros(pos.shape); nor[ok] = nv[ar.query(pos[ok])[1]]; borde = ~ok
    for d in ((0, 1), (1, 0), (0, 3), (3, 0)):
        z2 = np.roll(z, d, (0, 1)); n2 = np.roll(nor, d, (0, 1)); m = ~(np.abs(z - z2) < salto + 2.5 * g * max(d)) | ((nor * n2).sum(-1) < giro); borde |= m | np.roll(m, (-d[0], -d[1]), (0, 1))
    et, _ = ndimage.label(ndimage.binary_erosion(~borde, iterations=2)); px = lambda k: ((pt[k, 0] - c[0]) / r * .5 + .5, .5 - (pt[k, 1] - c[1]) / r * .5)
    votos = [et[int(y * LADO), int(x * LADO)] for x, y in (px(k) for k in MEJILLAS + [151, 9, 199, 175] if not np.isnan(pt[k, 0])) if 0 <= x < 1 and 0 <= y < 1]
    buenas = set(votos) - {0}; piel = np.isin(et, list(buenas)); piel = ndimage.binary_erosion(ndimage.binary_closing(piel, iterations=6), iterations=9)
    vis = pos[piel & ok]; d, _ = cKDTree(vis).query(vt); return (d < .12) & (nv[:, 2] > .1), piel, im


def rasgos_foto(foto, pb, pt, dentro, visible):
    """Pone los puntos de la foto a la medida de la base. Ancho y alto salen de la foto; el fondo, de la cabeza 3D."""
    e, R, t = semejanza(foto[dentro], pb[dentro]); q = e * foto @ R.T + t; x0 = np.nanmean(pb[[168, 6, 197, 195, 5, 4, 1, 2, 164, 0, 17, 152], 0])
    par = cKDTree(np.nan_to_num(pb[:, :2], nan=1e6)).query(np.nan_to_num(pb[:, :2] * [-1, 1] + [2 * x0, 0], nan=-1e6))[1]        # el gemelo de cada punto al otro lado de la cara
    xm = np.mean(q[dentro, 0] + q[par[dentro], 0]) / 2; q = np.stack([(q[:, 0] - xm + xm - q[par, 0]) / 2 + x0, (q[:, 1] + q[par, 1]) / 2], 1)       # la foto está un pelín girada: se promedian los dos lados
    r = pt.copy(); r[dentro, :2] = q[dentro]; vi = np.where(visible)[0]; ta = np.where(dentro & ~visible)[0]
    d, k = cKDTree(pb[vi, :2]).query(pb[ta, :2], k=6); w = 1 / (d + .1) ** 2; r[ta, 2] = pb[ta, 2] + ((pt - pb)[vi[k], 2] * w).sum(1) / w.sum(1)      # los que tapa el pelo toman el fondo de sus vecinos, no el del pelo
    alrededor = [164, 167, 393, 18, 200, 57, 287, 43, 273]
    r[LABIOS, 2] = pb[LABIOS, 2] + np.nanmean((pt - pb)[alrededor, 2]); return r                                                  # los labios de la cabeza 3D son planos: se deja el relieve de la base


def moldea(v0, f0, vt, ft, busca, dice=print, foto=None, manda=1.):
    cortes = piezas(f0, len(v0)); nc = cortes[1]; todo = v0; fc = f0[(f0 < nc).all(1)]; v0 = v0[:nc]        # se moldea solo la piel; ojos, dientes y pestañas la siguen después
    pb, pt = puntos3d(todo, f0, busca, 'la base'), puntos3d(vt, ft, busca, 'la cabeza')
    vale = ~(np.isnan(pb[:, 0]) | np.isnan(pt[:, 0])); dentro = vale.copy(); dentro[OVALO] = False
    e, R, t = semejanza(pt[dentro], pb[dentro]); vt, pt = e * vt @ R.T + t, e * pt @ R.T + t
    dice(f'escala {e:.3f}, distancia entre rasgos al empezar {np.linalg.norm(pt - pb, axis=1)[dentro].mean():.3f} cm')
    es_piel, mascara, im = piel_visible(vt, ft, pt); dice(f'piel: {mascara.mean():.0%} de la imagen, {es_piel.sum()} puntos'); buenos = np.where(es_piel)[0]
    nt = normales(vt, ft)[buenos]; vb = vt[buenos]; arbol = cKDTree(vb); vale &= arbol.query(np.nan_to_num(pt, nan=1e6))[0] < .5; vale[OVALO] = False      # un rasgo tapado por el pelo no cuenta
    n = nc; ar = np.unique(np.sort(np.vstack([fc[:, [0, 1]], fc[:, [1, 2]], fc[:, [2, 0]]]), 1), axis=0); m = len(ar); g = np.bincount(ar.ravel(), minlength=n)
    if foto is not None:
        antes = pt; tapados = dentro & ~vale; pt = rasgos_foto(foto, pb, pt, dentro, vale); vale |= dentro & ~np.isnan(pt[:, 0]); dice(f'rasgos de la foto: a {np.nanmean(np.linalg.norm((pt - antes)[dentro, :2], axis=1)):.3f} cm de los de la cabeza 3D')
    # Dos muelles: uno contra estirones y otro contra dobleces. El segundo es el que evita las arrugas donde se acaba la cara
    L = sparse.csr_matrix((np.r_[np.ones(m), -np.ones(m)], (np.r_[np.arange(m), np.arange(m)], np.r_[ar[:, 0], ar[:, 1]])), (m, n)); LtL = (L.T @ L).tocsc()
    K = sparse.diags(1 / np.maximum(g, 1)) @ LtL; KtK = (K.T @ K).tocsc()
    # Cada rasgo se ata a los tres puntos de la piel que tiene más cerca
    dp, ip = cKDTree(v0).query(np.where(vale[:, None], pb, 1e6), k=3); wp = 1 / (dp + .05); wp /= wp.sum(1, keepdims=True); jj = np.where(vale & (dp[:, 0] < .5))[0]
    peso = np.ones(478); peso[OJOS] = .5
    if foto is not None: peso[tapados] = .25
    P = sparse.csr_matrix(((wp[jj] * peso[jj, None]).ravel(), (np.repeat(np.arange(len(jj)), 3), ip[jj].ravel())), (len(jj), n)); dP = (pt - pb)[jj] * peso[jj, None]
    ov = pb[OVALO][~np.isnan(pb[OVALO][:, 0])][:, :2]; ov = ov.mean(0) + (ov - ov.mean(0)) * .97; nb = normales(v0, fc)
    zona = dentro_de(ov, v0[:, :2]) & (nb[:, 2] > .15); suelta = pb[OJOS + LABIOS]; do = cKDTree(suelta[~np.isnan(suelta[:, 0])]).query(v0)[0]; fuerza = np.clip((do - .4) / 1., 0, 1)
    pos = dibuja(todo, f0)[1]; vis = pos[~np.isnan(pos[..., 0])]; zona &= cKDTree(vis).query(v0)[0] < .25                       # dentro de la boca o detrás de los párpados no se toca
    dice(f'{len(jj)} rasgos, {zona.sum()} puntos de la cara de {n}')
    D = np.zeros_like(v0); quieto = sparse.identity(n, format='csc') * 1e-4
    for paso, (est, dob, wc, wl) in enumerate([(30, 3000, 0, 1), (8, 1200, .05, 1), (3, 500, .1, 1), (1, 250, .2, .8), (.5, 120, .3, .6), (.3, 80, .35, .5), (.3, 80, .35, .5)]):
        A = est * LtL + dob * KtK + wl * 20 * (P.T @ P) + quieto; b = wl * 20 * (P.T @ dP)
        if wc:
            v = v0 + D; i = np.where(zona)[0]; dc, ic = arbol.query(v[i]); nv = normales(v, fc)[i]
            h = ((vb[ic] - v[i]) * nt[ic]).sum(1, keepdims=True) * nt[ic]; lado = np.linalg.norm(vb[ic] - v[i] - h, axis=1)      # solo a lo largo de la normal: que resbale
            ok = (dc < 1.2) & ((nv * nt[ic]).sum(1) > .6) & (lado < .2); i, ic, dc, h = i[ok], ic[ok], dc[ok], h[ok]               # si el vecino queda de lado, es que ahí ya no hay piel
            w = manda * wc * fuerza[i] / (1 + (dc / .4) ** 2)
            C = sparse.csc_matrix((w, (i, i)), (n, n)); obj = np.zeros_like(v0); obj[i] = (D[i] + h) * w[:, None]; A = A + C; b = b + obj
        D = splu(A.tocsc()).solve(np.asarray(b)); v = v0 + D
        dice(f'  paso {paso}: rasgos a {np.linalg.norm((P @ D - dP) / peso[jj, None], axis=1).mean():.3f} cm' + (f', piel a {np.median(dc):.3f} cm en {len(i)} puntos' if wc else ''))
    sal = todo.copy(); sal[:nc] = v0 + D; ac = cKDTree(v0)
    for a, z in zip(cortes[1:], cortes[2:]):
        x = todo[a:z]; d, k = ac.query(x, k=8); w = 1 / (d + .02) ** 2; w /= w.sum(1, keepdims=True)
        if len(x) in (770, 4246):                                # ojos y dientes son duros: se mueven y cambian de tamaño, pero no se deforman
            u = np.unique(ac.query(x, k=3)[1]); e2, R2, t2 = semejanza(v0[u], (v0 + D)[u]); sal[a:z] = e2 * x @ R2.T + t2
        else: sal[a:z] = x + (D[k] * w[..., None]).sum(1)
    n0, n1 = normales(v0, fc), normales(v0 + D, fc); dob0, dob1 = (np.degrees(np.arccos(np.clip((q[ar[:, 0]] * q[ar[:, 1]]).sum(1), -1, 1))) for q in (n0, n1)); x = dob1 - dob0
    dice(f'arrugas nuevas: {(x > 12).mean():.2%} de los bordes; la peor, {x.max():.0f} grados')
    return sal, vt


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
    v1, vt = moldea(v0, f, vt, ft, busca, foto=z['foto'].astype(float) if 'foto' in z else None, manda=float(sys.argv[5]) if len(sys.argv) > 5 else 1.)
    (v1 * signo)[:, [0, 2, 1]].astype(np.float32).tofile(salida + '.v'); json.dump(piezas(f0, len(ue)), open(salida + '.json', 'w'))
    compara(v0, v1, f, vt, ft, salida + '.png'); print('piezas', np.diff(piezas(f0, len(ue))).tolist()); print('escrito', salida)
