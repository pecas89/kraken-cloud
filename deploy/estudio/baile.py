#!/usr/bin/env python3
"""
Graba lo que Anastasia sabe hacer con el cuerpo (public/assets/anastasia-gestos.json) con una tarjeta gráfica de Google Colab.
Lo lanza deploy/estudio/baile.ipynb. Usa Wan 2.2 I2V 14B y Wan2.2-Lightning (Apache 2.0) y RIFE (MIT), a través de ComfyUI (GPL).

Cada clip empieza y acaba en una de las dos fotos (anastasia-pc.jpg sentada, anastasia-pie.jpg de pie), así se enlazan sin corte.
Se puede parar y volver a lanzar: los clips que ya están en la carpeta de salida no se repiten.
   python baile.py <carpeta de salida> [carpeta de Drive] [--prueba]      --prueba: comprueba los pasos sin dibujar nada
"""
import hashlib, json, os, shutil, subprocess, sys, time, urllib.error, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
FOTOS = os.path.join(AQUI, '..', '..', 'public', 'assets')
COMFY = os.environ.get('COMFY', '/content/ComfyUI')
VERSION_COMFY = '934c2c68a64adcc0e4b7dce23a1fb3f203704556'
WAN = 'https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/5df3a4a3ed0628002308022198249dbbbd045d09/split_files/'
LIGERO = 'https://huggingface.co/lightx2v/Wan2.2-Distill-Loras/resolve/57adea585d1d21085e2dfc91ce3c7b646cdd9345/'      # dibuja en 4 pasos en vez de 40
RIFE = 'https://huggingface.co/Comfy-Org/frame_interpolation/resolve/aa7009be4d1471ea0bac91d6fe4d7e4b637cbbfc/'
PESOS = {
    'diffusion_models/wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors': WAN, 'diffusion_models/wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors': WAN,
    'loras/wan2.2_i2v_A14b_high_noise_lora_rank64_lightx2v_4step_1022.safetensors': LIGERO, 'loras/wan2.2_i2v_A14b_low_noise_lora_rank64_lightx2v_4step_1022.safetensors': LIGERO,
    'text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors': WAN, 'vae/wan_2.1_vae.safetensors': WAN, 'frame_interpolation/rife_v4.26.safetensors': RIFE
}
PUERTO = 8188

ROPA = {'': 'a black turtleneck, a taupe wool blazer and black trousers', '-rojo': 'an elegant deep red long-sleeved knit dress', '-noche': 'an elegant black long-sleeved evening dress and pearl earrings', '-jersey': 'an oversized cream cable-knit sweater and blue jeans', '-salon': 'a soft beige knitted lounge set with long sleeves'}
EN_EL_SALON = ['abrazo', 'besomano', 'acurruca', 'susurra', 'corazon', 'carcajada', 'duerme', 'guino', 'saluda', 'escucha']      # sentada en el sofá, de noche
CON_TODO = ['levanta', 'sienta', 'saluda', 'vuelta', 'salsa1', 'salsa2']      # lo que se graba también con la ropa que no es el abrigo
FIN = ' Fixed webcam, no camera movement, no cuts. Photorealistic, natural daylight, realistic skin and hair, smooth natural motion.'
FIN_NOCHE = FIN.replace('natural daylight', 'warm firelight')
EVITAR = 'camera movement, zoom, cut, text, subtitles, watermark, extra fingers, extra limbs, deformed hands, distorted face, morphing, undressing, other people, static image, blurry'
# nombre: (foto con la que empieza, foto con la que acaba o None, texto, semilla, movido). Si empieza por @, sigue donde acabó ese otro clip.
# Con la misma foto al principio y al final, el gesto sale corto y se queda quieta: por eso los bailes van en cadena y solo el último vuelve a la foto.
CLIPS = {}
def _clips(r):
    ella = 'the blonde woman with bright blue eyes and long wavy hair, wearing ' + ROPA[r]; pc, pie = 'pc' + r, 'pie' + r; oficina = f'Webcam video in a bright office. {ella} '
    yield 'levanta', (pc, pie, oficina + 'sits at her desk, smiles playfully, pushes her chair back, stands up and walks backwards a few steps until she stands in the middle of the office facing the camera.', 11, False)
    yield 'sienta', (pie, pc, oficina + 'stands in the middle of the office laughing, walks towards the desk, pulls the chair, sits down in front of the camera and rests her hands next to the keyboard, smiling.', 12, False)
    for g in sorted(json.load(open(os.path.join(FOTOS, 'anastasia-gestos.json'))).values(), key=lambda g: not g.get('musica')):      # el baile, primero
        if g.get('sitio') and r != '-' + g['sitio']: continue
        de_pie = g['de'] == 'pie'; foto = pie if de_pie else pc
        sitio = oficina + 'stands on the carpet behind her desk, facing the camera. ' if de_pie else f'Webcam video call. {ella} sits at her desk in front of the camera with a keyboard. '
        if r == '-salon': sitio = f'Cosy video of a quiet evening at home. {ella} sits on a big cream sofa with a throw over her lap, by the fireplace, in warm dim light, looking at the camera. '
        for n, (texto, semilla, *o) in g['clips'].items():
            if r == '-salon':
                for a, b in (('puts her hands back on the desk', 'puts her hands back on her lap'), ('puts her hand back on the desk', 'puts her hand back on her lap'), ('with her hands on the desk', 'with her hands on her lap'), ('rests her hands on the desk', 'rests her hands on her lap'), ('Her hands stay on the desk', 'Her hands stay on her lap'), ('from the keyboard', 'from her lap')): texto = texto.replace(a, b)
            o = o[0] if o else {}
            yield n, ('@' + o['desde'] + r if 'desde' in o else foto, None if o.get('hasta') == 'libre' else foto, sitio + ('She dances to upbeat latin music. ' if g.get('musica') else '') + texto, semilla, o.get('movido', False))
