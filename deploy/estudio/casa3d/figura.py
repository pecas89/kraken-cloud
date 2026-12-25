#!/usr/bin/env python3
"""Recorta una foto de cuerpo entero sobre fondo verde para ponerla de pie en la casa.
   python figura.py foto.png public/assets/casa3d/anastasia.webp [alto]"""
import sys
import numpy as np
from PIL import Image, ImageFilter

foto, sale, alto = sys.argv[1], sys.argv[2], int((sys.argv[3:] or [1100])[0])
x = np.asarray(Image.open(foto).convert('RGB'), np.float32) / 255; borde = np.concatenate([x[:40].reshape(-1, 3), x[:, :20].reshape(-1, 3), x[:, -20:].reshape(-1, 3)]); verde = np.median(borde, 0)
exceso = x[..., 1] - np.maximum(x[..., 0], x[..., 2]); tope = verde[1] - max(verde[0], verde[2])
a = 1 - np.clip((exceso / tope - .10) / .62, 0, 1); a = np.where(a < .06, 0, np.where(a > .94, 1, a))
c = x.copy(); c[..., 1] = np.minimum(c[..., 1], np.maximum(c[..., 0], c[..., 2]) * .98 + .02 * c[..., 1])      # quita el reflejo verde del pelo y la ropa
c = np.where((a > 0)[..., None], np.clip((c - verde * (1 - a[..., None]) * np.array([1, 0, 1])) / np.maximum(a[..., None], .25), 0, 1) * (a < 1)[..., None] + c * (a >= 1)[..., None], np.median(c[a >= 1], 0))
im = Image.fromarray((np.dstack([c, a]) * 255).round().astype(np.uint8), 'RGBA'); m = Image.fromarray(((a > .5) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)); x0, y0, x1, y1 = m.getbbox(); im = im.crop((max(0, x0 - 6), max(0, y0 - 4), x1 + 6, y1))
im = im.resize((round(im.width * alto / im.height), alto), Image.LANCZOS); im.save(sale, quality=90, method=6, exact=True); print(im.size)
