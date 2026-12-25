"""Pone la cara de verdad de Valentina (sacada de su foto) en un retrato con otro cuerpo y otra habitación.
   python ponle_cara.py PUNTOS.task ARCFACE.onnx REF.png[,REF.png] CARA.png RETRATO.png SALIDA.png [verde]
   CARA: su foto girada de frente con LivePortrait. REF: fotos suyas para medir el parecido antes y después (ver estudio/quien.py)."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'estudio'))
import numpy as np, cv2, moldea as M; from PIL import Image; from quien import medidor
from scipy.interpolate import RBFInterpolator
if len(sys.argv) < 7: sys.exit(__doc__)
CARA,RET,SAL=sys.argv[4:7]; VERDE='verde' in sys.argv[7:]; b=M.busca_puntos(sys.argv[1]); huella=medidor(*sys.argv[1:3])
O=M.OVALO; EXTRA=[70,63,105,66,107,55,65,52,53,46,336,296,334,293,300,285,295,282,283,276,33,160,158,133,153,144,263,387,385,362,380,373,61,37,0,267,291,314,17,84,1,2,98,327,168,6,195,4,205,425,50,280,234,454,152,10]
def puntos(a):
    h=max(a.shape[:2]); q=np.zeros((h,h,3),np.uint8); q[:a.shape[0],:a.shape[1]]=a; return np.asarray(b(q))[:,:2].astype(np.float32)
c=np.asarray(Image.open(CARA).convert('RGB')); r=np.asarray(Image.open(RET).convert('RGB')); K=4 if max(c.shape)<600 else 2; c=cv2.resize(c,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC)
pc,pr=puntos(c),puntos(r)
def iris(p): return [(p[468],np.linalg.norm(p[469]-p[471])/2),(p[473],np.linalg.norm(p[474]-p[476])/2)] if len(p)>=478 else []
if VERDE:   # solo el color del iris: ni la pupila, ni el brillo, ni la forma
    l=cv2.cvtColor((c/255.).astype(np.float32),cv2.COLOR_RGB2LAB); y,x=np.mgrid[:c.shape[0],:c.shape[1]]
    ojo=np.zeros(c.shape[:2],np.uint8)
    for z in ([33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],[263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]): cv2.fillPoly(ojo,[pc[z].round().astype(np.int32)],1)
    ra0=np.mean([v for _,v in iris(pc)]); ojo=cv2.erode(ojo,np.ones((3,3)),iterations=max(1,int(ra0*.12))).astype(np.float32)
    for q,ra in iris(pc):
        d=np.hypot(x-q[0],y-q[1])/ra; m=np.clip((1.02-d)/.14,0,1)*np.clip((d-.36)/.12,0,1)*np.clip((62-l[...,0])/14,0,1)*np.clip((l[...,0]-6)/8,0,1)*ojo; m=cv2.GaussianBlur(m.astype(np.float32),(0,0),1.2)[...,None]
        meta=np.stack([l[...,0]*1.18+4,np.full_like(d,-4.5),np.full_like(d,12.5)],-1); l=l*(1-.8*m)+meta*.8*m
    c=(np.clip(cv2.cvtColor(l.astype(np.float32),cv2.COLOR_LAB2RGB),0,1)*255).round().astype(np.uint8)
# 1. Se coloca entera, sin estirarla: solo mover, girar y cambiar de tamaño, para que siga siendo ella
s=[33,133,362,263,1,2,61,291,152,234,454]; T,_=cv2.estimateAffinePartial2D(pc[s],pr[s],method=cv2.LMEDS); H,W=r.shape[:2]; enc=cv2.warpAffine(c,T,(W,H),flags=cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE); pe=pc@T[:,:2].T+T[:,2]
# 2. El retrato se adapta a ella (contorno de la cara, cuello y pelo), no al revés
k=list(dict.fromkeys(O+EXTRA)); ce=pr[O].mean(0); L=np.ptp(pr[O],axis=0).max(); an=np.linspace(0,2*np.pi,24,endpoint=False); an=np.stack([ce[0]+np.cos(an)*L*1.15,ce[1]+np.sin(an)*L*1.15],1)
f=RBFInterpolator(np.r_[pe[k],an],np.r_[pr[k],an]-np.r_[pe[k],an],kernel='thin_plate_spline',smoothing=2.); gy,gx=np.mgrid[0:H:4,0:W:4]; g=np.stack([gx,gy],-1).reshape(-1,2).astype(np.float32); dis=np.linalg.norm(g-ce,axis=1); d=f(g)*np.clip((1.12*L-dis)/(.3*L),0,1)[:,None]; d=cv2.resize(d.reshape(gx.shape+(2,)).astype(np.float32),(W,H),interpolation=cv2.INTER_LINEAR); Y,X=np.mgrid[:H,:W].astype(np.float32); base=cv2.remap(r,X+d[...,0],Y+d[...,1],cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
# 3. Misma luz: se iguala el color por zonas anchas, y se conservan sus detalles
m=np.zeros((H,W),np.uint8); cv2.fillConvexPoly(m,cv2.convexHull(pe[O].astype(np.int32)),255); an=int(L*.055)|1; m=cv2.erode(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(an,an))); piel=(m>0).astype(np.float32)
A,B=[cv2.cvtColor((z/255.).astype(np.float32),cv2.COLOR_RGB2LAB) for z in (enc,base)]; sg=L*.16; nu=cv2.GaussianBlur(piel,(0,0),sg)[...,None]+1e-4; ba=lambda z:cv2.GaussianBlur(z*piel[...,None],(0,0),sg)/nu; A=A+(ba(B)-ba(A))*np.float32([.6,.7,.7]); A=(np.clip(cv2.cvtColor(A.astype(np.float32),cv2.COLOR_LAB2RGB),0,1)*255)
A=A+.45*(A-cv2.GaussianBlur(A,(0,0),1.3)); al=lambda z:(z-cv2.GaussianBlur(z,(0,0),1.)); gr=float(np.std(al(base.astype(np.float32).mean(-1))[int(ce[1]):int(ce[1]+L*.2),int(ce[0]-L*.25):int(ce[0]+L*.25)])); A=A+np.random.default_rng(1).normal(0,max(.6,gr*.5),A.shape[:2])[...,None]; w=cv2.GaussianBlur(piel,(0,0),L*.022)[...,None]; w=np.clip((w-.12)/.76,0,1); o=(base*(1-w)+A*w).round().clip(0,255).astype(np.uint8); Image.fromarray(o).save(SAL)
ref=[huella(Image.open(x)) for x in sys.argv[3].split(',')]; med=lambda a:' '.join('%.2f'%float(huella(Image.fromarray(a))@q) for q in ref); print('antes',med(r),'| con su cara',med(o),'| la cara sola',med(c))
