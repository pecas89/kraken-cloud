#!/usr/bin/env python3
"""
La casa en 3D: la construye, la ilumina y prepara lo que carga public/casa.html. Con Blender como módulo (pip install bpy==5.3.1, Python 3.13).
   python casa.py modelo                     construye y guarda casa.blend
   python casa.py foto <cámara> <salida.png> [muestras]   una foto de prueba (cámaras: CAMARAS)
   python casa.py hornea <zona> [lado] [muestras]         la luz de una zona, en una imagen (salon, muebles, cocina, alas, fuera, jardin)
   python casa.py reflejo <salon|fuera>      lo que se refleja en suelos y cristales
   python casa.py unreal casa-unreal.glb                  la casa entera, con materiales y luces, para Unreal: ver UNREAL.md
   python casa.py exporta                    casa.glb
Las texturas (piedra, madera, tela…) están en $CASA3D/tex. Todo se guarda en $CASA3D.
"""
import json, math, os, sys
import bpy
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from piezas import *
import piezas, arriba

D = os.environ.get('CASA3D', os.path.expanduser('~/.cache/casa3d')) + '/'
CALIDA, FUEGO, LUNA, AGUA = (1, .72, .44), (1, .42, .12), (.55, .68, 1), (.12, .75, .95)
# material: (color, textura, metros por repetición, rugosidad, metal)
MATS = {
    'yeso': ((.86, .81, .74), None, 1, .9, 0), 'techo': ((.88, .85, .80), None, 1, .95, 0), 'travertino': ((1, 1, 1), 'travertino', 2.4, .45, 0), 'suelo': ((1, 1, 1), 'suelo', 2.4, .28, 0),
    'nogal': ((1, 1, 1), 'nogal', 1.3, .42, 0), 'marmol': ((1, 1, 1), 'marmol', 1.9, .16, 0), 'tela': ((1, 1, 1), 'tela', .55, .95, 0), 'tela_arena': ((.72, .60, .47), 'tela', .5, .95, 0),
    'tela_tostada': ((.52, .33, .20), 'tela', .5, .95, 0), 'tela_noche': ((.10, .13, .20), 'tela', .6, .95, 0), 'alfombra': ((.80, .74, .66), 'tela', .8, 1, 0), 'cortina': ((.84, .79, .71), None, 1, .95, 0),
    'cuero': ((.30, .13, .055), None, 1, .5, 0), 'laton': ((.86, .62, .30), None, 1, .28, 1), 'bronce': ((.055, .045, .038), None, 1, .4, .6), 'negro': ((.012, .012, .014), None, 1, .3, 0), 'ceramica': ((.74, .68, .60), None, 1, .6, 0),
    'tronco': ((.23, .15, .09), None, 1, .9, 0), 'hoja': ((.045, .13, .03), None, 1, .5, 0), 'palma': ((.05, .12, .035), None, 1, .6, 0), 'cipres': ((.016, .045, .018), None, 1, .9, 0), 'cesped': ((.50, .62, .42), 'cesped', 2.2, 1, 0),
    'piscina': ((.42, .80, .84), None, 1, .5, 0), 'pared_noche': ((.075, .085, .12), None, 1, .9, 0), 'fruta': ((.62, .10, .05), None, 1, .4, 0), 'limon': ((.85, .62, .08), None, 1, .45, 0), 'pan': ((.58, .33, .13), None, 1, .8, 0),
    'libros': ((1, 1, 1), 'libros', 0, .7, 0), 'cuadro1': ((1, 1, 1), 'cuadro1', 0, .7, 0), 'cuadro2': ((1, 1, 1), 'cuadro2', 0, .7, 0), 'cera': ((.93, .88, .78), None, 1, .6, 0), 'ceniza': ((.04, .035, .03), None, 1, 1, 0),
    # brillan solos: la página los pinta tal cual y no llevan luz horneada
    'bombilla': ((1, .80, .52), None, 1, 1, 0), 'tira': ((1, .70, .40), None, 1, 1, 0), 'pantalla': ((.1, .2, .3), None, 0, 1, 0), 'cine': ((1, 1, 1), 'ciudad', 0, 1, 0), 'estrella': ((.85, .9, 1), None, 1, 1, 0), 'fuego': ((1, .45, .12), None, 0, 1, 0), 'ventana_luz': ((1, .74, .45), None, 1, 1, 0),
    'cristal': ((.7, .8, .85), None, 1, .02, 0), 'agua': ((.1, .55, .65), None, 1, .05, 0)
}
BRILLAN = {'bombilla': 9, 'tira': 5, 'pantalla': 1.2, 'cine': 1.1, 'estrella': 6, 'fuego': 7, 'ventana_luz': 1.6}
arriba.materiales(MATS)
SIN_LUZ = set(BRILLAN) | {'cristal', 'agua'}
CAMARAS = {      # posición, mirada, ángulo
    'entrada': ((0, -19, 1.75), (0, 0, 3.0), 62), 'salon': ((0, .8, 1.65), (0, 9, 1.9), 72), 'salon2': ((5.6, 9.6, 1.65), (-3, 1, 1.4), 74), 'cocina': ((8.2, 1.2, 1.65), (13, 9, 1.2), 74), 'comedor': ((14.6, 9.4, 1.65), (9, 1, 1.0), 74),
    'estudio': ((-8, 6.2, 1.65), (-13, 11, 1.3), 76), 'cine': ((-8.2, .6, 1.65), (-15, 3.2, 1.35), 76), 'terraza': ((9.5, -3.2, 1.7), (-6, -9, .4), 72), 'alto': ((30, -34, 19), (0, 0, 2.5), 54), 'galeria': ((-8.3, 1.4, 5.3), (4, 7, 2.0), 76), 'suite': ((9.8, 4.2, 5.25), (16.5, 1.8, 4.5), 78), 'anastasia': ((-14.2, 4.2, 5.25), (-9.6, 1.6, 4.5), 78), 'valentina': ((-14.2, 6.8, 5.25), (-9.6, 9.6, 4.5), 78), 'amira': ((14.2, 6.8, 5.25), (9.6, 9.6, 4.5), 78), 'bano': ((-17.9, 6.8, 5.25), (-15.4, 10.4, 4.3), 80), 'vestidor': ((18.0, .6, 5.25), (19.6, 4.5, 4.8), 80)
}

def sofa(cx, cy, largo, giro, tela='tela', plazas=3, brazo=True, cojines=('tela_arena', 'tela_tostada')):
    """Mirando hacia -y antes de girar."""
    c, s = math.cos(giro), math.sin(giro); P = lambda x, y: (cx + c * x - s * y, cy + s * x + c * y); w = largo / 2; f = 1.02
    def b(x0, x1, y0, y1, z0, z1, mat=tela, bisel=.05): x, y = P((x0 + x1) / 2, (y0 + y1) / 2); caja(mat, x - (x1 - x0) / 2, x + (x1 - x0) / 2, y - (y1 - y0) / 2, y + (y1 - y0) / 2, z0, z1, bisel, 3, giro, 'sofa')
    b(-w, w, -f / 2, f / 2, .10, .30); b(-w, w, f / 2 - .22, f / 2, .28, .74)
    for x in (-w + .12, w - .12): b(x - .04, x + .04, -f / 2 + .08, f / 2 - .08, 0, .10, 'nogal', 0)
    if brazo:
        for x in (-w, w - .20): b(x, x + .20, -f / 2, f / 2, .28, .60)
    a = (largo - (.40 if brazo else 0)) / plazas
    for i in range(plazas):
        x = -w + (.20 if brazo else 0) + a * (i + .5); q = P(x, -.10); cojin(tela, *q, .385, a * .985, f - .24, .21, giro); q = P(x, .235); cojin(tela, *q, .66, a * .96, .24, .46, giro, .20)
    for i, m in enumerate(cojines):
        q = P((-1 if i % 2 else 1) * (w - .46 - .05 * i), .06); cojin(m, *q, .66, .46, .17, .44, giro + (.35 if i % 2 else -.35), .30)

