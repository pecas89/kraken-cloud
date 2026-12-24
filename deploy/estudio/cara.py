#!/usr/bin/env python3
"""
Dibuja la cabeza de Anastasia en movimiento a partir de una sola foto: los cinco clips de public/assets/anastasia/.
Usa LivePortrait (licencia MIT, pesos ONNX de Hugging Face) en el procesador; no hace falta tarjeta gráfica ni pagar nada.

  pip install onnx onnxruntime openvino numpy pillow imageio-ffmpeg
  python deploy/estudio/cara.py modelos                          descarga y prepara los pesos (540 MB)
  python deploy/estudio/cara.py muestra foto.jpg muestra.jpg     hoja con sus gestos, para revisarla antes
  python deploy/estudio/cara.py dibuja foto.jpg 0 4              una parte de cuatro; lánzalas a la vez, una por núcleo. Se puede parar y seguir
  python deploy/estudio/cara.py monta public/assets/anastasia    une los fotogramas

La foto es public/assets/anastasia-pc.jpg (768 × 1328). Con otra, cambia TAMANO y el recorte aquí y en ESCENA, de anastasia-viva.js: la boca tiene que caer
en el centro de BOCA.
Con cuatro núcleos tarda una media hora. Al cambiar los clips, sube VERSION en anastasia-cara.js.
"""
import json, os, subprocess, sys, urllib.request
import numpy as np
from PIL import Image

CASA = os.environ.get('ESTUDIO', os.path.expanduser('~/.cache/anastasia-estudio'))
PESOS, FOTOGRAMAS = CASA + '/modelos/', CASA + '/fotogramas/'
ORIGEN = 'https://huggingface.co/warmshao/FasterLivePortrait/resolve/eb937f4bec7186598df2d1f68e1ddbb488ae1de5/liveportrait_onnx/'
TAMANO, X0, Y0, LADO = (768, 1328), 192, 254, 420   # la foto y el recorte de la cabeza: los mismos números que ESCENA en anastasia-viva.js
BOCA = (136, 252, 240, 200)            # recorte de la boca en el clip de 512 × 512
FPS = 24
# Formas de la boca, en el orden que espera anastasia-cara.js
BOCAS = [dict(mouth=12), dict(mouth=28), dict(mouth=52), dict(eee=5, mouth=20, smile=.08), dict(woo=13, mouth=26)]
CLIPS = dict(habla=10, calla=12, piensa=3, rie=3.4, beso=3.2)


