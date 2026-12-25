"""Piezas para construir la casa en Blender: cajas biselables, cojines, torneados, plantas… Medidas en metros; x al este, y al norte, z arriba."""
import math, random
import bpy, bmesh
from mathutils import Matrix, Vector

azar = random.Random(7)
MALLAS = {}          # zona -> [objetos]
HALOS = []           # resplandores que pinta la página: x, y, z, tamaño
TEXTURAS = {}        # material -> metros que ocupa su textura
zona = 'salon'
def en(z):
    global zona; zona = z

def _pon(nombre, bm, mat, suave=None, uv=True):
    me = bpy.data.meshes.new(nombre); bm.normal_update()
    if uv: _uv(bm, TEXTURAS.get(mat, 1.0))
    bm.to_mesh(me); bm.free()
    if suave is not None:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(suave))
    ob = bpy.data.objects.new(nombre, me); bpy.context.scene.collection.objects.link(ob)
    ob['mat'] = mat; ob['zona'] = zona; MALLAS.setdefault(zona, []).append(ob); return ob

def _uv(bm, m):
    """La textura a escala real: cada cara toma las coordenadas del plano que mejor la mira."""
    capa = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co; l[capa].uv = ((c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y)); l[capa].uv = l[capa].uv / m

def caja(mat, x0, x1, y0, y1, z0, z1, bisel=0.0, seg=2, giro=0.0, nombre='caja'):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(x1 - x0, y1 - y0, z1 - z0), verts=bm.verts)
    if bisel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bisel, segments=seg, profile=.6, affect='EDGES')
    if giro: bmesh.ops.rotate(bm, matrix=Matrix.Rotation(giro, 3, 'Z'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
    return _pon(nombre, bm, mat, 40 if bisel else None)

def cojin(mat, cx, cy, cz, w, d, h, giro=0.0, inclina=0.0, eje='X', p=4.5, n=7):
    """Un cojín: un cubo muy dividido e hinchado."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n, use_grid_fill=True)
    for v in bm.verts:
        c = v.co; k = (abs(c.x) ** p + abs(c.y) ** p + abs(c.z) ** p) ** (1 / p); c = c / k
        v.co = Vector((c.x * w / 2, c.y * d / 2, c.z * h / 2 * (1 + .10 * (1 - (abs(c.x) ** 2 + abs(c.y) ** 2) / 2))))
    if inclina: bmesh.ops.rotate(bm, matrix=Matrix.Rotation(inclina, 3, eje), verts=bm.verts)
    if giro: bmesh.ops.rotate(bm, matrix=Matrix.Rotation(giro, 3, 'Z'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=bm.verts)
    return _pon('cojin', bm, mat, 180)

def torno(mat, perfil, cx, cy, cz=0.0, seg=28, suave=50):
    """Gira un perfil [(radio, altura)…] alrededor de la vertical."""
    bm = bmesh.new(); aros = []
    for r, z in perfil: aros.append([bm.verts.new((cx + r * math.cos(2 * math.pi * i / seg), cy + r * math.sin(2 * math.pi * i / seg), cz + z)) for i in range(seg)] if r > 1e-4 else [bm.verts.new((cx, cy, cz + z))])
    for a, b in zip(aros, aros[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) == 1: continue
            bm.faces.new([a[0], b[j], b[i]] if len(a) == 1 else [a[i], a[j], b[0]] if len(b) == 1 else [a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _pon('torno', bm, mat, suave)
def cilindro(mat, cx, cy, z0, z1, r, seg=20): return torno(mat, [(0, 0), (r, 0), (r, z1 - z0), (0, z1 - z0)], cx, cy, z0, seg)
def bola(mat, cx, cy, cz, r, seg=16):
    if mat == 'bombilla': HALOS.append((round(cx, 3), round(cy, 3), round(cz, 3), round(.22 + r * 6, 2)))
    return torno(mat, [(r * math.sin(math.pi * i / 10), -r * math.cos(math.pi * i / 10)) for i in range(11)], cx, cy, cz, seg, 180)

def tubo(mat, puntos, r, seg=8):
    """Un tubo por una línea de puntos."""
    bm = bmesh.new(); ps = [Vector(p) for p in puntos]; aros = []
    for i, p in enumerate(ps):
        t = (ps[min(i + 1, len(ps) - 1)] - ps[max(i - 1, 0)]).normalized(); a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .95 else Vector((1, 0, 0))).normalized(); b = t.cross(a)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        aros.append([bm.verts.new(p + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * rr) for k in range(seg)])
    for a, b in zip(aros, aros[1:]):
        for k in range(seg): bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]])
    bm.faces.new(aros[0][::-1]); bm.faces.new(aros[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _pon('tubo', bm, mat, 60)
def aro(mat, cx, cy, cz, R, r, seg=56): return tubo(mat, [(cx + R * math.cos(2 * math.pi * i / seg), cy + R * math.sin(2 * math.pi * i / seg), cz) for i in range(seg + 1)], r, 8)

def lienzo(mat, p0, u, v, nombre='lienzo', trozo=(0, 0, 1, 1)):
    """Un rectángulo con la imagen, entera o un trozo (u0, v0, u1, v1): esquina p0 y lados u, v."""
    a, b, c, d = trozo
    bm = bmesh.new(); p0, u, v = Vector(p0), Vector(u), Vector(v); vs = [bm.verts.new(q) for q in (p0, p0 + u, p0 + u + v, p0 + v)]
    f = bm.faces.new(vs); capa = bm.loops.layers.uv.new('UVMap')
    for l, uv in zip(f.loops, ((a, b), (c, b), (c, d), (a, d))): l[capa].uv = uv
    return _pon(nombre, bm, mat, uv=False)

def cortina(mat, x0, x1, y, z0, z1, onda=.055, vueltas=None, eje='x'):
    bm = bmesh.new(); n = int(abs(x1 - x0) * 34) + 2; vueltas = vueltas or abs(x1 - x0) * 5; filas = []
    for z in (z0, (z0 + z1) / 2, z1):
        fila = []
        for i in range(n + 1):
            t = i / n; a = x0 + (x1 - x0) * t; b = y + onda * math.sin(2 * math.pi * vueltas * t) * (1.15 if z == z0 else 1) + .012 * math.sin(37 * t)
            fila.append(bm.verts.new((a, b, z) if eje == 'x' else (b, a, z)))
        filas.append(fila)
    for a, b in zip(filas, filas[1:]):
        for i in range(n): bm.faces.new([a[i], a[i + 1], b[i + 1], b[i]])
    return _pon('cortina', bm, mat, 180)

def _hoja(bm, base, dir, largo, ancho, cae, giro):
    """Una hoja ovalada que se curva hacia abajo."""
    d = Vector(dir).normalized(); lado = d.cross(Vector((0, 0, 1))); lado = (lado if lado.length > .05 else Vector((1, 0, 0))).normalized(); lado = Matrix.Rotation(giro, 3, d) @ lado; arriba = lado.cross(d); filas = []
    for i in range(6):
        t = i / 5; c = Vector(base) + d * largo * t - Vector((0, 0, 1)) * cae * largo * t * t; w = ancho * math.sin(math.pi * min(.97, .08 + t * .92)) ** .8 / 2
        filas.append([bm.verts.new(c - lado * w + arriba * w * .28), bm.verts.new(c), bm.verts.new(c + lado * w + arriba * w * .28)])
    for a, b in zip(filas, filas[1:]):
        for k in (0, 1): bm.faces.new([a[k], a[k + 1], b[k + 1], b[k]])
def ficus(cx, cy, alto=2.2, tiesto=.24, hojas=70):
    torno('ceramica', [(0, 0), (tiesto * .78, 0), (tiesto, .22), (tiesto * 1.02, .44), (tiesto * .9, .45), (tiesto * .86, .36), (0, .36)], cx, cy)
    bm = bmesh.new()
    for r in range(3):
        a = 2.1 * r + azar.random(); fin = (cx + .32 * math.cos(a), cy + .32 * math.sin(a), alto * azar.uniform(.82, .98)); tubo('tronco', [(cx, cy, .3), (cx + .1 * math.cos(a), cy + .1 * math.sin(a), alto * .5), fin], [.022, .017, .009], 6)
        for h in range(hojas // 3):
            t = azar.uniform(.38, 1); b = Vector((cx, cy, .3)).lerp(Vector(fin), t); g = azar.uniform(0, 6.28)
            _hoja(bm, b, (math.cos(g), math.sin(g), azar.uniform(.1, .9)), azar.uniform(.26, .4), azar.uniform(.16, .24), azar.uniform(.25, .7), azar.uniform(-.5, .5))
    return _pon('ficus', bm, 'hoja', 180)
def palmera(cx, cy, alto=6.5, frondas=17):
    lx, ly = azar.uniform(-.7, .7), azar.uniform(-.7, .7); tronco = [(cx + lx * (t ** 2), cy + ly * (t ** 2), alto * t) for t in [i / 9 for i in range(10)]]
    tubo('tronco', tronco, [.27 - .10 * i / 9 + (.03 if i % 2 else 0) for i in range(10)], 10); top = Vector(tronco[-1]); bm = bmesh.new()
    for f in range(frondas):
        a = 2 * math.pi * f / frondas + azar.uniform(-.15, .15); sube = azar.uniform(-.1, .95); L = azar.uniform(2.1, 2.8); d = Vector((math.cos(a), math.sin(a), sube)).normalized(); lado = d.cross(Vector((0, 0, 1))).normalized()
        eje = [top + d * L * t - Vector((0, 0, 1)) * L * .62 * t * t for t in [i / 15 for i in range(16)]]
        for i in range(1, 15):
            t = i / 15; w = .62 * math.sin(math.pi * (t * .86 + .1)) + .05; ad = (eje[i + 1] - eje[i]).normalized()
            for s in (-1, 1):
                p = eje[i]; q = p + (lado * s * .85 + ad * .55).normalized() * w - Vector((0, 0, 1)) * w * .42; g = ad * .045
                bm.faces.new([bm.verts.new(v) for v in (p - g, p + g, q)])
    return _pon('palmera', bm, 'palma')
def cipres(cx, cy, alto=6):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    for v in bm.verts:
        c = v.co; h = (c.z + 1) / 2; r = .62 * math.sin(math.pi * min(1, h * .9 + .1)) ** .7 * (1 - .45 * h); r *= 1 + .16 * math.sin(c.x * 23 + c.z * 41) * math.cos(c.y * 27 + c.z * 13) + azar.uniform(-.06, .06)
        l = math.hypot(c.x, c.y) or 1; v.co = Vector((cx + c.x / l * r * min(1, l * 3), cy + c.y / l * r * min(1, l * 3), .1 + alto * h))
    return _pon('cipres', bm, 'cipres', 60)
def llama(cx, cy, cz, w, h, nombre='llama'):      # la mueve la página
    for g in (0, math.pi / 2): u = Vector((math.cos(g), math.sin(g), 0)) * w; lienzo('fuego', Vector((cx, cy, cz)) - u / 2, u, (0, 0, h), nombre)

def luz(tipo, pos, color, w, tam=.1, hacia=None, angulo=70, mezcla=.6):
    d = bpy.data.lights.new('luz', tipo); d.color = color; d.energy = w
    if tipo == 'AREA': d.shape = 'DISK' if not isinstance(tam, tuple) else 'RECTANGLE'; (setattr(d, 'size', tam) if not isinstance(tam, tuple) else (setattr(d, 'size', tam[0]), setattr(d, 'size_y', tam[1])))
    elif tipo == 'SPOT': d.spot_size = math.radians(angulo); d.spot_blend = mezcla; d.shadow_soft_size = tam
    else: d.shadow_soft_size = tam
    o = bpy.data.objects.new('luz', d); bpy.context.scene.collection.objects.link(o); o.location = pos
    o.visible_glossy = False
    if hacia is not None: o.rotation_euler = (Vector(hacia) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    return o