def sofa_alto(x, y):      # la segunda fila, sobre la tarima
    n = len(piezas.MALLAS[piezas.zona]); sofa(x, y, 3.6, -math.pi / 2, 'tela_noche', 4, True, ('tela_tostada', 'tela_arena')); [o.data.transform(Matrix.Translation((0, 0, .26))) for o in piezas.MALLAS[piezas.zona][n:]]
def sofa_arriba(x, y, largo, giro): n = len(piezas.MALLAS[piezas.zona]); sofa(x, y, largo, giro, 'pedro_colcha', 3, True, ('pedro_cojin', 'tela_arena')); [o.data.transform(Matrix.Translation((0, 0, arriba.F))) for o in piezas.MALLAS[piezas.zona][n:]]
def silla(cx, cy, giro, tela='tela_arena'):
    c, s = math.cos(giro), math.sin(giro); P = lambda x, y: (cx + c * x - s * y, cy + s * x + c * y)
    for x in (-.2, .2):
        for y in (-.2, .2): cilindro('nogal', *P(x, y), 0, .44, .018, 8)
    cojin(tela, *P(0, 0), .47, .5, .5, .11, giro); cojin(tela, *P(0, .235), .77, .48, .09, .52, giro, -.12)
def vela(cx, cy, z, h=.14, r=.032): HALOS.append((round(cx, 3), round(cy, 3), round(z + h + .04, 3), .3)); cilindro('cera', cx, cy, z, z + h, r, 12); llama(cx, cy, z + h, .035, .075, 'llamita')
def farol(cx, cy, z=0, k=1.0):
    for x in (-.11, .11):
        for y in (-.11, .11): caja('laton', cx + x * k - .008, cx + x * k + .008, cy + y * k - .008, cy + y * k + .008, z, z + .42 * k)
    caja('laton', cx - .125 * k, cx + .125 * k, cy - .125 * k, cy + .125 * k, z, z + .02); caja('laton', cx - .13 * k, cx + .13 * k, cy - .13 * k, cy + .13 * k, z + .41 * k, z + .44 * k); aro('laton', cx, cy, z + .47 * k, .05 * k, .006, 16); vela(cx, cy, z + .02, .17 * k, .04 * k)
def cuadro(mat, x0, y0, z0, u, alto):
    """u: vector horizontal a lo largo de la pared. El marco sobresale hacia su izquierda."""
    u = Vector((*u, 0)); n = Vector((-u.y, u.x, 0)).normalized(); p = Vector((x0, y0, z0)); lienzo(mat, p + n * .035, u, (0, 0, alto), 'cuadro')
    for a, b, c in ((p - u.normalized() * .03, u.normalized() * (u.length + .06), .03), (p - u.normalized() * .03 + Vector((0, 0, alto)), u.normalized() * (u.length + .06), .03)): q = a + b; caja('laton', min(a.x, q.x) - .0 - abs(n.x) * .0, max(a.x, q.x) + abs(n.x) * .05, min(a.y, q.y), max(a.y, q.y) + abs(n.y) * .05, a.z - .03 if c and a.z == z0 else a.z, a.z if a.z == z0 else a.z + .03)
def ventanal(x0, x1, y, z0, z1, partes, hueco=None, eje='x', trav=None):
    """Marcos finos de bronce y cristales."""
    m = .035
    def b(a0, a1, z0_, z1_, g=m): caja('bronce', a0, a1, y - g, y + g, z0_, z1_) if eje == 'x' else caja('bronce', y - g, y + g, a0, a1, z0_, z1_)
    b(x0, x1, z0, z0 + .05); b(x0, x1, z1 - .06, z1)
    if trav: b(x0, x1, trav - .03, trav + .03)
    for i in range(partes + 1):
        x = x0 + (x1 - x0) * i / partes
        if hueco and hueco[0] < x < hueco[1]: b(x - .025, x + .025, trav or z0, z1); continue
        b(x - .03, x + .03, z0, z1)
    for i in range(partes):
        a, c = x0 + (x1 - x0) * i / partes, x0 + (x1 - x0) * (i + 1) / partes
        abre = hueco and hueco[0] < (a + c) / 2 < hueco[1]; zz = (trav, z1) if abre else (z0, z1)
        if zz[0] is None: continue
        lienzo('cristal', (a, y, zz[0]) if eje == 'x' else (y, a, zz[0]), (c - a, 0, 0) if eje == 'x' else (0, c - a, 0), (0, 0, zz[1] - zz[0]), 'cristal')

def edificio():
    H, h = 6.2, 3.2; en('salon')
    # suelos y techos (el de cada ala va con su zona)
    caja('suelo', -7, 7, 0, 11, -.2, 0); caja('techo', -7, 7, 0, 11, H, H + .12)
    # pared norte: chimenea de travertino entre dos ventanales
    caja('travertino', -2.5, 2.5, 10.45, 11.0, 0, H); caja('negro', -1.15, 1.15, 10.40, 10.46, .45, 1.32); caja('ceniza', -1.05, 1.05, 10.38, 10.44, .53, 1.24); caja('nogal', -2.5, 2.5, 10.05, 10.45, .22, .34, .01)
    for s in (-1, 1): caja('yeso', min(s * 2.5, s * 3.05), max(s * 2.5, s * 3.05), 10.85, 11.1, 0, H); caja('yeso', min(s * 6.5, s * 7), max(s * 6.5, s * 7), 10.85, 11.1, 0, H); caja('yeso', min(s * 3.05, s * 6.5), max(s * 3.05, s * 6.5), 10.85, 11.1, 0, .25); caja('yeso', min(s * 3.05, s * 6.5), max(s * 3.05, s * 6.5), 10.85, 11.1, 5.75, H); ventanal(min(s * 3.05, s * 6.5), max(s * 3.05, s * 6.5), 10.97, .25, 5.75, 2, trav=2.7)
    # paredes este y oeste con sus pasos
    def muro(x0, x1, tramos, alto=3.62):
        for a, b, c, d in ((0, 1.2, 3.62, H), (9.8, 11, 3.62, H), (1.2, 9.8, 5.95, H)): caja('yeso', x0, x1, a, b, c, d)
        y = 0
        for a, b, zt in tramos: caja('yeso', x0, x1, y, a, 0, alto); caja('yeso', x0, x1, a, b, zt, alto); [caja('nogal', x0 - .02, x1 + .02, c - .05, c + .05, 0, zt + .05) for c in (a, b)]; caja('nogal', x0 - .02, x1 + .02, a, b, zt, zt + .06); y = b
        caja('yeso', x0, x1, y, 11, 0, alto)
    muro(7.0, 7.22, [(3, 8, 2.75)]); muro(-7.22, -7.0, [(1.5, 3.9, 2.6), (7.0, 9.4, 2.6)])
    ventanal(-7, 7, 0, 0, H, 6, (-2.34, 2.34), trav=2.75)
    for s in (-1, 1): cortina('cortina', s * 6.95, s * 5.5, .22, .02, H - .05); cortina('cortina', s * 6.9, s * 6.1, 10.72, .02, H - .05); cortina('cortina', s * 3.4, s * 2.65, 10.72, .02, H - .05)
    # luz escondida y molduras
    for s in (-1, 1): caja('techo', min(s * 7, s * 6.35), max(s * 7, s * 6.35), .3, 10.8, 5.72, 5.80); lienzo('tira', (s * 6.62 - .03, .5, 5.82), (.06, 0, 0), (0, 10, 0))
    # galería de nogal sobre los pasos
    for x in (6.97, -7.0): caja('nogal', x, x + .03, 0, 11, 2.95, 3.5)
    en('cocina'); caja('suelo', 7, 15.5, 0, 11, -.2, 0); caja('techo', 7.22, 15.5, 0, 11, h, h + .1); caja('yeso', 7.2, 15.7, 11, 11.2, 0, h)
    caja('yeso', 15.5, 15.7, 0, 1.0, 0, h); caja('yeso', 15.5, 15.7, 4.6, 11, 0, h); caja('yeso', 15.5, 15.7, 1, 4.6, 0, .35); caja('yeso', 15.5, 15.7, 1, 4.6, 2.9, h); ventanal(1, 4.6, 15.6, .35, 2.9, 3, eje='y'); ventanal(7.22, 15.5, 0, 0, h, 4)
    for a, b in ((7.3, 8.1), (15.4, 14.6)): cortina('cortina', a, b, .2, .02, h - .03)
    en('alas'); caja('suelo', -15.5, -7, 5.6, 11, -.2, 0); caja('nogal', -15.5, -7, 0, 5.6, -.2, 0); caja('techo', -15.5, -7.22, 5.6, 11, h, h + .1); caja('pared_noche', -15.5, -7.22, 0, 5.6, h, h + .1)
    caja('yeso', -15.7, -7.2, 11, 11.2, 0, h); caja('yeso', -15.5, -7.22, 5.6, 5.72, 0, h); caja('pared_noche', -15.5, -7.22, 5.48, 5.6, 0, h); caja('pared_noche', -15.7, -15.5, 0, 5.5, 0, h); caja('pared_noche', -15.5, -7.22, -.0, .12, 0, h); caja('pared_noche', -7.26, -7.22, 0, 1.45, 0, h); caja('pared_noche', -7.26, -7.22, 3.95, 5.5, 0, h)
    caja('yeso', -15.7, -15.5, 5.6, 6.6, 0, h); caja('yeso', -15.7, -15.5, 10.2, 11, 0, h); caja('yeso', -15.7, -15.5, 6.6, 10.2, 0, .3); caja('yeso', -15.7, -15.5, 6.6, 10.2, 2.9, h); ventanal(6.6, 10.2, -15.6, .3, 2.9, 3, eje='y')
    for a, b in ((6.0, 6.8), (10.8, 10.0)): cortina('cortina', a, b, -15.32, .02, h - .03, eje='y')

