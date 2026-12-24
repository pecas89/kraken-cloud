#!/usr/bin/env bash
# Crea la máquina de Valentina (Unreal Engine en Google Cloud, con una NVIDIA L4). CUESTA DINERO: alrededor de 1 $/hora
# encendida, más el disco (~20-25 $/mes) mientras exista. Uso: bash valentina/maquina/crear.sh si-gastar [horas]
set -euo pipefail
PROYECTO=valentina-holding-p6 NOMBRE=valentina-3d HORAS=${2:-4}
AQUI=$(cd "$(dirname "$0")" && pwd)
[[ ${1:-} == si-gastar && $HORAS =~ ^[1-9]$ ]] || { echo "Esto cuesta dinero. Uso: $0 si-gastar [horas, de 1 a 9]" >&2; exit 2; }
# Si no se puede mirar, se para aquí: crear a ciegas podría dejar dos máquinas encendidas
YA=$(gcloud compute instances list --project "$PROYECTO" --filter="name=$NOMBRE" --format='value(name)')
if [[ -n $YA ]]; then
  echo "Ya existe. Para encenderla: gcloud compute instances start $NOMBRE --project $PROYECTO --zone ZONA" >&2; exit 1
fi
# Las L4 se agotan por zonas: prueba Europa y luego Iowa. Se apaga sola a las HORAS, pase lo que pase.
# La etiqueta valentina-3d la usan las reglas del cortafuegos, que solo dejan entrar desde casa de Pedro.
for ZONA in europe-west4-a europe-west4-b europe-west4-c europe-west1-b europe-west1-c us-central1-a us-central1-b us-central1-c; do
  if gcloud compute instances create "$NOMBRE" --project "$PROYECTO" --zone "$ZONA" \
    --machine-type g2-standard-8 --maintenance-policy TERMINATE \
    --max-run-duration "${HORAS}h" --instance-termination-action STOP \
    --image-family ubuntu-2204-lts --image-project ubuntu-os-cloud \
    --boot-disk-size 200GB --boot-disk-type pd-balanced \
    --no-service-account --no-scopes --tags valentina-3d --labels proyecto=valentina \
    --metadata-from-file "startup-script=$AQUI/instalar.sh,vigila=$AQUI/vigila.sh"; then
    echo "Creada en $ZONA. Se apaga sola a las $HORAS horas, o a los 30 minutos sin uso."; exit 0
  fi
  echo "En $ZONA no ha podido ser. Pruebo la siguiente." >&2
done
echo "No hay tarjetas libres ahora. No se ha creado nada." >&2; exit 1
