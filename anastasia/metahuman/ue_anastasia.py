"""Se ejecuta dentro de Unreal 5.8 (editor completo, no el commandlet: export_geometry necesita ventanas). Hace a Anastasia con MetaHuman, paso a paso.
   Qué paso toca lo dice /proyecto/anastasia/paso.txt; todo.sh los lanza en orden:
     copias    copia las mujeres de Epic a /Game/Anastasia/Mujeres. SIN tarjeta y en el commandlet: las originales tumban Unreal si se abren con ella (lo descubrió el otro chat)
     caras     la forma de la cara y las medidas de cada copia, a mujeres/<Nombre>.v/.i/.json. SIN tarjeta: con ella Unreal se cae al preparar su piel
     base      un personaje NUEVO, /Game/Anastasia/Anastasia, con las medidas de la elegida. Nada de su piel, que es lo que tumba Unreal
     cara      le pone la cara que ha calculado cara.py (cara.v) y saca cómo queda a quedo.v/.i
     carta     fotos con varios tonos de piel, ojos y pelo, para acertar el color midiendo (con tarjeta)
     aspecto   pelo largo y rubio, cejas, pestañas, ojos azules, piel clara, maquillaje suave y ropa; y fotos (con tarjeta)
     nube      texturas buenas y huesos de la cara: los hace Epic y PIDE QUE PEDRO INICIE SESIÓN
     cine      el personaje ensamblado en calidad de cine, que es donde se ve de verdad: hasta aquí todo es el borrador del editor, con texturas pequeñas
     retrato   fotos del ensamblado con luz de retrato: las que se enseñan y se miden
     monta     la versión ligera, para moverse por la casa
   Nombres sacados de la guía oficial (MetaHuman Creator Python Scripting, UE 5.8). Cada paso apunta lo que hace en <paso>.json antes de hacerlo: si Unreal se cae, ahí se ve dónde.
   Los archivos de Epic (.v, .i, .uasset) no salen de la máquina: lo prohíbe su licencia."""
import array, json, math, os, time, traceback
import unreal

B = '/proyecto/anastasia'; RUTA = '/Game/Anastasia/Anastasia'; MUJERES = '/Game/Anastasia/Mujeres/'; OPC = '/MetaHumanCharacter/Optional/'; PASO = open(B + '/paso.txt').read().strip()
FICHA = json.load(open(B + '/ficha.json')); info = {}; V, C = unreal.Vector, unreal.LinearColor; E = unreal.EditorAssetLibrary
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); act = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def anota(k, dato=None):
    info[k] = dato; json.dump(info, open(f'{B}/{PASO}.json', 'w'), indent=1, default=str); unreal.log(f'ANASTASIA {PASO} {k}: {str(dato)[:300]}')


def prueba(k, f, *a):
    """Hace un paso y sigue aunque falle; lo que sale mal queda escrito."""
    anota(k, 'empezando')
    try: r = f(*a); anota(k, r if isinstance(r, (dict, list, int, float, bool, str)) else 'bien'); return r
    except Exception: anota(k, {'error': traceback.format_exc()[-1500:]})


def pon(cosa, **k):
    for n, v in k.items(): cosa.set_editor_property(n, v)
    return cosa


def abre(ruta=RUTA):
    p = unreal.load_asset(ruta)
    if not p: raise RuntimeError('no existe ' + ruta)
    if not s.is_object_added_for_editing(p) and not s.try_add_object_to_edit(p): raise RuntimeError('no se deja editar ' + ruta)
    return p


def guarda(): return bool(E.save_asset(RUTA, only_if_is_dirty=False))
def lee(n): a = array.array('f'); a.frombytes(open(f'{B}/{n}.v', 'rb').read()); return [V(a[i], a[i + 1], a[i + 2]) for i in range(0, len(a), 3)]