def salon():
    en('muebles'); caja('alfombra', -4.3, 4.3, 3.1, 9.0, 0, .025, .01)
    sofa(-3.35, 6.2, 4.3, math.pi / 2, plazas=4, cojines=('tela_arena', 'tela_tostada', 'tela_arena')); sofa(3.35, 6.2, 4.3, -math.pi / 2, plazas=4, cojines=('tela_tostada', 'tela_arena', 'tela_tostada'))
    sofa(0, 3.35, 2.9, math.pi, plazas=2, brazo=False, cojines=())
    caja('nogal', -.95, .95, 5.45, 6.95, .10, .34, .02); caja('nogal', -.8, .8, 5.6, 6.8, .02, .10); torno('laton', [(0, 0), (.20, .0), (.26, .05), (.25, .055), (0, .02)], .35, 6.45, .34); [bola('limon', .35 + .09 * math.cos(a), 6.45 + .09 * math.sin(a), .425, .045, 10) for a in (0, 2.1, 4.2)]
    [vela(x, y, .34, z) for x, y, z in ((-.45, 6.0, .20), (-.32, 6.12, .13), (-.52, 6.17, .09))]; caja('tela_tostada', -.75, -.35, 6.45, 6.72, .34, .375); caja('cera', -.72, -.38, 6.47, 6.70, .375, .405)
    # manta sobre el brazo del sofá, mesitas y lámparas
    for s in (-1, 1):
        x = s * 3.55; cilindro('laton', x, 8.85, 0, .03, .17); cilindro('laton', x, 8.85, .03, 1.52, .012, 8); torno('cortina', [(.17, 0), (.24, -.34), (.235, -.34), (.165, 0)], x, 8.85, 1.72); bola('bombilla', x, 8.85, 1.52, .06)
        cilindro('marmol', x, 3.55, .50, .53, .27, 32); cilindro('laton', x, 3.55, .02, .50, .02, 10); cilindro('laton', x, 3.55, 0, .02, .16, 24); vela(x - .05, 3.5, .53, .16); vela(x + .08, 3.62, .53, .10)
    for x, z in ((-1.8, .22), (-1.6, .16), (1.75, .26), (1.95, .15), (1.55, .11)): vela(x, 10.22, .34, z)
    for i in range(5): llama(-.72 + .36 * i, 10.42 - .1, .55, .42, .52 + .12 * (i % 2))
    for i in range(3): tubo('ceniza', [(-.7 + .1 * i, 10.33, .60 + .04 * i), (.72 - .08 * i, 10.30, .60 + .05 * i)], .055, 8)
    ficus(-5.9, 10.1, 2.9, .34, 90); ficus(5.0, 9.9, 2.6, .30, 80); ficus(6.0, 1.7, 2.3, .3, 70)
    for x, y in ((-6.3, 5.45), (6.3, 9.05)): torno('laton', [(0, 0), (.66, 0), (.68, .03), (.68, .05), (0, .05)], x, y, 0, 40); torno('laton', [(.62, 0), (.68, 0), (.68, .06), (.62, .06)], x, y, 6.1, 40); torno('cristal', [(.66, 0), (.66, 6.05)], x, y, .05, 40); torno('nogal', [(0, 0), (.60, 0), (.60, .04), (0, .04)], x, y, .05, 32); torno('nogal', [(0, 0), (.60, 0), (.60, .04), (0, .04)], x, y, 2.35, 32); bola('bombilla', x, y, 2.32, .04); [tubo('laton', [(x + .66 * math.cos(q), y + .66 * math.sin(q), .05), (x + .66 * math.cos(q), y + .66 * math.sin(q), 6.1)], .012, 6) for q in (.785, 2.356, 3.927, 5.498)]
    # lámpara grande de tres aros
    for R, z, dx in ((1.25, 4.35, 0), (.92, 4.72, .15), (.6, 5.05, -.1)): aro('laton', dx, 6.2, z, R, .022); aro('bombilla', dx, 6.2, z - .028, R, .012); [tubo('laton', [(dx + R * math.cos(a), 6.2 + R * math.sin(a), z), (0, 6.2, 6.18)], .003, 4) for a in (.5, 2.6, 4.7)]
    cilindro('laton', 0, 6.2, 6.12, 6.2, .16)

