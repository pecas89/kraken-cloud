# Relevo: cómo seguir con Valentina

Escrito a la 1:35 (Italia) del 25-12-2026 para quien continúe, sea otra IA o una persona. El personaje y el plan general están en `valentina/README.md`; aquí va el estado exacto y lo que se aprendió a golpes.

## Límites que puso Pedro

- **Una sola máquina** (`valentina-3d`), **siempre con apagado automático** y **15 $ como máximo** para esta fase. Gastados unos 5 (estimación; mirar la facturación). Antes de pasar de ahí, preguntarle.
- El disco y las copias cobran aunque la máquina esté apagada. Calculo unos 0,60 $ al día por el disco de 200 GB; sin comprobar.
- Solo el proyecto `valentina-holding-p6`. No tocar otros proyectos, otras máquinas ni nada de Anastasia.
- Este repositorio es público: nada de claves, correos, direcciones IP ni datos personales.
- Los archivos de Epic (`.v`, `.i`, `.uasset`) no salen de la máquina: lo prohíbe su licencia. Las imágenes sí.
- Valentina es sensual pero no explícita, y siempre sale vestida.
- Pedro no es técnico: español sencillo, pocos pasos y el precio antes de gastar.

## Cómo está ahora mismo

- **Máquina:** `valentina-3d`, zona `us-central1-b`, `n1-standard-8` con una **T4 en Spot** (unos 0,20 $/h). Google puede quitarla cuando quiera; el disco `valentina-3d` se conserva. Se quedó **encendida**: se apaga tras 30 minutos sin uso, a las 3 horas o a la 1:00.
- **Copia del disco:** `valentina-3d-cara`. Es anterior a la última cara: conviene hacer otra.
- **Personaje:** `/Game/Valentina/Valentina`, en `/opt/valentina` (dentro del contenedor, `/proyecto`). Lleva la última cara, melena `WI_Hair_L_Straight`, cejas, ropa básica y un tono de piel a ojo.
- **La última cara no la ha visto nadie todavía.** Los números son buenos (1,57 % de bordes con arrugas; la mala tenía 3,66 %). Está en `/opt/valentina/base/resultado.png`: columnas base, pedida, valentina y limpia. Hay que mirar la sien y las comisuras de la boca.
- **Nunca se ha visto en color.**

## Dónde está atascado

`ue_foto.py` saca las fotos en color y necesita la tarjeta. Unreal se cae al arrancar, antes de llegar al programa:

    LogVulkanRHI: Error: vpCreateInstance(...) failed, VkResult=-9   (VK_ERROR_INCOMPATIBLE_DRIVER)

El controlador (620.70.10) y sus bibliotecas están, fuera y dentro del contenedor. La imagen trae su propio `/etc/vulkan/icd.d/nvidia_icd.json`, que apunta a `libGLX_nvidia.so.0`. Sospecha, **sin comprobar**: esa biblioteca necesita X11 y no carga, y la de EGL no lo necesita. Comprobarlo cuesta un segundo:

```bash
# en la máquina; prueba_vulkan.py está en valentina/maquina
sudo cp prueba_vulkan.py /opt/valentina/
echo '{"file_format_version":"1.0.1","ICD":{"library_path":"libEGL_nvidia.so.0","api_version":"1.4.300"}}' | sudo tee /opt/valentina/icd_egl.json
IMG=ghcr.io/epicgames/unreal-engine:dev-slim-5.8.4
for ICD in /etc/vulkan/icd.d/nvidia_icd.json /proyecto/icd_egl.json; do echo "== $ICD"
  sudo docker run --rm --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=$ICD -e VK_DRIVER_FILES=$ICD -v /opt/valentina:/proyecto --entrypoint bash $IMG \
    -c 'P=$(ls /home/ue4/UnrealEngine/Engine/Binaries/ThirdParty/Python3/Linux/bin/python3* | head -1); $P /proyecto/prueba_vulkan.py'
done
```

El que diga «crear Vulkan: 0» y «Tesla T4» es el bueno: añadir esas dos variables `VK_…` al lanzar Unreal. Si falla una biblioteca de X11, instalarla en una imagen derivada. Si fallan los dos, repetir con `-e VK_LOADER_DEBUG=all`.

## Órdenes

En el portátil de Pedro ya está `gcloud` con la sesión iniciada (`%LOCALAPPDATA%\Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd`). SSH solo entra desde su casa.

```
gcloud compute instances describe valentina-3d --project=valentina-holding-p6 --zone=us-central1-b --format="value(status)"
gcloud compute instances start    valentina-3d --project=valentina-holding-p6 --zone=us-central1-b
gcloud compute ssh                valentina-3d --project=valentina-holding-p6 --zone=us-central1-b
gcloud compute instances stop     valentina-3d --project=valentina-holding-p6 --zone=us-central1-b
```

