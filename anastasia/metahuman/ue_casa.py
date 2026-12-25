"""Se ejecuta dentro de Unreal 5.8 (editor completo, con tarjeta). Mete la casa (casa-unreal.glb) en un nivel, /Game/Casa/Casa, y le saca fotos.
   Suelo y paredes sólidos, luz de noche con Lumen, la costa iluminada al fondo, y Anastasia junto a la chimenea si ya existe.
   Si la casa ya está importada no la importa otra vez. Apunta lo que hace en casa.json."""
import json, math, os, time, traceback
import unreal

B = '/proyecto/anastasia'; NIVEL = '/Game/Casa/Casa'; info = {}; V, C = unreal.Vector, unreal.LinearColor; E = unreal.EditorAssetLibrary
act = unreal.get_editor_subsystem(unreal.EditorActorSubsystem); niv = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
SITIOS = {'entrada': (0, -18.6, 0, 90), 'salon_chimenea': (2.05, 9.35, 0, -111), 'cocina': (8.3, 4.6, 0, 41), 'estudio': (-10, 9.7, 0, -75), 'cine': (-8.1, .7, 0, 161), 'terraza': (-6.6, -3.2, 0, -138), 'cuarto_pedro': (10.8, 4.1, 3.62, -18), 'cuarto_anastasia': (-14, 4, 3.62, -30), 'cuarto_valentina': (-14, 7, 3.62, 31)}


def anota(k, dato=None): info[k] = dato; json.dump(info, open(f'{B}/casa.json', 'w'), indent=1, default=str); unreal.log(f'CASA {k}: {str(dato)[:300]}')


def prueba(k, f, *a):
    anota(k, 'empezando')
    try: r = f(*a); anota(k, r if isinstance(r, (dict, list, int, float, bool, str)) else 'bien'); return r
    except Exception: anota(k, {'error': traceback.format_exc()[-1500:]})


def pon(cosa, **k):
    for n, v in k.items(): cosa.set_editor_property(n, v)
    return cosa


def importa():
    p = unreal.ImportAssetParameters(); pon(p, is_automated=True, replace_existing=True, import_level=niv.get_current_level()); m = unreal.InterchangeManager.get_interchange_manager_scripted(); f = unreal.InterchangeManager.create_source_data(B + '/casa-unreal.glb')
    if not m.can_translate_source_data(f, True): raise RuntimeError('Unreal no sabe abrir el archivo: falta el complemento Interchange de glTF')
    t = time.time(); bien = m.import_scene('/Game/Casa', f, p); return {'bien': bool(bien), 'segundos': round(time.time() - t), 'actores': len(act.get_all_level_actors())}


def solidas():
    """Que no se atraviesen paredes ni suelos: se usa la forma exacta de cada pieza."""
    n = 0
    for a in act.get_all_level_actors():
        if not isinstance(a, unreal.StaticMeshActor): continue
        m = a.static_mesh_component.static_mesh; b = m.get_editor_property('body_setup') if m else None
        if b: pon(b, collision_trace_flag=unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE); E.save_loaded_asset(m, False); n += 1
    return n


def luces():
    """183 luces con sombra son demasiadas para una tarjeta pequeña: sombra solo en las 24 más fuertes, y cada una llega a su cuarto y no más."""
    t = []
    for a in act.get_all_level_actors():
        if isinstance(a, (unreal.PointLight, unreal.SpotLight)): c = a.get_component_by_class(unreal.LightComponent); t.append((c.get_editor_property('intensity'), c))
    t.sort(key=lambda x: -x[0])
    for i, (f, c) in enumerate(t): c.set_mobility(unreal.ComponentMobility.MOVABLE); pon(c, cast_shadows=i < 24, attenuation_radius=1400. if i < 24 else 800.)
    return {'luces': len(t), 'más fuerte': t[0][0] if t else None, 'más floja': t[-1][0] if t else None}