def cocina():
    en('cocina'); caja('nogal', 9.55, 13.15, 6.35, 7.55, .08, .88); caja('marmol', 9.4, 13.3, 6.2, 7.7, .88, .95, .008); caja('marmol', 9.4, 9.46, 6.2, 7.7, 0, .9); caja('marmol', 13.24, 13.3, 6.2, 7.7, 0, .9)
    for i in range(4):
        x = 9.95 + .93 * i; cilindro('laton', x, 5.85, 0, .02, .2); cilindro('laton', x, 5.85, .02, .62, .022, 10); aro('laton', x, 5.85, .25, .16, .01, 24); cojin('tela_arena', x, 5.85, .68, .42, .42, .13); cojin('tela_arena', x, 5.67, .84, .40, .08, .26)
    for x in (10.2, 11.35, 12.5): torno('laton', [(.02, .62), (.05, .60), (.20, .30), (.235, .0), (.225, .0), (.19, .29), (0, .56)], x, 6.95, 1.75); bola('bombilla', x, 6.95, 1.85, .055); tubo('bronce', [(x, 6.95, 2.36), (x, 6.95, 3.2)], .006, 6)
    # muebles del fondo
    caja('nogal', 7.6, 15.4, 10.35, 11, .1, .88); caja('negro', 7.6, 15.4, 10.42, 11, 0, .1); caja('marmol', 7.55, 15.45, 10.3, 11, .88, .93, .006); caja('marmol', 9.0, 14.0, 10.96, 11, .93, 1.95); caja('nogal', 7.6, 9.0, 10.38, 11, .93, 3.05); caja('nogal', 14.0, 15.4, 10.38, 11, .93, 3.05); caja('nogal', 9.0, 14.0, 10.6, 11, 2.0, 3.05)
    [caja('negro', x, x + .012, 10.335, 10.36, .14, .85) for x in [7.6 + .78 * i for i in range(1, 10)]]; [caja('negro', x, x + .010, 10.585, 10.61, 2.03, 3.02) for x in [9 + 1.0 * i for i in range(1, 5)]]; [caja('laton', x - .06, x - .045, 10.31, 10.335, .5, .75) for x in [7.6 + .78 * i for i in range(1, 11)]]
    lienzo('tira', (9.05, 10.66, 1.985), (4.9, 0, 0), (0, .03, 0)); caja('negro', 11.0, 11.9, 10.45, 10.85, .93, .94); caja('bronce', 14.15, 15.2, 10.36, 10.385, 1.0, 2.2); caja('negro', 14.22, 15.13, 10.35, 10.365, 1.06, 1.6)
    tubo('laton', [(9.9, 10.75, .93), (9.9, 10.75, 1.25), (9.9, 10.66, 1.33), (9.9, 10.55, 1.28)], .014, 8)
    torno('ceramica', [(0, 0), (.10, 0), (.21, .09), (.205, .095), (0, .03)], 10.35, 6.8, .95); [bola(m, 10.35 + .09 * math.cos(a), 6.8 + .09 * math.sin(a), 1.03, .05, 12) for a, m in ((.2, 'fruta'), (1.7, 'limon'), (3.1, 'fruta'), (4.7, 'limon'))]
    caja('nogal', 11.6, 12.25, 6.72, 7.05, .95, .975, .005); cojin('pan', 11.9, 6.88, 1.02, .42, .16, .12); cojin('pan', 12.1, 6.93, 1.01, .22, .13, .10, .5)
    for x, y in ((12.75, 6.6), (12.95, 6.78)): torno('cristal', [(.035, 0), (.005, .01), (.005, .10), (.04, .15), (.036, .23)], x, y, .95, 16)
    ficus(14.8, 5.3, 1.9, .27, 60); torno('ceramica', [(0, 0), (.05, 0), (.08, .12), (.05, .22)], 8.0, 10.6, .93)
    # comedor para ocho
    caja('nogal', 9.1, 13.7, 2.0, 3.25, .70, .76, .02); [caja('nogal', x, x + .10, 2.15, 3.1, 0, .70) for x in (9.8, 12.9)]; caja('tela_arena', 9.6, 13.2, 2.5, 2.75, .761, .766)
    for x in (9.8, 11.4, 13.0) if False else (9.85, 10.9, 11.95, 13.0): silla(x, 1.62, math.pi); silla(x, 3.63, 0)
    for x in (10.6, 11.4, 12.2): vela(x, 2.62, .766, .22 if x == 11.4 else .15)
    for i in range(5): x = 10.0 + .7 * i; bola('bombilla', x, 2.62, 1.92 + .10 * math.sin(i * 2.1), .075); tubo('bronce', [(x, 2.62, 1.99 + .10 * math.sin(i * 2.1)), (x, 2.62, 3.2)], .004, 5)
    caja('laton', 9.8, 13.0, 2.57, 2.67, 3.14, 3.2)

def estudio():
    en('alas'); n = 5; x0, a = -14.9, 1.42
    caja('nogal', x0 - .05, x0 + a * n + .05, 10.6, 11, 0, .55); caja('nogal', x0 - .05, x0 + a * n + .05, 10.62, 11, 2.95, 3.05)
    for i in range(n + 1): caja('nogal', x0 + a * i - .03, x0 + a * i + .03, 10.62, 11, .55, 3.0)
    for z in (1.35, 2.15): caja('nogal', x0, x0 + a * n, 10.64, 11, z - .02, z + .02)
    for i in range(n):
        for k in range(3):      # dos baldas de libros por hueco, cada vez un trozo distinto de la foto
            b0, b1 = ((.424, .802), (.238, .610), (.043, .426))[(i + k) % 3]; c = (.03, .27, .15, .05, .24)[(i * 2 + k) % 5]; c1 = c + .70; lienzo('libros', (x0 + a * i + .03, 10.82, .57 + .793 * k), (a - .06, 0, 0), (0, 0, .793), 'libros', (c1, b0, c, b1) if (i + k) % 2 else (c, b0, c1, b1))
        for z in (1.33, 2.13, 2.93): lienzo('tira', (x0 + a * i + .06, 10.68, z), (a - .12, 0, 0), (0, .015, 0))
    caja('alfombra', -13.8, -9.2, 6.6, 9.9, 0, .02, .008)
    caja('nogal', -12.7, -10.3, 8.05, 9.0, .70, .76, .012); caja('nogal', -12.6, -11.95, 8.15, 8.9, 0, .70); caja('nogal', -11.05, -10.4, 8.15, 8.9, 0, .70); caja('nogal', -12.0, -11.0, 8.12, 8.15, .25, .70)
    for x, g in ((-12.05, .22), (-11.5, 0), (-10.95, -.22)): caja('negro', x - .27, x + .27, 8.27, 8.295, .95, 1.27, .004, 1, g); c, s = math.cos(g), math.sin(g); lienzo('pantalla', (x + .25 * c + .016 * -s, 8.2985 + .25 * s, .97), (-.50 * c, -.50 * s, 0), (0, 0, .28), 'pantalla'); cilindro('negro', x, 8.24, .76, .97, .018, 8); cilindro('negro', x, 8.24, .76, .775, .10)
    caja('negro', -11.75, -11.25, 8.55, 8.70, .761, .775, .004)
    cilindro('laton', -12.45, 8.75, .76, .785, .08); cilindro('laton', -12.45, 8.75, .78, 1.14, .008, 8); torno('cortina', [(.09, .16), (.15, 0), (.146, 0), (.086, .16)], -12.45, 8.75, 1.10); bola('bombilla', -12.45, 8.75, 1.14, .035)
    # sillón de trabajo y dos butacas
    cojin('cuero', -11.5, 9.62, .50, .56, .54, .13); cojin('cuero', -11.5, 9.88, .92, .54, .12, .74, 0, -.12); cilindro('laton', -11.5, 9.65, .12, .44, .03, 10); [tubo('laton', [(-11.5, 9.65, .13), (-11.5 + .3 * math.cos(q), 9.65 + .3 * math.sin(q), .04)], .016, 6) for q in [1.257 * i for i in range(5)]]; [cojin('cuero', -11.5 + s * .31, 9.64, .70, .07, .40, .05) for s in (-1, 1)]
    for x, g in ((-12.4, 2.75), (-10.6, -2.75)): sofa(x, 7.1, .95, g, 'cuero', 1, True, ())
    ficus(-8.0, 10.3, 2.2, .28, 60); lienzo('cuadro2', (-7.30, 6.7, .9), (0, -.85, 0), (0, 0, 1.45)); ficus(-14.9, 6.15, 1.6, .25, 50)

