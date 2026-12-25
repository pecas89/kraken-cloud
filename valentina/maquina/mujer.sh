#!/usr/bin/env bash
# Hace a Valentina a partir de una mujer de Epic, de principio a fin. Se ejecuta en la máquina, con sudo y en segundo plano.
#   mujer.sh [NOMBRE] [PESO]    sin nombre usa la más parecida según base/compara.json. PESO: cuánto manda el volumen de la cabeza 3D (0.3)
# Va contando los pasos en /var/tmp/mujer.txt y al acabar crea /var/tmp/mujer.fin. Las fotos quedan en base/foto_*.png
set -uo pipefail
V=/opt/valentina; B=$V/base; T=/var/tmp/mujer.txt; IMG=ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4; UE=/home/ue4/UnrealEngine/Engine/Binaries/Linux/UnrealEditor-Cmd; PY=$V/py/bin/python; PESO=${2:-0.3}
rm -f "$T" /var/tmp/mujer.fin; exec >> "$T" 2>&1
( while [ ! -f /var/tmp/mujer.fin ]; do rm -f /run/valentina-reposo; sleep 60; done ) &
fin() { echo "== FIN: $1 $(date +%T)"; rm -f /run/valentina-reposo; touch /var/tmp/mujer.fin; exit "${2:-0}"; }
ue() {   # ue PROGRAMA minutos con|sin [más opciones]: abre el editor completo, con tarjeta o sin ella
  local p=$1 m=$2 g=$3; shift 3; local d=() o=(-nullrhi)
  if [ "$g" = con ]; then d=(--gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=/proyecto/icd_egl.json -e VK_DRIVER_FILES=/proyecto/icd_egl.json); o=(-vulkan); fi
  echo "== $p $(date +%T)"; docker rm -f "valentina-$p" >/dev/null 2>&1
  timeout "${m}m" docker run --rm --name "valentina-$p" "${d[@]}" -e UE-LocalDataCachePath=/proyecto/DDC -v "$V:/proyecto" "$IMG" "$UE" /proyecto/Valentina.uproject "-ExecutePythonScript=/proyecto/$p.py" "$@" -unattended -nosplash "${o[@]}" -RenderOffscreen -nosound -stdout -FullStdOutLogOutput > "/var/tmp/valentina-$p.log" 2>&1
  local r=$?; echo "   salida $r"; [ $r -eq 0 ] || grep -anE -A25 'Critical error' "/var/tmp/valentina-$p.log" | cut -c1-200 | head -30; return $r
}
yo() { sudo -u '#1000' env HOME=/tmp "$@" 2>&1 | grep -vE '^INFO|^[WI]0000|XNNPACK|^Exception ignored|SHUTTING_DOWN'; return "${PIPESTATUS[0]}"; }
N=${1:-$($PY -c "import json;print(json.load(open('$B/compara.json'))['orden'][0][0])")} || fin 'no sé qué mujer usar' 1
[ -n "$N" ] || fin 'no sé qué mujer usar' 1
echo "mujer: $N   peso: $PESO"; echo "$N" > $B/elegida.txt; rm -f $B/mujer.v $B/ruta.txt $B/foto*.png; chown 1000:1000 $B/elegida.txt
ue ue_base_mujer 12 sin; [ -s $B/mujer.v ] && [ -s $B/ruta.txt ] || fin 'no pude sacar la cara de la mujer: mira base_mujer.json' 1
cd $V/estudio || fin 'falta la carpeta estudio' 1
yo $PY moldea.py $B/mujer cabeza.npz face.task $B/cara "$PESO" || fin 'moldea falló' 1
ue ue_cara 12 sin -SacaMalla; [ -s $B/valentina.v ] || fin 'no salió la malla' 1
yo $PY ensena.py $B $B/resultado.png; yo $PY piel.py $B foto.png face.task $B/tex/Face_0_Basecolor.png $B/piel.png || fin 'piel falló' 1
ue ue_viste 30 con; ls $B/foto_*_25.png >/dev/null 2>&1 && fin bien || fin 'no hay fotos' 1
