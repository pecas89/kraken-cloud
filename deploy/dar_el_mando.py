"""Le da a Anastasia (la de las llamadas) la cuenta demo de Pepperstone. Lo lanza Pedro en Cloud Shell, con su cuenta.

  python3 dar_el_mando.py              mira cómo está todo, lo explica y pregunta antes de cambiar nada
  python3 dar_el_mando.py --deshacer   lo deja como estaba

Qué cambia, todo dentro de la máquina kraken-engine y solo si Pedro escribe SI:
  1. La Anastasia v3.1 deja de ABRIR operaciones: se pausan sus mercados con su propio mando, sin pararla. Lo que tiene abierto lo sigue cuidando ella.
  2. La Anastasia de las llamadas usa el mismo permiso de Pepperstone que la v3.1. Se copia dentro de la máquina: aquí no se ve ni sale de allí.
  3. Se enciende su motor.
Antes guarda una copia de lo que toca. No enseña claves.
"""
import base64, json, subprocess, sys, time, urllib.request

MAQUINA = ['kraken-engine', '--zone', 'us-east1-b', '--project', 'kraken-trading-cloud']
SUYA, OTRA = 'https://34-24-255-179.sslip.io/anastasia/estado', 'https://anastasia.34-24-255-179.sslip.io/anastasia/estado'

