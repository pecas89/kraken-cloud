"""Se ejecuta dentro de Unreal con tarjeta gráfica (editor completo, -RenderOffscreen, sin -nullrhi). Pone a Valentina en un estudio y le saca fotos en color.
   Deja base/foto_<vista>_<vez>.png y base/foto.json. Repite las fotos porque al principio Unreal aún está preparando los materiales."""
import json, math, time, traceback
import unreal

B, NIVEL = '/proyecto/base', '/Game/Valentina/Estudio'
RUTA = open(B + '/ruta.txt').read().strip() if __import__('os').path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'
ANCHO, ALTO = 1080, 1350
MOMENTOS = [25, 120]                                       # segundos desde que la escena está lista
PELO = {'Hair': {'Melanin': .82, 'Redness': .3}, 'Eyebrows': {'Melanin': .85, 'Redness': .25}}
info, V = {}, unreal.Vector
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); act = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/foto.json', 'w'), indent=1, default=str); unreal.log(f'FOTO {paso}: {str(dato)[:300]}')


def prueba(paso, f):
    anota(paso, 'empezando')
    try: r = f(); anota(paso, r if isinstance(r, (dict, list, int, float, bool)) else 'bien'); return r
    except Exception: anota(paso, {'error': traceback.format_exc()[-1500:]})


def nivel():
    n = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    return n.load_level(NIVEL) if unreal.EditorAssetLibrary.does_asset_exist(NIVEL) else n.new_level(NIVEL)


def mira(desde, hacia): return unreal.MathLibrary.find_look_at_rotation(desde, hacia)


def luz(donde, hacia, fuerza, ancho, alto, grados):
    a = act.spawn_actor_from_class(unreal.RectLight, donde, mira(donde, hacia), True); c = a.get_component_by_class(unreal.RectLightComponent)
    c.set_mobility(unreal.ComponentMobility.MOVABLE); c.set_intensity_units(unreal.LightUnits.CANDELAS); c.set_intensity(fuerza)
    c.set_source_width(ancho); c.set_source_height(alto); c.set_attenuation_radius(1200); c.set_use_temperature(True); c.set_temperature(grados); return a


def ambiente(fuerza):
    """Luz de relleno por todas partes: sin ella las sombras salen negras."""
    a = act.spawn_actor_from_class(unreal.SkyLight, V(0, 0, 300), unreal.Rotator(), True); c = a.get_component_by_class(unreal.SkyLightComponent); c.set_mobility(unreal.ComponentMobility.MOVABLE)
    for q in ('/Engine/MapTemplates/Sky/DaylightAmbientCubemap', '/Engine/EngineResources/GrayLightTextureCube'):
        if unreal.EditorAssetLibrary.does_asset_exist(q): c.set_editor_property('source_type', unreal.SkyLightSourceType.SLS_SPECIFIED_CUBEMAP); c.set_editor_property('cubemap', unreal.load_asset(q)); break
    c.set_intensity(fuerza); c.set_light_color(unreal.LinearColor(1, .95, .9, 1)); anota('ambiente', str(c.get_editor_property('cubemap')))


def fondo(donde, hacia):
    a = act.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), donde, unreal.Rotator(), True); a.set_actor_scale3d(V(12, 12, 1))
    a.set_actor_rotation(unreal.MathLibrary.make_rot_from_z(hacia - donde), False)
    m = a.static_mesh_component.create_dynamic_material_instance(0, unreal.load_asset('/Engine/BasicShapes/BasicShapeMaterial')); m.set_vector_parameter_value('Color', unreal.LinearColor(.16, .11, .09, 1))