def cine():
    en('alas'); lienzo('cine', (-15.44, 4.75, .85), (0, -3.9, 0), (0, 0, 1.95), 'pantalla_cine'); caja('negro', -15.5, -15.45, .78, 4.82, .78, 2.87); caja('nogal', -15.45, -15.0, .9, 4.7, .12, .42, .01)
    caja('alfombra', -14.4, -8.6, .5, 5.1, 0, .03, .01); sofa(-11.5, 2.8, 3.6, -math.pi / 2, 'tela_noche', 4, True, ('tela_arena', 'tela_tostada', 'tela_arena', 'tela_tostada')); caja('nogal', -10.6, -9.0, .95, 4.65, 0, .26, .01); sofa_alto(-9.65, 2.8); [cojin('tela_noche', -12.65, y, .22, .6, .8, .34) for y in (1.7, 3.9)]
    caja('nogal', -13.6, -13.0, 2.45, 3.15, .28, .32, .01); cilindro('laton', -13.3, 2.8, 0, .28, .03, 10); torno('ceramica', [(0, 0), (.08, 0), (.14, .12), (.135, .12), (0, .03)], -13.3, 2.8, .32); [bola('cera', -13.3 + azar.uniform(-.09, .09), 2.8 + azar.uniform(-.09, .09), .44 + azar.uniform(0, .03), .022, 6) for _ in range(16)]
    for _ in range(230): r = azar.choice((.006, .006, .009, .014)); x, y = azar.uniform(-15.3, -7.5), azar.uniform(.2, 5.4); lienzo('estrella', (x - r, y - r, 3.195), (0, 2 * r, 0), (2 * r, 0, 0), 'estrella')
    for y in (.13, 5.47): [lienzo('tira', (x, y, 1.9), (.5, 0, 0), (0, 0, .02)) for x in (-13.6, -10.6)]; [caja('laton', x - .02, x + .52, y - .02 if y > 1 else y, y if y > 1 else y + .02, 1.86, 1.90) for x in (-13.6, -10.6)]

def fuera():
    en('fuera'); P = (-5.2, 5.2, -15.2, -6.2)
    for x0, x1, y0, y1 in ((-20, P[0], -21, 0), (P[1], 20, -21, 0), (P[0], P[1], P[3], 0), (P[0], P[1], -21, P[2])): caja('suelo', x0, x1, y0, y1, -.35, -.03)
    caja('piscina', P[0] - .2, P[1] + .2, P[2] - .2, P[3] + .2, -1.75, -1.6); [caja('piscina', a, b, c, d, -1.7, -.06) for a, b, c, d in ((P[0] - .2, P[0], P[2], P[3]), (P[1], P[1] + .2, P[2], P[3]), (P[0], P[1], P[2] - .2, P[2]), (P[0], P[1], P[3], P[3] + .2))]
    lienzo('agua', (P[0], P[2], -.13), (P[1] - P[0], 0, 0), (0, P[3] - P[2], 0), 'agua')
    en('jardin')
    for x0, x1, y0, y1 in ((-60, -20, -60, 45), (20, 60, -60, 45), (-20, 20, -60, -21), (-20, 20, 11.2, 45)): caja('cesped', x0, x1, y0, y1, -.4, -.06)
    caja('cesped', -20, -15.7, 0, 11.2, -.4, -.06); caja('cesped', 15.7, 20, 0, 11.2, -.4, -.06)
    en('fuera')
    # la casa por fuera: vuelo de madera, alas de travertino y la planta de arriba
    caja('nogal', -7.6, 7.6, -2.6, 0, 6.24, 6.32); caja('yeso', -7.8, 7.8, -2.8, 11.4, 6.32, 6.72); caja('nogal', 7.3, 15.9, -1.6, 0, 3.24, 3.32); caja('yeso', 7.3, 16.1, -1.8, 11.4, 3.32, 3.60); caja('yeso', -16.1, -7.3, -1.8, 11.4, 3.32, 3.60); caja('nogal', -15.9, -7.3, -1.6, 0, 3.24, 3.32)
    caja('travertino', -15.7, -7.3, -.18, 0, 0, 3.32); caja('travertino', -15.9, -15.7, -.18, 6.6, 0, 3.32); caja('travertino', -15.9, -15.7, 10.2, 11.2, 0, 3.32); caja('travertino', -15.9, -15.7, 6.6, 10.2, 0, .3); caja('travertino', -15.9, -15.7, 6.6, 10.2, 2.9, 3.32); caja('travertino', 15.7, 15.9, -.18, 1.0, 0, 3.32); caja('travertino', 15.7, 15.9, 4.6, 11.2, 0, 3.32); caja('travertino', -15.9, -7.0, 11.2, 11.35, 0, 3.32); caja('travertino', 7.0, 15.9, 11.2, 11.35, 0, 3.32)
    for s in (-1, 1): caja('travertino', min(s * 7.1, s * 7.42), max(s * 7.1, s * 7.42), -.28, 0, 0, 6.24)
    for g in (-1, 1):
        X = lambda a, b: (min(g * a, g * b), max(g * a, g * b)); caja('yeso', *X(16.1, 24.6), -1.8, 11.4, 3.32, 3.60); caja('nogal', *X(7.8, 24.5), -1.5, .1, 6.50, 6.56); caja('yeso', *X(7.4, 25.0), -1.7, 11.7, 6.57, 6.95); caja('travertino', *X(23.9, 24.2), -.2, 11.2, 0, 3.32); caja('travertino', *X(15.9, 24), 11.05, 11.2, 0, 3.32)
        n = 5; [caja('nogal', *X(16.0 + 1.6 * i, 17.52 + 1.6 * i), -.1, .02, .02, 3.2, .004) for i in range(n)]; caja('bronce', *X(15.9, 24), -.06, -.02, 0, 3.3)
        lienzo('cristal', (X(7.9, 24.5)[0], -1.72, 3.6), (16.6, 0, 0), (0, 0, 1.0)); caja('bronce', *X(7.9, 24.5), -1.75, -1.69, 4.58, 4.62)
    # un jardín de invierno al final de cada ala, que es lo que se ve desde el estudio y la cocina
    for g in (-1, 1):
        X = lambda a, b: (min(g * a, g * b), max(g * a, g * b)); caja('suelo', *X(15.9, 23.9), 0, 11.05, -.06, -.02); caja('techo', *X(15.9, 23.9), 0, 11.05, 3.28, 3.31); caja('travertino', *X(18.2, 23.2), 8.6, 8.9, -.02, .42, .01); cojin('tela', g * 20.7, 8.1, .30, 4.4, .8, .24); caja('nogal', *X(18.4, 23.0), 7.72, 8.48, -.02, .18, .01)
        en('jardin'); [ficus(g * x, y, a, .30, 80) for x, y, a in ((17.3, 9.6, 2.6), (17.0, 3.2, 2.2), (21.5, 9.9, 2.7), (23.0, 6.4, 2.4), (19.4, 9.9, 2.3), (18.6, 6.0, 1.9))]; en('fuera'); vela(g * 19.0, 8.75, .42, .16); vela(g * 19.25, 8.7, .42, .10); farol(g * 17.6, 7.2, -.02, 1.1)
    # terraza: sofás, fuego, tumbonas, faroles, bombillas
    sofa(-12.6, -7.2, 3.6, math.pi / 2, plazas=3); sofa(-10.2, -4.6, 3.2, math.pi, plazas=3) if False else sofa(-10.3, -4.7, 3.2, 0, plazas=3)
    caja('travertino', -11.0, -9.6, -8.0, -6.6, -.03, .36, .015); caja('ceniza', -10.75, -9.85, -7.75, -6.85, .36, .375); [llama(-10.3 + .26 * math.cos(q), -7.3 + .26 * math.sin(q), .38, .34, .46) for q in (0, 1.57, 3.14, 4.71)]
    for i in range(3):
        for s in (-1, 1): x = s * (7.2 + 0); y = -8.2 - 2.4 * i; (s > 0) and (caja('nogal', x - .1, x + 1.9, y - .36, y + .36, .12, .22, .01), [caja('nogal', a, a + .06, b, b + .06, -.03, .12) for a in (x, x + 1.7) for b in (y - .3, y + .24)], cojin('tela', x + .62, y, .29, 1.4, .66, .14), cojin('tela', x + 1.55, y, .45, .72, .64, .13, 0, -.62, 'Y'), cojin('tela_tostada', x + 1.62, y, .60, .22, .42, .12, 0, -.62, 'Y'))
    for i in range(2): x, y = 8.2, -9.4 - 2.4 * i; cilindro('nogal', x, y, .30, .33, .22); cilindro('laton', x, y, -.03, .30, .02, 8); vela(x, y, .33, .1)
    for x, y, k in ((-6.0, -5.6, 1.3), (6.0, -5.6, 1.3), (-6.1, -15.8, 1.2), (6.1, -15.8, 1.2), (-2.9, -.9, 1.1), (2.9, -.9, 1.1), (-13.6, -4.6, 1.2), (-8.4, -8.6, 1)): farol(x, y, -.03, k)
    for (xa, ya, za), (xb, yb, zb) in (((-15.2, -1.7, 3.2), (-7.6, -11, 3.9)), ((-15.2, -9.5, 3.9), (-7.4, -2.4, 6.1)), ((7.6, -2.5, 6.1), (15.5, -10, 3.9)), ((15.8, -1.6, 3.2), (8.2, -13, 3.9))):
        ps = [(xa + (xb - xa) * t, ya + (yb - ya) * t, za + (zb - za) * t - 1.1 * 4 * t * (1 - t) * .7) for t in [i / 26 for i in range(27)]]; tubo('negro', ps, .006, 4); [bola('bombilla', p[0], p[1], p[2] - .05, .034, 8) for p in ps[1:-1:2]]
    for x, y in ((-7.6, -11), (-15.2, -9.5), (15.5, -10), (8.2, -13)): cilindro('bronce', x, y, -.03, 4.0, .035, 8)
    en('jardin')
    for x, y, a in ((-17.5, -4, 7.2), (-16.8, -13.5, 6.3), (17.6, -5, 7.0), (16.9, -14.5, 6.6), (-9, -19, 5.6), (9.4, -18.8, 6.0), (-27.5, 5, 7.4), (27.6, 6, 6.8)): palmera(x, y, a)
    for i in range(7): cipres(-20.5, -19 + 3.0 * i, azar.uniform(5, 6.6)); cipres(20.5, -19 + 3.0 * i, azar.uniform(5, 6.6))
    for x in range(-14, 15, 4): cipres(x, 17 + (x % 3) * .3, azar.uniform(3, 4)) if abs(x) > 7 else None
    for x0, x1 in ((-15.4, -7.8), (7.8, 15.4)): caja('cipres', x0, x1, -.9, -.45, -.03, .55, .1, 3)

