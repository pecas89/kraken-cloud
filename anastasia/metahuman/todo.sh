#!/usr/bin/env bash
# Hace a Anastasia y mete la casa en Unreal. Se ejecuta DENTRO de la máquina valentina-3d, ya encendida y con tarjeta. No enciende ni apaga nada.
#   bash anastasia/metahuman/todo.sh persona   de la mujer de Epic a Anastasia. Es el BORRADOR del editor: no sirve para juzgar cómo queda
#   bash anastasia/metahuman/todo.sh prueba    la que decide: piel buena y huesos de Epic, calidad de cine, retrato y medida del parecido. Pedro tiene que haber entrado en Epic
#   bash anastasia/metahuman/todo.sh casa      la casa en un nivel, con Anastasia dentro si ya está hecha
#   bash anastasia/metahuman/todo.sh ligera    si la prueba convence, la versión para moverse por la casa
# Se puede repetir: lo que ya está hecho no se rehace. Para rehacer un paso, borrar su .json en /opt/valentina/anastasia.
set -uo pipefail
QUE=${1:-}; [[ $QUE =~ ^(persona|prueba|casa|ligera)$ ]] || { sed -n '2,7p' "$0"; exit 2; }
AQUI=$(cd "$(dirname "$0")" && pwd); P=${PROYECTO:-/opt/valentina}; T=$P/anastasia; PY=${PY:-/opt/anastasia-py}; IMG=${IMG:-ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4}
UE=/home/ue4/UnrealEngine/Engine/Binaries/Linux/UnrealEditor-Cmd; ICD=/proyecto/icd_egl.json

# Uno cada vez: dos Unreal a la vez no caben en la memoria de la tarjeta y se estropearían los archivos
exec 9>/tmp/unreal-turno; flock -n 9 || { echo 'Ya hay otro trabajo de Anastasia en marcha.' >&2; exit 3; }
if sudo docker ps --format '{{.Image}}' | grep -q unreal-engine; then echo 'El otro chat está usando Unreal ahora mismo. No toco nada: vuelve a lanzarlo cuando acabe.' >&2; exit 3; fi
[[ -f $P/Valentina.uproject ]] || { echo "No encuentro $P/Valentina.uproject" >&2; exit 4; }
nvidia-smi >/dev/null 2>&1 || { echo 'La máquina no tiene tarjeta gráfica ahora. Sin ella no salen las fotos.' >&2; exit 4; }

sudo mkdir -p "$T"; sudo chown "$(id -u)" "$T"; chmod 777 "$T"; cp "$AQUI"/{ue_anastasia.py,ue_casa.py,cara.py,ficha.json,frente.jpg,trescuartos.jpg,melena.jpg} "$T"/
# Vulkan: el archivo que trae la imagen lleva una versión de cuatro números y Unreal lo descarta (lo descubrió el otro chat)
[[ -f $P/icd_egl.json ]] || echo '{"file_format_version":"1.0.1","ICD":{"library_path":"libEGL_nvidia.so.0","api_version":"1.4.300"}}' | sudo tee "$P/icd_egl.json" >/dev/null

# Si las fotos han cambiado, la cara se vuelve a calcular entera
SUMA=$(cat "$AQUI"/{frente,trescuartos,melena}.jpg | sha256sum | cut -c1-16); if [[ $(cat "$T/fotos.suma" 2>/dev/null) != "$SUMA" ]]; then rm -f "$T"/{elegida.txt,cara.v,cara_piezas.json,cara.json,carta.json,colores.json,aspecto.json,nube.json,cine.json,retrato.json,monta.json}; echo "$SUMA" > "$T/fotos.suma"; fi

bien() { python3 -c "import json,sys; sys.exit(0 if json.load(open('$T/$1.json')).get('fin') is True else 1)" 2>/dev/null; }
fallos() { python3 - "$T/$1.json" <<'X'
import json,sys
try: d=json.load(open(sys.argv[1]))
except Exception: print('   Unreal no llegó a escribir nada'); sys.exit()
for k,v in d.items():
    if k.startswith('error') or (isinstance(v,dict) and 'error' in v): print('   ',k,'->',str(v)[-260:].replace('\n',' '))
if 'fin' not in d: print('    se cayó en:',list(d)[-1])
X
}
unreal() { # unreal <programa> <nombre del json> <minutos>
  local t0=$SECONDS modo=(-ExecutePythonScript="/proyecto/anastasia/$1" -RenderOffscreen) placa=() mas=()
  case $2 in      # con tarjeta solo lo que saca fotos; así trabaja también el otro chat, y sabemos que va
    copias) modo=(-run=pythonscript -script="/proyecto/anastasia/$1" -nullrhi);;
    caras|base|cara) modo+=(-nullrhi);;
    *) modo+=(-vulkan); placa=(--gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=$ICD -e VK_DRIVER_FILES=$ICD);;
  esac
  [[ $2 == nube && -d $P/epic_sesion ]] && mas=(--network host -v "$P/epic_sesion":/home/ue4/.config/Epic)      # la sesión de Epic que Pedro abrió con valentina/maquina/epic.sh; no sale de la máquina
  true; echo "== $2"; sudo docker rm -f anastasia-unreal >/dev/null 2>&1
  sudo timeout "$(( $3 * 60 ))" docker run --rm --name anastasia-unreal "${placa[@]}" "${mas[@]}" -e "UE-LocalDataCachePath=/proyecto/DDC" -v "$P":/proyecto "$IMG" \
    "$UE" /proyecto/Valentina.uproject "${modo[@]}" -unattended -nosplash -nosound -stdout -FullStdOutLogOutput > "$T/$2.log" 2>&1
  sudo docker rm -f anastasia-unreal >/dev/null 2>&1; echo "   $(( (SECONDS - t0) / 60 )) min"; fallos "$2"; bien "$2"
}
paso() { # paso <nombre> <minutos> [intentos]
  bien "$1" && { echo "== $1: ya estaba"; return 0; }
  for _ in $(seq "${3:-1}"); do echo "$1" > "$T/paso.txt"; unreal ue_anastasia.py "$1" "$2" && return 0; done; return 1
}
python_cara() { # el programa que mide caras, fuera de Unreal
  if [[ ! -x $PY/bin/python ]]; then sudo apt-get update -qq; sudo apt-get install -y -qq python3-venv libegl1 libgles2 >/dev/null; sudo mkdir -p "$PY"; sudo chown "$(id -u)" "$PY"; python3 -m venv "$PY" && "$PY/bin/pip" install -q mediapipe scipy pillow numpy onnxruntime; fi
  [[ -s $PY/puntos.task ]] || curl -sSfL -o "$PY/puntos.task" https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task
  "$PY/bin/python" "$T/cara.py" "$@" 2>&1 | grep -v '^[WIE][0-9]\{4\}\|^INFO'; return "${PIPESTATUS[0]}"
}
para() { # deja un informe corto que sí se puede guardar en el proyecto: sin archivos de Epic
  { echo "# Parado en: $1 ($(date -u +%FT%TZ))"; fallos "$1"; grep -anE -A22 'Critical error|Assertion failed|Unhandled Exception|Fatal error' "$T/$1.log" 2>/dev/null | cut -c1-220 | head -60; } | tee "$T/informe.txt" >&2; echo "Informe: $T/informe.txt" >&2; exit 1
}

