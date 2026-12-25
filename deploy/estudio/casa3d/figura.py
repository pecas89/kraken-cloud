#!/usr/bin/env python3
"""Recorta una foto de cuerpo entero sobre fondo verde para ponerla de pie en la casa.
   python figura.py foto.png public/assets/casa3d/anastasia.webp [alto]"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

foto, sale, alto = sys.argv[1], sys.argv[2], int((sys.argv[3:] or [1100])[0])
x = np.asarray(Image.open(foto).convert('RGB'), np.float32) / 255; r, g, b = x[..., 0], x[..., 1], x[..., 2]
k = r / np.maximum(g, .02)                      # rojo entre verde: en el fondo baja de .8, en la piel y la lana pasa de .85

# El fondo es lo verde que toca el borde, más los huecos entre los brazos; el reflejo verde de la ropa, más oscuro, se queda
verde = k < np.interp(g, [.35, .55], [.64, .80]); m = Image.fromarray((verde * 255).astype(np.uint8)).copy(); w, h = m.size
for p in [(q, y) for q in (0, w - 1) for y in range(0, h, 40)] + [(q, h - 1) for q in range(0, w, 30)]:
    if m.getpixel(p) == 255: ImageDraw.floodfill(m, p, 128)
f = (np.asarray(m) == 128) | (np.asarray(Image.fromarray(((k < .60) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9))) > 0)
ella = Image.fromarray((~f * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)); ImageDraw.floodfill(ella, (w // 2, h // 2), 128); f = np.asarray(ella) != 128      # solo lo que está unido a ella
v = np.clip((.98 - k) / .24, 0, 1)
cerca = np.asarray(Image.fromarray((f * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))) > 0
a = np.where(f, 0, np.where(cerca, 1 - np.clip((v - .25) / .75, 0, 1), 1)); a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(.8)), np.float32) / 255

# Quita el verde sin apagar: el verde baja a lo que tocaría en piel, pelo y lana, y lo perdido se reparte
tope = np.minimum(g, r * .87 + b * .02); quita = g - tope; c = np.stack([r + quita * .45, tope + quita * .38, b + quita * .28], -1)
ropa = np.clip(quita * 9, 0, 1) * (np.arange(h) > h * .335)[:, None]; c[..., 2] += ropa * np.maximum(0, c[..., 1] * .87 - c[..., 2])      # en la lana, además, devuelve el azul que se comió el reflejo
orilla = (cerca & ~f)[..., None]; c = np.where(orilla, np.minimum(c, np.asarray(Image.fromarray((c.clip(0, 1) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9)), np.float32) / 255 + .06), c)
im = Image.fromarray((np.dstack([c.clip(0, 1), a]) * 255).round().astype(np.uint8), 'RGBA'); x0, y0, x1, y1 = Image.fromarray(((a > .5) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).getbbox()
im = im.crop((max(0, x0 - 6), max(0, y0 - 4), x1 + 6, y1)); im = im.resize((round(im.width * alto / im.height), alto), Image.LANCZOS); im.save(sale, quality=90, method=6, exact=True); print(im.size)
