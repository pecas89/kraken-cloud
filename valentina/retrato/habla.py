"""Valentina dice un audio. habla.py FOTO WAV CARPETA parte partes | habla.py monta WAV CARPETA SALIDA.mp4   (los labios, con la misma cuenta que directo/web/cara.js; usa cara_v.py: ver anima.py)"""
import sys,os,subprocess; import numpy as np, soundfile as sf
def labios(x,hz):
    f=lambda c:1-np.exp(-2*np.pi*c/hz); g1,g2,a1,a2=f(250),f(900),f(1700),f(3600); from scipy.signal import lfilter; lp=lambda g:lfilter([g],[1,-(1-g)],x); n=len(x)//(hz//100); s=lambda v:v[:n*(hz//100)].reshape(n,-1)
    ab=np.sqrt((s(x)**2).mean(1)); an=np.log(((s(lp(a2)-lp(a1)))**2).sum(1)+1e-9)-np.log(((s(lp(g2)-lp(g1)))**2).sum(1)+1e-9); fu=max(.02,np.sort(ab)[int(n*.95)]); me=np.median(an[ab>fu*.25]); m=lambda v,r:np.convolve(np.pad(v,r,mode='edge'),np.ones(2*r+1)/(2*r+1),'valid')
    return np.clip(m(ab,2)/fu-.08,0,1)*.85, np.clip((m(an,3)-me)*.55,-1,1)
def forma(a,w):
    b=min(1,a/.78)
    if b<.07: return [0,0,0,0,0]
    if w>.3 and b>.16: return [0,0,0,min(1,b*2.4),0]
    if w<-.35 and b>.16: return [0,0,0,0,min(1,b*2.2)]
    if b<.22: return [b/.22,0,0,0,0]
    if b<.55: k=(b-.22)/.33; return [1-k,k,0,0,0]
    k=min(1,(b-.55)/.35); return [0,1-k,k,0,0]
if sys.argv[1]=='monta':
    import imageio_ffmpeg as F; w,d,s=sys.argv[2:5]; subprocess.run([F.get_ffmpeg_exe(),'-y','-loglevel','error','-r','24','-i',d+'/%04d.png','-i',w,'-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',s],check=True); sys.exit()
import cara_v as C; from PIL import Image
foto,wav,D,parte,partes=sys.argv[1],sys.argv[2],sys.argv[3],int(sys.argv[4]),int(sys.argv[5]); os.makedirs(D,exist_ok=True); os.sched_setaffinity(0,{parte%os.cpu_count()}); x,hz=sf.read(wav); ab,an=labios(x.astype(float),hz); N=int(len(x)/hz*24)
B=[]; b=np.zeros(5)
for i in range(N*4):    # se suaviza a 96 Hz, como en la web, y se guarda uno de cada cuatro
    j=min(len(ab)-1,int(round((i/96+.045)*100))); m=np.array(forma(ab[j],an[j])); b=b+(m-b)*(1-np.exp(-np.where(m>b,34,26)/96)); B+= [b.copy()] if i%4==0 else []
C.CLIPS['habla']=N/24+.05; g=C.guion('habla'); X,Y,L,K=88,66,360,1.5; C.TAMANO,C.X0,C.Y0,C.LADO=(540,800),X,Y,L; c=C.Cara(foto,1); base=Image.open(foto).convert('RGB').resize((810,1200),Image.LANCZOS); l=int(L*K); yy,xx=np.mgrid[:l,:l]; q=np.minimum.reduce([xx,l-1-xx,yy,l-1-yy]); mk=Image.fromarray((C.suave((q-4)/50)*255).astype(np.uint8))
for i in range(parte,N,partes):
    r=D+'/%04d.png'%i
    if os.path.exists(r): continue
    p=c.postura(g[i])+c.z*sum(w*C.gesto(**bo) for w,bo in zip(B[i],C.BOCAS)); f=base.copy(); f.paste(c.pinta(p).resize((l,l),Image.LANCZOS),(int(X*K),int(Y*K)),mk); f.save(r+'.t.png'); os.replace(r+'.t.png',r)
print('parte',parte,'de',N)