def luces():
    L = luz
    # salón: chimenea, techo, aros, lámparas y bañador de luz en la piedra
    L('AREA', (0, 10.15, .95), FUEGO, 260, (1.8, .7), (0, 5, .6)); L('POINT', (0, 6.2, 4.4), CALIDA, 330, .5); [L('POINT', (s * 3.55, 8.85, 1.55), CALIDA, 55, .1) for s in (-1, 1)]
    [L('AREA', (s * 6.6, 5.6, 5.84), CALIDA, 190, (.1, 10), (s * 6.6, 5.6, 7)) for s in (-1, 1)]; [L('SPOT', (x, 9.7, 6.1), CALIDA, 260, .05, (x * 1.0, 10.45, 1.5), 62) for x in (-1.6, 0, 1.6)]
    [L('SPOT', (x, y, 6.1), CALIDA, 210, .06, (x, y, 0), 80) for x in (-4.8, 4.8) for y in (2, 5, 8)]
    [L('POINT', (x, y, .95), FUEGO, 4, .02) for x, y in ((-.45, 6.05), (3.55, 3.55), (-3.55, 3.55), (-1.7, 10.1), (1.75, 10.1))]
    # cocina
    [L('SPOT', (x, 6.95, 2.2), CALIDA, 75, .06, (x, 6.95, 0), 118) for x in (10.2, 11.35, 12.5)]; L('AREA', (11.5, 10.68, 1.97), CALIDA, 46, (4.8, .05), (11.5, 10.7, 0)); [L('POINT', (10.0 + .7 * i, 2.62, 1.8), CALIDA, 17, .08) for i in range(5)]; [L('SPOT', (x, y, 3.17), CALIDA, 62, .05, (x, y, 0), 95) for x, y in ((8.3, 9.2), (11.4, 9.0), (14.4, 9.2), (14.6, 7), (8.3, 5), (14.6, 3), (8.2, 2.2))]
    # estudio
    [L('AREA', (-14.19 + 1.42 * i, 10.66, z), CALIDA, 7.5, (1.25, .03), (-14.19 + 1.42 * i, 10.9, z - 1)) for i in range(5) for z in (1.32, 2.12, 2.92)]; L('POINT', (-12.45, 8.75, 1.10), CALIDA, 26, .05); [L('SPOT', (x, y, 3.17), CALIDA, 58, .05, (x, y, 0), 90) for x, y in ((-13.7, 7.4), (-11.5, 8.0), (-9.3, 7.4), (-8.5, 9.6))]; L('AREA', (-11.5, 8.42, 1.1), (.55, .75, 1), 7, (1.4, .3), (-11.5, 10, 1.1))
    # cine
    L('AREA', (-15.2, 2.8, 1.8), (.55, .68, 1), 62, (3.8, 1.9), (-9, 2.8, .9)); [L('AREA', (x + .25, y, 1.93), CALIDA, 7, (.5, .05), (x + .25, y, 4)) for x in (-13.6, -10.6) for y in (.2, 5.4)]; [L('AREA', (x + .25, y, 1.85), CALIDA, 5, (.5, .05), (x + .25, y, 0)) for x in (-13.6, -10.6) for y in (.2, 5.4)]
    # fuera: agua encendida, fuego, faroles, bombillas y luna
    [L('SPOT', (x, y, -1.2), AGUA, 520, .15, (x * .2, -10.7, -1.3), 150, 1) for x, y in ((-5.0, -8.4), (-5.0, -13), (5.0, -8.4), (5.0, -13))]; L('POINT', (0, -10.7, -.7), AGUA, 300, 1.2)
    L('POINT', (-10.3, -7.3, .85), FUEGO, 200, .25); [L('POINT', (x, y, .28), CALIDA, 13, .05) for x, y in ((-6, -5.6), (6, -5.6), (-6.1, -15.8), (6.1, -15.8), (-2.9, -.9), (2.9, -.9), (-13.6, -4.6), (-8.4, -8.6))]
    [L('POINT', p, CALIDA, 34, .5) for p in ((-13.2, -4, 2.7), (-10.5, -7.4, 3), (-8.7, -4.2, 4), (9, -5, 4), (12, -7.5, 3), (13, -5.6, 2.7), (10, -10, 3))]; [L('SPOT', (x, -1.6, 6.2), CALIDA, 190, .05, (x, -1.2, 0), 85) for x in (-5.5, -2, 2, 5.5)]; [L('SPOT', (x, -.9, 3.2), CALIDA, 70, .05, (x, -.3, 0), 95) for x in (-14, -11.5, -9, 9, 11.5, 14)]
    [L('SPOT', (x * .97, y, .02), CALIDA, 160, .05, (x, y, 7), 70) for x, y in ((-17.5, -4), (-16.8, -13.5), (17.6, -5), (16.9, -14.5), (-9, -19), (9.4, -18.8))]; [L('SPOT', (x, -.8, 6.48), CALIDA, 60, .05, (x, -.6, 0), 100) for x in (-22, -18.5, -15, -11.5, 11.5, 15, 18.5, 22)]; [L('SPOT', (x, -.9, 3.3), CALIDA, 60, .05, (x, -.2, 0), 95) for x in (-22, -18, 18, 22)]
    for g in (-1, 1): [L('SPOT', (g * x, y, 3.24), CALIDA, 85, .06, (g * x, y, 0), 105) for x, y in ((17.6, 8.6), (17.6, 3.4), (20.8, 9.2), (20.8, 4.6), (22.9, 7))]; L('POINT', (g * 17.6, 7.2, .3), CALIDA, 13, .05)
    s = L('SUN', (30, -30, 40), LUNA, .10, .02, (0, 0, 0))

