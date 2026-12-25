"""Mueve a Valentina en la postura de su foto, sin cambiarle la cara: parpadea, te mira y sonríe (0,91 a 0,96 de parecido, con cuatro núcleos unos 3 minutos).
   Usa deploy/estudio/cara.py de la rama de Anastasia: copiarlo al lado de este archivo como cara_v.py y bajar antes sus pesos (cara.py modelos).
   python anima.py CARPETA en-cuarto.png PARTE PARTES     una parte de los fotogramas; lanzar todas a la vez
   python anima.py CARPETA monta SALIDA.mp4"""
import sys,os,subprocess; import cara_v as C, numpy as np
from PIL import Image
if len(sys.argv)<4: sys.exit(__doc__)
D=os.path.join(sys.argv.pop(1),''); os.makedirs(D,exist_ok=True); X,Y,L=88,66,360; K=1.5
if sys.argv[1]=='monta':
    import imageio_ffmpeg as F
    subprocess.run([F.get_ffmpeg_exe(),'-y','-loglevel','error','-r','24','-i',D+'%04d.png','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart',sys.argv[2]],check=True); sys.exit()
foto,parte,partes=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); os.sched_setaffinity(0,{parte%os.cpu_count()})
C.TAMANO,C.X0,C.Y0,C.LADO=(540,800),X,Y,L; c=C.Cara(foto,1); base=Image.open(foto).convert('RGB').resize((810,1200),Image.LANCZOS)
g=C.guion('calla')[int(4.3*24):int(9.8*24)]; l=int(L*K); y,x=np.mgrid[:l,:l]; b=np.minimum.reduce([x,l-1-x,y,l-1-y]); m=Image.fromarray((C.suave((b-4)/50)*255).astype(np.uint8))
for i in range(parte,len(g),partes):
    r=D+'%04d.png'%i
    if os.path.exists(r): continue
    f=base.copy(); f.paste(c.pinta(c.postura(g[i])).resize((l,l),Image.LANCZOS),(int(X*K),int(Y*K)),m); f.save(r+'.tmp.png'); os.replace(r+'.tmp.png',r)
print('parte',parte,len(g))