def noche():
    a = act.spawn_actor_from_class(unreal.DirectionalLight, V(0, 0, 3000), unreal.Rotator(pitch=-38, yaw=-60, roll=0)); c = a.get_component_by_class(unreal.DirectionalLightComponent); c.set_mobility(unreal.ComponentMobility.MOVABLE); c.set_intensity(.25); c.set_light_color(C(.55, .68, 1, 1)); a.set_actor_label('luna')
    k = act.spawn_actor_from_class(unreal.SkyLight, V(0, 0, 1500)); q = k.get_component_by_class(unreal.SkyLightComponent); q.set_mobility(unreal.ComponentMobility.MOVABLE); q.set_intensity(.5); k.set_actor_label('cielo')
    v = act.spawn_actor_from_class(unreal.PostProcessVolume, V(0, 0, 0)); v.set_actor_label('imagen'); pon(v, unbound=True); s = v.get_editor_property('settings')
    for n, x in (('dynamic_global_illumination_method', unreal.DynamicGlobalIlluminationMethod.LUMEN), ('reflection_method', unreal.ReflectionMethod.LUMEN), ('auto_exposure_method', unreal.AutoExposureMethod.AEM_HISTOGRAM), ('auto_exposure_bias', .3), ('motion_blur_amount', 0.), ('bloom_intensity', .5)): pon(s, **{'override_' + n: True, n: x})
    pon(v, settings=s); return True


def costa():
    """La ciudad iluminada: una lámina muy lejos, al norte, que brilla sola."""
    k = unreal.AssetImportTask(); pon(k, filename=B + '/ciudad.png', destination_path='/Game/Casa', destination_name='T_Costa', automated=True, replace_existing=True, save=True); unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([k]); L = unreal.MaterialEditingLibrary
    m = unreal.load_asset('/Game/Casa/M_Costa') if E.does_asset_exist('/Game/Casa/M_Costa') else unreal.AssetToolsHelpers.get_asset_tools().create_asset('M_Costa', '/Game/Casa', unreal.Material, unreal.MaterialFactoryNew()); L.delete_all_material_expressions(m); pon(m, shading_model=unreal.MaterialShadingModel.MSM_UNLIT, two_sided=True)
    x = L.create_material_expression(m, unreal.MaterialExpressionTextureSample, -400, 0); pon(x, texture=unreal.load_asset('/Game/Casa/T_Costa')); L.connect_material_property(x, 'RGB', unreal.MaterialProperty.MP_EMISSIVE_COLOR); L.recompile_material(m); E.save_loaded_asset(m, False)
    n, z = sitio('salon_chimenea')[0], 1700; norte = -1 if n.y < sitio('entrada')[0].y else 1; a = act.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), V(0, norte * 19000, z)); a.set_actor_scale3d(V(300, 125, 1)); a.set_actor_rotation(unreal.Rotator(pitch=0, yaw=0 if norte < 0 else 180, roll=90), False); a.static_mesh_component.set_material(0, m); a.set_actor_label('costa'); return {'norte': norte}


def sitio(n):
    """Los puntos «sitio_…» que trae el archivo. Si Unreal no los ha creado, sus coordenadas de siempre (de Blender a Unreal: x, -y, z, en cm)."""
    for a in act.get_all_level_actors():
        if str(a.get_actor_label()).startswith('sitio_' + n): return a.get_actor_location(), a.get_actor_rotation().yaw
    x, y, z, g = SITIOS[n]; return V(x * 100, -y * 100, z * 100), -g


def gente():
    r = {}; p, g = sitio('entrada'); i = act.spawn_actor_from_class(unreal.PlayerStart, p + V(0, 0, 100), unreal.Rotator(pitch=0, yaw=g, roll=0)); r['inicio'] = str(i.get_actor_label())
    if E.does_asset_exist('/Game/Anastasia/Anastasia'):
        s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); q = unreal.load_asset('/Game/Anastasia/Anastasia'); p, g = sitio('salon_chimenea')
        if s.is_object_added_for_editing(q) or s.try_add_object_to_edit(q): a = s.spawn_meta_human_actor(q, True); s.assemble_for_preview(q); a.set_actor_location(p, False, False); a.set_actor_rotation(unreal.Rotator(pitch=0, yaw=g - 90, roll=0), False); r['anastasia'] = [round(p.x), round(p.y), round(p.z)]      # los MetaHuman miran hacia +Y
    return r


