"""Colours at the same places, sheet | model: python3 scripts/sheet-tone.py <folder of sheets> <name> <2|6> (after sheet-look.ts)"""
import sys, numpy as np
from PIL import Image
N,K=sys.argv[2],int(sys.argv[3])
D=sys.argv[1].rstrip('/')+'/'
F={2:'02-outfit-no-coat.png',6:'06-outfit-full-refined.png',4:'04-head.png'}
im=np.asarray(Image.open(D+F[K]).convert('RGB')).astype(float)
C={2:dict(front=260,back=980),6:dict(front=251,back=983)}[K]
HIGH=1.8/1.72*981; MID=1000-0.86/1.72*981
Z=dict(hair_top=('front',0,48,8,5),hair_lock=('front',43,170,3,12),cheek=('front',0,126,7,3),plum_chest=('front',33,225,5,6),violet=('front',12,205,5,6),corset=('front',18,305,5,8),thigh=('front',44,480,10,10),knee=('front',44,600,8,10),shin=('front',44,740,8,15),boot=('front',44,900,5,5),sleeve=('front',90,285,5,6),wrap=('front',131,395,5,5),hair_back=('back',0,200,25,40),hair_back_top=('back',0,60,20,10),buckle=('front',0,352,4,4))
if K==6: Z|=dict(coat=('front',112,700,6,30),coatlow=('front',125,790,6,10),coat_back=('back',112,700,6,30))
for n,(v,o,r,w,h) in Z.items():
    m=np.asarray(Image.open(f'.shots/look/{N}-{v}.png').convert('RGB')).astype(float); k=m.shape[0]/HIGH
    out=[]
    for s in (1,-1) if o else (1,):
        a=np.median(im[round(r-h):round(r+h),round(C[v]+s*o-w):round(C[v]+s*o+w)].reshape(-1,3),0)
        cx,cy=m.shape[1]/2+s*o*k,(r-(MID-HIGH/2))*k
        b=np.median(m[round(cy-h*k):round(cy+h*k),round(cx-w*k):round(cx+w*k)].reshape(-1,3),0)
        out.append(f'{a.astype(int)} | {b.astype(int)}')
    print(f'{n:14s}', '   '.join(out))
