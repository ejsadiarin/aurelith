import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, kit, plants, stone
from kit import *
fresh(Mood(sky=0x74BFF2))
def h(x,y): return 0.25*np.sin(np.asarray(x)*0.3)
def col(x,y,*a):
    return np.array(srgb(0x7CC23E))*(1+0.18*fbm(np.stack([x,y],-1),0.12,3,4))[:,None]*(1+np.array([.2,.05,-.1])*fbm(np.stack([x,y],-1),0.05,2,8)[:,None])
stone.land('g',-60,60,-20,100,h,col)
cam=(0,-15,3.2); look=(0,6,4.2)
xs=[-14,-7.5,0,7.5,14]
for x,(l,s,b) in zip(xs,(('green','cloud',plants.BARK),('cherry','cloud',plants.BARK_CHERRY),('maple','layers',plants.BARK),('amber','round',plants.BARK),('deep','round',plants.BARK_PALE))):
    c=plants.tree('t-'+l,l,s,7.5,3.6,seed=int(x*2)+40,bark=b); instance(c,(x,8,h(x,8))); print(l,c['tris'])
instance(plants.conifer('p',11,2.8,snow=0.0),(-10,16,0)); instance(plants.conifer('ps',11,2.8,snow=0.75,seed=4),(11,16,0))
instance(plants.bush('b','green',1.1),(-3.6,1,h(-3.6,1))); instance(plants.bush('b2','cherry-pale',0.9,3),(3.7,1,h(3.7,1)))
s=Soup()
for i,(x,p) in enumerate(((-7,stone.GREY),(-5.4,stone.WARM),(6.4,stone.DARK),(8.4,stone.GREY))): stone.rock(s,i+3,(1.1,0.9,0.8+0.4*(i%2)),(x,0.5,0.3),i,p)
place(s.mesh('rocks'),painted())
stone_s=Soup(); stone.pillar(stone_s,5,5,17,(-26,34,-1)); lawn=stone.isle(stone_s,3,8,11,(20,42,16)); place(stone_s.mesh('p'),painted('cliff',scale=6))
stone.range_('mts',1500,600,330,(0,900,-30),seed=2)
plants.meadow(cam,look,h,lambda x,y:col(x,y),count=160000)
rnd=np.random.default_rng(1); pts=np.stack([rnd.normal(0,3,500),rnd.normal(-3,2.5,500)],1); plants.flowers(pts,h,(0xffffff,0xffd84a,0xb9a0ff))
camera(cam,look,26)
kit.render('try')
