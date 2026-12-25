#!/usr/bin/env python3
"""Pasa a la web lo que sale de casa.py: limpia el ruido de la luz, la guarda en WebP, encoge texturas y geometría y lo deja en public/assets/casa3d.
   Antes, suaviza.py para cada zona.
   python prepara.py      Necesita bpy, oidn, tbb y pillow, y gltfpack en $GLTFPACK. Al cambiar algo, sube V en public/assets/casa-3d.js"""
import ctypes, glob, json, os, shutil, subprocess, sys
import numpy as np
from PIL import Image
import bpy

D = os.environ['CASA3D'] + '/'; DESTINO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets', 'casa3d') + '/'; os.makedirs(DESTINO, exist_ok=True)
for l in ('libtbb.so.12',):
    for f in glob.glob(os.path.join(sys.prefix, 'lib', l + '*')): ctypes.CDLL(f, mode=ctypes.RTLD_GLOBAL)
import oidn

def limpia(x):
    """x: alto × ancho × 3, luz lineal."""
    x = np.ascontiguousarray(x, np.float32); sale = np.zeros_like(x); d = oidn.NewDevice(); oidn.CommitDevice(d); f = oidn.NewFilter(d, 'RTLightmap')
    oidn.SetSharedFilterImage(f, 'color', x, oidn.FORMAT_FLOAT3, x.shape[1], x.shape[0]); oidn.SetSharedFilterImage(f, 'output', sale, oidn.FORMAT_FLOAT3, x.shape[1], x.shape[0]); oidn.CommitFilter(f); oidn.ExecuteFilter(f)
    print('  oidn:', oidn.GetDeviceError(d)); oidn.ReleaseFilter(f); oidn.ReleaseDevice(d); return sale

datos = json.load(open(D + 'casa.json')); datos['luz'] = {}
for f in sorted(glob.glob(D + 'luz_*.exr')):
    z = os.path.basename(f)[4:-4]; im = bpy.data.images.load(f); w, h = im.size; x = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(x); x = x.reshape(h, w, 4)[::-1, :, :3]; x = limpia(np.clip(np.nan_to_num(x), 0, 60))
    if os.path.exists(D + f'lisa_{z}.npz'): q = np.load(D + f'lisa_{z}.npz'); x[q['y'], q['x']] = q['c']      # cojines, cortinas y hojas: suaviza.py
    k = float(np.clip(np.percentile(x.max(-1)[x.max(-1) > 0], 99.6), .5, 14)); y = np.clip(x / k, 0, 1); y = np.where(y <= .0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - .055)      # sRGB: más finura en las sombras
    y = y * 255 + np.random.default_rng(1).uniform(-.5, .5, y.shape); Image.fromarray(np.clip(y, 0, 255).round().astype(np.uint8)).save(f'{DESTINO}luz_{z}.webp', quality=88, method=6); datos['luz'][z] = round(k, 4); print(z, w, 'escala', round(k, 2), os.path.getsize(f'{DESTINO}luz_{z}.webp') // 1024, 'KB')
usadas = {m['textura'] for m in datos['materiales'].values() if m['textura']}
for t in usadas:
    f = D + f'tex/{t}.png'
    if os.path.exists(f): Image.open(f).convert('RGB').save(f'{DESTINO}{t}.webp', quality=80, method=6)
    else: print('falta', t); Image.new('RGB', (64, 64), (190, 170, 145)).save(f'{DESTINO}{t}.webp')
for r in ('salon', 'fuera'):
    if os.path.exists(D + f'reflejo_{r}.hdr'): shutil.copy(D + f'reflejo_{r}.hdr', DESTINO)
json.dump(datos, open(DESTINO + 'casa.json', 'w'), separators=(',', ':'))
subprocess.run([*os.environ.get('GLTFPACK', 'gltfpack').split(), '-i', D + 'casa.glb', '-o', DESTINO + 'casa.glb', '-cc', '-kn', '-km', '-ke', '-kv', '-vtf', '-vpf'], check=True)
print('Total', sum(os.path.getsize(f) for f in glob.glob(DESTINO + '*')) // 1024, 'KB')
