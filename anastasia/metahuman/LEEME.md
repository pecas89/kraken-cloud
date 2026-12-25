# Anastasia en MetaHuman, y la casa en Unreal

Para quien maneje la máquina `valentina-3d` (Unreal 5.8.4 en Docker). Aquí está todo preparado; falta ejecutarlo allí. Cómo entrar, encender y apagar, y los límites de gasto: `valentina/RELEVO.md`, en la rama `claude/practical-cori-3bfg05`.

## Lanzarlo

Con la máquina encendida **y con tarjeta gráfica**, sin otro Unreal abierto:

```bash
git clone --depth 1 -b claude/great-darwin-or9n26 https://github.com/pecas89/kraken-cloud ~/anastasia
bash ~/anastasia/anastasia/metahuman/todo.sh persona   # la forma, el pelo y los colores. Es el BORRADOR del editor
bash ~/anastasia/anastasia/metahuman/todo.sh prueba    # la que decide: calidad de cine, retrato y parecido medido
bash ~/anastasia/anastasia/metahuman/todo.sh casa      # la casa, con ella junto a la chimenea
```

- Si el otro Unreal está trabajando, no toca nada y lo dice. Se puede repetir: sigue donde se quedó.
- Trabaja en `/opt/valentina/anastasia` y en `/Game/Anastasia` y `/Game/Casa`. **No toca nada de `/Game/Valentina`.**
- `prueba` necesita que **Pedro haya entrado en Epic** con `valentina/maquina/epic.sh`: la piel buena y los huesos los hace un servicio suyo.
- `ligera` saca la versión para moverse por la casa. Solo si la prueba convence.
- Los archivos de Epic (`.v`, `.i`, `.uasset`) no salen de la máquina. Las fotos sí.

## Si ya lo lanzaste antes del 25-12 a las 3:30

`git -C ~/anastasia pull` y otra vez `todo.sh persona`. Aprovecha las copias que ya estén hechas; no hay que borrar nada.

Si vuelve a pararse, deja un `informe.txt` sin archivos de Epic. Guardarlo en el proyecto, en `anastasia/metahuman/informes/`, para poder arreglarlo.

## Qué mirar al acabar

| Archivo, en `/opt/valentina/anastasia` | Qué enseña |
|---|---|
| `retrato/cine_*.png` y `parecido.txt` | el resultado de verdad y cuánto se le parece |
| `resultado.jpg` | el borrador, al lado de su foto |
| `cara.png` | la mujer de Epic antes y después de llevarla a sus rasgos |
| `casa/*.png` | la casa por dentro y Anastasia en el salón |
| `<paso>.json` y `<paso>.log` | qué hizo cada paso y dónde falló |

## La prueba que decide

El chat de Valentina midió las primeras caras de Unreal: entre 0 y 0,13 de parecido, como una desconocida. Pero lo que se fotografiaba era el borrador del editor, con texturas pequeñas y sin ensamblar. Por eso:

- **No enseñar `resultado.jpg` como si fuera el resultado.** Sirve para ver forma, pelo y colores.
- El resultado es `retrato/cine_*.png`, con el número en `parecido.txt`. Las fotos de Anastasia giradas dan entre 0,71 y 0,88 contra la suya.
- Hacer esta prueba **con un solo personaje**, no con dos. Si no llega a 0,5 o a Pedro no le gusta, parar y contárselo antes de gastar más.

## Hablar

En Linux, Unreal no mueve la cara en directo a partir de la voz: Epic solo lo da para Windows y macOS (en Linux, solo con la app Live Link Face). Para que hable desde esta máquina habrá que mover las curvas de la cara desde fuera. `public/assets/anastasia-cara.js` ya saca la forma de la boca del sonido (`labiosVivos`) y puede servir de base. Está sin hacer.

## Lo que cambia respecto al primer intento de Valentina

| Lo que pasó | Aquí |
|---|---|
| La base era una cara neutra y no parecía mujer | se saca la forma de la cara de las mujeres de Epic y se parte de la que más se parece a ella (`cara.py elige`) |
| El pelo de la foto se confundía con la piel | la cara solo sigue ojos, cejas, nariz, boca y mandíbula; el pelo no se mira |
| Salían arrugas al pegar la piel a una cabeza 3D con bultos | no hay cabeza 3D: a la base se le hacen las mismas fotos que a ella y se corrige la diferencia; además, Unreal solo acepta formas de cara suyas (`disable_high_frequency_delta`) |
| Las fotos «de carné» inventadas por una IA no eran la misma persona (las primeras de Anastasia tampoco: 0,59 y 0,42) | `gira.py` gira su propia foto: 0,88 de frente y 0,80 de lado |
| El color se ponía a ojo | se prueban varios tonos con una tarjeta gris al lado y se elige midiendo (`cara.py colores`) |
| El color del pelo no se guardaba | se cambia en la colección de la vista previa, después de montarla |
| Unreal se caía al arrancar (Vulkan) | `todo.sh` pone el archivo corregido |
| Las mujeres de Epic tumban Unreal con la tarjeta, también las copias: se cae al preparar su piel (visto el 25-12) | no se abren nunca con ella. Sin tarjeta se saca solo su forma (`caras`), y Anastasia es un personaje nuevo que no lleva nada de su piel (`base`) |

## Probado y sin probar

- `cara.py`: probado con una cabeza libre (MakeHuman) a la que se le cambió la cara. Partiendo de la original, el ancho y el alto de los rasgos se acercan un tercio a la respuesta, sin arrugas nuevas. Lo que sobresale cada rasgo lo pone la base: sacarlo de la foto lo empeoraba. Por eso importa tanto elegir bien a la mujer de Epic.
- `todo.sh`: ensayado entero con órdenes de mentira, también con la máquina ocupada y con una caída de Unreal.
- `ue_anastasia.py` y `ue_casa.py`: cada nombre está comprobado con la documentación de Epic y se han ejecutado enteros con un Unreal de mentira. **En Unreal de verdad no se han probado.**
- Lo que más dudas tiene: hacia dónde mira ella en el salón, la fuerza de las luces de la casa y el tamaño de la lámina de la costa. Se ve en las fotos.
