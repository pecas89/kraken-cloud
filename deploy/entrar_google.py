"""Activa «Entrar con Google» en la llamada de Anastasia. Se ejecuta en Cloud Shell con la cuenta que va a entrar.

Hace lo mismo que Firebase (Authentication -> Google) y apunta en la VM qué cuenta puede entrar.
Se puede repetir: lo que ya está hecho se salta. No muestra ni pide claves.
"""
import json, re, subprocess, sys, time, urllib.error, urllib.request

PROYECTO = 'kraken-trading-cloud'
DOMINIO = '34-24-255-179.sslip.io'
MAQUINA = ['kraken-engine', '--zone', 'us-east1-b', '--project', PROYECTO]


def gcloud(*a, plazo=240):
    r = subprocess.run(['gcloud', *a], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=plazo)
    if r.returncode:
        raise RuntimeError((r.stderr.strip().splitlines() or ['gcloud ha fallado'])[-1][:300])
    return r.stdout.strip()


def pedir(url, cuerpo=None, metodo=None, token=None):
    cab = {'Content-Type': 'application/json'}
    if token:
        cab.update({'Authorization': 'Bearer ' + token, 'x-goog-user-project': PROYECTO})
    q = urllib.request.Request(url, None if cuerpo is None else json.dumps(cuerpo).encode(), cab, method=metodo)
    try:
        with urllib.request.urlopen(q, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            m = json.load(e)['error']['message']
        except Exception:
            m = ''
        raise RuntimeError(f'{e.code} {m}'[:300]) from None


def google_activo():
    clave = pedir(f'https://{PROYECTO}.web.app/__/firebase/init.json')['apiKey']
    try:
        r = pedir('https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=' + clave,
                  {'providerId': 'google.com', 'continueUri': f'https://{PROYECTO}.firebaseapp.com/__/auth/handler'})
    except RuntimeError as e:
        if re.search('CONFIGURATION_NOT_FOUND|OPERATION_NOT_ALLOWED', str(e)):
            return False
        raise
    return 'accounts.google.com' in r.get('authUri', '')


def activar_google(cuenta, token):
    if google_activo():
        return
    app = pedir(f'https://{PROYECTO}.web.app/__/firebase/init.json')['appId']
    op = pedir('https://firebase.googleapis.com/v1alpha/firebase:provisionFirebaseApp', {
        'appNamespace': app, 'parent': 'projects/' + PROYECTO, 'webInput': {},
        'firebaseAuthInput': {'googleSigninProviderMode': 'PROVIDER_ENABLED',
                              'googleSigninProviderConfig': {'publicDisplayName': 'Anastasia', 'customerSupportEmail': cuenta}}
    }, token=token)
    for _ in range(60):
        if op.get('done'):
            break
        time.sleep(2)
        op = pedir('https://firebase.googleapis.com/v1beta1/' + op['name'], token=token)
    if op.get('error'):
        raise RuntimeError(op['error'].get('message', 'Google no lo ha activado')[:300])
    for _ in range(15):
        if google_activo():
            return
        time.sleep(2)
    raise RuntimeError('Google todavía no lo da por activado')


def autorizar_dominio(token):
    url = f'https://identitytoolkit.googleapis.com/admin/v2/projects/{PROYECTO}/config'
    dominios = pedir(url, token=token).get('authorizedDomains', [])
    if DOMINIO not in dominios:
        pedir(url + '?updateMask=authorizedDomains', {'authorizedDomains': dominios + [DOMINIO]}, 'PATCH', token)


def apuntar_cuenta(cuenta):
    linea = 'ANASTASIA_DUENO_EMAIL=' + cuenta
    gcloud('compute', 'ssh', *MAQUINA, '--quiet', '--command',
           f"F=/opt/kraken-cloud/functions/.env; sudo test -f $F || exit 1; sudo grep -qxF '{linea}' $F && exit 0; "
           f"sudo sed -i '/^ANASTASIA_DUENO_EMAIL=/d' $F && printf '\\n%s\\n' '{linea}' | sudo tee -a $F >/dev/null && sudo systemctl restart kraken")
    for _ in range(30):
        try:
            if pedir(f'https://{DOMINIO}/anastasia/entrada').get('google'):
                return
        except Exception:
            pass
        time.sleep(3)
    raise RuntimeError('El motor no ha respondido a tiempo')


def main():
    cuenta = gcloud('config', 'get-value', 'account').lower()
    if not re.fullmatch(r'[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}', cuenta):
        sys.exit('No hay ninguna cuenta de Google en Cloud Shell. Ciérralo, vuelve a abrirlo y pulsa Autorizar.')
    token = gcloud('auth', 'print-access-token')
    print(f'Cuenta que podrá entrar: {cuenta}\nTarda uno o dos minutos. No cierres esta ventana.\n', flush=True)
    fallos = 0
    for nombre, paso in (('Activar Google en Firebase', lambda: activar_google(cuenta, token)),
                         ('Autorizar la dirección de Anastasia', lambda: autorizar_dominio(token)),
                         ('Apuntar tu cuenta en el servidor', lambda: apuntar_cuenta(cuenta))):
        try:
            paso()
            print('BIEN   ' + nombre, flush=True)
        except Exception as e:
            fallos += 1
            print(f'FALLO  {nombre}: {e}', flush=True)
    print('\nMándale a Claude una captura de esto.' if fallos else f'\nLISTO. Abre en Chrome https://{DOMINIO}/llamada y pulsa Entrar con Google.')


main()
