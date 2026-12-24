#!/usr/bin/env python3
"""Prepara para la web los vídeos que deja baile.ipynb en la carpeta «Anastasia» de Google Drive, y la música del baile.
   pip install imageio-ffmpeg numpy
   python deploy/estudio/montaje.py <carpeta con los mp4>
levanta.mp4 va a public/assets/anastasia/abrigo/levanta.webm y levanta-rojo.mp4 a rojo/. Al cambiarlos, sube VERSION en anastasia-cuerpo.js."""
import glob, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import imageio_ffmpeg
import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__)); DESTINO = os.path.join(AQUI, '..', '..', 'public', 'assets', 'anastasia'); FF = [imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-i']

def quieta(f):
    """Los gestos acaban volviendo muy despacio a la foto. Devuelve el fotograma desde el que apenas se mueve: a partir de ahí se pasa al doble de velocidad."""
    x = np.frombuffer(subprocess.run([*FF, f, '-vf', 'scale=90:156:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout, np.uint8).reshape(-1, 156, 90).astype(int)
    mueve = [i for i, (a, b) in enumerate(zip(x, x[1:])) if np.sort(np.abs(a - b).ravel())[-300:].mean() > 14]      # lo que más cambia: manos, boca
    return max(mueve or [len(x)]) + 6, len(x)

def video(f):
    nombre, _, ropa = os.path.basename(f)[:-4].partition('-'); d = os.path.join(DESTINO, ropa or 'abrigo'); os.makedirs(d, exist_ok=True); k, n = quieta(f)
    subprocess.run([*FF, f, '-an', '-vf', f"select='lt(n,{k})+not(mod({n - 1}-n,2))',setpts=N/32/TB", '-r', '32', '-c:v', 'libvpx-vp9', '-crf', '33', '-b:v', '0', '-g', '64', '-row-mt', '1', '-cpu-used', '3', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', f'{d}/{nombre}.webm'], check=True)
    return f'{ropa or "abrigo"}/{nombre}: {os.path.getsize(f"{d}/{nombre}.webm") // 1024} KB, {(min(k, n) + max(0, n - k) / 2) / 32:.1f} s'

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    with ThreadPoolExecutor(2) as p: print(*p.map(video, sorted(glob.glob(sys.argv[1] + '/*.mp4'))), sep='\n')
    if not os.path.exists(DESTINO + '/musica.webm'):
        subprocess.run([sys.executable, AQUI + '/musica.py', '/tmp/musica.wav', '38.4', '100'], check=True)      # 16 compases: se repite sin salto
        subprocess.run([*FF, '/tmp/musica.wav', '-c:a', 'libopus', '-b:a', '96k', DESTINO + '/musica.webm'], check=True); os.remove('/tmp/musica.wav')