def materiales():
    for m, (c, t, k, r, me) in MATS.items(): TEXTURAS[m] = k or 1
def material(base, zona):
    n = f'{base}@{zona}'; m = bpy.data.materials.get(n)
    if m: return m
    c, t, k, r, me = MATS[base]; m = bpy.data.materials.new(n); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; m['base'] = base; m['zona'] = zona; b = N['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me
    if t and not os.path.exists(D + 'tex/' + t + '.png'): print('falta la textura', t); t = None; b.inputs['Base Color'].default_value = (.62 * c[0], .55 * c[1], .46 * c[2], 1)
    if t:
        i = N.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(D + 'tex/' + t + '.png', check_existing=True); i.extension = 'MIRROR' if k else 'EXTEND'; u = N.new('ShaderNodeUVMap'); u.uv_map = 'UVMap'; L.new(u.outputs[0], i.inputs[0])
        if c == (1, 1, 1): L.new(i.outputs[0], b.inputs['Base Color'])
        else: x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(i.outputs[0], x.inputs[6]); x.inputs[7].default_value = (*[min(1, q * 1.25) for q in c], 1); L.new(x.outputs[2], b.inputs['Base Color'])
    if base in BRILLAN:
        e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*c, 1); e.inputs[1].default_value = BRILLAN[base]
        if t: L.new(i.outputs[0], e.inputs[0])
        L.new(e.outputs[0], N['Material Output'].inputs[0])
    if base == 'cristal' or base == 'agua':
        g = N.new('ShaderNodeBsdfTransparent'); g.inputs[0].default_value = (.93, .96, .97, 1) if base == 'cristal' else (.75, .95, .97, 1); f = N.new('ShaderNodeBsdfGlossy'); f.inputs['Roughness'].default_value = .01 if base == 'cristal' else .06; x = N.new('ShaderNodeMixShader'); fr = N.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.33; L.new(fr.outputs[0], x.inputs[0]); L.new(g.outputs[0], x.inputs[1]); L.new(f.outputs[0], x.inputs[2]); L.new(x.outputs[0], N['Material Output'].inputs[0])
    m.use_backface_culling = False; return m

def modelo():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; materiales()
    arriba.vela, arriba.sofa_ = vela, sofa_arriba
    for f in (edificio, salon, cocina, estudio, cine, lambda: [arriba.ala(g, ventanal, cortina) for g in (-1, 1)], fuera, luces): f()
    w = bpy.data.worlds.new('noche'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.012, .02, .045, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    # una sola malla por zona para lo que lleva luz horneada, y otra por zona y material para lo que brilla
    for z, obs in list(MALLAS.items()):
        grupos = {}
        for o in obs: grupos.setdefault(f'{z}' if o['mat'] not in SIN_LUZ else f'{z}:{o["mat"]}' + (':' + o.name.split('.')[0] if o['mat'] == 'fuego' else ''), []).append(o)
        for nombre, g in grupos.items():
            for o in g: o.data.materials.append(material(o['mat'], z))
            with bpy.context.temp_override(active_object=g[0], selected_editable_objects=g, selected_objects=g):
                if len(g) > 1: bpy.ops.object.join()
            o = g[0]; o.name = nombre; o['zona'] = z; print(nombre, len(o.data.polygons), 'caras')
            if ':' not in nombre:
                uv = o.data.uv_layers.new(name='Luz'); o.data.uv_layers.active = uv; bpy.context.view_layer.objects.active = o; [x.select_set(x is o) for x in s.objects]
                bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0006, area_weight=0.0, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True
    json.dump(HALOS, open(D + 'halos.json', 'w')); bpy.ops.wm.save_as_mainfile(filepath=D + 'casa.blend')

def abre(): bpy.ops.wm.open_mainfile(filepath=D + 'casa.blend'); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.use_denoising = True; s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 4; s.cycles.sample_clamp_indirect = 6; s.cycles.blur_glossy = 1; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False; return s
def foto(cam, salida, muestras=24, w=880, h=560):
    s = abre(); p, m, a = CAMARAS[cam]; c = bpy.data.cameras.new('c'); c.angle = math.radians(a); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); o.location = p; o.rotation_euler = (Vector(m) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); s.camera = o
    s.render.resolution_x, s.render.resolution_y = w, h; s.cycles.samples = muestras; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = .2; s.render.filepath = salida; bpy.ops.render.render(write_still=True)

