#!/usr/bin/env bash
# Hace a Valentina a partir de sus fotos de carné: estudio/frente.png y estudio/tres.png para la forma, y estudio/mate.png, sin brillos, para la piel. En la máquina, con tarjeta, con sudo y en segundo plano.
#   hazla.sh [MUJER ...]    una versión por cada mujer de Epic que se le diga; sin decir nada, Ada y Sunita
# Los pasos van en /var/tmp/hazla.txt; al acabar crea /var/tmp/hazla.fin. Cada versión deja sus fotos en base/cand/<MUJER>/
set -uo pipefail
V=/opt/valentina; B=$V/base; T=/var/tmp/hazla.txt; IMG=ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4; UE=/home/ue4/UnrealEngine/Engine/Binaries/Linux/UnrealEditor-Cmd; PY=$V/py/bin/python
[ $# -gt 0 ] || set -- Ada Sunita
if [ -n "$(docker ps -q)" ]; then echo 'Hay otro Unreal trabajando: no toco nada.' >&2; exit 3; fi
rm -f "$T" /var/tmp/hazla.fin; exec >> "$T" 2>&1
( while [ ! -f /var/tmp/hazla.fin ]; do rm -f /run/valentina-reposo; sleep 60; done ) &
acaba() { echo "== FIN: $1 $(date +%T)"; rm -f /run/valentina-reposo; touch /var/tmp/hazla.fin; }
trap 'acaba "salida $?"' EXIT
ue() {   # ue PROGRAMA minutos con|sin [más opciones]: el editor completo, con tarjeta o sin ella
  local p=$1 m=$2 g=$3; shift 3; local d=() o=(-nullrhi)
  if [ "$g" = con ]; then d=(--gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=/proyecto/icd_egl.json -e VK_DRIVER_FILES=/proyecto/icd_egl.json); o=(-vulkan); fi
  echo "-- $p $(date +%T)"; docker rm -f "valentina-$p" >/dev/null 2>&1
  timeout "${m}m" docker run --rm --name "valentina-$p" "${d[@]}" -e UE-LocalDataCachePath=/proyecto/DDC -v "$V:/proyecto" "$IMG" "$UE" /proyecto/Valentina.uproject "-ExecutePythonScript=/proyecto/$p.py" "$@" -unattended -nosplash "${o[@]}" -RenderOffscreen -nosound -stdout -FullStdOutLogOutput > "/var/tmp/valentina-$p.log" 2>&1
  local r=$?; [ $r -eq 0 ] || { echo "   salida $r"; grep -anE -A25 'Critical error' "/var/tmp/valentina-$p.log" | cut -c1-200 | head -30; }; return $r
}
yo() { sudo -u '#1000' env HOME=/tmp "$@" 2>&1 | grep -vE '^INFO|^[WI]0000|XNNPACK|^Exception ignored|SHUTTING_DOWN|site-packages/mediapipe|^Traceback|^ +self\.'; return "${PIPESTATUS[0]}"; }
una() {
  local n=$1 c=$B/cand/$1; echo "== $n $(date +%T)"; echo "$n" > $B/elegida.txt; rm -rf $B/mujer.v $B/ruta.txt $B/valentina.v $B/cara.v $B/tono.json $B/piel.png $B/tonos $B/foto*.png; install -d -o 1000 -g 1000 "$c"; chown 1000:1000 $B/elegida.txt
  ue ue_base_mujer 12 sin; [ -s $B/mujer.v ] && [ -s $B/ruta.txt ] || { echo '   no pude sacar su cara: mira base_mujer.json'; return 1; }
  cd $V/estudio && yo $PY rasgos.py moldea $B/mujer frente.png tres.png face.task $B/cara || { echo '   falló la forma'; return 1; }
  cp $B/cara_piezas.json $B/cara.json; ue ue_cara 12 sin -SacaMalla; [ -s $B/valentina.v ] || { echo '   Unreal no aceptó la cara'; return 1; }
  ue ue_tonos 12 con; yo $PY piel.py $B mate.png face.task $B/tonos $B/piel.png || { echo '   falló la piel'; return 1; }
  ue ue_viste 30 con; for f in cerca frente tres_cuartos; do cp $B/foto_${f}_25.png "$c/$f.png" 2>/dev/null; done; cp $B/cara.png $B/viste.json $B/tono.json $B/ruta.txt "$c/" 2>/dev/null; chown -R 1000:1000 "$c"; [ -s "$c/cerca.png" ] && echo "   hecha: $c"
}
for n in "$@"; do una "$n"; done
