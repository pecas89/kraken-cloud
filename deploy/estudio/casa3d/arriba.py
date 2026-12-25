"""La planta de arriba: dos alas con siete dormitorios, baños, vestidor y una galería que se asoma al salón. s = -1 ala oeste, +1 ala este; a = distancia al centro."""
import math
from mathutils import Matrix
import piezas
from piezas import *

F, TECHO = 3.62, 6.47
def ficus(*k):      # las plantas de aquí van en este piso, no en el de abajo
    n = len(piezas.MALLAS[piezas.zona]); piezas.ficus(*k); [o.data.transform(Matrix.Translation((0, 0, F))) for o in piezas.MALLAS[piezas.zona][n:]]
# Un estilo para cada una: pared, cabecero, colcha, cojín, alfombra (los colores son lineales)
ESTILO = {
    'anastasia': ((.34, .39, .47), (.035, .06, .13), (.62, .60, .56), (.05, .09, .19), (.50, .52, .55)), 'valentina': ((.78, .60, .47), (.45, .15, .07), (.80, .70, .58), (.55, .22, .09), (.66, .48, .34)),
    'lucero': ((.80, .72, .55), (.62, .44, .16), (.86, .80, .68), (.70, .48, .15), (.74, .66, .50)), 'fiona': ((.42, .50, .38), (.06, .16, .09), (.74, .75, .66), (.12, .26, .14), (.50, .54, .42)),
    'amira': ((.50, .26, .26), (.20, .015, .035), (.70, .56, .48), (.55, .36, .10), (.40, .16, .15)), 'chiara': ((.80, .62, .60), (.62, .26, .25), (.88, .80, .77), (.74, .36, .34), (.78, .62, .58)),
    'pedro': ((.40, .36, .32), (.055, .04, .03), (.66, .60, .52), (.30, .13, .055), (.55, .49, .42))
}
def materiales(MATS):
    for q, cs in ESTILO.items():
        for parte, c, t in zip(('pared', 'cabecero', 'colcha', 'cojin', 'alfombra'), cs, (None, 'tela', 'tela', 'tela', 'tela')): MATS[f'{q}_{parte}'] = (tuple(min(1, x) for x in c), t, .5 if t else 1, .95, 0)
    MATS['espejo'] = ((.9, .92, .93), None, 1, .02, 1); MATS['loza'] = ((.9, .9, .88), None, 1, .15, 0)

def C(s, mat, a0, a1, y0, y1, z0, z1, *k): return caja(mat, min(s * a0, s * a1), max(s * a0, s * a1), min(y0, y1), max(y0, y1), F + z0, F + z1, *k)
def muro_a(s, y, a0, a1, huecos=(), mats=('yeso', 'yeso'), g=.12, alto=TECHO - F):
    """Pared a lo largo de a. mats: la cara sur y la cara norte."""
    for i, m in enumerate(mats):
        y0, y1 = (y - g / 2, y) if i == 0 else (y, y + g / 2); p = a0
        for h0, h1, z in sorted(huecos): C(s, m, p, h0, y0, y1, 0, alto); C(s, m, h0, h1, y0, y1, z, alto); p = h1
        C(s, m, p, a1, y0, y1, 0, alto)
    for h0, h1, z in huecos: [C(s, 'nogal', c - .03, c + .03, y - g / 2 - .02, y + g / 2 + .02, 0, z + .04) for c in (h0, h1)]; C(s, 'nogal', h0, h1, y - g / 2 - .02, y + g / 2 + .02, z, z + .05)
def muro_y(s, a, y0, y1, huecos=(), mats=('yeso', 'yeso'), g=.12, alto=TECHO - F):
    """Pared a lo largo de y. mats: la cara hacia el centro de la casa y la de fuera."""
    for i, m in enumerate(mats):
        q0, q1 = (a - g / 2, a) if i == 0 else (a, a + g / 2); p = y0
        for h0, h1, z in sorted(huecos): C(s, m, q0, q1, p, h0, 0, alto); C(s, m, q0, q1, h0, h1, z, alto); p = h1
        C(s, m, q0, q1, p, y1, 0, alto)
    for h0, h1, z in huecos: [C(s, 'nogal', a - g / 2 - .02, a + g / 2 + .02, c - .03, c + .03, 0, z + .04) for c in (h0, h1)]; C(s, 'nogal', a - g / 2 - .02, a + g / 2 + .02, h0, h1, z, z + .05)