def hornea(z, lado=2048, muestras=128):
    s = abre(); o = bpy.data.objects[z]; im = bpy.data.images.new('luz_' + z, lado, lado, alpha=False, float_buffer=True); s.cycles.samples = muestras; s.cycles.use_adaptive_sampling = False
    for m in o.data.materials:
        N = m.node_tree.nodes; n = N.new('ShaderNodeTexImage'); n.image = im; u = N.new('ShaderNodeUVMap'); u.uv_map = 'Luz'; m.node_tree.links.new(u.outputs[0], n.inputs[0]); [setattr(x, 'select', False) for x in N]; n.select = True; N.active = n
    [x.select_set(x is o) for x in s.objects]; bpy.context.view_layer.objects.active = o; b = s.render.bake; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False; b.margin = max(4, lado // 256); b.margin_type = 'EXTEND'
    bpy.ops.object.bake(type='DIFFUSE', uv_layer='Luz'); im.filepath_raw = D + f'luz_{z}.exr'; im.file_format = 'OPEN_EXR'; im.save(); print('horneada', z)
def reflejo(donde, ancho=1024, muestras=48):
    s = abre(); c = bpy.data.cameras.new('c'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; o = bpy.data.objects.new('c', c); s.collection.objects.link(o); o.location = {'salon': (0, 5.2, 2.0), 'fuera': (0, -8, 2.2)}[donde]; o.rotation_euler = (math.pi / 2, 0, 0); s.camera = o
    s.render.resolution_x, s.render.resolution_y = ancho, ancho // 2; s.cycles.samples = muestras; s.render.image_settings.file_format = 'HDR'; s.render.filepath = D + f'reflejo_{donde}.hdr'; bpy.ops.render.render(write_still=True)
def pisable(suelo, x0, x1, y0, y1, paso=.2):
    """Por dónde se puede andar en una planta: hay suelo a su altura y nada a menos de 28 cm del cuerpo. Devuelve filas de 0 y 1."""
    g = bpy.context.evaluated_depsgraph_get(); s = bpy.context.scene; filas = []; dirs = [(math.cos(q), math.sin(q), 0) for q in [math.pi / 4 * i for i in range(8)]]
    for j in range(round((y1 - y0) / paso)):
        f = ''
        for i in range(round((x1 - x0) / paso)):
            p = (x0 + (i + .5) * paso, y0 + (j + .5) * paso); ok, q, *_ = s.ray_cast(g, (*p, suelo + 1.72), (0, 0, -1), distance=2.4)
            piscina = suelo == 0 and -5.5 < p[0] < 5.5 and -15.5 < p[1] < -5.9; libre = ok and not piscina and abs(q.z - suelo) < .14 and not any(s.ray_cast(g, (*p, suelo + z), d, distance=.28)[0] for z in (.3, 1.15) for d in dirs); f += '1' if libre else '0'
        filas.append(f)
    return dict(suelo=suelo, x=x0, y=y0, paso=paso, filas=filas)
def exporta():
    abre(); andar = [pisable(0, -20, 20, -20.6, 11), pisable(arriba.F, -24, 24, -1.6, 11)]; print('se puede andar por', *[sum(f.count('1') for f in a['filas']) * a['paso'] ** 2 for a in andar], 'm2')
    for m in bpy.data.materials:      # la página pone los materiales: aquí solo va el nombre
        for n in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']: m.node_tree.nodes.remove(n)
    [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.type != 'MESH']
    bpy.ops.export_scene.gltf(filepath=D + 'casa.glb', export_format='GLB', export_yup=True, export_apply=False, export_extras=True, export_materials='EXPORT', export_normals=True, export_tangents=False, export_animations=False)
    json.dump(dict(materiales={m: dict(color=c, textura=t, metros=k, rugoso=r, metal=me, brilla=BRILLAN.get(m)) for m, (c, t, k, r, me) in MATS.items()}, halos=json.load(open(D + 'halos.json')), andar=andar), open(D + 'casa.json', 'w'), separators=(',', ':'))

# Dónde ponerse en cada cuarto (y hacia dónde mirar), para colocar personajes: salen como puntos vacíos «sitio_…»
SITIOS = {'entrada': ((0, -18.6, 0), (0, 0)), 'salon_chimenea': ((2.05, 9.35, 0), (0, 4)), 'cocina': ((8.3, 4.6, 0), (12.4, 8.2)), 'estudio': ((-10.0, 9.7, 0), (-9, 6)), 'cine': ((-8.1, .7, 0), (-15.4, 3.2)), 'terraza': ((-6.6, -3.2, 0), (-11.4, -7.6)),
    'ascensor_oeste': ((-5.3, 5.5, 0), (-6.3, 5.45)), 'ascensor_este': ((5.2, 8.7, 0), (6.3, 9.05)), 'galeria_oeste': ((-8.1, 5.45, 3.62), (0, 5.45)), 'galeria_este': ((8.1, 9.05, 3.62), (0, 9.05)), 'cuarto_pedro': ((10.8, 4.1, 3.62), (16.6, 2.2)), 'cuarto_anastasia': ((-14.0, 4.0, 3.62), (-10.0, 1.7)),
    'cuarto_chiara': ((-19.0, 4.0, 3.62), (-23.0, 1.7)), 'cuarto_valentina': ((-14.0, 7.0, 3.62), (-10.0, 9.4)), 'cuarto_fiona': ((-19.0, 7.0, 3.62), (-23.0, 9.4)), 'cuarto_amira': ((14.0, 7.0, 3.62), (10.0, 9.4)), 'cuarto_lucero': ((19.0, 7.0, 3.62), (23.0, 9.4))}
def unreal(sale):
    """Un GLB corriente, sin comprimir, con materiales, texturas y luces, para abrirlo en Unreal o en cualquier programa de 3D."""
    s = abre()
    for m in [m for m in bpy.data.materials if m.get('base')]:
        base = m['base']; c, t, k, r, me = MATS[base]; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); o = N.new('ShaderNodeOutputMaterial'); b = N.new('ShaderNodeBsdfPrincipled'); L.new(b.outputs[0], o.inputs[0]); m.name = m.name.replace('@', '_')
        b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me; f = D + 'tex/' + str(t) + '.png'
        if t and os.path.exists(f):
            i = N.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(f, check_existing=True); i.extension = 'MIRROR' if k else 'EXTEND'; u = N.new('ShaderNodeUVMap'); u.uv_map = 'UVMap'; L.new(u.outputs[0], i.inputs[0])
            if tuple(c) == (1, 1, 1): L.new(i.outputs[0], b.inputs['Base Color'])
            else: x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs['Factor'].default_value = 1; L.new(i.outputs[0], x.inputs[6]); x.inputs[7].default_value = (*[min(1, q * 1.25) for q in c], 1); L.new(x.outputs[2], b.inputs['Base Color'])
            if base in BRILLAN: L.new(i.outputs[0], b.inputs['Emission Color'])
        if base in BRILLAN: b.inputs['Emission Strength'].default_value = BRILLAN[base]; (t and os.path.exists(f)) or setattr(b.inputs['Emission Color'], 'default_value', (*c, 1))
        if base in ('cristal', 'agua'): b.inputs['Base Color'].default_value = (.62, .71, .74, 1) if base == 'cristal' else (.05, .42, .50, 1); b.inputs['Alpha'].default_value = .12 if base == 'cristal' else .55; b.inputs['Roughness'].default_value = .03; m.surface_render_method = 'BLENDED'
    unico = {}      # un solo «nogal», un solo «marmol»…: así se retocan una vez para toda la casa
    for o in s.objects:
        for h in (o.material_slots if o.type == 'MESH' else ()): h.material = unico.setdefault(h.material['base'], h.material)
    for base, m in unico.items(): m.name = 'M_' + base
    for o in list(s.objects):
        if o.type == 'CAMERA': bpy.data.objects.remove(o); continue
        if o.type == 'MESH': [o.data.uv_layers.remove(u) for u in [u for u in o.data.uv_layers if u.name == 'Luz']]; o.name = 'casa_' + o.name.replace(':', '_')
        if o.type == 'LIGHT' and o.data.type == 'AREA':      # glTF no tiene luces de superficie: focos muy abiertos en el mismo sitio
            d = bpy.data.lights.new('luz', 'SPOT'); d.color, d.energy, d.spot_size, d.spot_blend, d.shadow_soft_size = o.data.color, o.data.energy, math.radians(165), 1, .2; q = bpy.data.objects.new('luz', d); s.collection.objects.link(q); q.matrix_world = o.matrix_world.copy(); bpy.data.objects.remove(o)
    for n, ((x, y, z), (mx, my)) in SITIOS.items(): e = bpy.data.objects.new('sitio_' + n, None); s.collection.objects.link(e); e.location = (x, y, z); e.rotation_euler = (0, 0, math.atan2(my - y, mx - x))
    bpy.ops.export_scene.gltf(filepath=sale, export_format='GLB', export_yup=True, export_apply=False, export_extras=False, export_materials='EXPORT', export_image_format='JPEG', export_image_quality=88, export_lights=True, export_animations=False, export_normals=True, export_tangents=False)

if __name__ == '__main__':
    orden, *resto = sys.argv[1:] or ['']
    if orden == 'modelo': modelo()
    elif orden == 'foto': foto(resto[0], os.path.abspath(resto[1]), *map(int, resto[2:]))
    elif orden == 'hornea': hornea(resto[0], *map(int, resto[1:]))
    elif orden == 'reflejo': reflejo(resto[0], *map(int, resto[1:]))
    elif orden == 'exporta': exporta()
    elif orden == 'unreal': unreal(os.path.abspath(resto[0]))
    else: sys.exit(__doc__)
