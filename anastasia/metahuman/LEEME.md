# Anastasia en MetaHuman, y la casa en Unreal

Para quien maneje la máquina `valentina-3d` (Unreal 5.8.4 en Docker). Aquí está todo preparado; falta ejecutarlo allí. Cómo entrar, encender y apagar, y los límites de gasto: `valentina/RELEVO.md`, en la rama `claude/practical-cori-3bfg05`.

## Lanzarlo

Con la máquina encendida **y con tarjeta gráfica**, sin otro Unreal abierto:

```bash
git clone --depth 1 -b claude/great-darwin-or9n26 https://github.com/pecas89/kraken-cloud ~/anastasia
bash ~/anastasia/anastasia/metahuman/todo.sh persona   # Anastasia en color
bash ~/anastasia/anastasia/metahuman/todo.sh casa      # la casa, con ella junto a la chimenea
```

- Si el otro Unreal está trabajando, no toca nada y lo dice. Se puede repetir: sigue donde se quedó.
- Trabaja en `/opt/valentina/anastasia` y en `/Game/Anastasia` y `/Game/Casa`. **No toca nada de `/Game/Valentina`.**
- `todo.sh nube` pone huesos y músculos a la cara y texturas buenas. Lo hace un servicio de Epic: **Pedro tiene que haber iniciado sesión** con `valentina/maquina/epic.sh`.
- Los archivos de Epic (`.v`, `.i`, `.uasset`) no salen de la máquina. Las fotos sí.

## Qué mirar al acabar

| Archivo, en `/opt/valentina/anastasia` | Qué enseña |
|---|---|
| `resultado.jpg` | a la izquierda la foto de verdad; después, la de Unreal |
| `cara.png` | la mujer de Epic antes y después de llevarla a sus rasgos |
| `casa/*.png` | la casa por dentro y Anastasia en el salón |
| `<paso>.json` y `<paso>.log` | qué hizo cada paso y dónde falló |

## Lo que cambia respecto al primer intento de Valentina

| Lo que pasó | Aquí |
|---|---|
| La base era una cara neutra y no parecía mujer | se fotografían las mujeres de Epic y se parte de la que más se parece a ella (`cara.py elige`) |
| El pelo de la foto se confundía con la piel | las fotos son con el pelo recogido y luz plana |
| Salían arrugas al pegar la piel a una cabeza 3D con bultos | no hay cabeza 3D: a la base se le hacen las mismas fotos que a ella y se corrige la diferencia; además, Unreal solo acepta formas de cara suyas (`disable_high_frequency_delta`) |
| El color se ponía a ojo | se prueban varios tonos con una tarjeta gris al lado y se elige midiendo (`cara.py colores`) |
| El color del pelo no se guardaba | se cambia en la colección de la vista previa, después de montarla |
| Unreal se caía al arrancar (Vulkan) | `todo.sh` pone el archivo corregido |
| Las mujeres originales de Epic tumban Unreal si se abren con la tarjeta | primero se copian sin ella (paso `copias`) |

## Probado y sin probar

- `cara.py`: probado con una cabeza libre (MakeHuman) a la que se le cambió la cara. Partiendo de la original, el ancho y el alto de los rasgos se acercan un tercio a la respuesta, sin arrugas nuevas. Lo que sobresale cada rasgo lo pone la base: sacarlo de la foto lo empeoraba. Por eso importa tanto elegir bien a la mujer de Epic.
- `todo.sh`: ensayado entero con órdenes de mentira, también con la máquina ocupada y con una caída de Unreal.
- `ue_anastasia.py` y `ue_casa.py`: cada nombre está comprobado con la documentación de Epic y se han ejecutado enteros con un Unreal de mentira. **En Unreal de verdad no se han probado.**
- Lo que más dudas tiene: hacia dónde mira ella en el salón, la fuerza de las luces de la casa y el tamaño de la lámina de la costa. Se ve en las fotos.
