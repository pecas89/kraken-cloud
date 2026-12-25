"""Se ejecuta dentro de Unreal con tarjeta gráfica. Epic trae personajes ya hechos: mira cuáles son mujeres y les saca una foto de cerca,
   para partir de la que más se parezca a Valentina y no de la cara neutra. No cambia ni guarda nada. Deja base/mujeres/*.png y base/mujeres.json."""
import json, os, time, traceback
import unreal

B = '/proyecto/base'; os.makedirs(B + '/mujeres', exist_ok=True)
exec(compile(open('/proyecto/ue_foto.py', encoding='utf-8').read().split('unreal.EditorPythonScripting.set_keep')[0], 'ue_foto.py', 'exec'))      # de aquí salen luz(), fondo() y camara()
ANCHO, ALTO, ESPERA, TOPE = 540, 675, 9, 45                   # segundos por personaje y cuántos como mucho
datos = {}


def anota(paso, dato=None):
    datos[paso] = dato; json.dump(datos, open(f'{B}/mujeres.json', 'w'), indent=1, default=str); unreal.log(f'MUJERES {paso}: {str(dato)[:300]}')


def lista():
    r = unreal.AssetRegistryHelpers.get_asset_registry(); r.search_all_assets(True); t = []
    for a in r.get_assets_by_class(unreal.TopLevelAssetPath('/Script/MetaHumanCharacter', 'MetaHumanCharacter'), True) or []: t.append(str(a.package_name))
    return sorted(x for x in t if not x.startswith('/Game/'))


def cuerpo(p):
    return {str(c.name): [round(c.min_measurement, 2), round(c.target_measurement, 2), round(c.max_measurement, 2), bool(c.is_active)] for c in s.get_body_constraints(p)}


mundo = None; vista = None; ahora = None; pendientes = []
try:
    anota('nivel', nivel()); mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(); pendientes = lista(); anota('lista', pendientes[:]); pendientes = pendientes[:TOPE]
except Exception: anota('error', traceback.format_exc()[-1500:])


def empieza(ruta):
    global vista
    p = unreal.load_asset(ruta)
    if not s.try_add_object_to_edit(p): raise RuntimeError('no se deja abrir')
    d = {'cuerpo': cuerpo(p)}; a = s.spawn_meta_human_actor(p, True); s.assemble_for_preview(character=p); r = list(s.get_face_landmarks(p)); c = V(*[sum(getattr(v, k) for v in r) / len(r) for k in 'xyz'])
    d['rasgos'] = [[round(v.x, 3), round(v.y, 3), round(v.z, 3)] for v in r]
    if vista is None:
        luz(V(90, 150, c.z + 60), c, 34, 120, 150, 5400); luz(V(-130, 130, c.z + 5), c, 20, 180, 180, 5800); luz(V(-90, -120, c.z + 70), c, 45, 40, 120, 4600); fondo(V(0, -260, c.z), c); vista = camara(mundo, V(0, c.y + 170, c.z), c, 10.5)
    vista[0].get_owner().set_actor_location(V(0, c.y + 170, c.z), False, False); return [ruta, p, a, d, time.time()]


def acaba(x):
    ruta, p, a, d, _ = x; n = ruta.split('/')[-1]
    for _i in range(10): vista[0].capture_scene()
    unreal.RenderingLibrary.export_render_target(mundo, vista[1], B + '/mujeres', n + '.png'); act.destroy_actor(a); s.remove_object_to_edit(p); anota(n, d)


def tic(_):
    global ahora
    try:
        if ahora:
            if time.time() - ahora[4] < ESPERA: vista[0].capture_scene(); return
            x, ahora = ahora, None; acaba(x); return
        if pendientes: ahora = empieza(pendientes.pop(0)); return
    except Exception: anota('error ' + str(len(datos)), traceback.format_exc()[-900:]); ahora = None; return
    unreal.unregister_slate_post_tick_callback(mano); anota('fin', True); unreal.EditorPythonScripting.set_keep_python_script_alive(False)


unreal.EditorPythonScripting.set_keep_python_script_alive(True); mano = unreal.register_slate_post_tick_callback(tic)