DENTRO = r'''
import glob, json, os, re, shutil, subprocess, sys, urllib.request
R, QUE = os.environ.get('RAIZ', ''), sys.argv[1]
K, V = R + '/opt/kraken-cloud', R + '/opt/anastasia-cloud'
KENV, COPIA = K + '/functions/.env', '.antes-del-mando'
CLAVES = ['PEPPERSTONE_CLIENT_ID', 'PEPPERSTONE_CLIENT_SECRET', 'PEPPERSTONE_ACCESS_TOKEN', 'PEPPERSTONE_REFRESH_TOKEN', 'PEPPERSTONE_ACCOUNT_ID', 'PEPPERSTONE_ACCOUNT_NUMBER']
def sh(*a):
    return subprocess.run(a, capture_output=True, text=True).stdout.strip()
def lee(p):
    try:
        with open(p, encoding='utf8') as f: return f.read()
    except OSError: return ''
def env(p):
    d = {}
    for l in lee(p).splitlines():
        m = re.match(r'\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$', l)
        if m: d[m[1]] = m[2].strip('"\'')
    return d
def env_otra():
    l = [x.split(' ')[0].lstrip('-') for x in sh('systemctl', 'show', 'anastasia', '-p', 'EnvironmentFiles', '--value').splitlines() if x]
    for p in [R + x for x in l] + [V + x for x in ('/.env', '/functions/.env', '/src/.env', '/config/.env')]:
        if env(p).get('PEPPERSTONE_ACCESS_TOKEN'): return p
    return ''
def escribe(p, texto):          # en el mismo archivo: conserva dueño y permisos
    with open(p, 'r+', encoding='utf8') as f:
        f.write(texto); f.truncate()
def puerto():
    for t in (env(env_otra()).get('PORT'), *(re.findall(r'PORT=(\d+)', sh('systemctl', 'show', 'anastasia', '-p', 'Environment', '--value')))):
        if t and t.isdigit() and t != '10000': return t
    return '10001'
def otra(ruta, cuerpo=None):          # habla con la v3.1 por dentro de la máquina, con su propia clave de mando
    e, cab = env(env_otra()), {'Content-Type': 'application/json'}
    if cuerpo is not None: cab['x-kraken-token'] = e.get('KRAKEN_CEREBRO_TOKEN') or env(KENV).get('KRAKEN_CEREBRO_TOKEN') or ''
    q = urllib.request.Request(f'http://127.0.0.1:{puerto()}{ruta}', None if cuerpo is None else json.dumps(cuerpo).encode(), cab)
    with urllib.request.urlopen(q, timeout=25) as r: return json.load(r)
def activos():
    try: return {a['clave']: bool(a.get('pausado')) for a in otra('/anastasia/estado').get('activos', []) if 'pausado' in a}
    except Exception: return {}
def pausar(claves, si):          # al primer fallo se para: insistir con una clave mala bloquea el mando de la v3.1
    for k in claves:
        try:
            if not otra('/anastasia/activos', {'accion': 'pausar', 'clave': k, 'pausar': si}).get('ok'): return [k]
        except Exception as e: return [f'{k}: {type(e).__name__} {getattr(e, "code", "")}'.strip()]
    return []
def mirar():
    a, o, codigo = env(KENV), env(env_otra()) if env_otra() else {}, '\n'.join(lee(p) for p in glob.glob(V + '/src/**/*.js', recursive=True) + glob.glob(V + '/*.js') + glob.glob(V + '/anastasia/*.js'))
    act = activos()
    marcas = re.findall(r"startsWith\(\s*[\x27\x22]([A-Z_]+)[\x27\x22]\s*\)", codigo)
    m = re.search(r'MemAvailable:\s+(\d+)', lee('/proc/meminfo'))
    return {'kraken': sh('systemctl', 'is-active', 'kraken'), 'otra': sh('systemctl', 'is-active', 'anastasia'), 'apagada': a.get('ANASTASIA_OFF') == '1', 'permiso_otra': bool(o.get('PEPPERSTONE_ACCESS_TOKEN')),
            'mismo_permiso': bool(o.get('PEPPERSTONE_ACCESS_TOKEN')) and a.get('PEPPERSTONE_ACCESS_TOKEN') == o.get('PEPPERSTONE_ACCESS_TOKEN'), 'misma_cuenta': (a.get('PEPPERSTONE_ACCOUNT_ID') or '49442058') == (o.get('PEPPERSTONE_ACCOUNT_ID') or '49442058'),
            'mercados_otra': len(act), 'en_pausa': sum(act.values()), 'clave_otra': bool(env(env_otra()).get('KRAKEN_CEREBRO_TOKEN') or a.get('KRAKEN_CEREBRO_TOKEN')), 'respeta_pausa': bool(re.search(r'!\s*\w+\.pausado|\.pausado\s*\)\s*(?:return|continue)', codigo)), 'pisa_a_ella': any('ANASOLA_'.startswith(x) for x in marcas),
            'codigo_nuevo': 'ANASOLA_' in lee(K + '/functions/bloqueo_pepperstone.js'), 'memoria_mb': int(m[1]) // 1024 if m else None, 'copia': os.path.exists(KENV + COPIA)}
def cambiar():
    o, t, act = env(env_otra()), lee(KENV), activos()
    mal = pausar([k for k, p in act.items() if not p], True)
    if mal or not act or not all(activos().values()):
        pausar([k for k, p in act.items() if not p], False); return {'hecho': False, 'mal': mal[:3]}
    if not os.path.exists(KENV + COPIA):
        shutil.copy2(KENV, KENV + COPIA); x = os.stat(KENV); os.chown(KENV + COPIA, x.st_uid, x.st_gid)
        with open(KENV + COPIA + '.json', 'w') as f: json.dump([k for k, p in act.items() if p], f)      # las que ya estaban en pausa se quedan en pausa al deshacer
    nuevas = {k: o[k] for k in CLAVES if o.get(k)}
    l = [x for x in t.splitlines() if not re.match(r'\s*(?:export\s+)?(?:ANASTASIA_OFF|' + '|'.join(nuevas) + r')\s*=', x)]
    escribe(KENV, '\n'.join(l + [f'{k}={v}' for k, v in nuevas.items()]) + '\n'); sh('systemctl', 'restart', 'kraken'); return {'hecho': True, 'mal': []}
def deshacer():
    if not os.path.exists(KENV + COPIA): return {'hecho': False}
    escribe(KENV, lee(KENV + COPIA)); antes = json.loads(lee(KENV + COPIA + '.json') or '[]')
    sh('systemctl', 'restart', 'kraken'); mal = pausar([k for k in activos() if k not in antes], False)
    for p in (KENV + COPIA, KENV + COPIA + '.json'):
        if os.path.exists(p): os.remove(p)
    return {'hecho': True, 'mal': mal[:3]}
print('RESULTADO ' + json.dumps({'mirar': mirar, 'cambiar': cambiar, 'deshacer': deshacer}[QUE]()))
'''