def lampara(x, y, z, alto=.42, r=.13):
    torno('ceramica', [(0, 0), (.055, 0), (.075, .08), (.03, .18), (.012, .2), (.012, alto - .12)], x, y, z, 20); torno('cortina', [(r * .72, .17), (r, 0), (r * .98, 0), (r * .70, .17)], x, y, z + alto - .16, 24); bola('bombilla', x, y, z + alto - .09, .035)
def cama(s, a, y, hacia, q, ancho=2.0, largo=2.15):
    """Cabecero en a; los pies hacia fuera (+1) o hacia el centro (-1)."""
    A = lambda d: a + hacia * d; w = ancho / 2; g = 0 if s * hacia > 0 else math.pi
    C(s, q + '_cabecero', A(.03), A(.15), y - w - .52, y + w + .52, 0, 1.32, .03, 3); n = int((ancho + 1.04) / .31)
    for i in range(n): cojin(q + '_cabecero', s * A(.17), y - w - .52 + (ancho + 1.04) * (i + .5) / n, F + .86, .10, (ancho + 1.04) / n * .98, .86)
    C(s, 'nogal', A(.16), A(largo + .22), y - w - .04, y + w + .04, .08, .30, .02); cojin('loza', s * A(.18 + largo / 2), y, F + .42, largo, ancho, .27, p=7); cojin(q + '_colcha', s * A(.18 + largo * .66), y, F + .475, largo * .70, ancho + .10, .24, p=7); cojin(q + '_cojin', s * A(.18 + largo * .86), y, F + .50, .52, ancho + .14, .23, p=6)
    m = max(2, round(ancho / .85))
    for i in range(m): yy = y - w + ancho * (i + .5) / m; cojin('loza', s * A(.42), yy, F + .66, .20, ancho / m * .92, .44, 0, -s * hacia * .42, 'Y'); cojin(q + ('_cojin' if i % 2 else '_colcha'), s * A(.60), yy, F + .64, .16, .46, .40, 0, -s * hacia * .5, 'Y')
    for d in (-1, 1): yy = y + d * (w + .30); C(s, 'nogal', A(.17), A(.60), yy - .22, yy + .22, .18, .50, .012); lampara(s * A(.38), yy, F + .50); luz('POINT', (s * A(.40), yy, F + .84), (1, .72, .44), 13, .05)
    C(s, 'nogal', A(largo + .36), A(largo + .78), y - w * .8, y + w * .8, .0, .06); cojin(q + '_cojin', s * A(largo + .57), y, F + .24, .44, ancho * .82, .36, p=6)
