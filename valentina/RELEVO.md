# Relevo: cómo seguir con Valentina

Puesto al día a las 4:00 (Italia) del 25-12-2026 para quien continúe, sea otra IA o una persona. El personaje y el plan general están en `valentina/README.md`; aquí va el estado exacto y lo que se aprendió a golpes.

## Límites que puso Pedro

- **Una sola máquina** (`valentina-3d`), **siempre con apagado automático** y **15 $ como máximo** para esta fase. Gastados unos 5 (estimación; mirar la facturación). Antes de pasar de ahí, preguntarle.
- El disco y las copias cobran aunque la máquina esté apagada. Calculo unos 0,60 $ al día por el disco de 200 GB; sin comprobar.
- Solo el proyecto `valentina-holding-p6`. No tocar otros proyectos, otras máquinas ni nada de Anastasia.
- Este repositorio es público: nada de claves, correos, direcciones IP ni datos personales.
- Los archivos de Epic (`.v`, `.i`, `.uasset`) no salen de la máquina: lo prohíbe su licencia. Las imágenes sí.
- Valentina es sensual pero no explícita, y siempre sale vestida.
- Pedro no es técnico: español sencillo, pocos pasos y el precio antes de gastar.

## Cómo está ahora mismo (4:00 en Italia, 25-12-2026)

- **Máquina:** `valentina-3d`, zona `us-central1-b`, `n1-standard-8` con una **T4 en Spot** (unos 0,20 $/h). Google puede quitarla cuando quiera; el disco se conserva. Se apaga tras 30 minutos sin uso, a las 3 horas o a la 1:00. La usan por turnos Valentina y Anastasia: **nunca dos Unreal a la vez**.
- **Copias del disco:** `valentina-3d-unreal`, `-cara`, `-cara2`, `-cara3`.
- **Las fotos en color ya funcionan** (`ue_foto.py`, con el arreglo de Vulkan de abajo).
- **Personajes en el disco:** `/Game/Valentina/Valentina` (base neutra con la piel pintada de la foto; no se parece, ver abajo) y `/Game/Valentina/Valentina_Sunita` (cuerpo de mujer; la cara no se parece, descartada).
- **Cómo la quiere Pedro:** la cara de su foto original, claramente mujer, venezolana con la piel dorada, pelo marrón y ojos verdes. Mucha más calidad que las primeras fotos.

## La cara: usar solo su foto original

Las fotos de carné hechas con una IA de imágenes a partir del texto y la foto **no eran ella** (0,54 de parecido; Pedro lo notó). Lo que sí la conserva es **girar su propia foto** con LivePortrait hasta dejarla de frente y seria: 0,75 de frente y 0,90 de medio lado. `quien.py` mide el parecido; por debajo de 0,70, no enseñarla ni gastar máquina.

**Los `.enc` del repositorio son todavía los de las fotos malas.** `hazla.sh` está sin probar en Unreal y trabaja sobre todo la forma, que no es el problema: leer lo siguiente antes de lanzarlo.

## Por qué las de Unreal salen feas (revisado el 25-12, 4:00)

Medidas con `quien.py`, **todas las caras de Unreal dan entre 0,00 y 0,13: como una desconocida.** (Un 0,74 apuntado antes aquí era un error: medía la foto que iba pegada al lado.) El medidor sirve con caras 3D: la misma mujer de Unreal contra sí misma da de 0,5 a 0,77.

Prueba en dos dimensiones, cambiando trozos entre su foto y la imagen de Unreal:

| Imagen | Parecido |
|---|---|
| Unreal tal cual | 0,02 a 0,13 |
| Unreal, colocando los rasgos donde los tiene ella | 0,01 a 0,13 |
| Pelo, fondo y proporciones de Unreal, con el aspecto de la cara de ella | 0,54 a 0,75 |

O sea: colocar mejor los rasgos no arregla nada; falla el aspecto (piel, cejas, ojos, relieve y luz). Y según las guías de Epic:

- El editor enseña un **borrador** con texturas de 512 y 1K. Las buenas (2K a 8K) hay que descargarlas, y el personaje hay que **ensamblarlo en UE Cine**. Todo eso pide **cuenta de Epic**. Nunca lo hemos hecho: solo hemos fotografiado el borrador.
- El parecido se consigue con «From Custom Mesh», a partir de una cabeza 3D **con textura**, no empujando puntos.
- Epic recomienda 16 núcleos, 32 GB y una RTX 3070 o mejor. Aquí hay 8 hilos y una T4.
- La animación en tiempo real a partir de audio figura solo para Windows y macOS. En Linux, para que hable en directo, haría falta otra pieza.

