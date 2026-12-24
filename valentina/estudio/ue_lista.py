"""Se ejecuta dentro de Unreal. Apunta en base/lista.txt qué sabe hacer el editor de MetaHuman por programa: hace falta para verla en color."""
import unreal

B = '/proyecto/base'
s = unreal.get_editor_subsystem(unreal.MetaHumanCharacterEditorSubsystem); t = []
mios = [n for n in dir(type(s)) if not n.startswith('_')]
t.append('===== TODO EL SUBSISTEMA\n' + ' '.join(mios))
for n in mios:
    if any(c in n for c in ('actor', 'spawn', 'preview', 'render', 'light', 'environment', 'camera', 'rig', 'texture', 'login', 'cloud', 'auth', 'build', 'lod', 'hair', 'groom', 'visib')): t.append('===== ' + n + '\n' + str(getattr(type(s), n).__doc__))
t.append('===== CLASES\n' + ' '.join(n for n in dir(unreal) if 'MetaHuman' in n))
for n in dir(unreal):
    if 'MetaHuman' in n and any(c in n for c in ('EditorActor', 'CharacterActor', 'Lighting', 'Environment', 'PreviewMaterial', 'AutoRig', 'TextureRequest', 'Assembly', 'BuildParam', 'Library', 'Cloud', 'Instance')):
        k = getattr(unreal, n); t.append('===== ' + n + '\n' + str(k.__doc__) + '\n' + ' '.join(m for m in dir(k) if not m.startswith('_') and m not in dir(unreal.Object)))
open(f'{B}/lista.txt', 'w').write('\n'.join(t)); unreal.log(f'LISTA_OK {len(t)}')
