"""Los cinco clips de Valentina para hablar en directo (van en valentina/directo/medios, fuera de git). Media hora con cuatro núcleos.
   Usa deploy/estudio/cara.py de la rama de Anastasia: ver anima.py.   python clips.py en-cuarto.png dibuja PARTE PARTES | python clips.py en-cuarto.png monta CARPETA"""
import sys; import cara_v as C
if len(sys.argv)<4: sys.exit(__doc__)
FOTO=sys.argv.pop(1)
C.TAMANO,C.X0,C.Y0,C.LADO=(540,800),88,66,360; C.FOTOGRAMAS=C.CASA+'/fotogramas-v2/'
if sys.argv[1]=='dibuja': C.dibuja(FOTO,int(sys.argv[2]),int(sys.argv[3]))
else: C.monta(sys.argv[2])