# --- Guion: ángulos en grados y gestos en las unidades del editor de expresiones de LivePortrait -----------------
def suave(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def pulso(t, c, a=.18, b=.35): return np.where(t < c, suave((t - c + a) / a), 1 - suave((t - c) / b))
def parpadeo(t, cs): return sum(np.where((t > c - .09) & (t < c + .2), np.where(t < c, suave((t - c + .09) / .09), 1 - suave((t - c - .03) / .17)), 0) for c in cs)
def ruido(t, f, semilla):
    r = np.random.default_rng(semilla)
    return sum(a * np.sin(2 * np.pi * f * k * t + r.uniform(0, 6.28)) for k, a in ((1, 1), (1.63, .55), (2.41, .3))) / 1.45

def guion(n):
    """Todos los clips empiezan y acaban en la postura de la foto, así se enlazan en cualquier orden."""
    dur = CLIPS[n]; t = np.arange(int(dur * FPS)) / FPS; z = np.zeros_like(t); parpado = z
    borde = suave(t / .6) * suave((dur - 1 / FPS - t) / .6)
    k = dict(dy=z, dp=z, dr=z, smile=z, eyebrow=z, eyes=z, px=z, py=z, mouth=z, woo=z, eee=z, dz=z + 1)
    cejas = lambda cs, v: sum(v * pulso(t, c) for c in cs)
    if n == 'calla':       # escucha: te mira, asiente y a veces sonríe
        si = sum(pulso(t, c, .22, .3) for c in (3.4, 4.05)); sonrie = suave((t - 6) / 1.2) * suave((10.6 - t) / 1.4)
        k.update(dy=4.2 * ruido(t, .11, 3), dp=2 * ruido(t, .13, 5) + 4.2 * si, dr=3.2 * ruido(t, .09, 8) + 2.5 * sonrie, smile=.15 + .6 * sonrie, eyebrow=cejas((3.3, 6.6), 9), px=2.5 * ruido(t, .19, 11))
        parpado = parpadeo(t, (1.3, 4.7, 5.05, 8.3, 11))
    if n == 'habla':       # acompaña lo que dice con la cabeza y las cejas; la boca va aparte
        enfasis = (1.0, 2.15, 3.3, 4.7, 5.8, 7.05, 8.3)
        k.update(dy=6.5 * ruido(t, .2, 21), dp=2.4 * ruido(t, .27, 22) + 3.4 * sum(pulso(t, c, .16, .28) for c in enfasis), dr=3.8 * ruido(t, .17, 23), smile=.22 + .3 * ruido(t, .15, 24), eyebrow=cejas((1, 3.3, 5.8, 8.2), 13) + 2 * ruido(t, .4, 25))
        parpado = parpadeo(t, (1.7, 4.0, 6.3, 6.65, 9.0))
    if n == 'piensa':
        m = suave(t / .7) * suave((3 - t) / .7)
        k.update(dy=-6 * m, dp=-5 * m, dr=3 * m, px=-9 * m, py=9 * m, eyebrow=8 * m, woo=5 * m); parpado = parpadeo(t, (.35, 2.45))
    if n == 'rie':
        m = suave(t / .45) * suave((3.3 - t) / 1); j = m * suave((2.3 - t) / .6); tiembla = np.sin(2 * np.pi * 3.6 * t)
        k.update(dp=-6 * j + 1.6 * tiembla * j, dr=4 * m, dy=3 * m, smile=1.25 * m, eyes=-5.5 * m, mouth=j * (34 + 12 * tiembla), eyebrow=8 * m); parpado = parpadeo(t, (2.75,)) * .6
    if n == 'beso':
        m = suave(t / .5) * suave((3.1 - t) / .8); p = suave((t - .45) / .4) * suave((1.75 - t) / .3); s = suave((t - 1.75) / .4) * suave((3.1 - t) / .7)
        k.update(dp=4 * p, dr=-5 * m, dy=-3 * m, woo=17 * p, mouth=6 * p, smile=.9 * s + .15 * m, eyes=-13 * suave((t - .7) / .25) * suave((1.65 - t) / .25), eyebrow=5 * s, dz=1 + .045 * p)
    k = {a: np.asarray(v, float) for a, v in k.items()}
    if n in ('calla', 'habla'): k['px'] = k['px'] + .35 * k['dy']      # los ojos te siguen mirando aunque gire la cabeza
    k['eyes'] = k['eyes'] - 15 * parpado
    k = {a: (v - 1) * borde + 1 if a == 'dz' else v * borde for a, v in k.items()}
    return [{a: float(v[i]) for a, v in k.items()} for i in range(len(t))]

def gesto(eyes=0, eyebrow=0, px=0, py=0, mouth=0, eee=0, woo=0, smile=0, **_):
    """Mueve los 21 puntos de la cara. Coeficientes del editor de expresiones de LivePortrait (MIT)."""
    d = np.zeros((21, 3))
    def a(i, j, v): d[i, j] += v
    for i, j, v in ((20, 1, -.01), (14, 1, -.02), (17, 1, .0065), (17, 2, .003), (13, 1, -.00275), (16, 1, -.00275), (3, 1, -.0035), (7, 1, -.0035)): a(i, j, smile * v)
    for i, j, v in ((19, 1, .001), (19, 2, .0001), (17, 1, -.0001)): a(i, j, mouth * v)
    for i, j in ((20, 2), (20, 1), (14, 1)): a(i, j, eee * -.001)
    for i, j, v in ((14, 1, .001), (3, 1, -.0005), (7, 1, -.0005), (17, 2, -.0005)): a(i, j, woo * v)
    a(11, 0, px * (.0007 if px > 0 else .001)); a(15, 0, px * (.001 if px > 0 else .0007)); a(11, 1, py * -.001); a(15, 1, py * -.001); eyes -= py / 2
    for i, j, v in ((11, 1, -.001), (13, 1, .0003), (15, 1, -.001), (16, 1, .0003), (1, 1, -.00025), (2, 1, .00025)): a(i, j, eyes * v)
    if eyebrow > 0: a(1, 1, eyebrow * .001); a(2, 1, eyebrow * -.001)
    else: a(1, 0, eyebrow * -.001); a(2, 0, eyebrow * .001); a(1, 1, eyebrow * .0003); a(2, 1, eyebrow * -.0003)
    return d


# --- Motor ----------------------------------------------------------------------------------------------------
def modelos():
    """Baja los pesos y parte la red de dibujo por sus dos GridSample 3D, que solo sabe hacer onnxruntime; el resto va en OpenVINO, cinco veces más rápido."""
    import onnx
    from onnx import utils
    os.makedirs(PESOS, exist_ok=True)
    for f in ('appearance_feature_extractor', 'motion_extractor', 'stitching', 'warping_spade'):
        if os.path.exists(PESOS + f + '.onnx'): continue
        print('Bajando', f, flush=True); urllib.request.urlretrieve(ORIGEN + f + '.onnx', PESOS + 'a_medias'); os.replace(PESOS + 'a_medias', PESOS + f + '.onnx')
    m = onnx.load(PESOS + 'warping_spade.onnx')
    for o in m.opset_import:
        if o.domain == '': o.version = 20
    rejillas = [n for n in m.graph.node if n.op_type == 'GridSample']
    for n in rejillas:
        for a in n.attribute:
            if a.name == 'mode': a.s = b'linear'
    del m.graph.value_info[:]
    entero = PESOS + 'entero.onnx'; onnx.save(m, entero)
    sombra = '/dense_motion_network/Sigmoid_output_0'       # lo único que la segunda parte pasa a la tercera, además de la rejilla
    entrada = ['feature_3d', 'kp_source', 'kp_driving']; r1, r2 = rejillas
    utils.extract_model(entero, PESOS + 's1.onnx', entrada, list(r1.input), check_model=False)
    utils.extract_model(entero, PESOS + 's2.onnx', entrada + [r1.output[0]], [r2.input[1], sombra], check_model=False)
    utils.extract_model(entero, PESOS + 's3.onnx', [r2.output[0], sombra], ['out'], check_model=False)
    json.dump(dict(x1=r1.input[0], g1=r1.input[1], y1=r1.output[0], g2=r2.input[1], y2=r2.output[0], sombra=sombra), open(PESOS + 'corte.json', 'w'))
    os.remove(entero); print('Listo:', PESOS)

class Cara:
    def __init__(s, foto, hilos):
        import onnxruntime as ort, openvino as ov
        from onnx import helper, TensorProto
        def sesion(m):
            o = ort.SessionOptions(); o.intra_op_num_threads = hilos; o.log_severity_level = 3; o.add_session_config_entry('session.intra_op.allow_spinning', '0')
            return ort.InferenceSession(m, o, providers=['CPUExecutionProvider'])
        info = lambda n: helper.make_tensor_value_info(n, TensorProto.FLOAT, [None] * 5)
        rejilla = helper.make_model(helper.make_graph([helper.make_node('GridSample', ['x', 'g'], ['y'], mode='linear', padding_mode='zeros', align_corners=0)], 'g', [info('x'), info('g')], [info('y')]), opset_imports=[helper.make_opsetid('', 20)])
        rejilla.ir_version = 9
        nucleo = ov.Core(); ajustes = {'INFERENCE_NUM_THREADS': hilos, 'INFERENCE_PRECISION_HINT': 'bf16' if 'avx512_bf16' in open('/proc/cpuinfo').read() else 'f32', 'PERFORMANCE_HINT': 'LATENCY', 'ENABLE_CPU_PINNING': False}
        s.c = json.load(open(PESOS + 'corte.json')); s.cose = sesion(PESOS + 'stitching.onnx'); s.s1 = sesion(PESOS + 's1.onnx'); s.rejilla = sesion(rejilla.SerializeToString())
        s.s2, s.s3 = (nucleo.compile_model(nucleo.read_model(PESOS + f), 'CPU', ajustes) for f in ('s2.onnx', 's3.onnx'))
        s.foto = Image.open(foto).convert('RGB')
        if s.foto.size != TAMANO: sys.exit('La foto tiene que medir %d × %d.' % TAMANO)
        x = np.asarray(s.foto.crop((X0, Y0, X0 + LADO, Y0 + LADO)).resize((256, 256), Image.LANCZOS), np.float32).transpose(2, 0, 1)[None] / 255
        s.rasgos = sesion(PESOS + 'appearance_feature_extractor.onnx').run(None, {'img': x})[0]
        p, y, r, t, e, z, k = sesion(PESOS + 'motion_extractor.onnx').run(None, {'img': x})
        def grados(v): v = np.exp(v - v.max()); return float((v / v.sum() * np.arange(66)).sum() * 3 - 97.5)
        s.giro = grados(p), grados(y), grados(r); s.t = t.copy(); s.t[:, 2] = 0; s.e = e.reshape(21, 3); s.z = float(z[0, 0]); s.k = k.reshape(21, 3)
        s.quieta = s.z * (s.k @ s.rota() + s.e) + s.t
    def rota(s, dp=0, dy=0, dr=0):
        p, y, r = np.radians(np.array(s.giro) + (dp, dy, dr)); c, n = np.cos, np.sin
        X = np.array([[1, 0, 0], [0, c(p), -n(p)], [0, n(p), c(p)]]); Y = np.array([[c(y), 0, n(y)], [0, 1, 0], [-n(y), 0, c(y)]]); Z = np.array([[c(r), -n(r), 0], [n(r), c(r), 0], [0, 0, 1]])
        return (Z @ Y @ X).T
    def postura(s, k):
        x = s.z * k['dz'] * (s.k @ s.rota(k['dp'], k['dy'], k['dr']) + s.e + gesto(**k)) + s.t
        o = s.cose.run(None, {'input': np.concatenate([s.quieta.reshape(1, -1), x.reshape(1, -1)], 1).astype(np.float32)})[0]   # cuello y hombros, sin costura
        x = x + o[0, :63].reshape(21, 3); x[:, :2] += o[0, 63:65]
        return x
    def pinta(s, x, boca=None):
        if boca is not None: x = x + s.z * gesto(**BOCAS[boca])
        e = {'feature_3d': s.rasgos, 'kp_source': s.quieta[None].astype(np.float32), 'kp_driving': x[None].astype(np.float32)}; c = s.c
        a, g = s.s1.run([c['x1'], c['g1']], {i.name: e[i.name] for i in s.s1.get_inputs()})
        e[c['y1']] = s.rejilla.run(None, {'x': a, 'g': g})[0]
        r = s.s2({n: v for n, v in e.items() if n in {q for i in s.s2.inputs for q in i.names}})
        o = s.s3({c['y2']: s.rejilla.run(None, {'x': s.rasgos, 'g': r[c['g2']]})[0], c['sombra']: r[c['sombra']]})['out'][0]
        return Image.fromarray((np.clip(o.transpose(1, 2, 0), 0, 1) * 255).round().astype(np.uint8))
    def en_foto(s, cabeza):
        y, x = np.mgrid[0:LADO, 0:LADO]; b = np.minimum.reduce([x, LADO - 1 - x, y, LADO - 1 - y]); f = s.foto.copy()
        f.paste(cabeza.resize((LADO, LADO), Image.LANCZOS), (X0, Y0), Image.fromarray((suave((b - 4) / 44) * 255).astype(np.uint8))); return f


def muestra(foto, salida):
    c = Cara(foto, os.cpu_count()); momentos = [('calla', 3.5, None), ('calla', 8.5, None), ('habla', 2.2, None), ('piensa', 1.5, None), ('rie', .9, None), ('beso', 1.25, None), ('beso', 2.4, None)] + [('habla', 2.2, i) for i in range(5)]
    hoja = Image.new('RGB', (6 * 360, 2 * 432))
    for i, (n, s, b) in enumerate(momentos): hoja.paste(c.en_foto(c.pinta(c.postura(guion(n)[int(s * FPS)]), b)).crop((X0 - 40, Y0 - 40, X0 + LADO + 40, Y0 + LADO + 140)).resize((360, 432)), (i % 6 * 360, i // 6 * 432))
    hoja.save(salida, quality=90)

def dibuja(foto, parte=0, partes=1):
    if partes > 1 and hasattr(os, 'sched_setaffinity'): os.sched_setaffinity(0, {parte % os.cpu_count()})
    c = Cara(foto, 1 if partes > 1 else os.cpu_count()); tareas = []
    for n in CLIPS:
        os.makedirs(FOTOGRAMAS + n, exist_ok=True)
        for i, k in enumerate(guion(n)): tareas += [(n, i, k, None)] + ([(n, i, k, b) for b in range(5)] if n == 'habla' and i % 2 == 0 else [])   # las bocas, a mitad de ritmo
    for n, i, k, b in tareas[parte::partes]:
        ruta = f'{FOTOGRAMAS}{n}/{0 if b is None else b + 1}_{i:04d}.png'
        if not os.path.exists(ruta): c.pinta(c.postura(k), b).save(ruta + '.png', compress_level=1); os.replace(ruta + '.png', ruta)
    print('Parte', parte, 'terminada')

def monta(salida):
    import imageio_ffmpeg
    os.makedirs(salida, exist_ok=True); bx, by, bw, bh = BOCA
    lee = lambda n, j, i: np.asarray(Image.open(f'{FOTOGRAMAS}{n}/{j}_{i:04d}.png').convert('RGB'))
    for n in CLIPS:
        total = len(guion(n)); ancho, alto = (512 + 2 * bw, 8 + 3 * bh) if n == 'habla' else (512, 512)
        p = subprocess.Popen([imageio_ffmpeg.get_ffmpeg_exe(), '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{ancho}x{alto}', '-r', str(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libvpx-vp9', '-crf', '25', '-b:v', '0', '-g', '48', '-row-mt', '1', '-cpu-used', '3', f'{salida}/{n}.webm'], stdin=subprocess.PIPE)
        bocas = {}
        def de(i):
            if i not in bocas: bocas[i] = [lee(n, j, i)[by:by + bh, bx:bx + bw].astype(np.float32) for j in range(1, 6)]
            return bocas[i]
        for i in range(total):
            f = np.zeros((alto, ancho, 3), np.uint8); f[:512, :512] = lee(n, 0, i)
            if n == 'habla':   # a la derecha, las cinco bocas; las de los fotogramas impares son la media de sus vecinas
                a = i - i % 2; z = min(a + 2, total - 2 + total % 2)
                for j, q in enumerate(de(a) if i % 2 == 0 else [(u + v) / 2 for u, v in zip(de(a), de(z))]):
                    y, x = j // 2 * bh, 512 + j % 2 * bw; f[y:y + bh, x:x + bw] = q.round().astype(np.uint8)
                for viejo in [v for v in bocas if v < a]: del bocas[viejo]
            p.stdin.write(f.tobytes())
        p.stdin.close()
        if p.wait(): sys.exit('ffmpeg ha fallado con ' + n)
        print(n, total, 'fotogramas,', os.path.getsize(f'{salida}/{n}.webm') // 1024, 'KB')


if __name__ == '__main__':
    orden, *resto = sys.argv[1:] or ['']
    if orden == 'modelos': modelos()
    elif orden == 'muestra' and len(resto) == 2: muestra(*resto)
    elif orden == 'dibuja' and resto: dibuja(resto[0], *map(int, resto[1:3]))
    elif orden == 'monta' and len(resto) == 1: monta(resto[0])
    else: sys.exit(__doc__)
