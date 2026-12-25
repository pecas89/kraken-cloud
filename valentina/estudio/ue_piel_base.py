"""Se ejecuta dentro de Unreal con tarjeta gráfica. Saca lo que hace falta para pintarle la piel de su foto:
   base/face.fbx (de ahí salen las coordenadas de la textura), base/tex/*.png (texturas que usa ahora la cara) y base/piel_ayuda.txt (cómo se cambian)."""
import json, os, traceback
import unreal

B, RUTA = '/proyecto/base', '/Game/Valentina/Valentina'
info = {}; os.makedirs(B + '/tex', exist_ok=True)
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem)


def anota(paso, dato=None):
    info[paso] = dato; json.dump(info, open(f'{B}/piel_base.json', 'w'), indent=1, default=str); unreal.log(f'PIEL {paso}: {str(dato)[:300]}')


def prueba(paso, f):
    anota(paso, 'empezando')
    try: r = f(); anota(paso, r); return r
    except Exception: anota(paso, {'error': traceback.format_exc()[-1500:]})


def ayuda():
    t = []
    for n in dir(unreal):
        if ('MetaHuman' in n or 'FaceTexture' in n or 'BodyTexture' in n) and any(c in n for c in ('Skin', 'Texture', 'HeadModel', 'Eyelashes', 'Lips')):
            k = getattr(unreal, n); t.append(f'===== {n}\n{k.__doc__}\n' + ' '.join(m for m in dir(k) if m.isupper()))
    for n in ('GeometryScript_AssetUtils', 'GeometryScript_UVs', 'GeometryScript_MeshQueries'):
        if hasattr(unreal, n): t.append(f'===== {n}\n' + ' '.join(m for m in dir(getattr(unreal, n)) if not m.startswith('_')))
    p = unreal.load_asset(RUTA); t.append('===== personaje\n' + ' '.join(m for m in dir(p) if not m.startswith('_')) + '\n' + str(type(p).__doc__))
    open(f'{B}/piel_ayuda.txt', 'w').write('\n'.join(t)); return len(t)


def fbx():
    k = unreal.AssetExportTask(); k.object = unreal.load_asset('/MetaHumanCharacter/Face/SKM_Face'); k.filename = B + '/face.fbx'; k.automated = True; k.prompt = False; k.replace_identical = True
    o = unreal.FbxExportOption(); o.ascii = False; o.level_of_detail = False; o.export_morph_targets = False; k.options = o; k.exporter = unreal.SkeletalMeshExporterFBX()
    return {'bien': unreal.Exporter.run_asset_export_task(k), 'errores': [str(e) for e in k.errors], 'tamaño': os.path.getsize(B + '/face.fbx') if os.path.exists(B + '/face.fbx') else 0}


def pinta(mundo, t, nombre):
    w, h = t.blueprint_get_size_x(), t.blueprint_get_size_y(); r = unreal.RenderingLibrary.create_render_target2d(mundo, w, h, unreal.TextureRenderTargetFormat.RTF_RGBA8_SRGB)
    c, tam, ctx = unreal.RenderingLibrary.begin_draw_canvas_to_render_target(mundo, r)
    c.draw_texture(t, unreal.Vector2D(0, 0), unreal.Vector2D(w, h), unreal.Vector2D(0, 0), unreal.Vector2D(1, 1), unreal.LinearColor(1, 1, 1, 1), unreal.BlendMode.BLEND_OPAQUE)
    unreal.RenderingLibrary.end_draw_canvas_to_render_target(mundo, ctx); unreal.RenderingLibrary.export_render_target(mundo, r, B + '/tex', nombre + '.png'); return [w, h]


def texturas():
    p = unreal.load_asset(RUTA); mundo = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world(); r = {}
    if not s.try_add_object_to_edit(p): return 'no se puede editar'
    a = s.spawn_meta_human_actor(p, True); s.assemble_for_preview(character=p); L = unreal.MaterialEditingLibrary; vistas = {}
    for c in a.get_components_by_class(unreal.SkeletalMeshComponent):
        if c.get_name() not in ('Face', 'Body'): continue
        for i, m in enumerate(c.get_materials()):
            if not m: continue
            d = r.setdefault(f'{c.get_name()} {i} {c.get_material_slot_names()[i]}', {'material': f'{type(m).__name__} {m.get_path_name()}', 'texturas': {}})
            for n in L.get_texture_parameter_names(m):
                try: t = m.get_texture_parameter_value(n) if isinstance(m, unreal.MaterialInstanceDynamic) else L.get_material_instance_texture_parameter_value(m, n)
                except Exception as e: d['texturas'][str(n)] = 'error ' + str(e)[:80]; continue
                if not t: continue
                d['texturas'][str(n)] = t.get_path_name()
                if i < 2 and isinstance(t, unreal.Texture2D) and any(q in str(n).lower() for q in ('color', 'albedo', 'diffuse', 'normal', 'skin')) and t.get_path_name() not in vistas:
                    f = f'{c.get_name()}_{i}_{n}'.replace(' ', '_').replace('/', '_')
                    try: vistas[t.get_path_name()] = [f] + pinta(mundo, t, f)
                    except Exception as e: vistas[t.get_path_name()] = 'error ' + str(e)[:120]
            try: d['numeros'] = {str(n): round(m.get_scalar_parameter_value(n), 4) for n in L.get_scalar_parameter_names(m)} if i == 0 else None
            except Exception as e: d['numeros'] = str(e)[:80]
    s.remove_object_to_edit(p); return {'materiales': r, 'imagenes': vistas}


prueba('ayuda', ayuda); prueba('fbx', fbx); prueba('texturas', texturas); anota('fin', True)
