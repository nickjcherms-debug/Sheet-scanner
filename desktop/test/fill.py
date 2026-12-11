# usage: fill.py in.png out.png spec.json  ; spec: {"fills":[[xmm,ymm,gray],...], "rot":deg, "camera":bool}
import sys,json,random
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
random.seed(7)
src,out,spec=sys.argv[1],sys.argv[2],json.load(open(sys.argv[3]))
img=Image.open(src).convert('RGB');S=img.width/215.9;d=ImageDraw.Draw(img)
for x,y,g,r in spec['fills']:
    for _ in range(160):
        a=random.random()*6.283;rr=r*random.random()**.5
        px,py=(x+rr*np.cos(a))*S,(y+rr*np.sin(a))*S;gg=int(g)+random.randint(-12,12);d.ellipse([px-2.5,py-2.5,px+2.5,py+2.5],fill=(gg,gg,gg))
if spec.get('rot'):
    img=img.rotate(spec['rot'],expand=True,fillcolor=(250,250,248),resample=Image.BICUBIC)
if spec.get('camera'):
    bg=Image.new('RGB',(1920,1080),(40,36,32));h=1020;w=int(h*215.9/279.4);sh=img.resize((w,h),Image.LANCZOS)
    quad=[(650,30),(650+w+25,45),(650+w-8,1066),(615,1050)]
    m=[]
    for p1,p2 in zip(quad,[(0,0),(w,0),(w,h),(0,h)]):
        m.append([p1[0],p1[1],1,0,0,0,-p2[0]*p1[0],-p2[0]*p1[1]]);m.append([0,0,0,p1[0],p1[1],1,-p2[1]*p1[0],-p2[1]*p1[1]])
    co=np.linalg.solve(np.array(m,float),np.array([(0,0),(w,0),(w,h),(0,h)],float).reshape(8))
    bg.paste(sh.transform((1920,1080),Image.PERSPECTIVE,co,Image.BICUBIC),(0,0),Image.new('L',(w,h),255).transform((1920,1080),Image.PERSPECTIVE,co,Image.BICUBIC))
    img=bg.filter(ImageFilter.GaussianBlur(.7))
arr=np.array(img).astype(float)+np.random.normal(0,4,np.array(img).shape)
img=Image.fromarray(np.clip(arr,0,255).astype('uint8'))
if out.endswith('.pdf'): img.save(out,resolution=150)
else: img.save(out)
