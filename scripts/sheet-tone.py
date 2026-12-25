"""Colours at the same places, sheet | model: python3 scripts/sheet-tone.py <folder of sheets> <name> <2|6> (after sheet-look.ts)"""
import sys, numpy as np
from PIL import Image
from sheet_layout import layout
N,K=sys.argv[2],int(sys.argv[3])
D=sys.argv[1].rstrip('/')+'/'
L=layout(D); F=L['files']
im=np.asarray(Image.open(D+F[K]).convert('RGB')).astype(float)
C=L['middle'][K]
HIGH=1.8/1.72*L['px']; MID=L['sole'][K]-0.86/1.72*L['px']
Z=dict(hair_top=('front',0,48,8,5),hair_lock=('front',43,170,3,12),cheek=('front',0,126,7,3),plum_chest=('front',33,225,5,6),violet=('front',12,205,5,6),corset=('front',18,305,5,8),thigh=('front',44,480,10,10),knee=('front',44,600,8,10),shin=('front',44,740,8,15),boot=('front',44,900,5,5),sleeve=('front',90,285,5,6),wrap=('front',131,395,5,5),hair_back=('back',0,200,25,40),hair_back_top=('back',0,60,20,10),buckle=('front',0,352,4,4))
if K==6: Z|=dict(coat=('front',112,700,6,30),coatlow=('front',125,790,6,10),coat_back=('back',112,700,6,30))
if 'elian' in D: Z=dict(hair=('front',0,75,8,4),hair_back=('back',0,110,12,8),cheek=('front',14,138,4,4),neck=('front',14,162,3,2),jacket=('front',20,240,6,10),jacket_side=('front',52,350,4,8),jacket_low=('front',22,365,8,6),sleeve=('front',122,330,6,6),strap=('front',51,226,2,2),chest_strap=('front',50,304,8,2),steel=('front',122,222,7,7),steel_low=('front',130,258,3,3),belt=('front',45,397,10,5),buckle=('front',0,392,6,4),cuff=('front',148,430,10,10),coat=('front',90,540,5,20),coat_fold=('front',86,560,2,6),coat_low=('front',115,780,6,20),trouser=('front',14,440,3,15),trouser_leg=('front',28,600,4,15),shin=('front',62,880,10,8),shoe=('front',85,980,8,4),lining=('front',0,640,4,20),hem=('front',100,836,8,2),collar=('front',29,176,4,6),yoke=('back',0,200,15,4),back=('back',18,260,8,10),coat_back=('back',50,560,5,20),hand=('front',160,500,4,5))
for n,(v,o,r,w,h) in Z.items():
    m=np.asarray(Image.open(f'.shots/look/{N}-{v}.png').convert('RGB')).astype(float); k=m.shape[0]/HIGH
    out=[]
    for s in (1,-1) if o else (1,):
        a=np.median(im[round(r-h):round(r+h),round(C[v]+s*o-w):round(C[v]+s*o+w)].reshape(-1,3),0)
        cx,cy=m.shape[1]/2+s*o*k,(r-(MID-HIGH/2))*k
        b=np.median(m[round(cy-h*k):round(cy+h*k),round(cx-w*k):round(cx+w*k)].reshape(-1,3),0)
        out.append(f'{a.astype(int)} | {b.astype(int)}')
    print(f'{n:14s}', '   '.join(out))