def camara(mundo, donde, hacia, campo):
    a = act.spawn_actor_from_class(unreal.SceneCapture2D, donde, mira(donde, hacia), True); c = a.capture_component2d
    t = unreal.RenderingLibrary.create_render_target2d(mundo, ANCHO, ALTO, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    c.set_editor_property('texture_target', t); c.set_editor_property('capture_source', unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR); c.set_editor_property('fov_angle', campo)
    c.set_editor_property('capture_every_frame', False); c.set_editor_property('capture_on_movement', False); c.set_editor_property('always_persist_rendering_state', True)
    q = c.get_editor_property('post_process_settings')
    for k, v in (('auto_exposure_method', unreal.AutoExposureMethod.AEM_HISTOGRAM), ('auto_exposure_bias', -1.), ('bloom_intensity', .15), ('film_slope', .8), ('film_toe', .45), ('auto_exposure_speed_up', 20.), ('auto_exposure_speed_down', 20.), ('motion_blur_amount', 0.), ('vignette_intensity', .25)):
        q.set_editor_property('override_' + k, True); q.set_editor_property(k, v)
    c.set_editor_property('post_process_settings', q); return c, t


def pelo(p):
    d = p.internal_collection.default_instance; r = {}
    for ruta in d.get_instance_parameter_item_paths():
        ps = {str(x.name): x for x in d.get_instance_parameters(item_path=ruta)}; r[str(ruta.export_text())[:120]] = sorted(ps)
        for n, v in PELO['Hair'].items():
            if n in ps and 'ColorShirt' not in ' '.join(ps): ps[n].set_float(value=v)
    return r


def monta():
    anota('nivel', nivel()); p = unreal.load_asset(RUTA); mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    if not s.try_add_object_to_edit(p): raise RuntimeError('no se puede editar el personaje')
    a = s.spawn_meta_human_actor(p, True); prueba('montar', lambda: s.assemble_for_preview(character=p)); prueba('color del pelo', lambda: pelo(p)); prueba('montar otra vez', lambda: s.assemble_for_preview(character=p))
    prueba('guardar', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False))
    r = [v for v in s.get_face_landmarks(p)]; c = V(*[sum(getattr(v, k) for v in r) / len(r) for k in 'xyz']); o, e = a.get_actor_bounds(False); y = 1 if c.y > 0 else -1
    anota('sitio', {'cara': [round(c.x, 1), round(c.y, 1), round(c.z, 1)], 'centro': [round(o.x), round(o.y), round(o.z)], 'medio tamaño': [round(e.x), round(e.y), round(e.z)], 'mallas': [f'{type(k).__name__} {k.get_name()}' for k in a.get_components_by_class(unreal.PrimitiveComponent)]})
    # Luz de retrato: principal grande y suave casi de frente, relleno generoso al otro lado y un contraluz discreto. Todas de color parecido, para no amarillear la piel
    luz(V(70, y * 170, c.z + 45), c, 24, 200, 200, 5500); luz(V(-120, y * 150, c.z + 5), c, 15, 240, 240, 5900); luz(V(-80, -y * 130, c.z + 70), c, 12, 60, 120, 5200); ambiente(.55)
    fondo(V(0, -y * 260, c.z), c)
    def pos(g, d, z=0.): g = math.radians(g); return V(c.x + d * math.sin(g), c.y + y * d * math.cos(g), c.z + z)
    return {'frente': camara(mundo, pos(0, 170, 2), c - V(0, 0, 6), 16), 'tres_cuartos': camara(mundo, pos(35, 170, 2), c - V(0, 0, 6), 16), 'cerca': camara(mundo, pos(0, 170, 0), c, 9.5)}, mundo


def fotos(vez):
    for n, (c, t) in vistas.items():
        for _ in range(12): c.capture_scene()                     # varias seguidas para que se asienten la luz y el suavizado
        unreal.RenderingLibrary.export_render_target(mundo, t, B, f'foto_{n}_{vez}.png')
    return vez


unreal.EditorPythonScripting.set_keep_python_script_alive(True)
r = prueba('escena', lambda: monta()); vistas, mundo = r if r else ({}, None)
prueba('cargar materiales', lambda: unreal.AutomationLibrary.finish_loading_before_screenshot())
t0, faltan = time.time(), list(MOMENTOS)


def tic(_):
    if faltan and vistas and time.time() - t0 < faltan[0]:
        for c, _t in vistas.values(): c.capture_scene()
        return
    if faltan and vistas:
        prueba(f'fotos {faltan[0]}', lambda: fotos(faltan[0])); faltan.pop(0)
        if faltan: return
    unreal.unregister_slate_post_tick_callback(mano); anota('fin', round(time.time() - t0)); unreal.EditorPythonScripting.set_keep_python_script_alive(False)


mano = unreal.register_slate_post_tick_callback(tic)
