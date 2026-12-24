"""Compara la cara que ha quedado en Unreal con la que pedimos.  ensena.py CARPETA CABEZA.npz SALIDA.png"""
import json, sys
import numpy as np
from PIL import Image
from moldea import dibuja, normales
B, cabeza, salida = sys.argv[1:4]
def lee(n): return np.fromfile(f'{B}/{n}.v', np.float32).reshape(-1, 3).astype(float)[:, [0, 2, 1]]
def caras(n): return np.fromfile(f'{B}/{n}.i', np.int32).reshape(-1, 3)
f0 = caras('m0_SKM_Face'); base, pedida = lee('m0_SKM_Face'), lee('cara'); k = json.load(open(f'{B}/cara.json'))[1]; fs = []
if (normales(base, f0) * (base - base.mean(0))).sum() < 0: f0 = f0[:, ::-1]
for n, ref in (('igual', base), ('valentina', pedida)):
    try: v = lee(n)
    except FileNotFoundError: print(n, 'no salió'); continue
    if len(v) == len(ref):
        d = np.linalg.norm(v[:k] - ref[:k], axis=1); print(f'{n}: diferencia media {d.mean():.3f} cm, máxima {d.max():.3f} cm')
    else: print(f'{n}: {len(v)} puntos, esperaba {len(ref)}')
v = lee('valentina'); f = caras('valentina'); f = f if (normales(v, f) * (v - v.mean(0))).sum() > 0 else f[:, ::-1]
for g in (0, 35, 90):
    a = np.radians(g); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); m = ((base @ R.T)[:, :2].mean(0) + [0, 2], np.ptp(base[:, 1]) * .5)
    fs.append(np.hstack([dibuja(q, c, g, m, 480)[0] for q, c in ((base, f0), (pedida, f0), (v, f))]))
Image.fromarray(np.vstack(fs)).save(salida)
