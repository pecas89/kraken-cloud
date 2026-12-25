"""Se ejecuta dentro de Unreal con tarjeta gráfica, sobre el personaje de base/ruta.txt: melena, cejas, ropa, ojos, piel de su foto, maquillaje y color del pelo, y después las fotos.
   Aprovecha las funciones de ue_retoque.py y ue_piel.py. El cuerpo solo lo toca si el personaje no viene de una mujer de Epic."""
import json, traceback
import unreal

D, B = '/proyecto/', '/proyecto/base'
def trozo(f, hasta): g = {'__name__': f}; exec(compile(open(D + f, encoding='utf-8').read().split(hasta)[0], f, 'exec'), g); return g


R = trozo('ue_retoque.py', "prueba('cejas', cejas)"); P = trozo('ue_piel.py', 'p = unreal.load_asset(RUTA); t =')
s, p, RUTA = R['s'], R['p'], R['RUTA']; P['p'] = p; info = {'personaje': RUTA}; G = '/MetaHumanCharacter/Optional/'


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/viste.json', 'w'), indent=1, default=str); unreal.log(f'VISTE {paso}: {str(dato)[:300]}')


def prueba(paso, f):
    anota(paso, 'empezando')
    try: r = f(); anota(paso, r if isinstance(r, (dict, list, bool)) else str(r)); return r
    except Exception: anota(paso, {'error': traceback.format_exc()[-1200:]})


def prenda(hueco, cosa):
    c = p.internal_collection; k = c.try_add_item_from_wardrobe_item(hueco, unreal.load_asset(G + cosa)); d = c.default_instance
    try: d.set_single_slot_selection(hueco, k)
    except Exception: d.try_add_slot_selection(unreal.MetaHumanPipelineSlotSelection(slot_name=hueco, selected_item=k))
    return cosa


def piel():
    P['t'] = P['importa'](); return P['pon']()


for h, c in (('Hair', 'Grooms/Bindings/Hair/WI_Hair_L_Straight'), ('Eyebrows', 'Grooms/Bindings/Eyebrows/WI_Eyebrows_M_Full'), ('Outfits', 'Clothing/WI_DefaultGarment')): prueba('poner ' + h, lambda: prenda(h, c))
if s.try_add_object_to_edit(p):
    p.preview_material_type = unreal.MetaHumanCharacterSkinPreviewMaterial.EDITABLE
    pasos = [('tono', R['cara']), ('ojos', R['ojos']), ('maquillaje', R['maquillaje']), ('pestañas', R['pestanas'])] + ([] if '/Valentina_' in RUTA else [('cuerpo', R['cuerpo'])]) + [('piel de la foto', piel), ('color del pelo', R['color_pelo'])]
    for n, f in pasos: prueba(n, f)
    prueba('guardar', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False)); s.remove_object_to_edit(p)
else: anota('error', 'no se puede editar')
anota('fin', True)
exec(compile(open(D + 'ue_foto.py', encoding='utf-8').read(), 'ue_foto.py', 'exec'), {'__name__': 'fotos'})
