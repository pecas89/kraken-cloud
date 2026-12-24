#!/usr/bin/env bash
# Apaga la máquina si lleva 30 minutos sin uso: nadie conectado, procesador en reposo y tarjeta gráfica parada.
set -uo pipefail
MARCA=${MARCA:-/run/valentina-reposo} MINUTOS=${MINUTOS:-30}
carga=$(cut -d' ' -f1 "${LOADAVG:-/proc/loadavg}")
gpu=$(nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>/dev/null | head -1)
[[ $gpu =~ ^[0-9]+$ ]] || gpu=0                      # sin controlador no hay uso que mirar: que no se quede encendida por eso
if [[ -n $(who) ]] || (( gpu >= 5 )) || awk "BEGIN{exit !($carga >= 0.7)}"; then rm -f "$MARCA"; exit 0; fi
[[ -e $MARCA ]] || { touch "$MARCA"; exit 0; }
(( $(date +%s) - $(stat -c %Y "$MARCA") >= MINUTOS * 60 )) && { logger 'Valentina: 30 minutos sin uso, me apago'; shutdown -h now; }
exit 0
