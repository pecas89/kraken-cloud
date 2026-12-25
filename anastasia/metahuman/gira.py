#!/usr/bin/env python3
"""Fotos «de carné» de Anastasia a partir de su propia foto: la gira con LivePortrait (los mismos pesos que deploy/estudio/cara.py) en vez de inventar otra.
   Pedirle a una IA de imágenes «la misma mujer con el pelo recogido» daba otra: 0,56 de parecido con quien.py. Girar su foto la conserva.
   python gira.py ../../public/assets/anastasia-pc.jpg CARPETA        ESTUDIO=<carpeta de los pesos>"""
import os, sys
import numpy as np
from PIL import Image
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQUI, '..', '..', 'deploy', 'estudio')); sys.dont_write_bytecode = True
import cara as C

# nombre: hacia los lados, arriba, y cuánto se le quita de media sonrisa
POSTURAS = {'frente': (0, 0, -.35), 'frente_seria': (0, 0, -.7), 'medio': (18, 0, -.35), 'medio_otro': (-18, 0, -.35), 'tres': (30, 0, -.35), 'tres_otro': (-30, 0, -.35)}

if __name__ == '__main__':
    foto, sale = sys.argv[1:3]; os.makedirs(sale, exist_ok=True); c = C.Cara(foto, os.cpu_count() or 4); print('giro de la foto (arriba, lado, inclinada):', [round(g, 1) for g in c.giro])
    for n, (lado, arriba, sonrisa) in POSTURAS.items():
        k = dict(dp=arriba - c.giro[0], dy=lado - c.giro[1], dr=-c.giro[2], smile=sonrisa, px=0, py=0); x = c.z * (c.k @ c.rota(k['dp'], k['dy'], k['dr']) + c.e + C.gesto(**k)) + c.t
        c.pinta(x).save(f'{sale}/{n}.png'); print(n, flush=True)
