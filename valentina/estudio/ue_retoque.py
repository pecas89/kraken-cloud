"""Se ejecuta dentro de Unreal con tarjeta gráfica, igual que ue_foto.py, y después lo llama para sacar las fotos.
   Acerca el color a su foto: ojos marrón oscuro, cejas llenas, pestañas, piel canela, maquillaje suave y cuerpo de mujer. Cada paso va por separado."""
import json, traceback
import unreal

B, RUTA, G = '/proyecto/base', '/Game/Valentina/Valentina', '/MetaHumanCharacter/Optional/Grooms/Bindings/'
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
        pon(i, global_tint=C(.30, .17, .10, 1), global_saturation=.8); pon(o, iris=i); pon(a, **{lado: o})      # el tinte multiplica: oscurece el ámbar hasta marrón
    s.commit_eyes_settings(p, a); return antes


def cara():
    a = p.get_editor_property('skin_settings'); k = a.get_editor_property('skin'); antes = {n: k.get_editor_property(n) for n in ('u', 'v', 'roughness', 'face_texture_index', 'body_texture_index')}
    pon(k, u=.42, v=.62); pon(a, skin=k); s.commit_skin_settings(p, a); return {'antes': antes, 'ahora': {'u': .42, 'v': .62}}


def maquillaje():
    a = p.get_editor_property('makeup_settings')
    l = a.get_editor_property('lips'); tl = [n for n in dir(unreal.MetaHumanCharacterLipsMakeupType) if n.isupper()]; b = a.get_editor_property('blush'); tb = [n for n in dir(unreal.MetaHumanCharacterBlushMakeupType) if n.isupper()]
    tipo = lambda c, ns: getattr(c, next(n for n in ns if n != 'NONE'))
    pon(l, type=tipo(unreal.MetaHumanCharacterLipsMakeupType, tl), color=C(.42, .13, .12, 1), opacity=.35, roughness=.45); pon(b, type=tipo(unreal.MetaHumanCharacterBlushMakeupType, tb), color=C(.6, .2, .15, 1), intensity=.15)
    pon(a, lips=l, blush=b); s.commit_makeup_settings(p, a); return {'labios': tl, 'colorete': tb}


def pestanas():
    a = p.get_editor_property('head_model_settings'); e = a.get_editor_property('eyelashes'); ts = [n for n in dir(unreal.MetaHumanCharacterEyelashesType) if n.isupper()]
    t = next((n for n in ('LONG', 'LONG_CURL', 'SHORT_CURL', 'THICK', 'SHORT_FINE') if n in ts), [n for n in ts if n != 'NONE'][0])
    pon(e, type=getattr(unreal.MetaHumanCharacterEyelashesType, t), melanin=.95, enable_grooms=True); pon(a, eyelashes=e); s.commit_head_model_settings(p, a); return {'hay': ts, 'puesta': t}


def cuerpo():
    cs = s.get_body_constraints(p); r = {}
    for c in cs:
        n = str(c.name); lo, hi = c.min_measurement, c.max_measurement; r[n] = [round(lo, 1), round(c.target_measurement, 1), round(hi, 1)]
        k = n.lower().replace(' ', '').replace('_', '').replace('/', '')
        q = {'masculinefeminine': 1., 'feminine': 1., 'muscularity': .3, 'fat': .3}.get(k)      # de 0 a 1 entre su mínimo y su máximo
        if q is not None: c.is_active = True; c.target_measurement = lo + (hi - lo) * q; r[n].append('ahora %.2f' % c.target_measurement)
    s.set_body_constraints(p, cs); s.commit_body_state(p); return r


prueba('cejas', cejas)
if s.try_add_object_to_edit(p):
    for n, f in (('piel', cara), ('ojos', ojos), ('maquillaje', maquillaje), ('pestañas', pestanas), ('cuerpo', cuerpo)): prueba(n, f)
    prueba('guardar', lambda: unreal.EditorAssetLibrary.save_asset(RUTA, only_if_is_dirty=False))
    s.remove_object_to_edit(p)
else: anota('error', 'no se puede editar el personaje')
anota('fin', True)
exec(compile(open('/proyecto/ue_foto.py', encoding='utf-8').read(), 'ue_foto.py', 'exec'), {'__name__': 'fotos'})
