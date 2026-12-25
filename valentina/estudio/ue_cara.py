"""Se ejecuta dentro de Unreal, después de moldea.py. Pone la cara de /proyecto/base/cara.v al personaje y saca cómo ha quedado.
   Prueba dos versiones: «limpia» (solo lo que Epic sabe hacer con sus caras) y «valentina» (con los detalles finos). Se guarda la segunda."""
import array, json, traceback
import unreal

B = '/proyecto/base'
RUTA = open(B + '/ruta.txt').read().strip() if __import__('os').path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'      # ruta.txt dice con qué personaje se trabaja
info = {}
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def lee(nombre):
    a = array.array('f'); d = open(f'{B}/{nombre}.v', 'rb').read(); a.frombytes(d)
    return [unreal.Vector(a[i], a[i + 1], a[i + 2]) for i in range(0, len(a), 3)]


def guarda(nombre, v, i):
    array.array('f', [c for p in v for c in (p.x, p.y, p.z)]).tofile(open(f'{B}/{nombre}.v', 'wb')); array.array('i', [int(x) for x in i]).tofile(open(f'{B}/{nombre}.i', 'wb'))


def pon(personaje, puntos, cortes, limpia):
    trozos = [puntos[a:b] for a, b in zip(cortes, cortes[1:])]; ojos = [t for t in trozos if len(t) == 770]
    q = unreal.MetaHumanCharacterFitToVerticesParams(); o = unreal.FitToTargetOptions()
    o.alignment_options = unreal.MetaHumanAlignmentOptions.NONE; o.adapt_neck = True; o.disable_high_frequency_delta = limpia
    q.options = o; q.head_vertices = trozos[0]
    if len(ojos) == 2: q.left_eye_vertices, q.right_eye_vertices = ojos
    dientes = [t for t in trozos if len(t) == 4246]
    if dientes: q.teeth_vertices = dientes[0]
    bien = s.fit_state_to_target_vertices(personaje, q)
    if bien: s.commit_face_state(personaje)
    return {'aceptada': bool(bien), 'cabeza': len(trozos[0]), 'ojos': len(ojos), 'dientes': bool(dientes)}


def saca(personaje, nombre):
    e = unreal.MetaHumanGeometryExportParams(); e.head_skeletal_mesh = True; e.body_skeletal_mesh = False; e.full_body_skeletal_mesh = False
    e.project_path = '/Game/Valentina/' + nombre; e.overwrite_existing_assets = True
    unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(personaje, e)
    r = unreal.AssetRegistryHelpers.get_asset_registry(); hay = [str(a.package_name) for a in r.get_assets_by_path(e.project_path, True) or [] if str(a.asset_class_path.asset_name) == 'SkeletalMesh']
    if not hay: return {'malla': None}
    v, i, *_ = s.get_mesh_data_for_conforming(unreal.load_asset(hay[0])); guarda(nombre, v, i); return {'malla': hay[0], 'puntos': len(v)}


def anota(**k):
    """Escribe antes de cada paso: si Unreal se cae, el archivo dice dónde."""
    info.update(k); json.dump(info, open(f'{B}/cara_info.json', 'w'), indent=1)
    with open(f'{B}/cara_pasos.txt', 'a') as f: f.write(json.dumps(k)[:600] + '\n')


def rasgos(personaje):
    return [(v.x, v.y, v.z) for v in s.get_face_landmarks(personaje)]


def distancia(a, b):
    d = [sum((x - y) ** 2 for x, y in zip(p, q)) ** .5 for p, q in zip(a, b)]; return {'media_cm': round(sum(d) / len(d), 4), 'maxima_cm': round(max(d), 4)}


open(f'{B}/cara_pasos.txt', 'w').close()
cortes = json.load(open(f'{B}/cara.json')); p = unreal.load_asset(RUTA)
if s.try_add_object_to_edit(p):
    r0 = rasgos(p); anota(paso='editando', rasgos=len(r0))
    saco = '-SacaMalla' in unreal.SystemLibrary.get_command_line()      # sacar la malla pide el editor completo: en el commandlet no hay ventanas y se cierra
    for nombre, limpia in (('limpia', True), ('valentina', False)):
        try:
            anota(paso='voy a poner ' + nombre); x = pon(p, lee('cara'), cortes, limpia); x['rasgos_movidos'] = distancia(r0, rasgos(p)); anota(**{nombre: x, 'paso': nombre + ' puesta'})
            if nombre == 'valentina': unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False); anota(paso='personaje guardado')
            if saco: anota(**{'malla ' + nombre: saca(p, nombre), 'paso': 'malla sacada'})
        except Exception:
            anota(**{nombre: {'error': traceback.format_exc()}})
    s.remove_object_to_edit(p); anota(paso='fin')
else:
    anota(error='no se puede editar el personaje')
unreal.log('CARA_OK ' + json.dumps(info)[:1500])
