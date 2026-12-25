#!/usr/bin/env python3
"""Quita las manchas de luz en cojines, cortinas y hojas. En la imagen de luz son trocitos de pocos píxeles y el limpiador de ruido no puede
   con ellos; aquí cada punto se promedia con sus vecinos en el espacio que miran hacia el mismo lado.
   python suaviza.py <zona> [radio en metros]      deja $CASA3D/lisa_<zona>.npz, que prepara.py aplica solo"""
import os, sys
import numpy as np
import bpy
from numba import njit
from scipy.spatial import cKDTree

D = os.environ['CASA3D'] + '/'; z = sys.argv[1]; R = float((sys.argv[2:] or [.14])[0])

@njit(cache=False)
def pinta(uv, pos, nor, lado, dentro, P, N):
    """Por cada píxel que toca un triángulo: su posición y su normal en la casa. dentro: 2 si el centro cae en él, 1 si solo lo roza."""
    for t in range(len(uv)):
        ax, ay, bx, by, cx, cy = uv[t, 0, 0], uv[t, 0, 1], uv[t, 1, 0], uv[t, 1, 1], uv[t, 2, 0], uv[t, 2, 1]; d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(min(ay, by, cy) - 1.5)), min(lado, int(max(ay, by, cy) + 2.5))):
            for x in range(max(0, int(min(ax, bx, cx) - 1.5)), min(lado, int(max(ax, bx, cx) + 2.5))):
                px, py = x + .5, y + .5; v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / d; w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / d; u = 1 - v - w; bien = u >= 0 and v >= 0 and w >= 0
                if not bien:
                    u, v, w = max(u, 0.), max(v, 0.), max(w, 0.); s = u + v + w; u, v, w = u / s, v / s, w / s
                    qx, qy = u * ax + v * bx + w * cx - px, u * ay + v * by + w * cy - py
                    if qx * qx + qy * qy > 2.6: continue
                q = 2 if bien else 1
                if dentro[y, x] >= q: continue
                dentro[y, x] = q
                for k in range(3): P[y, x, k] = u * pos[t, 0, k] + v * pos[t, 1, k] + w * pos[t, 2, k]; N[y, x, k] = u * nor[t, 0, k] + v * nor[t, 1, k] + w * nor[t, 2, k]

@njit(parallel=False)
def mezcla(vec, dist, n0, n1, luz, R, sale):
    for i in range(len(vec)):
        s = 0.; r = g = b = 0.
        for j in range(vec.shape[1]):
            k = vec[i, j]
            if k >= len(luz): break
            c = n0[i, 0] * n1[k, 0] + n0[i, 1] * n1[k, 1] + n0[i, 2] * n1[k, 2]
            if c <= 0 and s > 0: continue
            w = np.exp(-dist[i, j] ** 2 / (.5 * R * R)) * max(c, 0.) ** 6 + 1e-7; s += w; r += w * luz[k, 0]; g += w * luz[k, 1]; b += w * luz[k, 2]
        if s > 0: sale[i, 0] = r / s; sale[i, 1] = g / s; sale[i, 2] = b / s
        else: sale[i, 0] = -1.