for _r in ROPA:      # primero todo con el abrigo; después, lo principal con cada conjunto
    CLIPS.update({n + _r: c for n, c in _clips(_r) if not _r or n in (EN_EL_SALON if _r == '-salon' else CON_TODO)})


def grafo(nombre, ancho, alto, marcos=81):
    """Los pasos de ComfyUI para un clip."""
    ini, fin, texto, semilla, movido = CLIPS[nombre]; texto += FIN_NOCHE if nombre.endswith('-salon') else FIN
    n = lambda clase, **e: dict(class_type=clase, inputs=e)
    g = {
        'clip': n('CLIPLoader', clip_name='umt5_xxl_fp8_e4m3fn_scaled.safetensors', type='wan', device='default'), 'vae': n('VAELoader', vae_name='wan_2.1_vae.safetensors'),
        'si': n('CLIPTextEncode', clip=['clip', 0], text=texto), 'no': n('CLIPTextEncode', clip=['clip', 0], text=EVITAR),
        'ini': n('LoadImage', image=ini.strip('@') + '.png'),
        'plan': n('WanFirstLastFrameToVideo', positive=['si', 0], negative=['no', 0], vae=['vae', 0], width=ancho, height=alto, length=marcos, batch_size=1, start_image=['ini', 0])
    }
    if fin: g['fin'] = n('LoadImage', image=f'{fin}.png'); g['plan']['inputs']['end_image'] = ['fin', 0]
    for t, f in (('alto', 'high'), ('bajo', 'low')):
        g['m' + t] = n('UNETLoader', unet_name=f'wan2.2_i2v_{f}_noise_14B_fp8_scaled.safetensors', weight_dtype='default')
        g['l' + t] = n('LoraLoaderModelOnly', model=['m' + t, 0], lora_name=f'wan2.2_i2v_A14b_{f}_noise_lora_rank64_lightx2v_4step_1022.safetensors', strength_model=1.0)
        g['s' + t] = n('ModelSamplingSD3', model=['l' + t, 0], shift=5.0)
    # Primero manda el modelo de mucho ruido (el movimiento) y luego el de poco (el detalle). «movido»: los dos primeros pasos sin la versión ligera, que quita movimiento
    pasos, corte, libres = (6, 3, 2) if movido else (4, 2, 0)
    comun = dict(noise_seed=semilla, steps=pasos, sampler_name='euler', scheduler='simple', positive=['plan', 0], negative=['plan', 1]); previo = ['plan', 2]
    def paso(clave, modelo, desde, hasta, cfg=1.0):
        nonlocal previo
        g[clave] = n('KSamplerAdvanced', model=[modelo, 0], add_noise='disable' if desde else 'enable', latent_image=previo, start_at_step=desde, end_at_step=hasta, return_with_leftover_noise='enable' if hasta < pasos else 'disable', cfg=cfg, **comun); previo = [clave, 0]
    if libres: g['puro'] = n('ModelSamplingSD3', model=['malto', 0], shift=5.0); paso('p0', 'puro', 0, libres, 3.5)
    paso('p1', 'salto', libres, corte); paso('p2', 'sbajo', corte, pasos)
    g['foto'] = n('VAEDecode', samples=previo, vae=['vae', 0])
    g['rife'] = n('FrameInterpolationModelLoader', model_name='rife_v4.26.safetensors')
    g['suave'] = n('FrameInterpolate', interp_model=['rife', 0], images=['foto', 0], multiplier=2)      # de 16 a 32 fotogramas por segundo
    g['video'] = n('CreateVideo', images=['suave', 0], fps=32.0)
    g['guarda'] = n('SaveVideo', video=['video', 0], filename_prefix='anastasia/' + nombre, format='mp4', codec='h264')
    g['ultima'] = n('ImageFromBatch', image=['foto', 0], batch_index=marcos - 1, length=1); g['sigue'] = n('SaveImage', images=['ultima', 0], filename_prefix='anastasia/' + nombre)
    return g

