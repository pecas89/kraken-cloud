"""Compara las caras que han quedado en Unreal con la que pedimos: base, pedida, valentina y limpia.  ensena.py CARPETA SALIDA.png"""
import json, os, sys
import numpy as np
from PIL import Image
from moldea import dibuja, normales
B, salida = sys.argv[1], sys.argv[-1]
def lee(n):
    v = np.fromfile(f'{B}/{n}.v', np.float32).reshape(-1, 3).astype(float)[:, [0, 2, 1]]; f = np.fromfile(f'{B}/{"m0_SKM_Face" if n == "cara" else n}.i', np.int32).reshape(-1, 3)
    return v, f if (normales(v, f) * (v - v.mean(0))).sum() > 0 else f[:, ::-1]
todas = {n: lee(n) for n in ('m0_SKM_Face', 'cara', 'valentina', 'limpia') if os.path.exists(f'{B}/{n}.v')}; k = json.load(open(f'{B}/cara.json'))[1]; ped = todas['cara'][0]; base = todas['m0_SKM_Face'][0][:k]
for n in ('valentina', 'limpia'):
    if n not in todas: print(n, 'no salió')
    elif len(todas[n][0]) == len(ped): d = np.linalg.norm(todas[n][0][:k] - ped[:k], axis=1); print(f'{n}: diferencia media {d.mean():.3f} cm, máxima {d.max():.3f} cm')
    else: print(f'{n}: {len(todas[n][0])} puntos, esperaba {len(ped)}')
alto = base[:, 1].max(); fs = []
for g in (0, 35, 90):
    a = np.radians(g); R = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); m = base[base[:, 1] > alto - 24] @ R.T; c = np.array([(m[:, 0].max() + m[:, 0].min()) / 2, alto - 12])
    fs.append(np.hstack([dibuja(v, f, g, (c, 13.5), 480)[0] for v, f in todas.values()]))
Image.fromarray(np.vstack(fs)).save(salida)