def camaras():
    mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(); r = {}; ojo = V(0, 0, 162); f = lambda n: sitio(n)[0]; ch = f('salon_chimenea'); en = f('entrada')
    vistas = {'entrada': (en + V(0, 0, 175), V(ch.x * 0, ch.y, 300), 80), 'salon': (V(0, en.y + (ch.y - en.y) * .72, 165), V(0, ch.y, 200), 82), 'anastasia': (ch + (V(0, en.y, 0) - V(0, ch.y, 0)) * .09 + V(-60, 0, 150), ch + V(0, 0, 125), 48)}
    for n in ('cocina', 'estudio', 'cine', 'terraza', 'cuarto_pedro', 'cuarto_valentina', 'cuarto_anastasia'): p, g = sitio(n); vistas[n] = (p + ojo, p + V(400 * math.cos(math.radians(g)), 400 * math.sin(math.radians(g)), 120), 82)
    for n, (a, b, campo) in vistas.items():
        c = act.spawn_actor_from_class(unreal.SceneCapture2D, a, unreal.MathLibrary.find_look_at_rotation(a, b), True).capture_component2d; t = unreal.RenderingLibrary.create_render_target2d(mundo, 1280, 720, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB); pon(c, texture_target=t, capture_source=unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR, fov_angle=campo, capture_every_frame=False, capture_on_movement=False, always_persist_rendering_state=True); r[n] = (c, t)
    return mundo, r


def fotografia(mundo, vistas):
    """Lumen reparte la luz poco a poco: cada cámara mira 40 fotogramas seguidos antes de disparar."""
    unreal.EditorPythonScripting.set_keep_python_script_alive(True); unreal.AutomationLibrary.finish_loading_before_screenshot(); cola = [(n, i) for n in vistas for i in range(41)]; os.makedirs(B + '/casa', exist_ok=True); t0 = time.time()
    def tic(_):
        try:
            if time.time() - t0 < 30: return      # materiales
            if cola:
                n, i = cola.pop(0); c, t = vistas[n]; c.capture_scene()
                if i == 40: unreal.RenderingLibrary.export_render_target(mundo, t, B + '/casa', n + '.png'); anota('foto ' + n, True)
                return
        except Exception: anota('error fotos', traceback.format_exc()[-900:]); cola.clear()
        unreal.unregister_slate_post_tick_callback(mano[0]); anota('fin', True); unreal.EditorPythonScripting.set_keep_python_script_alive(False)
    mano = [unreal.register_slate_post_tick_callback(tic)]


try:
    if E.does_asset_exist(NIVEL): anota('nivel', bool(niv.load_level(NIVEL)))
    else:
        otros = [str(a) for a in E.list_assets('/Game', True) if 'casa' in str(a).lower()]; anota('ya había de la casa', otros[:30]); anota('nivel nuevo', bool(niv.new_level(NIVEL))); r = prueba('importar', importa)
        if not (r and r.get('bien')): raise RuntimeError('la casa no se ha podido importar; mira «importar»')
        for n, f in (('sólidas', solidas), ('luces', luces), ('noche', noche), ('costa', costa)): prueba(n, f)
        prueba('guardar', lambda: bool(niv.save_current_level()))
    anota('sitios', sorted(str(a.get_actor_label()) for a in act.get_all_level_actors() if str(a.get_actor_label()).startswith('sitio_'))); prueba('gente', gente); m, v = camaras(); fotografia(m, v)
except Exception: anota('error', traceback.format_exc()[-2000:]); anota('fin', False)