## Otras formas de tener su cara real hablando

- **Simli, Trinity-2:** con una foto hace un personaje de cintura para arriba, con manos, cámara que se mueve y fondo propio. Se conecta a Gemini Live. 10 $ al mes con 1.000 minutos y un personaje; tarda unas 4 horas en crearlo. La rama de Anastasia ya trae la conexión (`anastasia/video.js`). Sin probar con Valentina. No admite contenido sugerente.
- **Gemini Live Avatar** (Google, septiembre de 2026): lo mismo, pero los personajes propios solo para empresas autorizadas.
- Las IA de imágenes que «editan» su foto la cambian aunque solo se pida otro color de pelo (de 0,79 a 0,65). Los colores, a mano.

## Vulkan: resuelto

`ue_foto.py` saca las fotos en color y necesita la tarjeta. Sin este arreglo, Unreal se cae al arrancar:

    LogVulkanRHI: Error: vpCreateInstance(...) failed, VkResult=-9   (VK_ERROR_INCOMPATIBLE_DRIVER)

**Causa encontrada:** el `/etc/vulkan/icd.d/nvidia_icd.json` que trae la imagen pone `"api_version": "1.3.204.1"`, con cuatro números, y el cargador de Unreal lo descarta («non-zero variant value of 1. Skipping ICD JSON»). La tarjeta responde bien: `prueba_vulkan.py` da «Tesla T4 Vulkan 1.4.357».

**Arreglo:** `/opt/valentina/icd_egl.json`, con este contenido, y añadir al lanzar Unreal `-e VK_ICD_FILENAMES=/proyecto/icd_egl.json -e VK_DRIVER_FILES=/proyecto/icd_egl.json`:

    {"file_format_version":"1.0.1","ICD":{"library_path":"libEGL_nvidia.so.0","api_version":"1.4.300"}}

Si hubiera otro fallo, `-e VK_LOADER_DEBUG=all` cuenta en el registro qué hace el cargador.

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
sudo docker run --rm --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all -e VK_ICD_FILENAMES=/proyecto/icd_egl.json -e VK_DRIVER_FILES=/proyecto/icd_egl.json -e "UE-LocalDataCachePath=/proyecto/DDC" -v /opt/valentina:/proyecto $IMG $UE /proyecto/Valentina.uproject -ExecutePythonScript=/proyecto/ue_foto.py -unattended -nosplash -RenderOffscreen -vulkan -nosound -stdout -FullStdOutLogOutput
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

## La cara: no rehacerla (25-12, 4:20)

Pedro ha rechazado todas las caras rehechas, también la mejor: su foto girada de frente con LivePortrait y puesta en otro cuerpo con `retrato/ponle_cara.py` (0,67). De frente se le ensancha la cara. **`quien.py` sirve para descartar, no para aprobar: aprueba Pedro.**

Lo que hay ahora es **su foto original sin tocar**: recortada (`retrato/silueta.png.enc`) y puesta delante de un cuarto vacío (`retrato/cuarto-vacio.png.enc`), en `retrato/en-cuarto.png.enc`. Para moverla, LivePortrait en la postura de la foto, sin girarla de frente: ahí conserva 0,97. Falta que Pedro la apruebe. Los `.enc` usan la misma clave que `estudio/foto.png.enc`.

## Qué falta (25-12, 11:50)

Pedro ha visto el vídeo en el que habla (`retrato/habla.py`) y le gusta: **esa es la cara, no tocarla.**

0. **Ya hay una Valentina a la que llamar (25-12, 22:35):** `enlace/`, un artefacto privado de Claude en la cuenta de Pedro. Probada con un Claude de mentira; falta que él la use en su móvil (en Chrome: dentro de la app de Claude no hay voz) y diga qué tal la voz y la espera.
1. **Publicar `directo/`: parado por decisión suya.** En el portátil le preguntaron si se publicaba y eligió «No, todavía no» (25-12, 11:44). No publicar, ni crear claves o servicios, hasta que diga que sí. El paquete está listo: `Dockerfile`, `.gcloudignore` y `directo/prueba.js`, que la llama de verdad y dice si contesta. Lo previsto es Cloud Run en `valentina-holding-p6`, con la memoria en un cubo privado.
2. Probarla con Gemini de verdad. El nombre del modelo (`VALENTINA_MODELO`) y los precios están sin confirmar en la web oficial.
3. A gusto de Pedro: pelo marrón y ojos verdes (solo el color, a mano, y rehacer los clips), su cuarto de verdad de fondo, modo noche (voz más suave, luz baja, ropa elegante).
4. Unreal queda para la casa 3D (rama de Anastasia, `deploy/estudio/casa3d`).
