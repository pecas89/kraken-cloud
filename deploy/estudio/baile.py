#!/usr/bin/env python3
"""
Graba a Anastasia de cuerpo entero (levantarse, bailar, sentarse y gestos en la mesa) con una tarjeta gráfica de Google Colab.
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
RIFE = 'https://huggingface.co/Comfy-Org/frame_interpolation/resolve/aa7009be4d1471ea0bac91d6fe4d7e4b637cbbfc/'
PESOS = {
    'diffusion_models/wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors': WAN, 'diffusion_models/wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors': WAN,
    'loras/wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors': WAN, 'loras/wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors': WAN,
    'text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors': WAN, 'vae/wan_2.1_vae.safetensors': WAN, 'frame_interpolation/rife_v4.26.safetensors': RIFE
}
PUERTO = 8188

ELLA = 'the blonde woman with bright blue eyes and long wavy hair, wearing a black turtleneck, a taupe wool blazer and black trousers'
FIN = ' Fixed webcam, no camera movement, no cuts. Photorealistic, natural daylight, realistic skin and hair, smooth natural motion.'
BAILE = f'Webcam video in a bright office. {ELLA} stands on the carpet facing the camera and dances to upbeat latin music. '
MESA = f'Webcam video call. {ELLA} sits at her desk in front of the camera with a keyboard. '
EVITAR = 'camera movement, zoom, cut, text, subtitles, watermark, extra fingers, extra limbs, deformed hands, distorted face, morphing, undressing, other people, static image, blurry'
# nombre: (foto con la que empieza, foto con la que acaba, texto, semilla, rápido)
CLIPS = {
    'levanta': ('pc', 'pie', f'Webcam video in a bright office. {ELLA} sits at her desk, smiles playfully, pushes her chair back, stands up and walks backwards a few steps until she stands in the middle of the office facing the camera.', 11, True),
    'sienta': ('pie', 'pc', f'Webcam video in a bright office. {ELLA} stands in the middle of the office laughing, walks towards the desk, pulls the chair, sits down in front of the camera and rests her hands next to the keyboard, smiling.', 12, True),
    'baile1': ('pie', 'pie', BAILE + 'She does lively salsa steps from side to side, her hips swaying, her shoulders rolling and her arms moving gracefully at chest height. Her hair bounces. She smiles at the camera.', 21, True),
    'baile2': ('pie', 'pie', BAILE + 'She raises both arms, turns around once on the spot with her hair flying, and keeps swaying to the rhythm, laughing at the camera.', 22, True),
    'baile3': ('pie', 'pie', BAILE + 'She snaps her fingers, steps forward and back, shakes her shoulders playfully, points at the camera inviting the viewer to dance and laughs.', 23, True),
    'saluda': ('pc', 'pc', MESA + 'She lights up, lifts one hand from the keyboard, waves hello at the camera with a big smile and puts her hand back on the desk.', 31, True),
    'escucha': ('pc', 'pc', MESA + 'She listens with interest: she leans in a little, tucks a strand of hair behind her ear, nods, smiles with her mouth closed and goes back to her pose.', 32, True),
    'trabaja': ('pc', 'pc', MESA + 'She glances down and types something quickly on the keyboard, looks at the screen, then looks back at the camera and smiles with her mouth closed.', 33, True),
    'besomano': ('pc', 'pc', MESA + 'She smiles tenderly, brings one hand to her lips, blows a kiss to the camera and puts her hand back on the desk.', 34, True),
    'baile1_lento': ('pie', 'pie', None, 41, False),      # los mismos bailes con más pasos: mejor movimiento, tardan unas diez veces más
    'baile3_lento': ('pie', 'pie', None, 43, False)
}


def grafo(nombre, ancho, alto, marcos=81):
    """Los pasos de ComfyUI para un clip. Primero manda el modelo de mucho ruido (el movimiento) y luego el de poco (el detalle)."""
    ini, fin, texto, semilla, rapido = CLIPS[nombre]
    texto = (texto or CLIPS[nombre.split('_')[0]][2]) + FIN
    n = lambda clase, **e: dict(class_type=clase, inputs=e)
    pasos, mitad, cfg = (4, 2, 1.0) if rapido else (20, 10, 3.5)
    g = {
        'clip': n('CLIPLoader', clip_name='umt5_xxl_fp8_e4m3fn_scaled.safetensors', type='wan', device='default'), 'vae': n('VAELoader', vae_name='wan_2.1_vae.safetensors'),
        'si': n('CLIPTextEncode', clip=['clip', 0], text=texto), 'no': n('CLIPTextEncode', clip=['clip', 0], text=EVITAR),
        'ini': n('LoadImage', image=f'{ini}.png'), 'fin': n('LoadImage', image=f'{fin}.png'),
        'plan': n('WanFirstLastFrameToVideo', positive=['si', 0], negative=['no', 0], vae=['vae', 0], width=ancho, height=alto, length=marcos, batch_size=1, start_image=['ini', 0], end_image=['fin', 0])
    }
    for t, f in (('alto', 'high'), ('bajo', 'low')):
        g['m' + t] = n('UNETLoader', unet_name=f'wan2.2_i2v_{f}_noise_14B_fp8_scaled.safetensors', weight_dtype='default')
        if rapido: g['l' + t] = n('LoraLoaderModelOnly', model=['m' + t, 0], lora_name=f'wan2.2_i2v_lightx2v_4steps_lora_v1_{f}_noise.safetensors', strength_model=1.0)
        g['s' + t] = n('ModelSamplingSD3', model=[('l' if rapido else 'm') + t, 0], shift=5.0)
    comun = dict(noise_seed=semilla, steps=pasos, cfg=cfg, sampler_name='euler', scheduler='simple', positive=['plan', 0], negative=['plan', 1])
    g['p1'] = n('KSamplerAdvanced', model=['salto', 0], add_noise='enable', latent_image=['plan', 2], start_at_step=0, end_at_step=mitad, return_with_leftover_noise='enable', **comun)
    g['p2'] = n('KSamplerAdvanced', model=['sbajo', 0], add_noise='disable', latent_image=['p1', 0], start_at_step=mitad, end_at_step=10000, return_with_leftover_noise='disable', **comun)
    g['foto'] = n('VAEDecode', samples=['p2', 0], vae=['vae', 0])
    g['rife'] = n('FrameInterpolationModelLoader', model_name='rife_v4.26.safetensors')
    g['suave'] = n('FrameInterpolate', interp_model=['rife', 0], images=['foto', 0], multiplier=2)      # de 16 a 32 fotogramas por segundo
    g['video'] = n('CreateVideo', images=['suave', 0], fps=32.0)
    g['guarda'] = n('SaveVideo', video=['video', 0], filename_prefix='anastasia/' + nombre, format='mp4', codec='h264')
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
        correr('curl', '-sfL', '--retry', '5', '--retry-all-errors', '-C', '-', '-o', destino + '.medias', origen + ruta); os.replace(destino + '.medias', destino); print('   ', ruta.split('/')[1], flush=True)

def main():
    prueba, (salida, *copia) = '--prueba' in sys.argv, [a for a in sys.argv[1:] if a != '--prueba']; os.makedirs(salida, exist_ok=True)
    if os.path.exists(salida + '/terminado.txt'): os.remove(salida + '/terminado.txt')
    # Si las fotos han cambiado, lo grabado con las viejas no vale
    huella = hashlib.md5(b''.join(open(f'{FOTOS}/anastasia-{f}.jpg', 'rb').read() for f in ('pc', 'pie'))).hexdigest()
    if not any(os.path.exists(c + '/fotos.txt') and open(c + '/fotos.txt').read() == huella for c in [salida, *copia]):
        for n in CLIPS:
            if os.path.exists(f'{salida}/{n}.mp4'): os.remove(f'{salida}/{n}.mp4')
    for c in [salida, *copia]: open(c + '/fotos.txt', 'w').write(huella)
    alto = 1248, 720
    if not prueba:
        try: tarjeta, mb = subprocess.run(['nvidia-smi', '--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], capture_output=True, text=True, check=True).stdout.strip().split('\n')[0].split(', ')
        except (OSError, subprocess.CalledProcessError): sys.exit('Falta la tarjeta gráfica. Menú «Entorno de ejecución» → «Cambiar tipo de entorno de ejecución» → A100 (o L4), guarda y vuelve a darle al botón.')
        print('Tarjeta gráfica:', tarjeta, flush=True)
        if int(mb) < 20000: alto = 832, 480; print('Es pequeña: saldrá con menos nitidez. Con A100 o L4 queda mejor.')
        if int(mb) < 30000:
            for n in [n for n, c in CLIPS.items() if not c[4]]: del CLIPS[n]       # los de muchos pasos tardarían media hora cada uno
    preparar(prueba)
    from PIL import Image
    for f in ('pc', 'pie'): os.makedirs(COMFY + '/input', exist_ok=True); Image.open(f'{FOTOS}/anastasia-{f}.jpg').convert('RGB').resize((alto[1], alto[0]), Image.LANCZOS).save(f'{COMFY}/input/{f}.png')
    print('3/3 Grabando…', flush=True)
    registro = open('/tmp/comfy.log', 'w'); servidor = subprocess.Popen([sys.executable, 'main.py', '--listen', '127.0.0.1', '--port', str(PUERTO), *(['--cpu'] if prueba else [])], cwd=COMFY, stdout=registro, stderr=subprocess.STDOUT)
    try:
        for _ in range(180):
            try: urllib.request.urlopen(f'http://127.0.0.1:{PUERTO}/api/system_stats', timeout=5); break
            except OSError: time.sleep(1)
            if servidor.poll() is not None: sys.exit('El programa de vídeo no arranca:\n' + open('/tmp/comfy.log').read()[-2000:])
        for i, nombre in enumerate(CLIPS, 1):
            destino = f'{salida}/{nombre}.mp4'
            if os.path.exists(destino): print(f'   {i}/{len(CLIPS)} {nombre}: ya estaba', flush=True); continue
            t = time.time(); ident = pedir('/prompt', {'prompt': grafo(nombre, alto[1], alto[0])})['prompt_id']
            if prueba: pedir('/queue', {'delete': [ident]}); print('   ', nombre, 'aceptado'); continue
            while True:
                time.sleep(3); h = pedir('/history/' + ident).get(ident)
                if h and h['status'].get('completed'): break
                if h and h['status'].get('status_str') == 'error': break
                if servidor.poll() is not None: sys.exit('El programa de vídeo se ha parado:\n' + open('/tmp/comfy.log').read()[-2000:])
            f = [x for o in h.get('outputs', {}).values() for l in o.values() if isinstance(l, list) for x in l if isinstance(x, dict) and str(x.get('filename', '')).endswith('.mp4')]
            if not f: print(f'   {i}/{len(CLIPS)} {nombre}: ha fallado', json.dumps(h['status'].get('messages', []))[-900:], flush=True); continue
            shutil.copy(f"{COMFY}/output/{f[0]['subfolder']}/{f[0]['filename']}", destino + '.medias'); os.replace(destino + '.medias', destino)
            for c in copia: shutil.copy(destino, c)
            print(f'   {i}/{len(CLIPS)} {nombre}: listo en {time.time() - t:.0f} s', flush=True)
    finally: servidor.terminate()
    faltan = [c for c in CLIPS if not os.path.exists(f'{salida}/{c}.mp4')]
    if faltan and not prueba: sys.exit('Faltan ' + ', '.join(faltan) + '. Vuelve a tocar el botón para hacer solo esos.')
    open(salida + '/terminado.txt', 'w').write('Listo\n'); print('Terminado. Los vídeos están en', 'tu Google Drive, en la carpeta Anastasia.' if copia else 'la descarga que empieza ahora.')

if __name__ == '__main__': main()
