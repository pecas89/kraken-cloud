#!/usr/bin/env python3
"""Prepara para la web los vídeos que deja baile.ipynb en la carpeta «Anastasia» de Google Drive, y la música del baile.
   pip install imageio-ffmpeg numpy
   python deploy/estudio/montaje.py <carpeta con los mp4>
levanta.mp4 va a public/assets/anastasia/abrigo/levanta.webm y levanta-rojo.mp4 a rojo/. Al cambiarlos, sube VERSION en anastasia-cuerpo.js."""
import glob, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import imageio_ffmpeg

AQUI = os.path.dirname(os.path.abspath(__file__)); DESTINO = os.path.join(AQUI, '..', '..', 'public', 'assets', 'anastasia'); FF = [imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-i']

def video(f):
    nombre, _, ropa = os.path.basename(f)[:-4].partition('-'); d = os.path.join(DESTINO, ropa or 'abrigo'); os.makedirs(d, exist_ok=True)
    subprocess.run([*FF, f, '-an', '-c:v', 'libvpx-vp9', '-crf', '33', '-b:v', '0', '-g', '64', '-row-mt', '1', '-cpu-used', '2', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', f'{d}/{nombre}.webm'], check=True)
    return f'{ropa or "abrigo"}/{nombre}: {os.path.getsize(f"{d}/{nombre}.webm") // 1024} KB'

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    with ThreadPoolExecutor(2) as p: print(*p.map(video, sorted(glob.glob(sys.argv[1] + '/*.mp4'))), sep='\n')
    if not os.path.exists(DESTINO + '/musica.webm'):
        subprocess.run([sys.executable, AQUI + '/musica.py', '/tmp/musica.wav', '38.4', '100'], check=True)      # 16 compases: se repite sin salto
        subprocess.run([*FF, '/tmp/musica.wav', '-c:a', 'libopus', '-b:a', '96k', DESTINO + '/musica.webm'], check=True); os.remove('/tmp/musica.wav')