def saca_malla(p, nombre):
    """La cara tal como está ahora, en puntos y triángulos."""
    e = unreal.MetaHumanGeometryExportParams(); pon(e, head_skeletal_mesh=True, body_skeletal_mesh=False, full_body_skeletal_mesh=False, project_path='/Game/Anastasia/Mallas/' + nombre, overwrite_existing_assets=True); unreal.MetaHumanCharacterExportBlueprintLibrary.export_geometry(p, e)
    r = unreal.AssetRegistryHelpers.get_asset_registry(); hay = [str(a.package_name) for a in r.get_assets_by_path('/Game/Anastasia/Mallas/' + nombre, True) or [] if str(a.asset_class_path.asset_name) == 'SkeletalMesh']
    if not hay: raise RuntimeError('no ha salido la malla')
    v, i = s.get_mesh_data_for_conforming(unreal.load_asset(hay[0]))[:2]; array.array('f', [c for q in v for c in (q.x, q.y, q.z)]).tofile(open(f'{B}/{nombre}.v', 'wb')); array.array('i', [int(x) for x in i]).tofile(open(f'{B}/{nombre}.i', 'wb')); return {'puntos': len(v), 'malla': hay[0]}


# ---------- el estudio de fotos
def mira(a, b): return unreal.MathLibrary.find_look_at_rotation(a, b)


def luz(donde, hacia, fuerza, ancho, alto, grados):
    c = act.spawn_actor_from_class(unreal.RectLight, donde, mira(donde, hacia), True).get_component_by_class(unreal.RectLightComponent); c.set_mobility(unreal.ComponentMobility.MOVABLE); c.set_intensity_units(unreal.LightUnits.CANDELAS)
    c.set_intensity(fuerza); c.set_source_width(ancho); c.set_source_height(alto); c.set_attenuation_radius(1200); c.set_use_temperature(True); c.set_temperature(grados)


