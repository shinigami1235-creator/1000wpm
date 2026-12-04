import sys, glob, subprocess, os, numpy as np
from PIL import Image
for f in sys.argv[1:]:
    d='/tmp/chk_'+os.path.basename(f)[:-4]; subprocess.run(['rm','-rf',d]); os.makedirs(d)
    subprocess.run(['ffmpeg','-v','error','-i',f,'-vf','scale=320:180',d+'/f%04d.png'])
    fs=sorted(glob.glob(d+'/*.png')); L=[np.asarray(Image.open(x).convert('L'),float) for x in fs]; m=[x.mean() for x in L]
    rev=sum(1 for i in range(1,len(m)-1) if (m[i]-m[i-1])*(m[i+1]-m[i])<0 and min(abs(m[i]-m[i-1]),abs(m[i+1]-m[i]))>1.5)
    dark=[round(i/24,1) for i,x in enumerate(m) if x<4]
    print(os.path.basename(f), 'frames',len(m),'flicker reversals',rev,'near-black at',dark[:10])
    sel=np.linspace(6,len(fs)-4,8).astype(int); o=Image.new('RGB',(320*4,180*2))
    for j,i in enumerate(sel): o.paste(Image.open(fs[i]),((j%4)*320,(j//4)*180))
    o.save(d+'/sheet.png')
