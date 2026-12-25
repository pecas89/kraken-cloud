# La casa en Unreal

`casa-unreal.glb` es la casa entera en metros, sin comprimir: geometría, materiales con sus texturas, unas 180 luces y 17 puntos vacíos que marcan cada cuarto. La hace `python casa.py unreal casa-unreal.glb`.

Comprobado: pasa el validador oficial de glTF sin errores ni avisos y se vuelve a abrir en Blender con sus colores y luces. **No se ha probado en Unreal.**

## Pasos

1. Proyecto con Lumen activado. *File → Import Into Level…* y elegir `casa-unreal.glb` (importador Interchange, ya viene con Unreal 5).
2. Comprobar la escala: del suelo de abajo al de arriba hay 3,62 m (362 unidades).
3. Colisiones: en las mallas `casa_*`, *Collision Complexity → Use Complex Collision As Simple*. Después, un *Nav Mesh Bounds Volume* que cubra la casa para que los personajes sepan por dónde andar.
4. Colocar a los personajes con los puntos `sitio_*`; no hace falta calcular coordenadas. Apuntan hacia donde mira quien está ahí.
5. Luces: las de superficie van como focos muy abiertos, porque glTF no tiene otras. Si alguna queda dura, cambiarla por *Rect Light*.

## Cuartos

| Punto | Dónde |
|---|---|
| `sitio_salon_chimenea` | junto a la chimenea; ahí espera Anastasia de noche |
| `sitio_estudio` | el estudio; ahí está de día |
| `sitio_cocina`, `sitio_cine`, `sitio_terraza`, `sitio_entrada` | planta baja y jardín |
| `sitio_cuarto_valentina`, `_anastasia`, `_lucero`, `_fiona`, `_amira`, `_chiara`, `_pedro` | dormitorios, arriba |
| `sitio_ascensor_oeste` / `_este` y `sitio_galeria_oeste` / `_este` | abajo y arriba de cada ascensor |

## Lo que falta por hacer allí

- **Ascensores:** son dos cabinas de cristal quietas en (−6,3, 5,45) y (6,3, 9,05), en metros. Hay que animarlas o teletransportar entre sus dos puntos.
- **Agua, fuego y velas:** `M_agua` y `M_fuego` son materiales sencillos. Cambiarlos por el agua de Unreal y Niagara.
- **Fondo:** la costa iluminada es `public/assets/casa3d/ciudad.webp`; en el paseo web va en un cilindro al norte. El cielo, la luna y las estrellas los pinta la web, aquí no están.
- **Puertas:** los marcos están abiertos, no hay hojas.
- **Materiales:** hay uno por material para toda la casa (`M_nogal`, `M_marmol`, `M_tela`…). Mejorarlos con versiones de más calidad los cambia en todos los cuartos a la vez.

El paseo web (`/casa`) sigue funcionando aparte y no depende de esto.
