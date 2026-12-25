"""Pinta la piel de la foto de Valentina en la textura de la cara de MetaHuman. Se ejecuta en la máquina, fuera de Unreal.

  python piel.py BASE FOTO.png PUNTOS.task TEXTURA_ACTUAL.png SALIDA.png
    Si TEXTURA_ACTUAL es una carpeta (la de ue_tonos.py), elige el tono de Epic más parecido a la foto y lo apunta en BASE/tono.json: cara y cuerpo salen iguales
    BASE     carpeta con valentina.v/.i (la cara tal como quedó en Unreal), m0_SKM_Face.v (la de partida) y face.fbx (coordenadas de la textura)
    SALIDA   la textura nueva; al lado deja SALIDA_ver.png, con la cara vista de frente y de lado
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree
import moldea as M

CEJAS = [[70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]]
OJO = [[33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7], [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249]]
LABIO = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
BOCA = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
LUZ = .72                                                  # la luz del estudio aclara la piel: el color de verdad es más oscuro que el de la foto
TONO = np.array([176, 131, 106]) / 255.                      # piel canela de la foto, sin la luz del restaurante


def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def poligono(p, forma, crece=1.):
    """Máscara de un polígono de la foto. crece agranda o encoge desde su centro."""
    from PIL import ImageDraw
    c = p.mean(0); q = c + (p - c) * crece; im = Image.new('L', forma[::-1], 0); ImageDraw.Draw(im).polygon([tuple(x) for x in q], fill=255); return np.asarray(im) / 255.


def aplana(foto, p):
    """Quita a la foto las luces y sombras grandes y deja lo que es de la piel: cejas, labios, lunares y color."""
    h, w = foto.shape[:2]; ancho = np.ptp(p[:, 0]); x = lin(foto); dentro = poligono(p[M.OVALO], (h, w), .95); quita = np.zeros((h, w))
    for q, e in [(CEJAS[0], 1.5), (CEJAS[1], 1.5), (OJO[0], 1.7), (OJO[1], 1.7), (LABIO, 1.15)]: quita = np.maximum(quita, poligono(p[q], (h, w), e))
    lum = (x * [.2126, .7152, .0722]).sum(-1); med = np.median(lum[(dentro > 0) & (quita == 0)]); peso = dentro * (1 - quita) * (np.abs(np.log(np.maximum(lum, 1e-4) / med)) < .9)
    s = ancho * .055; g = lambda a: ndimage.gaussian_filter(a, s); base = np.stack([g(x[..., k] * peso) for k in range(3)], -1) / np.maximum(g(peso), 1e-3)[..., None]
    lejos = g(peso) < .02; i = ndimage.distance_transform_edt(lejos, return_distances=False, return_indices=True); base = base[i[0], i[1]]; base = np.stack([ndimage.gaussian_filter(base[..., k], s * .6) for k in range(3)], -1)
    color = base / base.mean(-1, keepdims=True); medio = (base * peso[..., None]).sum((0, 1)) / peso.sum(); cm = medio / medio.mean()
    nueva = lin(TONO) * (color / cm) ** .5                           # se queda con la mitad de las diferencias de color entre zonas (mejillas, frente)
    return np.clip(x / np.maximum(base, 1e-3), 0, 2.2) * nueva, dentro


def uvs(base):
    """Coordenadas de textura por triángulo, leídas del FBX, para los triángulos de la cara."""
    import ufbx
    e = ufbx.load_file(base + '/face.fbx'); mejor = max(e.meshes, key=lambda m: m.num_vertices); v = np.array([[p.x, p.y, p.z] for p in mejor.vertices]); vi = np.array(mejor.vertex_indices); uv = np.array([[q.x, q.y] for q in mejor.vertex_uv.values]); ui = np.array(mejor.vertex_uv.indices)
    t = []
    for c in mejor.faces: t += [(c.index_begin, c.index_begin + k, c.index_begin + k + 1) for k in range(1, c.num_indices - 1)]
    t = np.array(t); return v, vi[t], uv[ui[t]]


def alinea(v, ref):
    """El FBX puede venir con otros ejes. Prueba los cambios de eje y se queda con el que cae encima de la cara de Unreal."""
    import itertools
    a = cKDTree(ref); mejor = (1e9, None); q = v[:: max(1, len(v) // 3000)]
    for o in itertools.permutations(range(3)):
        for s in itertools.product((1, -1), repeat=3):
            for e in (1., 100., .01):
                d = np.median(a.query(q[:, o] * s * e)[0])
                if d < mejor[0]: mejor = (d, (o, s, e))
    o, s, e = mejor[1]; return v[:, o] * s * e, mejor[0]


def pinta(tri3, nor3, uv3, foto, w2f, dentro, lado):
    """Recorre la textura punto por punto: a qué sitio de la cara corresponde y qué color tiene la foto ahí."""
    q = uv3 * [1, -1] + [0, 1]; q = q * lado; lo = np.floor(q.min(1)).astype(int); hi = np.ceil(q.max(1)).astype(int) + 1; lo = np.maximum(lo, 0); hi = np.minimum(hi, lado); t = np.maximum(hi - lo, 0); n = t.prod(1)
    k = np.repeat(np.arange(len(q)), n); ini = np.repeat(np.cumsum(n) - n, n); j = np.arange(len(k)) - ini; x = lo[k, 0] + j % np.maximum(t[k, 0], 1); y = lo[k, 1] + j // np.maximum(t[k, 0], 1)
    a, b, c = q[:, 0], q[:, 1], q[:, 2]; det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]); det[np.abs(det) < 1e-12] = 1e-12; px, py = x + .5 - a[k, 0], y + .5 - a[k, 1]
    u = (px * (c[k, 1] - a[k, 1]) - py * (c[k, 0] - a[k, 0])) / det[k]; w = (py * (b[k, 0] - a[k, 0]) - px * (b[k, 1] - a[k, 1])) / det[k]; ok = (u > -.02) & (w > -.02) & (u + w < 1.02); k, x, y, u, w = k[ok], x[ok], y[ok], u[ok], w[ok]
    br = np.stack([1 - u - w, u, w], 1)[..., None]; pos = (tri3[k] * br).sum(1); nor = (nor3[k] * br).sum(1); nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    f = w2f(pos[:, :2]); col = np.stack([ndimage.map_coordinates(foto[..., i], [f[:, 1], f[:, 0]], order=1, mode='nearest') for i in range(3)], 1); m = ndimage.map_coordinates(dentro, [f[:, 1], f[:, 0]], order=1, mode='constant') * np.clip((nor[:, 2] - .28) / .3, 0, 1)
    img = np.zeros((lado, lado, 3)); mas = np.zeros((lado, lado)); z = np.argsort(m); img[y[z], x[z]] = col[z]; mas[y[z], x[z]] = m[z]; return img, mas


def cuadrada(im):
    """El buscador de rasgos trabaja con imágenes cuadradas: se rellena con el color del borde."""
    h, w = im.shape[:2]; l = max(h, w); y, x = (l - h) // 2, (l - w) // 2; return np.pad(im, ((y, l - h - y), (x, l - w - x), (0, 0)), mode='edge')


def tono_foto(foto, pf):
    """Color de la piel en la foto: mejillas y frente, sin brillos ni sombras."""
    m = poligono(pf[M.OVALO], foto.shape[:2], .85)
    for q, e in [(CEJAS[0], 1.5), (CEJAS[1], 1.5), (OJO[0], 1.8), (OJO[1], 1.8), (LABIO, 1.3)]: m = m * (1 - poligono(pf[q], foto.shape[:2], e))
    x = foto[m > .5]; l = x.mean(1); a, b = np.percentile(l, [35, 70]); return srgb(lin(np.median(x[(l > a) & (l < b)], 0)) * LUZ)


def hace(v, f, ft, fu, foto, actual, busca, dice=print, tono=None):
    """v, f: la cara (x derecha, y arriba, z a la cámara). ft, fu: triángulos y su sitio en la textura. foto y actual: imágenes de 0 a 1."""
    pm = M.puntos3d(v, f, busca, 'la cara'); pf = busca((foto * 255).round().astype(np.uint8)); L = foto.shape[0]; forma = foto.shape[:2]
    global TONO
    if tono is not None: TONO = tono
    piel, dentro = aplana(foto, pf); ok = ~np.isnan(pm[:, 0]); ok[M.OVALO] = False
    # De la cara a la foto: primero tamaño y sitio, y luego una deformación suave que hace coincidir cada rasgo
    e, R, t = M.semejanza(np.c_[pm[ok, :2], np.zeros(ok.sum())], np.c_[pf[ok] * [1, -1], np.zeros(ok.sum())]); lejos = np.array([[x, y] for x in (-14, 0, 14) for y in (-14, 14)]) + pm[ok, :2].mean(0)
    lf = (e * np.c_[lejos, np.zeros(6)] @ R.T + t)[:, :2] * [1, -1]; w2f = RBFInterpolator(np.r_[pm[ok, :2], lejos], np.r_[pf[ok], lf], kernel='thin_plate_spline', smoothing=1e-3, neighbors=60)
    bordes = ndimage.gaussian_filter((ndimage.distance_transform_edt(dentro > .5) > L * .02) * 1., L * .02)
    for q in OJO + [BOCA]: bordes = bordes * (1 - ndimage.gaussian_filter(poligono(pf[q], forma, .92), L * .002))       # el globo del ojo y el interior de la boca no son piel
    lado = max(2048, actual.shape[0]); base = np.asarray(Image.fromarray((actual * 255).round().astype(np.uint8)).resize((lado, lado), Image.LANCZOS)) / 255.
    img, mas = pinta(v[ft], M.normales(v, f)[ft], fu, piel, w2f, bordes, lado); m2 = mas > .6; dice(f'pintado: {m2.mean():.1%} de la textura')
    if base[m2].mean(0)[2] > base[m2].mean(0)[0]: dice('la textura actual no es de color; uso un tono liso'); base = np.ones_like(base) * TONO
    bl = lin(base); bl = bl * (lin(TONO) / np.maximum(np.median(bl[m2], 0), 1e-3))
    lum = bl.mean(-1); poro = np.clip(lum / np.maximum(ndimage.gaussian_filter(lum, lado * .004), 1e-3), .75, 1.25); img = img * (poro ** .7)[..., None]      # los poros finos los pone la piel de Epic: la foto no llega a tanto detalle
    return srgb(bl * (1 - mas[..., None]) + img * mas[..., None]), mas, piel


if __name__ == '__main__':
    B, foto, modelo, actual, salida = sys.argv[1:6]; abre = lambda n: np.asarray(Image.open(n).convert('RGB')) / 255.
    lee = lambda n: np.fromfile(f'{B}/{n}.v', np.float32).reshape(-1, 3).astype(float); v = lee('valentina')[:, [0, 2, 1]]; f = np.fromfile(f'{B}/valentina.i', np.int32).reshape(-1, 3)
    if (M.normales(v, f) * (v - v.mean(0))).sum() < 0: f = f[:, ::-1]
    nc = M.piezas(f, len(v))[1]; ref = lee('m0_SKM_Face'); fv, ft, fu = uvs(B); fv, d = alinea(fv, ref); print(f'FBX encima de la cara: {d:.4f} cm')
    d, k = cKDTree(ref[:nc]).query(fv); buenos = (d[ft] < .01).all(1); ft, fu = k[ft[buenos]], fu[buenos]; print(f'triángulos de piel: {len(ft)}')
    busca = M.busca_puntos(modelo); F = cuadrada(abre(foto)); tono = None
    if os.path.isdir(actual):
        pf = busca((F * 255).round().astype(np.uint8)); quiero = tono_foto(F, pf); lista = []
        centro = np.unique(ft[np.abs(v[ft][..., 0].mean(1)) < 5]); uv = np.zeros((len(v), 2)); uv[ft.ravel()] = fu.reshape(-1, 2); cara = centro[(v[centro, 2] > np.percentile(v[:nc, 2], 80)) & (v[centro, 1] > np.percentile(v[:nc, 1], 45))]
        for n in sorted(glob.glob(actual + '/*_*.png')):
            t = abre(n); q = uv[cara]; col = np.median(t[((1 - q[:, 1]) * (t.shape[0] - 1)).astype(int).clip(0, t.shape[0] - 1), (q[:, 0] * (t.shape[1] - 1)).astype(int).clip(0, t.shape[1] - 1)], 0); lista.append((float(np.linalg.norm((lin(col) - lin(quiero)) * [1, 1.3, 1])), n, col))
        d, actual, tono = min(lista, key=lambda x: x[0]); u, w = os.path.basename(actual)[:-4].split('_'); json.dump({'u': float(u), 'v': float(w), 'foto': (quiero * 255).round().tolist(), 'epic': (tono * 255).round().tolist(), 'distancia': d}, open(B + '/tono.json', 'w')); print('tono de la foto', (quiero * 255).round(), '-> Epic', u, w, (tono * 255).round())
    r, mas, _ = hace(v, f, ft, fu, F, abre(actual), busca, tono=tono)
    Image.fromarray((r * 255).round().astype(np.uint8)).save(salida); Image.fromarray((mas * 255).astype(np.uint8)).save(salida.replace('.png', '_mascara.png')); print('escrito', salida)