def correr(*orden, **k): subprocess.run(orden, check=True, **k)
def pedir(ruta, datos=None):
    r = urllib.request.Request(f'http://127.0.0.1:{PUERTO}/api{ruta}', data=json.dumps(datos).encode() if datos else None, headers={'Content-Type': 'application/json'})
    try: return json.loads(urllib.request.urlopen(r, timeout=30).read() or b'{}')
    except urllib.error.HTTPError as e: sys.exit('ComfyUI no acepta el pedido: ' + e.read().decode()[:3000])

def preparar(prueba):
    if not os.path.exists(COMFY):
        print('1/3 Instalando el programa de vídeo…', flush=True)
        correr('git', 'init', '-q', COMFY); correr('git', '-C', COMFY, 'fetch', '-q', '--depth', '1', 'https://github.com/comfyanonymous/ComfyUI', VERSION_COMFY); correr('git', '-C', COMFY, 'checkout', '-q', 'FETCH_HEAD')
        otros = [l for l in open(COMFY + '/requirements.txt') if not l.startswith('torch') or l.startswith('torchsde')]      # la de Colab ya trae PyTorch con su tarjeta
        open('/tmp/requisitos.txt', 'w').writelines(otros); correr(sys.executable, '-m', 'pip', 'install', '-q', '-r', '/tmp/requisitos.txt')
    print('2/3 Descargando el modelo (38 GB, solo la primera vez)…', flush=True)
    for ruta, origen in PESOS.items():
        destino = f'{COMFY}/models/{ruta}'; os.makedirs(os.path.dirname(destino), exist_ok=True)
        if os.path.exists(destino): continue
        if prueba: open(destino, 'w').close(); continue
        correr('curl', '-sfL', '--retry', '5', '--retry-all-errors', '-C', '-', '-o', destino + '.medias', origen + (ruta if origen != LIGERO else ruta.split('/')[1])); os.replace(destino + '.medias', destino); print('   ', ruta.split('/')[1], flush=True)