def dormitorio(s, a0, a1, y0, y1, norte, cab, q):
    """cab: en qué pared va el cabecero, 'a0' o 'a1'. La ventana está al norte o al sur; el armario, junto al pasillo."""
    m = (y0 + y1) / 2 + (.35 if norte else -.35); hacia = 1 if cab == 'a0' else -1; a = a0 + .06 if cab == 'a0' else a1 - .06; otro = a1 if cab == 'a0' else a0; ypas, yv = (y0, y1) if norte else (y1, y0); d = 1 if norte else -1
    C(s, q + '_alfombra', a + hacia * .9, a + hacia * 3.5, m - 1.65, m + 1.65, 0, .025, .01); cama(s, a, m, hacia, q)
    # armario junto a la puerta de la pared del cabecero, tocador con espejo enfrente, sillón junto a la ventana
    b0, b1 = sorted((a + hacia * .0, a + hacia * 2.6)); C(s, 'nogal', b0, b1, ypas + d * .06, ypas + d * .62, .06, 2.5, .006); [C(s, 'negro', b0 + (b1 - b0) * i / 4 - .004, b0 + (b1 - b0) * i / 4 + .004, ypas + d * .618, ypas + d * .626, .1, 2.46) for i in (1, 2, 3)]; [C(s, 'laton', b0 + (b1 - b0) * i / 4 + k - .008, b0 + (b1 - b0) * i / 4 + k + .008, ypas + d * .62, ypas + d * .645, 1.0, 1.35) for i, k in ((1, -.05), (1, .05), (3, -.05), (3, .05))]
    t = otro - hacia * .06; tt = m - d * .62; C(s, 'nogal', t, t - hacia * .46, tt - .62, tt + .62, .70, .76, .01); [C(s, 'nogal', t - hacia * .06, t - hacia * .42, tt + k * .56 - .02, tt + k * .56 + .02, 0, .70) for k in (-1, 1)]
    bm_a = s * (t - hacia * .025); e = torno('espejo', [(0, 0), (.42, 0)], 0, 0, 0, 40); e.data.transform(Matrix.Translation((bm_a, tt, F + 1.45)) @ Matrix.Rotation(-s * hacia * math.pi / 2, 4, 'Y')); f = aro('laton', 0, 0, 0, .43, .014, 40); f.data.transform(Matrix.Translation((bm_a, tt, F + 1.45)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    cojin(q + '_cojin', s * (t - hacia * .72), tt, F + .43, .40, .40, .12); torno('nogal', [(0, 0), (.15, 0), (.15, .03), (.03, .05), (.03, .36), (.15, .38), (0, .38)], s * (t - hacia * .72), tt, F, 20); lampara(s * (t - hacia * .2), tt + .48, F + .76, .36, .10); luz('POINT', (s * (t - hacia * .24), tt + .48, F + 1.05), (1, .72, .44), 8, .05); vela(s * (t - hacia * .2), tt - .45, F + .76, .09)
    x, y = s * (a + hacia * 3.32), yv - d * .74; cojin(q + '_colcha', x, y, F + .38, .74, .72, .24); [cojin(q + '_colcha', x + k * .37, y, F + .46, .15, .72, .40) for k in (-1, 1)]; cojin(q + '_colcha', x, y + d * .32, F + .66, .74, .18, .62); cojin(q + '_cojin', x, y + d * .14, F + .60, .40, .14, .32)
    ficus(s * (a + hacia * .45), yv - d * .45, 1.9 if norte else 1.7, .2, 42)
    # techo con luz escondida
    luz('AREA', (s * (a0 + a1) / 2, (y0 + y1) / 2, TECHO - .06), (1, .74, .48), 42, (a1 - a0 - 1.2, 2.2), (s * (a0 + a1) / 2, (y0 + y1) / 2, 0))
def bano(s, a0, a1, y0, y1, norte):
    ypas, yv = (y0, y1) if norte else (y1, y0); d = 1 if norte else -1; m = (a0 + a1) / 2
    C(s, 'marmol', a0 + .06, a1 - .06, y0 + .06, y1 - .06, 0, .012); C(s, 'travertino', a0 + .06, a1 - .06, ypas + d * .06, ypas + d * .08, 0, TECHO - F)
    C(s, 'nogal', m - 1.15, m + 1.15, ypas + d * .08, ypas + d * .60, .30, .78, .01); C(s, 'marmol', m - 1.2, m + 1.2, ypas + d * .08, ypas + d * .63, .78, .84, .005)
    for k in (-.58, .58): torno('loza', [(0, .02), (.12, .02), (.19, .12), (.20, .12), (.13, 0), (0, 0)], s * (m + k), ypas + d * .36, F + .84, 28); e = torno('espejo', [(0, 0), (.36, 0)], 0, 0, 0, 40); e.data.transform(Matrix.Translation((s * (m + k), ypas + d * .095, F + 1.55)) @ Matrix.Rotation(-d * math.pi / 2, 4, 'X')); f = aro('laton', 0, 0, 0, .37, .012, 40); f.data.transform(Matrix.Translation((s * (m + k), ypas + d * .10, F + 1.55)) @ Matrix.Rotation(math.pi / 2, 4, 'X')); tubo('laton', [(s * (m + k), ypas + d * .16, F + .84), (s * (m + k), ypas + d * .16, F + 1.06), (s * (m + k), ypas + d * .30, F + 1.06)], .011, 8)
    b = torno('loza', [(0, .10), (.62, .12), (.78, .56), (.82, .57), (.80, .54), (.66, .02), (.60, 0), (0, 0)], 0, 0, 0, 40); b.data.transform(Matrix.Translation((s * m, yv - d * 1.0, F + .012)) @ Matrix.Diagonal((1, .56, 1, 1))); tubo('laton', [(s * (m + 1.0), yv - d * .9, F), (s * (m + 1.0), yv - d * .9, F + .92), (s * (m + .72), yv - d * .9, F + .92), (s * (m + .72), yv - d * .9, F + .84)], .013, 8); vela(s * (m - .95), yv - d * .6, F + .012, .22); vela(s * (m - 1.05), yv - d * .75, F + .012, .14)
    ficus(s * (a0 + .42), ypas + d * .5, 1.7, .19, 36); luz('AREA', (s * m, (y0 + y1) / 2, TECHO - .06), (1, .78, .55), 30, (2, 2), (s * m, (y0 + y1) / 2, 0)); luz('SPOT', (s * m, ypas + d * .9, TECHO - .05), (1, .74, .48), 36, .05, (s * m, ypas + d * .3, F + .8), 90)

def ala(s, ventanal, cortina_):
    en('dorm_o' if s < 0 else 'dorm_e'); P = 'pedro'
    C(s, 'nogal', 7.22, 24, 0, 11, -.02, 0); C(s, 'techo', 7.22, 24, 0, 11, TECHO - F, TECHO - F + .1)
    n1, n2, s1, s2 = ('valentina', 'fiona', 'anastasia', 'chiara') if s < 0 else ('amira', 'lucero', P, P)
    # galería, pasillo y tabiques. Las puertas de los dormitorios dan al pasillo; las de los baños, a los dormitorios
    muro_a(s, 6.25, 9.2, 24, [(13.5, 14.45, 2.2), (18.55, 19.5, 2.2)], ('yeso', 'yeso')); muro_y(s, 9.2, 6.25, 11, (), ('yeso', n1 + '_pared')); muro_y(s, 14.6, 6.25, 11, [(9.7, 10.55, 2.15)], (n1 + '_pared', 'travertino')); muro_y(s, 18.4, 6.25, 11, [(9.7, 10.55, 2.15)], ('travertino', n2 + '_pared'))
    if s < 0: muro_a(s, 4.75, 9.2, 24, [(13.5, 14.45, 2.2), (18.55, 19.5, 2.2)]); muro_y(s, 9.2, 0, 4.75, (), ('yeso', s1 + '_pared')); muro_y(s, 14.6, 0, 4.75, [(.45, 1.3, 2.15)], (s1 + '_pared', 'travertino')); muro_y(s, 18.4, 0, 4.75, [(.45, 1.3, 2.15)], ('travertino', s2 + '_pared'))
    else: muro_a(s, 4.75, 9.2, 24, [(10.2, 11.5, 2.3)]); muro_y(s, 9.2, 0, 4.75, (), ('yeso', P + '_pared')); muro_y(s, 17.6, 0, 4.75, [(.16, 1.06, 2.3)], (P + '_pared', 'yeso')); muro_y(s, 20.6, 0, 4.75, [(.5, 1.5, 2.3)], ('yeso', 'travertino'))
    for q, a0, a1 in ((n1, 9.26, 14.54), (n2, 18.46, 23.98)): dormitorio(s, a0, a1, 6.31, 11, True, 'a0' if a0 < 10 else 'a1', q); C(s, q + '_pared', a0, a1, 6.31, 6.325, 0, .01)
    bano(s, 14.66, 18.34, 6.31, 11, True)
    # fachada norte: piedra con un ventanal por cuarto; extremo con ventana al final del pasillo
    huecos = [(10.4, 13.6), (15.6, 17.4), (19.6, 22.8)]; p = 7.22
    for h0, h1 in huecos: C(s, 'travertino', p, h0, 11, 11.2, 0, TECHO - F); C(s, 'travertino', h0, h1, 11, 11.2, 0, .3); C(s, 'travertino', h0, h1, 11, 11.2, 2.6, TECHO - F); ventanal(min(s * h0, s * h1), max(s * h0, s * h1), 11.06, F + .3, F + 2.6, 2); p = h1
    C(s, 'travertino', p, 24.2, 11, 11.2, 0, TECHO - F)
    for h0, h1 in (huecos[0], huecos[2]): [cortina_('cortina', s * u, s * v, 10.86, F + .02, F + 2.8, .04) for u, v in ((h0 - .5, h0 + .25), (h1 - .25, h1 + .5))]
    C(s, 'travertino', 24, 24.2, 0, 4.95, 0, TECHO - F); C(s, 'travertino', 24, 24.2, 6.05, 11, 0, TECHO - F); C(s, 'travertino', 24, 24.2, 4.95, 6.05, 2.5, TECHO - F); ventanal(4.95, 6.05, s * 24.1, F, F + 2.5, 1, eje='y')
    ventanal(min(s * 7.22, s * 24), max(s * 7.22, s * 24), 0, F, TECHO, 9 if s < 0 else 9)
    if s < 0:
        dormitorio(s, 9.26, 14.54, 0, 4.69, False, 'a0', s1); dormitorio(s, 18.46, 23.98, 0, 4.69, False, 'a1', s2); bano(s, 14.66, 18.34, 0, 4.69, False)
        for u, v in ((9.35, 10.0), (13.8, 14.5), (18.5, 19.2), (23.2, 23.9)): cortina_('cortina', s * u, s * v, .16, F + .02, TECHO - .03, .04)
    else:      # tu suite: dormitorio con sala, vestidor y baño
        C(s, P + '_alfombra', 13.1, 17.0, .55, 4.3, 0, .025, .01); cama(s, 17.52, 2.95, -1, P, 2.4, 2.2); C(s, P + '_alfombra', 9.7, 12.4, .7, 3.6, 0, .025, .01)
        for x, y, g in ((10.0, 2.1, math.pi / 2),): sofa_(s * x, y, 2.3, g)
        cilindro('marmol', s * 11.3, 2.1, F + .33, F + .37, .42, 36); cilindro('laton', s * 11.3, 2.1, F, F + .33, .05, 12); vela(s * 11.2, 2.0, F + .37, .13); vela(s * 11.42, 2.2, F + .37, .08); ficus(s * 9.8, .6, 2.1, .25, 60); ficus(s * 12.6, .5, 1.8, .22, 50)
        for u, v in ((9.35, 10.1), (12.9, 13.6)): cortina_('cortina', s * u, s * v, .16, F + .02, TECHO - .03, .04)
        for x in (11.4, 15.0): luz('AREA', (s * x, 2.4, TECHO - .06), (1, .74, .48), 42, (3, 2.4), (s * x, 2.4, 0))
        # vestidor: armarios abiertos a los dos lados e isla
        for y0, y1 in ((4.12, 4.69),):
            C(s, 'nogal', 17.7, 20.5, y0, y1, 0, .1); C(s, 'nogal', 17.7, 20.5, y0, y1, 2.5, 2.6); C(s, 'nogal', 17.7, 20.5, 4.66, 4.69, .1, 2.5); [C(s, 'nogal', 17.7 + .7 * i - .015, 17.7 + .7 * i + .015, y0, y1, .1, 2.5) for i in range(5)]
            for i in range(4):
                x0 = 17.72 + .7 * i; tubo('laton', [(s * (x0 + .01), 4.4, F + 2.05), (s * (x0 + .66), 4.4, F + 2.05)], .011, 8); [C(s, m, x0 + .06 + .058 * j, x0 + .098 + .058 * j, 4.2, 4.6, 1.05 + .1 * ((i * 3 + j) % 3), 1.98, .008) for j, m in enumerate(('tela', 'amira_cojin', 'negro', 'anastasia_cojin', 'tela_arena', 'fiona_cojin', 'chiara_cojin', 'tela', 'valentina_cojin', 'negro'))]; lienzo('tira', (s * x0 if s > 0 else s * (x0 + .64), 4.16, F + 2.47), (.64, 0, 0), (0, .015, 0)); luz('AREA', (s * (x0 + .33), 4.17, F + 2.46), (1, .74, .48), 6, (.6, .03), (s * (x0 + .33), 4.5, F))
        C(s, 'nogal', 18.4, 19.8, 2.3, 3.1, 0, .86, .01); C(s, 'marmol', 18.36, 19.84, 2.26, 3.14, .86, .91, .005); luz('AREA', (s * 19.1, 2.2, TECHO - .06), (1, .76, .5), 34, (2, 2), (s * 19.1, 2.2, 0)); bano(s, 20.66, 23.94, 0, 4.69, False)
    # la galería: barandilla de cristal hacia el salón, consola y cuadros
    asc = 5.45 if s < 0 else 9.05      # hueco para salir del ascensor
    for y0, y1 in ((1.2, asc - .62), (asc + .62, 9.8)):
        if y1 - y0 > .2: lienzo('cristal', (s * 7.11, y0, F), (0, y1 - y0, 0), (0, 0, 1.05)); C(s, 'laton', 7.08, 7.14, y0, y1, 1.05, 1.09)
    q = 'cuadro1' if s < 0 else 'cuadro2'
    for y0 in (1.1, 7.2): (lienzo(q, (s * 9.12, y0 if s < 0 else y0 + 2.2, F + .75), (0, 2.2 if s < 0 else -2.2, 0), (0, 0, 1.5)) if q == 'cuadro1' else lienzo(q, (s * 9.12, y0 + 1.5, F + .55), (0, -1.15, 0), (0, 0, 1.95)))
    for y in (1.6, 5.5, 9.4): luz('SPOT', (s * 8.2, y, TECHO - .05), (1, .74, .48), 60, .05, (s * 8.4, y, 0), 110)
    for a in (11.5, 15, 18.5, 22): luz('SPOT', (s * a, 5.5, TECHO - .05), (1, .74, .48), 34, .05, (s * a, 5.5, 0), 110)
sofa_ = lambda *k: None
def vela(x, y, z, h=.14): pass
