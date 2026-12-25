"""Se ejecuta dentro de Unreal (editor completo, con tarjeta). Pide a Epic la piel en alta calidad y después los huesos de la cara del personaje de base/ruta.txt.
   La primera vez Epic pide iniciar sesión: el enlace lo recoge epic.sh en base/enlace.txt. Deja base/epic.json. Espera 25 minutos como mucho."""
import json, os, time, traceback
import unreal

B = '/proyecto/base'; RUTA = open(B + '/ruta.txt').read().strip() if os.path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'
info = {'personaje': RUTA}; s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); T0 = time.time(); LIMITE = 25 * 60


def anota(paso, dato=None):
    info[paso] = dato; info['segundos'] = round(time.time() - T0); json.dump(info, open(f'{B}/epic.json', 'w'), indent=1, default=str); unreal.log(f'EPIC {paso}: {str(dato)[:300]}')


def textura():
    a = p.get_editor_property('skin_settings'); r = a.get_editor_property('desired_texture_sources_resolutions'); k = unreal.RequestTextureResolution; mejor = next((getattr(k, n) for n in ('RES2K', 'RES_2K', 'RES4K', 'RES_4K') if hasattr(k, n)), None); anota('tamaños', [n for n in dir(k) if n.isupper() or n.startswith('RES')])
    if mejor:
        for n in ('face_albedo', 'face_normal', 'face_cavity', 'face_animated_maps', 'body_albedo', 'body_normal', 'body_cavity', 'body_masks'): r.set_editor_property(n, mejor)
        a.set_editor_property('desired_texture_sources_resolutions', r); s.commit_skin_settings(p, a)
    q = unreal.MetaHumanCharacterTextureRequestParams(); q.blocking = False; q.report_progress = False; s.request_texture_sources(p, q)


def huesos():
    q = unreal.MetaHumanCharacterAutoRiggingRequestParams(); q.blocking = False; q.report_progress = False; q.rig_type = unreal.MetaHumanRigType.JOINTS_AND_BLENDSHAPES; s.request_auto_rigging(p, q)


def tiene_huesos(): return bool(s.can_build_meta_human(p))


p = unreal.load_asset(RUTA); fase, visto = 'pedir textura', 0.


def tic(_):
    global fase, visto
    try:
        if time.time() - T0 > LIMITE: anota('error', f'se acabó el tiempo en: {fase}'); fase = 'fin'
        if fase == 'pedir textura': anota('fase', fase); textura(); fase = 'esperar textura'; return
        if time.time() - visto < 5 and fase != 'fin': return
        visto = time.time(); info['fase'] = fase
        if fase == 'esperar textura':
            anota('piel en alta calidad', bool(p.get_editor_property('has_high_resolution_textures')))
            if info['piel en alta calidad']: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False); huesos(); fase = 'esperar huesos'
            return
        if fase == 'esperar huesos':
            anota('huesos', tiene_huesos())
            if info['huesos']: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False); fase = 'fin'
            return
    except Exception: anota('error', traceback.format_exc()[-1200:]); fase = 'fin'
    if fase == 'fin':
        unreal.unregister_slate_post_tick_callback(mano); s.remove_object_to_edit(p); anota('fin', True); unreal.EditorPythonScripting.set_keep_python_script_alive(False)


if s.try_add_object_to_edit(p): unreal.EditorPythonScripting.set_keep_python_script_alive(True); mano = unreal.register_slate_post_tick_callback(tic)
else: anota('error', 'no se puede editar')
