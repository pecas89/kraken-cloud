"""Se ejecuta dentro de Unreal con tarjeta gráfica, sobre el personaje de base/ruta.txt. Prueba tonos de piel de Epic y saca la textura de la cara de cada uno a base/tonos/<u>_<v>.png,
   para que piel.py elija el que más se acerca a su foto. Así la cara y el cuerpo salen del mismo color. No guarda cambios en el personaje. Deja base/tonos.json."""
import json, os, traceback
import unreal

B = '/proyecto/base'; RUTA = open(B + '/ruta.txt').read().strip(); os.makedirs(B + '/tonos', exist_ok=True); info = {'personaje': RUTA}; U, W = (.25, .4, .55, .7), (.3, .42, .54, .66, .78)
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); p = unreal.load_asset(RUTA); mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(); R = unreal.RenderingLibrary; cola = []; ahora = None


def anota(k, d): info[k] = d; json.dump(info, open(B + '/tonos.json', 'w'), indent=1, default=str); unreal.log(f'TONOS {k}: {str(d)[:200]}')


def pon(u, v):
    a = p.get_editor_property('skin_settings'); k = a.get_editor_property('skin'); k.set_editor_property('u', u); k.set_editor_property('v', v); a.set_editor_property('skin', k)
    o = a.get_editor_property('texture_material_overrides'); o.set_editor_property('enable_texture_overrides', False); a.set_editor_property('texture_material_overrides', o); s.commit_skin_settings(p, a)


def saca(n):
    t = p.get_editor_property('synthesized_face_textures')[unreal.FaceTextureType.BASECOLOR]; w, h = t.blueprint_get_size_x(), t.blueprint_get_size_y(); r = R.create_render_target2d(mundo, w, h, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    c, _tam, ctx = R.begin_draw_canvas_to_render_target(mundo, r); c.draw_texture(t, unreal.Vector2D(0, 0), unreal.Vector2D(w, h), unreal.Vector2D(0, 0), unreal.Vector2D(1, 1), unreal.LinearColor(1, 1, 1, 1), unreal.BlendMode.BLEND_OPAQUE)
    R.end_draw_canvas_to_render_target(mundo, ctx); R.export_render_target(mundo, r, B + '/tonos', n + '.png'); return [w, h]


def tic(_):
    global ahora
    try:
        if ahora:
            ahora[2] -= 1
            if ahora[2] > 0: return
            anota(f'{ahora[0]}_{ahora[1]}', saca(f'{ahora[0]}_{ahora[1]}')); ahora = None; return
        if cola: ahora = [*cola.pop(0), 6]; pon(ahora[0], ahora[1]); return
    except Exception: anota('error', traceback.format_exc()[-900:]); ahora = None; cola.clear()
    unreal.unregister_slate_post_tick_callback(mano); s.remove_object_to_edit(p); anota('fin', True); unreal.EditorPythonScripting.set_keep_python_script_alive(False)


if s.try_add_object_to_edit(p): cola = [(u, v) for u in U for v in W]; unreal.EditorPythonScripting.set_keep_python_script_alive(True); mano = unreal.register_slate_post_tick_callback(tic)
else: anota('error', 'no se puede editar')
