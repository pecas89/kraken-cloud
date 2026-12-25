"""Se ejecuta dentro de Unreal (editor completo). Copia el personaje de Epic que dice base/elegida.txt y saca su cara, para que moldea.py parta de una mujer.
   El personaje nuevo es /Game/Valentina/Valentina_<nombre>; el de antes no se toca. Deja base/mujer.v/.i, base/ruta.txt y base/base_mujer.json."""
import array, json, traceback
import unreal

B = '/proyecto/base'; NOMBRE = open(B + '/elegida.txt').read().strip(); ORIGEN = '/MetaHumanCharacter/Optional/Presets/' + NOMBRE; NUEVA = '/Game/Valentina/Valentina_' + NOMBRE.replace('-', '_')
info = {}; s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); E = unreal.EditorAssetLibrary


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/base_mujer.json', 'w'), indent=1, default=str); unreal.log(f'BASE {paso}: {str(dato)[:300]}')


def saca(p):
    e = unreal.MetaHumanGeometryExportParams(); e.head_skeletal_mesh = True; e.body_skeletal_mesh = False; e.full_body_skeletal_mesh = False; e.project_path = '/Game/Valentina/base_mujer'; e.overwrite_existing_assets = True
    unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(p, e); r = unreal.AssetRegistryHelpers.get_asset_registry()
    hay = [str(a.package_name) for a in r.get_assets_by_path(e.project_path, True) or [] if str(a.asset_class_path.asset_name) == 'SkeletalMesh']; v, i, *_ = s.get_mesh_data_for_conforming(unreal.load_asset(hay[0]))
    array.array('f', [c for q in v for c in (q.x, q.y, q.z)]).tofile(open(B + '/mujer.v', 'wb')); array.array('i', [int(x) for x in i]).tofile(open(B + '/mujer.i', 'wb')); return {'puntos': len(v), 'malla': hay[0]}


try:
    if not E.does_asset_exist(NUEVA): anota('copiar', str(E.duplicate_asset(ORIGEN, NUEVA)))
    p = unreal.load_asset(NUEVA); anota('personaje', p.get_path_name())
    if not s.try_add_object_to_edit(p): raise RuntimeError('no se puede editar')
    anota('cuerpo', {str(c.name): [bool(c.is_active), round(c.target_measurement, 1)] for c in s.get_body_constraints(p)}); anota('guardar', E.save_asset(NUEVA, only_if_is_dirty=False)); anota('cara', saca(p)); s.remove_object_to_edit(p)
    open(B + '/ruta.txt', 'w').write(NUEVA); anota('ruta', NUEVA)
except Exception: anota('error', traceback.format_exc()[-1500:])
anota('fin', True)