bpy.ops.wm.open_mainfile(filepath=D + 'casa.blend'); me = bpy.data.objects[z].data; me.calc_loop_triangles()
im = bpy.data.images.load(D + f'luz_{z}.exr'); L = im.size[0]; luz = np.empty(L * L * 4, np.float32); im.pixels.foreach_get(luz); luz = np.clip(np.nan_to_num(luz.reshape(L, L, 4)[..., :3]), 0, 60)
def lee(col, campo, n, tipo=np.float32): x = np.empty(len(col) * n, tipo); col.foreach_get(campo, x); return x.reshape(-1, n) if n > 1 else x
uv = lee(me.uv_layers['Luz'].data, 'uv', 2) * L; co = lee(me.vertices, 'co', 3); vi = lee(me.loops, 'vertex_index', 1, np.int32); no = lee(me.corner_normals, 'vector', 3); tl = lee(me.loop_triangles, 'loops', 3, np.int32); tp = lee(me.loop_triangles, 'polygon_index', 1, np.int32); sm = lee(me.polygons, 'use_smooth', 1, bool)
u = uv[tl]; e = np.stack([u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]], 1); area = np.abs(e[:, 0, 0] * e[:, 1, 1] - e[:, 0, 1] * e[:, 1, 0]) / 2; largo = np.sqrt(np.max(np.stack([((u[:, i] - u[:, i - 1]) ** 2).sum(-1) for i in range(3)]), 0)); fino = 2 * area / np.maximum(largo, 1e-6)
# Trozos de la imagen de luz: caras unidas que comparten borde. Los anchos ya los limpia bien oidn; aquí solo van los estrechos
c = np.round(uv * 32).astype(np.int64); _, nodo = np.unique(vi.astype(np.int64) * (1 << 40) + c[:, 0] * (1 << 20) + c[:, 1], return_inverse=True); nodo = nodo.ravel()[tl]
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
_, isla = connected_components(coo_matrix((np.ones(len(tl) * 2), (nodo[:, [0, 0]].ravel(), nodo[:, [1, 2]].ravel())), shape=(nodo.max() + 1,) * 2), directed=False); isla = isla[nodo[:, 0]]
lados = np.sort(np.concatenate([nodo[:, [0, 1]], nodo[:, [1, 2]], nodo[:, [2, 0]]]), 1); _, cual, veces = np.unique(lados[:, 0].astype(np.int64) * (nodo.max() + 1) + lados[:, 1], return_inverse=True, return_counts=True); borde = veces[cual.ravel()] == 1
medida = np.concatenate([np.sqrt(((u[:, i] - u[:, j]) ** 2).sum(-1)) for i, j in ((0, 1), (1, 2), (2, 0))]); n = isla.max() + 1; perim = np.bincount(np.tile(isla, 3)[borde], medida[borde], n); ancho = 4 * np.bincount(isla, area, n) / np.maximum(perim, 1e-6)
curva = np.bincount(isla, sm[tp], n) > 0; si = (ancho < np.where(curva, 60, 6))[isla]; dentro = np.zeros((L, L), np.uint8); P = np.zeros((L, L, 3), np.float32); N = np.zeros((L, L, 3), np.float32)
pinta(u[si].astype(np.float64), co[vi[tl]][si], no[tl][si], L, dentro, P, N)
buenos = dentro == 2; todos = dentro > 0; pb, nb, lb = P[buenos], N[buenos], luz[buenos]; pt, nt = P[todos], N[todos]; print(z, 'caras', si.sum(), 'de', len(si), 'píxeles', len(pt))
# Primero la media de cada dado de R/4 que mira al mismo lado, luego tres pasadas entre vecinos y al final, de vuelta a los píxeles
q = np.concatenate([np.floor(pb / (R / 4)), np.round(nb * 1.4)], 1).astype(np.int32); _, dado, cuantos = np.unique(q, axis=0, return_inverse=True, return_counts=True); dado = dado.ravel(); media = lambda x: np.stack([np.bincount(dado, x[:, k]) / cuantos for k in range(3)], 1).astype(np.float32)
pd, nd, ld = media(pb), media(nb), media(lb); nd /= np.maximum(np.linalg.norm(nd, axis=1, keepdims=True), 1e-6); arbol = cKDTree(pd); d, v = arbol.query(pd, k=40, distance_upper_bound=R * 1.6, workers=4)
for _ in range(3): x = np.empty_like(ld); mezcla(v, d, nd, nd, ld, R, x); ld = np.where(x[:, :1] < 0, ld, x)
sale = np.empty((len(pt), 3), np.float32)
for i in range(0, len(pt), 200000): d, v = arbol.query(pt[i:i + 200000], k=12, distance_upper_bound=R * 1.6, workers=4); mezcla(v, d, nt[i:i + 200000], nd, ld, R * .7, sale[i:i + 200000])
ok = sale[:, 0] >= 0; y, x = np.nonzero(todos); np.savez(D + f'lisa_{z}.npz', y=(L - 1 - y[ok]).astype(np.int16), x=x[ok].astype(np.int16), c=sale[ok].astype(np.float16)); print(z, 'lista', ok.mean().round(3))
