"""Se ejecuta dentro de Unreal sin pantalla ni tarjeta (commandlet, -nullrhi). Copia las mujeres de Epic a /Game/Valentina/Mujeres y mide cuánto se parecen
   sus rasgos a los de Valentina: quita tamaño y posición (todas miran igual), y calcula la distancia media en cm. Deja base/compara.json, de más a menos parecida."""
import json, os, traceback
import unreal

B, VAL = '/proyecto/base', '/Game/Valentina/Valentina'
NOMBRES = ['Celeste', 'Lani', 'Jelena', 'Ada', 'Vivian', 'Grace', 'Sunita', 'Asha', 'Etta', 'Tuya', 'Zuri', 'Aera', 'Aoi', 'Cameron', 'Sook-ja']
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); E = unreal.EditorAssetLibrary; unreal.AssetRegistryHelpers.get_asset_registry().scan_paths_synchronous(['/MetaHumanCharacter/Optional/Presets', '/Game'], True); r = {}


def guarda(): json.dump(r, open(f'{B}/compara.json', 'w'), indent=1, default=str)


def mide(p):
    if not s.try_add_object_to_edit(p): raise RuntimeError('no se deja abrir')
    try: return [(v.x, v.y, v.z) for v in s.get_face_landmarks(p)], {str(c.name): round(c.target_measurement, 1) for c in s.get_body_constraints(p)}
    finally: s.remove_object_to_edit(p)


def distancia(a, b):
    n = len(a); c = lambda q: [sum(v[k] for v in q) / n for k in range(3)]; ca, cb = c(a), c(b); x = [[v[k] - ca[k] for k in range(3)] for v in a]; y = [[v[k] - cb[k] for k in range(3)] for v in b]
    e = sum(p * q for v, w in zip(x, y) for p, q in zip(v, w)) / sum(p * p for v in x for p in v); return sum(sum((e * p - q) ** 2 for p, q in zip(v, w)) ** .5 for v, w in zip(x, y)) / n


val, _ = mide(unreal.load_asset(VAL)); r['rasgos'] = len(val)
for n in NOMBRES:
    d = r[n] = {}
    try:
        o, c = '/MetaHumanCharacter/Optional/Presets/' + n, '/Game/Valentina/Mujeres/' + n.replace('-', '_')
        if not E.does_asset_exist(c): d['copia'] = bool(E.duplicate_asset(o, c)); d['guardada'] = E.save_asset(c, only_if_is_dirty=False)
        p = unreal.load_asset(c); m, k = mide(p); d['distancia_cm'] = round(distancia(m, val), 4); d['cuerpo'] = {q: k.get(q) for q in ('Height', 'Chest', 'Waist', 'Hip', 'Neck', 'Across Shoulder')}
        q = p.get_editor_property('skin_settings').get_editor_property('skin'); d['piel'] = {w: round(float(q.get_editor_property(w)), 3) for w in ('u', 'v', 'face_texture_index', 'body_texture_index')}
    except Exception: d['error'] = traceback.format_exc()[-700:]
    guarda(); unreal.log(f'COMPARA {n}: {str(d)[:250]}')
r['orden'] = [[n, r[n]['distancia_cm']] for n in sorted((n for n in NOMBRES if 'distancia_cm' in r[n]), key=lambda n: r[n]['distancia_cm'])]; r['fin'] = True; guarda(); unreal.log('COMPARA_OK ' + str(r['orden']))