def dentro(que):
    orden = f"echo {base64.b64encode(DENTRO.encode()).decode()} | base64 -d | sudo python3 - {que}"
    r = subprocess.run(['gcloud', 'compute', 'ssh', *MAQUINA, '--quiet', '--command', orden], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=300)
    for l in r.stdout.splitlines():
        if l.startswith('RESULTADO '):
            return json.loads(l[10:])
    raise RuntimeError((r.stderr.strip().splitlines() or ['la máquina no ha contestado'])[-1][:300])


def ver(url):
    with urllib.request.urlopen(url, timeout=25) as r:
        return json.load(r)


def esperar(que, segundos=150):
    fin = time.time() + segundos
    while time.time() < fin:
        try:
            if que():
                return True
        except Exception:
            pass
        time.sleep(5)
    return False


def main():
    if '--deshacer' in sys.argv:
        r = dentro('deshacer')
        print(('LISTO. Todo como antes: abre la v3.1 y la de las llamadas no opera.' + (f" Pero no he podido quitar la pausa de: {r['mal']}. Mándale a Claude una captura." if r.get('mal') else '')) if r['hecho'] else 'No había nada que deshacer.')
        return
    print('Miro cómo está todo. Todavía no cambio nada. Tarda un minuto...\n', flush=True)
    m = dentro('mirar')
    malas = [t for si, t in ((m['codigo_nuevo'], 'la máquina aún no tiene el código nuevo: espera 5 minutos y repite'), (m['kraken'] == 'active', 'el servicio de las llamadas no está en marcha'), (m['otra'] == 'active', 'la v3.1 no está en marcha'),
                             (m['permiso_otra'], 'no encuentro el permiso de Pepperstone de la v3.1'), (m['misma_cuenta'], 'las dos no apuntan a la misma cuenta'), (m['mercados_otra'] > 0, 'la v3.1 no me dice qué mercados lleva'), (m['clave_otra'], 'no encuentro la clave de mando para pausar la v3.1'),
                             (m['respeta_pausa'], 'no veo que la v3.1 respete su pausa'), (not m['pisa_a_ella'], 'la v3.1 podría cerrar operaciones de la otra')) if not si]
    print('RESUMEN ' + ', '.join(f'{k}={v}' for k, v in m.items()) + '\n')
    if malas:
        sys.exit('NO HE CAMBIADO NADA, porque:\n' + '\n'.join('  - ' + x for x in malas) + '\n\nMándale a Claude una captura de esto.')
    print('Todo está preparado. Si escribes SI:\n  - la v3.1 deja de abrir operaciones (cuida las que tiene)\n  - Anastasia, la de las llamadas, empieza a operar sola en la DEMO\n  - se puede deshacer cuando quieras\n')
    if input('Escribe SI y pulsa Intro: ').strip().lower() not in ('si', 'sí'):
        sys.exit('No he cambiado nada.')
    print('\nLo cambio. Tarda dos o tres minutos. No cierres esta ventana.', flush=True)
    c = dentro('cambiar')
    pausa = c['hecho'] and esperar(lambda: all(a.get('pausado') for a in ver(OTRA)['activos']), 60)
    print(('BIEN   ' if pausa else 'FALLO  ') + 'La v3.1 ya no abre operaciones' + (f": {c['mal']}" if c['mal'] else ''), flush=True)
    if not pausa:
        if c['hecho']:
            dentro('deshacer')
        sys.exit('Lo he dejado todo como estaba. Mándale a Claude una captura de esto.')
    viva = esperar(lambda: (ver(SUYA).get('cuentaPepperstone') or {}).get('ok') and ver(SUYA).get('sola', {}).get('encendida'))
    print(('BIEN   ' if viva else 'FALLO  ') + 'Anastasia está conectada a Pepperstone y encendida', flush=True)
    print('\nLISTO. Anastasia tiene el mando.' if viva else '\nMándale a Claude una captura de esto. Para dejarlo como estaba: python3 mando.py --deshacer')


main()
