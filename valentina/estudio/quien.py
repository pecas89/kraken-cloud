"""¿Es la misma cara? De 0 a 1, con un modelo que reconoce personas (ArcFace) sobre la cara alineada por ojos, nariz y boca.

  python quien.py PUNTOS.task ARCFACE.onnx REF.png[,REF.png...] FOTO.png ...

Con Valentina: otros gestos de su foto original dan de 0,76 a 0,93; otra persona, 0,15. Una foto nueva suya vale a partir de 0,70.
Medir solo proporciones engaña: unas fotos de carné inventadas pasaban esa prueba y aquí daban 0,54, y Pedro vio enseguida que no era ella.
ARCFACE.onnx: w600k_r50.onnx de insightface (buffalo_l), huella 4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43. Solo para uso no comercial; no va en este repositorio.
"""
import sys
import numpy as np
from PIL import Image

DESTINO = np.array([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]], np.float32)


def medidor(puntos, arcface):
    import cv2, onnxruntime
    from moldea import busca_puntos
    busca = busca_puntos(puntos); red = onnxruntime.InferenceSession(arcface, providers=['CPUExecutionProvider']); entrada = red.get_inputs()[0].name

    def huella(im):
        a = np.asarray(im.convert('RGB')); k = max(1, 700 / max(a.shape[:2])); a = cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC) if k > 1 else a
        q = np.zeros((max(a.shape[:2]),) * 2 + (3,), np.uint8); q[:a.shape[0], :a.shape[1]] = a; p = busca(q)
        if p is None: return None
        cinco = np.array([p[[33, 133, 159, 145]].mean(0), p[[362, 263, 386, 374]].mean(0), p[1], p[61], p[291]], np.float32)
        T, _ = cv2.estimateAffinePartial2D(cinco, DESTINO, method=cv2.LMEDS); c = cv2.warpAffine(q, T, (112, 112), flags=cv2.INTER_AREA)
        e = red.run(None, {entrada: ((c.astype(np.float32) - 127.5) / 127.5).transpose(2, 0, 1)[None]})[0][0]; return e / np.linalg.norm(e)
    return huella


if __name__ == '__main__':
    if len(sys.argv) < 5: sys.exit(__doc__)
    huella = medidor(*sys.argv[1:3]); refs = [huella(Image.open(f)) for f in sys.argv[3].split(',')]
    if any(r is None for r in refs): sys.exit('No encuentro la cara en una de las fotos de referencia.')
    for f in sys.argv[4:]:
        e = huella(Image.open(f)); print(f, 'sin cara' if e is None else ' '.join(f'{float(e @ r):.2f}' for r in refs))
