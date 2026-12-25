"""Se ejecuta dentro de Unreal, después de ue_cara.py. Le pone a Valentina melena, cejas, ropa y tono de piel, y apunta qué más se puede ajustar.
   Cada paso va por separado: si uno falla, los demás se guardan igual."""
import json, traceback
import unreal

B, G = '/proyecto/base', '/MetaHumanCharacter/Optional/'
RUTA = open(B + '/ruta.txt').read().strip() if __import__('os').path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'
PRENDAS = {'Hair': 'Grooms/Bindings/Hair/WI_Hair_L_Straight', 'Eyebrows': 'Grooms/Bindings/Eyebrows/WI_Eyebrows_M_Natural', 'Outfits': 'Clothing/WI_DefaultGarment'}
AJUSTES = {'Hair': {'Melanin': .82, 'Redness': .3}, 'Eyebrows': {'Melanin': .85, 'Redness': .25}, 'Outfits': {}}
info = {}
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
p = unreal.load_asset(RUTA); col = p.internal_collection


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/aspecto.json', 'w'), indent=1, default=str)


def prueba(paso, f):
    anota(paso, 'empezando')
    try: anota(paso, f())
    except Exception: anota(paso, {'error': traceback.format_exc()})


def busca(cola):
    if unreal.EditorAssetLibrary.does_asset_exist(G + cola): return unreal.load_asset(G + cola)
    nombre = cola.split('/')[-1]; hay = [a for a in unreal.EditorAssetLibrary.list_assets('/MetaHumanCharacter/Optional', True) if a.endswith('.' + nombre)]
    return unreal.load_asset(hay[0]) if hay else None


def viste(hueco):
    cosa = busca(PRENDAS[hueco])
    if not cosa: return 'no existe ' + PRENDAS[hueco]
    claves[hueco] = col.try_add_item_from_wardrobe_item(hueco, cosa)
    return {'cosa': cosa.get_path_name(), 'puesta': col.default_instance.try_add_slot_selection(unreal.MetaHumanPipelineSlotSelection(slot_name=hueco, selected_item=claves[hueco]))}


def ajusta(hueco):
    r = {}
    for x in col.default_instance.get_instance_parameters(item_path=unreal.MetaHumanPaletteItemPath(item_key=claves[hueco])):
        n = str(x.name); r[n] = 'visto'
        if n in AJUSTES[hueco]: x.set_float(value=AJUSTES[hueco][n]); r[n] = AJUSTES[hueco][n]
    return r


def piel():
    k = unreal.MetaHumanCharacterSkinProperties(); k.u, k.v = .42, .45; k.show_top_underwear = True; k.roughness = 1.0
    a = unreal.MetaHumanCharacterSkinSettings(); a.skin = k; a.enable_texture_overrides = False
    p.preview_material_type = unreal.MetaHumanCharacterSkinPreviewMaterial.EDITABLE; s.commit_skin_settings(p, a)
    return {'u': k.u, 'v': k.v}


def ayuda():
    t = []
    for n in sorted(dir(s)):
        if any(c in n for c in ('skin', 'eye', 'makeup', 'body', 'teeth', 'preview', 'assemble')): t.append('===== ' + n + '\n' + str(getattr(type(s), n).__doc__))
    for n in sorted(dir(unreal)):
        if n.startswith('MetaHumanCharacter') and any(c in n for c in ('Eye', 'Iris', 'Makeup', 'Body', 'Blush', 'Lips', 'Foundation')): t.append('===== ' + n + '\n' + str(getattr(unreal, n).__doc__))
    open(f'{B}/ayuda_aspecto.txt', 'w').write('\n'.join(t)); return len(t)


claves = {}
prueba('ayuda', ayuda)
for h in PRENDAS: prueba('poner ' + h, lambda: viste(h))
if s.try_add_object_to_edit(p):
    prueba('piel', piel)
    prueba('guardar 1', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False))
    prueba('montar', lambda: s.assemble_for_preview(character=p))
    for h in claves: prueba('ajustar ' + h, lambda: ajusta(h))
    prueba('guardar 2', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False))
    s.remove_object_to_edit(p)
else:
    anota('error', 'no se puede editar el personaje')
anota('fin', True); unreal.log('ASPECTO_OK')
