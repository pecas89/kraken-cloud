"""Se ejecuta dentro de Unreal. Crea el personaje y saca a /proyecto/base la cara de partida de MetaHuman, para moldearla fuera.
   Los archivos que salen son de Epic: se quedan en la máquina, no se suben a ningún sitio."""
import array, json, os, traceback
import unreal

SALIDA = '/proyecto/base'
os.makedirs(SALIDA, exist_ok=True)
info = {'errores': []}


def intenta(nombre, f):
    try:
        info[nombre] = f()
    except Exception as e:
        info['errores'].append(f'{nombre}: {e}')
        unreal.log_warning(traceback.format_exc())


def guarda(nombre, vertices, indices=None):
    array.array('f', [c for v in vertices for c in (v.x, v.y, v.z)]).tofile(open(f'{SALIDA}/{nombre}.v', 'wb'))
    if indices is not None:
        array.array('i', [int(i) for i in indices]).tofile(open(f'{SALIDA}/{nombre}.i', 'wb'))
    return [len(vertices), len(indices or []) // 3]


s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
registro = unreal.AssetRegistryHelpers.get_asset_registry()
registro.scan_paths_synchronous(['/MetaHumanCharacter'], True)
mallas = [str(a.package_name) for c in ('/MetaHumanCharacter/Face', '/MetaHumanCharacter/Body') for a in registro.get_assets_by_path(c, True) or [] if str(a.asset_class_path.asset_name) == 'SkeletalMesh']
info['mallas'] = mallas
for i, m in enumerate(mallas[:12]):
    intenta('malla ' + m, lambda: guarda(f'm{i}_' + m.split('/')[-1], *s.get_mesh_data_for_conforming(unreal.load_asset(m))[:2]))

ruta = '/Game/Valentina/Valentina'
if unreal.EditorAssetLibrary.does_asset_exist(ruta):
    p = unreal.load_asset(ruta)
else:
    p = unreal.AssetToolsHelpers.get_asset_tools().create_asset('Valentina', '/Game/Valentina', unreal.MetaHumanCharacter, unreal.new_object(type=unreal.MetaHumanCharacterFactoryNew))
if s.try_add_object_to_edit(p):
    intenta('puntos', lambda: guarda('puntos', s.get_face_landmarks(p)))
    intenta('coeficientes', lambda: len(s.get_face_model_coefficients(p)))
    s.remove_object_to_edit(p)
    unreal.EditorAssetLibrary.save_asset(ruta)
else:
    info['errores'].append('no se puede editar el personaje')

with open(f'{SALIDA}/ayuda.txt', 'w') as f:
    for n in ('fit_state_to_target_vertices', 'conform_to_target_meshes', 'get_face_landmarks', 'translate_face_landmarks', 'set_face_model_coefficients', 'get_mesh_data_for_conforming', 'import_from_template'):
        f.write(f'===== {n}\n{getattr(s, n).__doc__}\n')
    for n in ('MetaHumanCharacterFitToVerticesParams', 'FitToTargetOptions', 'MetaHumanAlignmentOptions', 'ConformTargetParams', 'TargetPartsType', 'MetaHumanGeometryExportParams', 'MetaHumanCharacterSkinProperties'):
        c = getattr(unreal, n)
        f.write(f'===== {n}\n{c.__doc__}\n{[a for a in dir(c) if a.isupper()]}\n')
    b = unreal.MetaHumanCharacterExportBlueprintLibrary
    for n in [a for a in dir(b) if a.startswith('export')]:
        f.write(f'===== {n}\n{getattr(b, n).__doc__}\n')
json.dump(info, open(f'{SALIDA}/info.json', 'w'), indent=1)
unreal.log('BASE_OK')
