"""Se ejecuta dentro de Unreal con tarjeta gráfica, después de piel.py. Le pone a Valentina la piel pintada con su foto (base/piel.png) y le saca fotos."""
import json, traceback
import unreal

B, T = '/proyecto/base', 'T_Valentina_Cara'
RUTA = open(B + '/ruta.txt').read().strip() if __import__('os').path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'
info = {}; s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/piel.json', 'w'), indent=1, default=str); unreal.log(f'PIEL {paso}: {str(dato)[:300]}')


def prueba(paso, f):
    anota(paso, 'empezando')
    try: r = f(); anota(paso, str(r)); return r
    except Exception: anota(paso, {'error': traceback.format_exc()[-1500:]})


def importa():
    k = unreal.AssetImportTask(); k.filename = B + '/piel.png'; k.destination_path = '/Game/Valentina'; k.destination_name = T; k.automated = True; k.replace_existing = True; k.save = True
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([k]); t = unreal.load_asset(f'/Game/Valentina/{T}')
    t.set_editor_property('srgb', True); t.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_BC7); unreal.EditorAssetLibrary.save_loaded_asset(t); return t


def pon():
    a = p.get_editor_property('skin_settings'); o = a.get_editor_property('texture_material_overrides'); x = o.get_editor_property('texture_overrides'); m = x.get_editor_property('face'); m[unreal.FaceTextureType.BASECOLOR] = t
    x.set_editor_property('face', m); o.set_editor_property('texture_overrides', x); o.set_editor_property('enable_texture_overrides', True); a.set_editor_property('texture_material_overrides', o); s.commit_skin_settings(p, a)
    return p.get_editor_property('skin_settings').get_editor_property('texture_material_overrides').export_text()[:500]


p = unreal.load_asset(RUTA); t = prueba('importar', importa)
if t and s.try_add_object_to_edit(p):
    prueba('poner la piel', pon); prueba('guardar', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False)); s.remove_object_to_edit(p)
anota('fin', True)
exec(compile(open('/proyecto/ue_foto.py', encoding='utf-8').read(), 'ue_foto.py', 'exec'), {'__name__': 'fotos'})
