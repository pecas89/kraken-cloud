#!/usr/bin/env bash
# Arranque de la máquina de Valentina: freno de gasto, controlador de NVIDIA y Docker. Se ejecuta en cada encendido y se puede repetir.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
META=http://metadata.google.internal/computeMetadata/v1/instance/attributes

# Lo primero, el freno: así también actúa si falla lo demás
curl -sSf -H 'Metadata-Flavor: Google' "$META/vigila" -o /usr/local/bin/valentina-vigila
chmod 755 /usr/local/bin/valentina-vigila
printf '[Unit]\nDescription=Apaga la maquina si nadie la usa\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/valentina-vigila\n' > /etc/systemd/system/valentina-vigila.service
printf '[Unit]\nDescription=Mira cada 5 minutos si se usa la maquina\n[Timer]\nOnBootSec=15min\nOnUnitActiveSec=5min\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/valentina-vigila.timer
systemctl daemon-reload && systemctl enable --now valentina-vigila.timer

if ! nvidia-smi >/dev/null 2>&1; then   # el instalador de Google reinicia la máquina y sigue donde iba
  apt-get update -qq && apt-get install -y -qq python3
  curl -sSf https://storage.googleapis.com/compute-gpu-installation-us/installer/latest/cuda_installer.pyz -o /opt/cuda_installer.pyz
  python3 /opt/cuda_installer.pyz install_driver --installation-mode=repo --installation-branch=prod
  nvidia-smi
fi
if ! command -v nvidia-ctk >/dev/null; then
  apt-get update -qq && apt-get install -y -qq docker.io curl gpg
  curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | gpg --dearmor --yes -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
  curl -fsSL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#' > /etc/apt/sources.list.d/nvidia-container-toolkit.list
  apt-get update -qq && apt-get install -y -qq nvidia-container-toolkit
  nvidia-ctk runtime configure --runtime=docker && systemctl restart docker
fi
touch /var/lib/valentina-lista