def camara(mundo, donde, hacia, campo, ancho, alto):
    c = act.spawn_actor_from_class(unreal.SceneCapture2D, donde, mira(donde, hacia), True).capture_component2d; t = unreal.RenderingLibrary.create_render_target2d(mundo, ancho, alto, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    pon(c, texture_target=t, capture_source=unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR, fov_angle=campo, capture_every_frame=False, capture_on_movement=False, always_persist_rendering_state=True); q = c.get_editor_property('post_process_settings')
    for k, v in (('auto_exposure_method', unreal.AutoExposureMethod.AEM_MANUAL), ('auto_exposure_apply_physical_camera_exposure', False), ('auto_exposure_bias', FICHA['exposicion']), ('motion_blur_amount', 0.), ('vignette_intensity', 0.), ('bloom_intensity', .1), ('film_slope', .8), ('film_toe', .45)): pon(q, **{'override_' + k: True, k: v})
    c.set_editor_property('post_process_settings', q); return c, t      # exposición fija: si se ajusta sola, un tono de piel más oscuro sale igual de claro y no se puede medir


class Estudio:
    """Un nivel vacío con luz plana de los dos lados, para que el color que se mide sea el suyo y no el de la luz."""
    def __init__(self):
        n = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem); n.load_level('/Game/Anastasia/Estudio') if E.does_asset_exist('/Game/Anastasia/Estudio') else n.new_level('/Game/Anastasia/Estudio'); self.mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(); self.vistas = {}
        for a in act.get_all_level_actors(): act.destroy_actor(a) if isinstance(a, (unreal.RectLight, unreal.SceneCapture2D, unreal.StaticMeshActor, unreal.SkyLight)) else None
    def prepara(self, p, vistas=('cerca',), ancho=720, alto=900, retrato=False):
        r = list(s.get_face_landmarks(p)); c = V(*[sum(getattr(v, k) for v in r) / len(r) for k in 'xyz']); y = 1 if c.y > 0 else -1
        def pos(g, d, z=0.): g = math.radians(g); return V(c.x + d * math.sin(g), c.y + y * d * math.cos(g), c.z + z)
        if retrato:      # principal grande casi de frente, relleno generoso, contraluz discreto y algo de luz por todas partes (la receta es del otro chat)
            for lado, d, z, f, w, h, k in ((22, 185, 45, 24, 200, 200, 5500), (-39, 190, 5, 15, 240, 240, 5900), (-148, 155, 70, 12, 60, 120, 5200)): luz(pos(lado, d, z), c, f, w, h, k)
            q = act.spawn_actor_from_class(unreal.SkyLight, V(0, 0, 300), unreal.Rotator(), True).get_component_by_class(unreal.SkyLightComponent); q.set_mobility(unreal.ComponentMobility.MOVABLE); m = '/Engine/EngineResources/GrayLightTextureCube'
            if E.does_asset_exist(m): pon(q, source_type=unreal.SkyLightSourceType.SLS_SPECIFIED_CUBEMAP, cubemap=unreal.load_asset(m))
            q.set_intensity(.55)
        else:
            for g in (42, -42): luz(pos(g, 170, 35), c, FICHA['luz'], 170, 190, 5600)
            luz(pos(0, 150, -70), c, FICHA['luz'] * .35, 160, 80, 5600)
        a = act.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), pos(180, 220), unreal.Rotator(), True); a.set_actor_scale3d(V(14, 14, 1)); a.set_actor_rotation(unreal.MathLibrary.make_rot_from_z(c - pos(180, 220)), False)
        a.static_mesh_component.create_dynamic_material_instance(0, unreal.load_asset('/Engine/BasicShapes/BasicShapeMaterial')).set_vector_parameter_value('Color', C(.42, .42, .43, 1))
        medio = V(c.x, c.y, c.z * .53); todas = {'cerca': (pos(0, 170), c, 11.5), 'frente': (pos(0, 170, 2), c - V(0, 0, 6), 17), 'trescuartos': (pos(40, 170, 2), c - V(0, 0, 4), 15), 'perfil': (pos(90, 170), c, 14), 'cuerpo': (V(c.x, c.y + y * 420, c.z * .6), medio, 26)}
        self.vistas = {n: camara(self.mundo, *todas[n], ancho, alto) for n in vistas}; self.expone(json.load(open(B + '/exposicion.json')) if os.path.exists(B + '/exposicion.json') else FICHA['exposicion'])
        if retrato:
            for v, _ in self.vistas.values(): q = v.get_editor_property('post_process_settings'); pon(q, auto_exposure_method=unreal.AutoExposureMethod.AEM_HISTOGRAM, auto_exposure_bias=-1., override_auto_exposure_speed_up=True, auto_exposure_speed_up=20., override_auto_exposure_speed_down=True, auto_exposure_speed_down=20.); v.set_editor_property('post_process_settings', q)
        return {'cara': [round(c.x, 1), round(c.y, 1), round(c.z, 1)]}
    def calibra(self, p):
        """Como un fotógrafo: pone una tarjeta gris al lado de su cara y ajusta la exposición hasta que sale con el gris que toca. Así los colores se pueden medir."""
        c, t = self.vistas['cerca']; o = c.get_owner().get_actor_location(); r = list(s.get_face_landmarks(p)); m = V(*[sum(getattr(v, k) for v in r) / len(r) for k in 'xyz']); a = act.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), V(m.x + 13, m.y, m.z), unreal.Rotator(), True)
        a.set_actor_scale3d(V(.05, .05, 1)); a.set_actor_rotation(unreal.MathLibrary.make_rot_from_z(o - m), False); a.static_mesh_component.create_dynamic_material_instance(0, unreal.load_asset('/Engine/BasicShapes/BasicShapeMaterial')).set_vector_parameter_value('Color', C(.18, .18, .18, 1)); exp = float(FICHA['exposicion']); w, h = t.size_x, t.size_y
        dx = round(13 / (170 * math.tan(math.radians(11.5 / 2))) * w / 2); lados = [w // 2 + dx, w // 2 - dx]; r = []
        for _ in range(9):
            for _i in range(8): c.capture_scene()
            q = [unreal.RenderingLibrary.read_render_target_pixel(self.mundo, t, x, h // 2) for x in lados]; gris = [k for k in q if max(k.r, k.g, k.b) - min(k.r, k.g, k.b) < 26]; g = (min(gris, key=lambda k: abs(k.g - 118)) if gris else q[0]).g; r.append([round(exp, 2), g])
            if abs(g - 118) < 5: break
            exp += max(-2, min(2, math.log2(max(((118 / 255) ** 2.2), 1e-4) / max(((g / 255) ** 2.2), 1e-4)))) * .8; self.expone(exp)
        json.dump(exp, open(B + '/exposicion.json', 'w')); act.destroy_actor(a); return r
    def expone(self, exp):
        for c, _ in self.vistas.values(): q = c.get_editor_property('post_process_settings'); pon(q, auto_exposure_bias=float(exp)); c.set_editor_property('post_process_settings', q)
    def foto(self, nombre, carpeta='fotos'):
        os.makedirs(f'{B}/{carpeta}', exist_ok=True)
        for n, (c, t) in self.vistas.items():
            for _ in range(10): c.capture_scene()      # varias seguidas para que se asienten la luz y el suavizado
            unreal.RenderingLibrary.export_render_target(self.mundo, t, f'{B}/{carpeta}', (f'{nombre}_{n}' if len(self.vistas) > 1 else nombre) + '.png')


def despacio(tareas, espera):
    """Unreal necesita que pasen fotogramas para cargar pelo y materiales. Cada tarea es (preparar, disparar) y entre las dos se espera."""
    cola = list(tareas); estado = {'t': 0, 'dispara': None}; unreal.EditorPythonScripting.set_keep_python_script_alive(True)
    def tic(_):
        try:
            if estado['dispara']:
                if time.time() - estado['t'] < espera: return
                f, estado['dispara'] = estado['dispara'], None; f(); return
            if cola:
                antes, f = cola.pop(0); antes(); unreal.AutomationLibrary.finish_loading_before_screenshot(); estado.update(t=time.time(), dispara=f); return
        except Exception: anota('error ' + str(len(info)), traceback.format_exc()[-900:]); estado['dispara'] = None; return
        unreal.unregister_slate_post_tick_callback(mano[0]); anota('fin', True); unreal.EditorPythonScripting.set_keep_python_script_alive(False)
    mano = [unreal.register_slate_post_tick_callback(tic)]


# ---------- su aspecto
def cuerpo(p, medidas=None):
    medidas = medidas or FICHA['cuerpo']
    cs = s.get_body_constraints(p); r = {}
    for c in cs:
        n = str(c.name)
        if n in medidas: v = min(max(medidas[n], c.min_measurement), c.max_measurement); r[n] = [round(c.target_measurement, 1), round(v, 1)]; c.is_active = True; c.target_measurement = v
    s.set_body_constraints(p, cs); s.commit_body_state(p); return r


def piel(p, u, v): a = p.get_editor_property('skin_settings'); k = a.get_editor_property('skin'); pon(k, u=u, v=v, roughness=1., show_top_underwear=True); pon(a, skin=k); s.commit_skin_settings(p, a); return {'u': u, 'v': v}


def ojos(p, u, v, saturacion=1., tinte=(1, 1, 1)):
    a = p.get_editor_property('eyes_settings')
    for lado in ('eye_left', 'eye_right'): o = a.get_editor_property(lado); i = o.get_editor_property('iris'); pon(i, primary_color_u=u, primary_color_v=v, secondary_color_u=u, secondary_color_v=min(1., v + .08), global_saturation=saturacion, global_tint=C(*tinte, 1)); pon(o, iris=i); pon(a, **{lado: o})
    s.commit_eyes_settings(p, a); return {'u': u, 'v': v}


def pelo(p, melanina, rojizo):
    """El color del pelo vive en la colección de la vista previa y solo existe después de montarla; con on_edit_preview_collection se queda guardado."""
    d = s.get_preview_collection(p).default_instance; r = {}
    for ruta in d.get_instance_parameter_item_paths():
        ps = {str(x.name): x for x in d.get_instance_parameters(item_path=ruta)}
        for n, v in (('Melanin', melanina), ('Redness', rojizo)):
            if n in ps: ps[n].set_float(value=v); r[str(ruta.export_text())[:60] + ' ' + n] = v
    s.on_edit_preview_collection(p); return r


def armario(carpeta): return sorted(str(a).split('.')[0] for a in E.list_assets(OPC + carpeta, True) if str(a).split('/')[-1].startswith('WI_'))


def elige(nombres, gustos):
    """La primera prenda que cumple el gusto más alto de la lista; cada gusto son trozos que deben estar en el nombre."""
    for g in gustos:
        for n in nombres:
            if all(t.lower() in n.split('/')[-1].lower() for t in g): return n


def viste(p, hueco, carpeta, gustos):
    hay = armario(carpeta); n = elige(hay, gustos)
    if not n: return {'nada en': carpeta, 'hay': [x.split('/')[-1] for x in hay][:80]}
    col = p.internal_collection; k = col.try_add_item_from_wardrobe_item(hueco, unreal.load_asset(n)); d = col.default_instance
    try: d.set_single_slot_selection(hueco, k)
    except Exception: d.try_add_slot_selection(unreal.MetaHumanPipelineSlotSelection(slot_name=hueco, selected_item=k))
    return {'puesto': n.split('/')[-1], 'había': [x.split('/')[-1] for x in hay][:80]}


def maquillaje(p):
    a = p.get_editor_property('makeup_settings'); l, b = a.get_editor_property('lips'), a.get_editor_property('blush'); pon(l, type=unreal.MetaHumanCharacterLipsMakeupType.NATURAL, color=C(*FICHA['labios'], 1), opacity=.35, roughness=.42)
    pon(b, color=C(.62, .22, .20, 1), intensity=.12); pon(a, lips=l, blush=b); s.commit_makeup_settings(p, a); e = p.get_editor_property('head_model_settings'); q = e.get_editor_property('eyelashes'); pon(q, type=unreal.MetaHumanCharacterEyelashesType.LONG_SLIGHT_CURL, melanin=.75, enable_grooms=True); pon(e, eyelashes=q); s.commit_head_model_settings(p, e); return True


# ---------- los pasos
def paso_copias():
    unreal.AssetRegistryHelpers.get_asset_registry().scan_paths_synchronous([OPC + 'Presets', '/Game'], True); r = {}
    for n in FICHA['mujeres']:
        c = MUJERES + n.replace('-', '_')
        if not E.does_asset_exist(c) and E.does_asset_exist(OPC + 'Presets/' + n): E.duplicate_asset(OPC + 'Presets/' + n, c); E.save_asset(c, only_if_is_dirty=False)
        r[n] = bool(E.does_asset_exist(c)); anota('copiadas', r)
    anota('fin', any(r.values()))


def paso_caras():
    """Con la tarjeta, Unreal se cae al preparar la piel de estas mujeres. Aquí no hace falta su piel: sin tarjeta, saca la forma de la cara y las medidas del cuerpo de cada una."""
    os.makedirs(B + '/mujeres', exist_ok=True); intentos = json.load(open(B + '/mujeres/intentos.json')) if os.path.exists(B + '/mujeres/intentos.json') else {}
    for x in sorted(str(q).split('.')[0] for q in E.list_assets(MUJERES, False)):
        n = x.split('/')[-1]
        if os.path.exists(f'{B}/mujeres/{n}.json') or intentos.get(n, 0) >= 2: continue      # ya está, o ya tumbó Unreal dos veces
        intentos[n] = intentos.get(n, 0) + 1; json.dump(intentos, open(B + '/mujeres/intentos.json', 'w')); anota(n, 'abriendo')
        try: p = abre(x); m = {str(c.name): round(float(c.target_measurement), 2) for c in s.get_body_constraints(p)}; r = saca_malla(p, 'mujeres/' + n); s.remove_object_to_edit(p); json.dump(m, open(f'{B}/mujeres/{n}.json', 'w')); anota(n, r)
        except Exception: anota(n, {'error': traceback.format_exc()[-900:]})
    hay = [n for n in os.listdir(B + '/mujeres') if n.endswith('.v')]; anota('listas', len(hay)); anota('fin', len(hay) >= 3)


def paso_base():
    """Un personaje nuevo, sin nada de la piel de la elegida; de ella toma las medidas del cuerpo. La cara llega en el paso siguiente."""
    n = open(B + '/elegida.txt').read().strip(); m = json.load(open(f'{B}/mujeres/{n}.json')); anota('medidas de', n)
    if not E.does_asset_exist(RUTA): anota('nuevo', str(unreal.AssetToolsHelpers.get_asset_tools().create_asset('Anastasia', '/Game/Anastasia', unreal.MetaHumanCharacter, unreal.new_object(type=unreal.MetaHumanCharacterFactoryNew))))
    p = abre(); prueba('cuerpo', cuerpo, p, {**m, **FICHA['cuerpo']}); s.remove_object_to_edit(p); anota('fin', guarda())


def paso_cara():
    p = abre(); prueba('soltar huesos', lambda: s.remove_face_rig(p)); antes = list(s.get_face_model_coefficients(p)); json.dump(antes, open(B + '/coeficientes_antes.json', 'w')) if not os.path.exists(B + '/coeficientes_antes.json') else None
    puntos, cortes = lee('cara'), json.load(open(B + '/cara_piezas.json')); t = [puntos[a:b] for a, b in zip(cortes, cortes[1:])]; o = [x for x in t if len(x) == 770]; d = [x for x in t if len(x) == 4246]
    f = unreal.FitToTargetOptions(); pon(f, alignment_options=unreal.MetaHumanAlignmentOptions.NONE, adapt_neck=True, disable_high_frequency_delta=True)      # sin detalle fino: solo formas que Epic sabe que son de una cara, así no hay arrugas
    q = unreal.MetaHumanCharacterFitToVerticesParams(); pon(q, options=f, head_vertices=t[0])
    if len(o) == 2: pon(q, left_eye_vertices=o[0], right_eye_vertices=o[1])
    if d: pon(q, teeth_vertices=d[0])
    bien = bool(s.fit_state_to_target_vertices(p, q)); anota('aceptada', bien)
    if not bien: raise RuntimeError('Unreal no ha aceptado la cara')
    s.commit_face_state(p); prueba('guardar', guarda); prueba('sacar cara', saca_malla, p, 'quedo'); s.remove_object_to_edit(p); anota('fin', True)


def paso_carta():
    p = abre(); est = Estudio(); s.spawn_meta_human_actor(p, True); prueba('pelo largo', viste, p, 'Hair', 'Grooms/Bindings/Hair', FICHA['pelo']['modelos']); s.assemble_for_preview(p); est.prepara(p, ('cerca',)); c = FICHA['carta']; t = [(lambda: None, lambda: prueba('tarjeta gris', est.calibra, p))]
    for u in c['piel_u']:
        for v in c['piel_v']: t.append((lambda u=u, v=v: piel(p, u, v), lambda u=u, v=v: est.foto(f'piel_{u}_{v}', 'carta')))
    for u in c['ojos_u']:
        for v in c['ojos_v']: t.append((lambda u=u, v=v: ojos(p, u, v), lambda u=u, v=v: est.foto(f'ojos_{u}_{v}', 'carta')))
    for m in c['melanina']:
        for r in c['rojizo']: t.append((lambda m=m, r=r: pelo(p, m, r), lambda m=m, r=r: est.foto(f'pelo_{m}_{r}', 'carta')))
    despacio(t, 3)


def paso_aspecto():
    p = abre(); col = json.load(open(B + '/colores.json')) if os.path.exists(B + '/colores.json') else FICHA['colores']; anota('cuerpo', 'el de base')
    for h, c, g in (('Hair', 'Grooms/Bindings/Hair', FICHA['pelo']['modelos']), ('Eyebrows', 'Grooms/Bindings/Eyebrows', FICHA['cejas']), ('Outfits', 'Clothing', FICHA['ropa'])): prueba('poner ' + h, viste, p, h, c, g)
    prueba('piel', piel, p, *col['piel']); prueba('ojos', ojos, p, *col['ojos']); prueba('maquillaje', maquillaje, p); est = Estudio(); s.spawn_meta_human_actor(p, True); s.assemble_for_preview(p); prueba('color del pelo', pelo, p, *col['pelo']); prueba('guardar', guarda); anota('estudio', est.prepara(p, ('cerca', 'frente', 'trescuartos', 'perfil', 'cuerpo'), 900, 1125))
    despacio([(lambda: None, lambda: est.foto('primera')), (lambda: None, lambda: (est.foto('anastasia'), guarda()))], 45)


def paso_nube():
    p = abre(); k = p.get_editor_property('skin_settings'); q = k.get_editor_property('desired_texture_sources_resolutions'); r2 = getattr(unreal.RequestTextureResolution, 'RES2K', None) or getattr(unreal.RequestTextureResolution, 'RES_2K', None)
    if r2: pon(q, **{n: r2 for n in ('face_albedo', 'face_normal', 'face_cavity', 'face_animated_maps', 'body_albedo', 'body_normal', 'body_cavity', 'body_masks')}); pon(k, desired_texture_sources_resolutions=q); s.commit_skin_settings(p, k)
    a = unreal.MetaHumanCharacterAutoRiggingRequestParams(); pon(      # la guía y la referencia de Epic escriben distinto el nombre de este tipo: vale cualquiera de los dos
        a, blocking=True, report_progress=False, rig_type=getattr(unreal.MetaHumanRigType, 'JOINTS_AND_BLEND_SHAPES', None) or getattr(unreal.MetaHumanRigType, 'JOINTS_AND_BLENDSHAPES')); prueba('huesos de la cara', lambda: s.request_auto_rigging(p, a))
    t = unreal.MetaHumanCharacterTextureRequestParams(); pon(t, blocking=True, report_progress=False); prueba('texturas buenas', lambda: s.request_texture_sources(p, t)); prueba('guardar', guarda); anota('se puede montar', bool(s.can_build_meta_human(p, True))); s.remove_object_to_edit(p); anota('fin', True)


def paso_cine(): ensambla('CINEMATIC', 'Anastasia_Cine')
def paso_monta(): ensambla('OPTIMIZED', 'Anastasia')


def ensambla(tipo, nombre):
    p = abre()
    if not s.can_build_meta_human(p, True): raise RuntimeError('todavía no se puede montar: le faltan los huesos o las texturas del paso «nube»')
    m = unreal.MetaHumanCharacterEditorBuildParameters(); pon(m, pipeline_type=getattr(unreal.MetaHumanDefaultPipelineType, tipo), pipeline_quality=unreal.MetaHumanQualityLevel.HIGH, name_override=nombre); s.build_meta_human(p, m)
    r = unreal.AssetRegistryHelpers.get_asset_registry(); r.search_all_assets(True); b = [str(a.package_name) for a in r.get_assets_by_path('/Game', True) or [] if str(a.asset_class_path.asset_name) == 'Blueprint' and str(a.package_name).split('/')[-1].endswith(nombre)]; anota('montada', b); s.remove_object_to_edit(p); anota('fin', bool(b))


def paso_retrato():
    b = json.load(open(B + '/cine.json'))['montada'][0]; p = abre(); est = Estudio(); act.spawn_actor_from_object(unreal.load_asset(b), V(0, 0, 0), unreal.Rotator(), True); anota('estudio', est.prepara(p, ('cerca', 'frente', 'trescuartos', 'perfil', 'cuerpo'), 1080, 1350, True)); s.remove_object_to_edit(p)
    despacio([(lambda: None, lambda: est.foto('primera', 'retrato')), (lambda: None, lambda: est.foto('cine', 'retrato'))], 90)


try: anota('paso', PASO); globals()['paso_' + PASO]()
except Exception: anota('error', traceback.format_exc()[-2000:]); anota('fin', False)
