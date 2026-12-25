"""Se ejecuta dentro de Unreal con tarjeta gráfica, igual que ue_foto.py, y después lo llama para sacar las fotos.
   Acerca el color a su foto: ojos verdes, cejas llenas, pestañas, piel clara, pelo castaño, maquillaje suave y cuerpo de mujer. Cada paso va por separado."""
import json, traceback
import unreal

B, G = '/proyecto/base', '/MetaHumanCharacter/Optional/Grooms/Bindings/'
RUTA = open(B + '/ruta.txt').read().strip() if __import__('os').path.exists(B + '/ruta.txt') else '/Game/Valentina/Valentina'
info = {}
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)
p = unreal.load_asset(RUTA); C = unreal.LinearColor


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/retoque.json', 'w'), indent=1, default=str); unreal.log(f'RETOQUE {paso}: {str(dato)[:300]}')


def prueba(paso, f):
    anota(paso, 'empezando')
    try: anota(paso, f())
    except Exception: anota(paso, {'error': traceback.format_exc()[-1500:]})


def pon(cosa, **k):
    for n, v in k.items(): cosa.set_editor_property(n, v)
    return cosa


def cejas():
    col = p.internal_collection; k = col.try_add_item_from_wardrobe_item('Eyebrows', unreal.load_asset(G + 'Eyebrows/WI_Eyebrows_M_Full'))
    try: return {'puestas': str(col.default_instance.set_single_slot_selection('Eyebrows', k))}
    except Exception: return {'puestas': str(col.default_instance.try_add_slot_selection(unreal.MetaHumanPipelineSlotSelection(slot_name='Eyebrows', selected_item=k)))}


def ojos():
    a = p.get_editor_property('eyes_settings'); antes = {}
    for lado in ('eye_left', 'eye_right'):
        o = a.get_editor_property(lado); i = o.get_editor_property('iris')
        antes[lado] = {n: str(i.get_editor_property(n)) for n in ('primary_color_u', 'primary_color_v', 'secondary_color_u', 'secondary_color_v', 'global_saturation', 'global_tint')}
        pon(i, primary_color_u=.9, primary_color_v=.56, secondary_color_u=.98, secondary_color_v=.4, global_tint=C(.42, .85, .55, 1), global_saturation=1.); pon(o, iris=i); pon(a, **{lado: o})      # el tinte multiplica: lleva el ámbar de Epic a verde
    s.commit_eyes_settings(p, a); return antes


def cara():
    a = p.get_editor_property('skin_settings'); k = a.get_editor_property('skin'); antes = {n: k.get_editor_property(n) for n in ('u', 'v', 'roughness', 'face_texture_index', 'body_texture_index')}
    try: t = json.load(open(B + '/tono.json'))                       # el que eligió piel.py comparando con su foto
    except Exception: t = {'u': .42, 'v': .62}
    pon(k, u=t['u'], v=t['v']); pon(a, skin=k); s.commit_skin_settings(p, a); return {'antes': antes, 'ahora': t}


def maquillaje():
    a = p.get_editor_property('makeup_settings')
    l = a.get_editor_property('lips'); tl = [n for n in dir(unreal.MetaHumanCharacterLipsMakeupType) if n.isupper()]; b = a.get_editor_property('blush'); tb = [n for n in dir(unreal.MetaHumanCharacterBlushMakeupType) if n.isupper()]
    tipo = lambda c, ns: getattr(c, next(n for n in ns if n != 'NONE'))
    pon(l, type=tipo(unreal.MetaHumanCharacterLipsMakeupType, tl), color=C(.55, .22, .20, 1), opacity=.3, roughness=.45); pon(b, type=tipo(unreal.MetaHumanCharacterBlushMakeupType, tb), color=C(.6, .2, .15, 1), intensity=.15)
    pon(a, lips=l, blush=b); s.commit_makeup_settings(p, a); return {'labios': tl, 'colorete': tb}


def pestanas():
    a = p.get_editor_property('head_model_settings'); e = a.get_editor_property('eyelashes'); ts = [n for n in dir(unreal.MetaHumanCharacterEyelashesType) if n.isupper()]
    t = next((n for n in ('LONG', 'LONG_CURL', 'SHORT_CURL', 'THICK', 'SHORT_FINE') if n in ts), [n for n in ts if n != 'NONE'][0])
    pon(e, type=getattr(unreal.MetaHumanCharacterEyelashesType, t), melanin=.95, enable_grooms=True); pon(a, eyelashes=e); s.commit_head_model_settings(p, a); return {'hay': ts, 'puesta': t}


CUERPO = {'Height': 168, 'Chest': 89, 'Bust Span': 19, 'Underbust': 75, 'Waist': 66, 'Hip': 96, 'High Hip': 85, 'Neck Base': 35.5, 'Neck': 32, 'Thigh': 55, 'Knee': 35, 'Calf': 35, 'Front Interscye Length': 32,
          'Bicep': 26, 'Elbow': 23, 'Wrist': 15, 'Across Shoulder': 31.5, 'Forearm': 23, 'Hand Circumference': 17.5}      # en cm: una mujer de 1,68, delgada


def cuerpo():
    cs = s.get_body_constraints(p); r = {}
    for c in cs:
        n = str(c.name)
        if n in CUERPO: r[n] = [round(c.target_measurement, 1), CUERPO[n]]; c.is_active = True; c.target_measurement = min(max(CUERPO[n], c.min_measurement), c.max_measurement)
    s.set_body_constraints(p, cs); s.commit_body_state(p); return r


def color_pelo():
    """Los ajustes del pelo no están en el personaje, sino en la colección de la vista previa, y solo después de montarla."""
    s.assemble_for_preview(character=p); col = s.get_preview_collection(p); d = col.default_instance; r = {}
    for ruta in d.get_instance_parameter_item_paths():
        ps = {str(x.name): x for x in d.get_instance_parameters(item_path=ruta)}; t = str(ruta.export_text()); ceja = 'yebrow' in t; r[t[-160:]] = sorted(ps)
        for n, v in ({'Melanin': .75, 'Redness': .25, 'Lightness': 0., 'Whiteness': 0.} if ceja else {'Melanin': .52, 'Redness': .38}).items():
            if n in ps: ps[n].set_float(value=v)
    s.on_edit_preview_collection(p); return r


prueba('cejas', cejas)
if s.try_add_object_to_edit(p):
    for n, f in (('piel', cara), ('ojos', ojos), ('maquillaje', maquillaje), ('pestañas', pestanas), ('cuerpo', cuerpo), ('color del pelo', color_pelo)): prueba(n, f)
    prueba('guardar', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False))
    s.remove_object_to_edit(p)
else: anota('error', 'no se puede editar el personaje')
anota('fin', True)
exec(compile(open('/proyecto/ue_foto.py', encoding='utf-8').read(), 'ue_foto.py', 'exec'), {'__name__': 'fotos'})