Si no hay tarjeta al encender, se borra la máquina **conservando el disco** (`--keep-disks=all`, y comprobar antes que el disco tiene `autoDelete=False`) y se crea otra encima:

```
gcloud compute instances create valentina-3d --project=valentina-holding-p6 --zone=us-central1-b --machine-type=n1-standard-8 --accelerator=type=nvidia-tesla-t4,count=1 --provisioning-model=SPOT --maintenance-policy=TERMINATE --max-run-duration=3h --instance-termination-action=STOP --disk=name=valentina-3d,boot=yes,auto-delete=no --no-service-account --no-scopes --tags=valentina-3d --labels=uso=valentina-3d --metadata=block-project-ssh-keys=TRUE --metadata-from-file=vigila=valentina/maquina/vigila.sh --resource-policies=valentina-3d-apagado-noche
```

Sin tarjeta: `--machine-type=e2-standard-8`, sin `--accelerator`, `--provisioning-model` ni `--maintenance-policy`.

Unreal, siempre en Docker (`IMG` como arriba, `UE=/home/ue4/UnrealEngine/Engine/Binaries/Linux/UnrealEditor-Cmd`):

```bash
# 1. Programa sin pantalla ni tarjeta (ue_base, ue_lista)
sudo docker run --rm -v /opt/valentina:/proyecto $IMG $UE /proyecto/Valentina.uproject -run=pythonscript -script=/proyecto/X.py -unattended -nosplash -nullrhi -stdout -FullStdOutLogOutput
# 2. Editor completo sin tarjeta (ue_cara con -SacaMalla, ue_aspecto)
sudo docker run --rm -v /opt/valentina:/proyecto $IMG $UE /proyecto/Valentina.uproject -ExecutePythonScript=/proyecto/X.py -SacaMalla -unattended -nosplash -nullrhi -RenderOffscreen -nosound -stdout -FullStdOutLogOutput
# 3. Editor completo con tarjeta (ue_foto); la caché en DDC evita preparar los materiales cada vez
sudo docker run --rm --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e "UE-LocalDataCachePath=/proyecto/DDC" -v /opt/valentina:/proyecto $IMG $UE /proyecto/Valentina.uproject -ExecutePythonScript=/proyecto/ue_foto.py -unattended -nosplash -RenderOffscreen -vulkan -nosound -stdout -FullStdOutLogOutput
```

`~/foto.sh` lanza lo tercero en segundo plano, y `~/mira.sh` enseña cómo va. `~/pasada2.sh` repite la cara entera: `moldea.py` → `ue_cara.py` → `ensena.py`.

## Lo que ya se aprendió

- Mientras Unreal trabaja, borrar `/run/valentina-reposo` de vez en cuando: el vigilante de 30 minutos puede creer que nadie la usa.
- El apagado de la 1:00 puede llegar hasta 15 minutos tarde.
- Recién encendida, la primera copia por `scp` puede fallar. Comprobar la huella del archivo **en la máquina** antes de ejecutarlo.
- `export_geometry` cierra Unreal en el modo 1; usar el 2.
- El pelo de la cabeza 3D tapa la sien y la mejilla. `moldea.py` ya lo separa; si «arrugas nuevas» pasa del 2,5 %, algo va mal.
- Las opciones «limpia» y «valentina» de `ue_cara.py` dan la misma cara.
- `cabeza.npz.enc` está cifrado, pero no hace falta la clave: ya está descifrado en `/opt/valentina/estudio/cabeza.npz`.

## Qué falta, en orden

1. Mirar la última cara (`resultado.png`) y hacer una copia nueva del disco.
2. Arreglar Vulkan y sacar las fotos en color con `ue_foto.py`. Está **sin probar**: puede necesitar retoques.
3. Ajustar lo que se vea en color: castaño oscuro, piel, ojos marrones y ropa elegante.
4. Huesos y músculos de la cara (`request_auto_rigging`) y texturas buenas (`request_texture_sources`). Los hace un servicio de Epic y **Pedro tiene que iniciar sesión** una vez en el navegador.
5. Su cuarto, con luz de directo.
6. Conectar la cabeza: `cabeza.js` ya habla con Gemini Live, pero solo se ha probado con un servidor simulado. Falta el puente con Unreal (voz a los labios, gestos) y llevar el vídeo al móvil con Pixel Streaming.
7. Modo noche: voz más suave y cariñosa, luz baja y ropa elegante.