def main():
    prueba, (salida, *copia) = '--prueba' in sys.argv, [a for a in sys.argv[1:] if a != '--prueba']; os.makedirs(salida, exist_ok=True)
    if os.path.exists(salida + '/terminado.txt'): os.remove(salida + '/terminado.txt')
    # Si las fotos han cambiado, lo grabado con las viejas no vale
    huella = hashlib.md5(b''.join(open(f'{FOTOS}/anastasia-{f}.jpg', 'rb').read() for f in ('pc', 'pie'))).hexdigest()
    if not any(os.path.exists(c + '/fotos.txt') and open(c + '/fotos.txt').read() == huella for c in [salida, *copia]):
        for n in CLIPS:
            if os.path.exists(f'{salida}/{n}.mp4'): os.remove(f'{salida}/{n}.mp4')
    for c in [salida, *copia]: open(c + '/fotos.txt', 'w').write(huella)
    for c in copia:      # lo que se grabó sin Drive también se guarda allí
        for f in os.listdir(salida):
            if f.endswith(('.mp4', '.png')) and not os.path.exists(f'{c}/{f}'): shutil.copy(f'{salida}/{f}', c); print('   Guardado en Drive:', f, flush=True)
    alto = 1248, 720
    if not prueba:
        try: tarjeta, mb = subprocess.run(['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], capture_output=True, text=True, check=True).stdout.strip().split('\n')[0].split(', ')
        except (OSError, subprocess.CalledProcessError): sys.exit('Falta la tarjeta gráfica. Menú «Entorno de ejecución» → «Cambiar tipo de entorno de ejecución» → A100 (o L4), guarda y vuelve a darle al botón.')
        print('Tarjeta gráfica:', tarjeta, flush=True)
        if int(mb) < 20000: alto = 832, 480; print('Es pequeña: saldrá con menos nitidez. Con A100 o L4 queda mejor.')
    preparar(prueba)
    from PIL import Image
    for f in [a + r for r in ROPA for a in ('pc', 'pie') if os.path.exists(f'{FOTOS}/anastasia-{a}{r}.jpg')]: os.makedirs(COMFY + '/input', exist_ok=True); Image.open(f'{FOTOS}/anastasia-{f}.jpg').convert('RGB').resize((alto[1], alto[0]), Image.LANCZOS).save(f'{COMFY}/input/{f}.png')
    print('3/3 Grabando…', flush=True); subprocess.run(['pkill', '-f', f'main.py --listen 127.0.0.1 --port {PUERTO}']); time.sleep(1)      # por si quedó uno de la vez anterior
    registro = open('/tmp/comfy.log', 'w'); servidor = subprocess.Popen([sys.executable, 'main.py', '--listen', '127.0.0.1', '--port', str(PUERTO), *(['--cpu'] if prueba else [])], cwd=COMFY, stdout=registro, stderr=subprocess.STDOUT)
    try:
        for _ in range(180):
            try: urllib.request.urlopen(f'http://127.0.0.1:{PUERTO}/api/system_stats', timeout=5); break
            except OSError: time.sleep(1)
            if servidor.poll() is not None: sys.exit('El programa de vídeo no arranca:\n' + open('/tmp/comfy.log').read()[-2000:])
        for i, nombre in enumerate(CLIPS, 1):
            destino = f'{salida}/{nombre}.mp4'
            if os.path.exists(destino): print(f'   {i}/{len(CLIPS)} {nombre}: ya estaba', flush=True); continue
            sigue = CLIPS[nombre][0].startswith('@') and CLIPS[nombre][0][1:]
            if sigue:
                f = f'{salida}/{sigue}.png'
                if prueba: f = f'{COMFY}/input/pie.png'
                elif not os.path.exists(f): print(f'   {i}/{len(CLIPS)} {nombre}: falta {sigue}', flush=True); continue
                shutil.copy(f, f'{COMFY}/input/{sigue}.png')
            t = time.time(); ident = pedir('/prompt', {'prompt': grafo(nombre, alto[1], alto[0])})['prompt_id']
            if prueba: pedir('/queue', {'delete': [ident]}); print('   ', nombre, 'aceptado'); continue
            while True:
                time.sleep(3); h = pedir('/history/' + ident).get(ident)
                if h and h['status'].get('completed'): break
                if h and h['status'].get('status_str') == 'error': break
                if servidor.poll() is not None: sys.exit('El programa de vídeo se ha parado:\n' + open('/tmp/comfy.log').read()[-2000:])
            hechos = [x for o in h.get('outputs', {}).values() for l in o.values() if isinstance(l, list) for x in l if isinstance(x, dict) and x.get('type') == 'output']
            f, foto = ([x for x in hechos if x['filename'].endswith(e)] for e in ('.mp4', '.png'))
            if foto and any(c[0] == '@' + nombre for c in CLIPS.values()):
                for c in [salida, *copia]: shutil.copy(f"{COMFY}/output/{foto[0]['subfolder']}/{foto[0]['filename']}", f'{c}/{nombre}.png')
            if not f: print(f'   {i}/{len(CLIPS)} {nombre}: ha fallado', json.dumps(h['status'].get('messages', []))[-900:], flush=True); continue
            shutil.copy(f"{COMFY}/output/{f[0]['subfolder']}/{f[0]['filename']}", destino + '.medias'); os.replace(destino + '.medias', destino)
            for c in copia: shutil.copy(destino, c)
            print(f'   {i}/{len(CLIPS)} {nombre}: listo en {time.time() - t:.0f} s', flush=True)
    finally: servidor.terminate()
    faltan = [c for c in CLIPS if not os.path.exists(f'{salida}/{c}.mp4')]
    if faltan and not prueba: sys.exit('Faltan ' + ', '.join(faltan) + '. Vuelve a tocar el botón para hacer solo esos.')
    open(salida + '/terminado.txt', 'w').write('Listo\n'); print('Terminado. Los vídeos están en', 'tu Google Drive, en la carpeta Anastasia.' if copia else 'la descarga que empieza ahora.')

if __name__ == '__main__': main()
