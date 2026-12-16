import json, gzip, zlib, struct, math, sys

import sys
IN=sys.argv[1] if len(sys.argv)>1 else 'data/colombo.osm.json.gz'
OUT=sys.argv[2] if len(sys.argv)>2 else 'docs/osm-colombo-preview.png'
d=json.load(gzip.open(IN,'rt'))
BBOX=d['meta']['bbox']; OX,OY=d['meta']['origin']
S=1000
minx=(BBOX[0]-OX)*111320.0*math.cos(math.radians(OY)); maxx=(BBOX[2]-OX)*111320.0*math.cos(math.radians(OY))
minz=-(BBOX[3]-OY)*110540.0; maxz=-(BBOX[1]-OY)*110540.0
W=maxx-minx; H=maxz-minz
buf=bytearray(S*S*4)
for i in range(S*S):
    buf[i*4]=18; buf[i*4+1]=24; buf[i*4+2]=20; buf[i*4+3]=255

def px(x): return int((x-minx)/W*S)
def pz(z): return int((z-minz)/H*S)
def blend(i,r,g,b,a=1.0):
    if i<0 or i>=len(buf): return
    buf[i]=int(buf[i]*(1-a)+r*a); buf[i+1]=int(buf[i+1]*(1-a)+g*a); buf[i+2]=int(buf[i+2]*(1-a)+b*a)

def fill_poly(pts,r,g,b):
    if len(pts)<3: return
    ys=[p[1] for p in pts]
    y0=max(0,int(min(ys))); y1=min(S-1,int(max(ys)))
    n=len(pts)
    for y in range(y0,y1+1):
        xs=[]
        for k in range(n):
            x1,y1p=pts[k]; x2,y2p=pts[(k+1)%n]
            if (y1p<=y<y2p) or (y2p<=y<y1p):
                xs.append(x1+(y-y1p)*(x2-x1)/(y2p-y1p))
        xs.sort()
        for k in range(0,len(xs)-1,2):
            a=max(0,int(xs[k])); bb=min(S-1,int(xs[k+1]))
            base=y*S*4
            for x in range(a,bb+1):
                blend(base+x*4,r,g,b)

def line(x1,y1,x2,y2,w,r,g,b):
    steps=max(abs(x2-x1),abs(y2-y1),1)
    for s in range(steps+1):
        t=s/steps; cx=int(x1+(x2-x1)*t); cy=int(y1+(y2-y1)*t)
        for dy in range(-w,w+1):
            for dx in range(-w,w+1):
                X=cx+dx; Y=cy+dy
                if 0<=X<S and 0<=Y<S: blend((Y*S+X)*4,r,g,b)

for w in d['water']:
    fill_poly([(px(x),pz(z)) for x,z in w['p']],26,72,110)
for p in d['parks']:
    fill_poly([(px(x),pz(z)) for x,z in p['p']],34,64,38)
for b in d['buildings']:
    h=b['h']
    tone=120+min(70,h*2)
    fill_poly([(px(x),pz(z)) for x,z in b['p']],int(tone),int(tone-8),int(tone-18))

COL={'motorway':(240,200,90),'trunk':(230,190,110),'primary':(215,215,215),'secondary':(190,195,200),
     'tertiary':(170,175,180),'residential':(150,155,160),'service':(125,130,135),
     'unclassified':(150,155,160),'living_street':(140,145,150)}
for r in d['roads']:
    c=r['c'].replace('_link','')
    col=COL.get(c,(140,145,150)); w=2 if r['c'] in ('motorway','trunk','primary') else 1
    pts=[(px(x),pz(z)) for x,z in r['p']]
    for i in range(len(pts)-1):
        line(pts[i][0],pts[i][1],pts[i+1][0],pts[i+1][1],w,col[0],col[1],col[2])

raw=bytearray()
for y in range(S):
    raw.append(0); raw+=buf[y*S*4:(y+1)*S*4]
def chunk(t,data):
    return struct.pack('>I',len(data))+t+data+struct.pack('>I',zlib.crc32(t+data)&0xffffffff)
hdr=struct.pack('>IIBBBBB',S,S,8,6,0,0,0)
open(OUT,'wb').write(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',hdr)+chunk(b'IDAT',zlib.compress(bytes(raw),6))+chunk(b'IEND',b''))
print('wrote', OUT, W/S, 'm/px, area', round(W/1000,1),'x',round(H/1000,1),'km')
