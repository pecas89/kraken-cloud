#!/usr/bin/env bash
# Abre Unreal para que Pedro entre con su cuenta de Epic y pide la piel buena y los huesos de la cara. En la máquina, con sudo y en segundo plano.
# Unreal quiere abrir un navegador y aquí no hay: un «xdg-open» de mentira apunta el enlace en base/enlace.txt para abrirlo en otro aparato.
# La sesión queda en /opt/valentina/epic_sesion, solo en esta máquina: no copiarla ni enseñarla.
set -uo pipefail
V=/opt/valentina; B=$V/base; IMG=ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4
rm -f $B/enlace.txt $B/epic.json /var/tmp/epic.fin; install -d -m 700 -o 1000 -g 1000 $V/epic_sesion
printf '#!/bin/sh\numask 077\necho "$1" >> /proyecto/base/enlace.txt\n' > $V/abre.sh; chmod 755 $V/abre.sh
( while [ ! -f /var/tmp/epic.fin ]; do rm -f /run/valentina-reposo; sleep 60; done ) &
docker rm -f valentina-epic >/dev/null 2>&1
timeout 32m docker run --rm --name valentina-epic --network host --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=/proyecto/icd_egl.json -e VK_DRIVER_FILES=/proyecto/icd_egl.json -e UE-LocalDataCachePath=/proyecto/DDC \
  -v $V:/proyecto -v $V/epic_sesion:/home/ue4/.config/Epic -v $V/abre.sh:/usr/bin/xdg-open:ro -v $V/abre.sh:/usr/local/bin/xdg-open:ro "$IMG" /home/ue4/UnrealEngine/Engine/Binaries/Linux/UnrealEditor-Cmd /proyecto/Valentina.uproject \
  -ExecutePythonScript=/proyecto/ue_epic.py -nosplash -vulkan -RenderOffscreen -nosound -stdout -FullStdOutLogOutput > /var/tmp/valentina-epic.log 2>&1
echo "salida $?" >> /var/tmp/valentina-epic.log; rm -f $B/enlace.txt /run/valentina-reposo; touch /var/tmp/epic.fin