if [[ $QUE == persona ]]; then
  if [[ ! -s $T/elegida.txt ]]; then
    paso copias 15 || para copias
    paso caras 25 6 || ls "$T"/mujeres/*.v >/dev/null 2>&1 || para caras      # si Unreal se cae con una, sigue con la siguiente
    python_cara elige "$T/mujeres" "$T/frente.jpg" "$T/trescuartos.jpg" "$PY/puntos.task" || para elige
  fi
  echo "Parto de: $(cat "$T/elegida.txt")"
  E=$(cat "$T/elegida.txt"); cp "$T/mujeres/$E.v" "$T/mujer.v"; cp "$T/mujeres/$E.i" "$T/mujer.i"
  paso base 20 || para base
  [[ -s $T/cara.v ]] || python_cara moldea "$T/mujer" "$T/frente.jpg" "$T/trescuartos.jpg" "$PY/puntos.task" "$T/cara" || para moldea
  paso cara 20 || para cara
  if [[ ! -s $T/colores.json ]]; then paso carta 30; python_cara colores "$T/carta" "$T/frente.jpg" "$T/melena.jpg" "$PY/puntos.task" || echo '   uso los colores de ficha.json'; fi
  paso aspecto 30 || para aspecto
  "$PY/bin/python" - "$T" <<'X'
import sys; from PIL import Image; T=sys.argv[1]; ns=['frente','trescuartos','perfil','cuerpo']; h=900; fs=[Image.open(f'{T}/frente.jpg').convert('RGB')]
for n in ns:
    try: fs.append(Image.open(f'{T}/fotos/anastasia_{n}.png').convert('RGB'))
    except Exception: pass
fs=[f.resize((round(f.width*h/f.height),h)) for f in fs]; s=Image.new('RGB',(sum(f.width for f in fs),h)); x=0
for f in fs: s.paste(f,(x,0)); x+=f.width
s.save(f'{T}/resultado.jpg',quality=92)
X
  echo "Lista. Mirar: $T/resultado.jpg (a la izquierda la foto de verdad; después, la de Unreal) y $T/cara.png"
elif [[ $QUE == casa ]]; then
  cp "$AQUI/../../deploy/estudio/casa3d/casa-unreal.glb" "$T/"; "$PY/bin/python" -c "from PIL import Image; Image.open('$AQUI/../../public/assets/casa3d/ciudad.webp').convert('RGB').save('$T/ciudad.png')" 2>/dev/null || { python_cara >/dev/null; "$PY/bin/python" -c "from PIL import Image; Image.open('$AQUI/../../public/assets/casa3d/ciudad.webp').convert('RGB').save('$T/ciudad.png')"; }
  unreal ue_casa.py casa 45 || para casa
  echo "Lista. Mirar: $T/casa/*.png"
elif [[ $QUE == prueba ]]; then
  bien aspecto || { echo 'Antes va «persona».' >&2; exit 5; }
  [[ -d $P/epic_sesion ]] || { echo 'Antes, Pedro tiene que entrar en Epic: valentina/maquina/epic.sh (rama del otro chat).' >&2; exit 5; }
  paso nube 40 || para nube; paso cine 40 || para cine; paso retrato 25 || para retrato
  A=$PY/arcface.onnx; [[ -s $A ]] || curl -sSfL -o "$A" https://huggingface.co/public-data/insightface/resolve/main/models/buffalo_l/w600k_r50.onnx
  echo '4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43  '"$A" | sha256sum -c --quiet || para retrato
  "$PY/bin/pip" install -q onnxruntime; python_cara parecido "$PY/puntos.task" "$A" "$T/melena.jpg" "$T"/retrato/cine_{cerca,frente,trescuartos}.png | tee "$T/parecido.txt"
  echo "Mirar: $T/retrato/cine_*.png. Por debajo de 0,5 no es ella: enseñárselo a Pedro igualmente, con el número, y no gastar más sin su permiso."
else
  paso monta 40 || para monta; echo 'Montada.'
fi
