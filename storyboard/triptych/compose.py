import numpy as np
from PIL import ImageEnhance
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
R='/home/user/kmidshackathonportal/'; S=2; W,H=3240*S,1350*S
bg=Image.open('out/bg.png').convert('RGB').resize((W,H),Image.LANCZOS)
sharp=Image.open('out/bg.png').convert('RGB')
# depth of field: blur, keep cabinet slightly sharper
blur=bg.filter(ImageFilter.GaussianBlur(9*S)); soft=bg.filter(ImageFilter.GaussianBlur(3*S))
m=Image.new('L',(W,H),0); ImageDraw.Draw(m).ellipse((W*.30,H*.18,W*.72,H*.85),fill=255); m=m.filter(ImageFilter.GaussianBlur(160*S))
img=Image.composite(soft,blur,m)
# darken a touch for text contrast + vignette
a=np.asarray(img).astype(np.float32)/255
yy,xx=np.mgrid[0:H,0:W]; d=np.sqrt(((xx-W/2)/(W*.62))**2+((yy-H/2)/(H*.75))**2)
a*= (1-0.55*np.clip(d-0.35,0,1)**1.5)[...,None]*0.82
img=Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8))
# CRT light spill: vibrant TV glow from the screens, soft like the blurred scene
gl=np.zeros((H,W,3),np.float32)
for (cx,cy,rx,ry,col,k) in ((1460,575,190,130,(255,70,150),1.0),(1730,575,190,130,(255,90,170),1.0),(1950,570,150,120,(60,230,210),0.9),(2255,630,90,70,(255,110,170),0.9)):
    L=Image.new('L',(W,H),0); ImageDraw.Draw(L).ellipse(((cx-rx)*S,(cy-ry)*S,(cx+rx)*S,(cy+ry)*S),fill=255)
    for r,w in ((40,0.9),(140,0.6),(320,0.35)):
        g=np.asarray(L.filter(ImageFilter.GaussianBlur(r*S/2))).astype(np.float32)/255
        gl+=g[...,None]*np.array(col)*w*k
b=np.asarray(img).astype(np.float32); b=255-(255-b)*(1-np.clip(gl/255,0,1)*0.85)
img=Image.fromarray(np.clip(b,0,255).astype(np.uint8))
def glow(layer,r,k=1.0):
    g=layer.filter(ImageFilter.GaussianBlur(r)); return g if k==1 else Image.eval(g,lambda v:min(255,int(v*k)))
def add(base,over):  # additive RGBA glow
    o=np.asarray(over).astype(np.float32); b=np.asarray(base).astype(np.float32)
    b[...,:3]+=o[...,:3]*(o[...,3:]/255); return Image.fromarray(np.clip(b,0,255).astype(np.uint8))
def styled(mask, box):
    """mask L at full size; site title look: pink extrusion, white bevelled face, rim, glow"""
    x0,y0=box; global img
    PINK=(255,77,150); DEEP=(150,20,80)
    ext=Image.new('RGBA',mask.size,(0,0,0,0))
    n=int(22*S)
    for i in range(n,0,-1):
        t=i/n; c=tuple(int(DEEP[j]*(t)+PINK[j]*(1-t)) for j in range(3))
        ext.paste(Image.new('RGBA',mask.size,c+(255,)),(int(i*0.55),i),mask)
    sh=Image.new('RGBA',mask.size,(10,10,25,70)); shadow=Image.new('RGBA',mask.size,(0,0,0,0)); shadow.paste(sh,(int(n*0.4),int(n*0.8)),mask)
    shadow=shadow.filter(ImageFilter.GaussianBlur(14*S))
    gl=Image.new('RGBA',mask.size,(255,90,170,0)); gl.putalpha(glow(mask,40*S,0.9))
    # face: vertical gradient white->light pink, bevel via emboss of blurred mask
    hgt=mask.size[1]; grad=np.linspace(0,1,hgt)[:,None]
    face=np.zeros((hgt,mask.size[0],3),np.float32)
    top=np.array([255,255,255]); bot=np.array([244,244,248]); face[:]=top*(1-grad[...,None])+bot*grad[...,None]
    bm=np.asarray(mask.filter(ImageFilter.GaussianBlur(4*S))).astype(np.float32)
    gy,gx=np.gradient(bm); shade=np.clip((-gx*0.5-gy*0.9)/12,-1,1)
    face+= shade[...,None]*np.where(shade[...,None]>0,90,140)
    # inner pink stripe accent near bottom
    inner=np.asarray(mask.filter(ImageFilter.MinFilter(int(9*S)|1))).astype(np.float32)/255
    edge=np.clip(np.asarray(mask).astype(np.float32)/255-inner,0,1)
    face=face*(1-edge[...,None]*0.0)
    faceI=Image.fromarray(np.clip(face,0,255).astype(np.uint8)).convert('RGBA'); faceI.putalpha(mask)
    # rim light: thin bright cyan-white on top-left edge
    rim=np.clip(edge*np.clip(-gy-gx*0.3,0,None)/6,0,1)
    rimI=Image.new('RGBA',mask.size,(255,255,255,0)); rimI.putalpha(Image.fromarray((rim*255).astype(np.uint8)))
    # pink outline accent
    ol=mask.filter(ImageFilter.MaxFilter(int(5*S)|1)); olI=Image.new('RGBA',mask.size,PINK+(255,)); 
    layer=Image.new('RGBA',mask.size,(0,0,0,0))
    for L in (shadow,): layer=Image.alpha_composite(layer,L)
    layer=Image.alpha_composite(layer,faceI); layer=Image.alpha_composite(layer,rimI)
    base=img.convert('RGBA'); g2=Image.new('RGBA',base.size,(0,0,0,0)); g2.paste(gl,(x0,y0)); pass
    base.alpha_composite(layer,(x0,y0)); img=base.convert('RGB')
def word(txt,cx,cy,hpx):
    f=ImageFont.truetype(R+'src/fonts/humane/Humane-Bold.otf',int(hpx*1.35))
    bb=f.getbbox(txt); w,h=bb[2]-bb[0],bb[3]-bb[1]; pad=120*S
    m=Image.new('L',(w+2*pad,h+2*pad),0); ImageDraw.Draw(m).text((pad-bb[0],pad-bb[1]),txt,font=f,fill=255)
    styled(m,(int(cx-w/2-pad),int(cy-h/2-pad)-int(11*S))); return w
# foreground floaters cut from the sharp scene render (6480 wide)
def cut(box):
    c=sharp.crop(box).convert('RGBA'); a=np.asarray(c).astype(np.float32)
    navy=np.array([31,42,79]); dist=np.linalg.norm(a[...,:3]-navy,axis=2)
    al=np.clip((dist-45)/45,0,1)*255; A0=c.split()[3]; c=ImageEnhance.Color(ImageEnhance.Brightness(ImageEnhance.Contrast(c.convert('RGB')).enhance(0.85)).enhance(1.45)).enhance(1.6).convert('RGBA'); c.putalpha(Image.fromarray(al.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))); return c
pieces={'pill':(1900,580,2160,820),'plus':(5350,40,5560,260),'heart':(4950,1000,5070,1140),'heart2':(5560,470,5790,720),'pill2':(4260,620,4420,850)}
P={k:cut(v) for k,v in pieces.items()}
def place(k,cx,cy,sc,rot,blurr=0):
    global img
    p=P[k].resize((int(P[k].width*sc),int(P[k].height*sc)),Image.LANCZOS).rotate(rot,expand=True,resample=Image.BICUBIC)
    if blurr: p=p.filter(ImageFilter.GaussianBlur(blurr))
    g=Image.new('RGBA',p.size,(255,110,180,0)); g.putalpha(p.split()[3].filter(ImageFilter.GaussianBlur(18*S)).point(lambda v:v*0.6))
    base=img.convert('RGBA'); t=Image.new('RGBA',base.size,(0,0,0,0)); t.paste(g,(int(cx-p.width/2),int(cy-p.height/2))); pass
    base.alpha_composite(p,(int(cx-p.width/2),int(cy-p.height/2))); img=base.convert('RGB')
# behind-text floaters, slightly soft (mid depth)
place('plus',540*S,250*S,1.3,10,3*S); place('heart',2700*S,1150*S,2.6,-15,3*S)
# text
word('COMING',540*S,675*S,330*S); word('SOON',2700*S,675*S,330*S)
# title at top, big Humane
word('KMIDS HACK 2027',1620*S,250*S,190*S)
# logo smaller, closer
logo=Image.open(R+'public/brand/hack-logo-white.png').convert('RGBA')
lw=600*S; logo=logo.resize((lw,int(logo.height*lw/logo.width)),Image.LANCZOS)
lm=logo.split()[3]; pad=120*S; M=Image.new('L',(lw+2*pad,logo.height+2*pad),0); M.paste(lm,(pad,pad))
lx,ly=1620*S-lw//2, 600*S-logo.height//2
pl=Image.new('L',(W,H),0); ImageDraw.Draw(pl).rounded_rectangle((lx-60*S,ly-60*S,lx+lw+60*S,ly+logo.height+60*S),80*S,fill=110); pl=pl.filter(ImageFilter.GaussianBlur(70*S))
img=Image.composite(Image.new('RGB',(W,H),(25,12,45)),img,pl)
styled(M,(lx-pad,ly-pad))
yb=ly+logo.height+40*S
# sharp foreground floaters crossing seams
place('pill',1080*S,330*S,2.4,25); place('heart',2160*S,1060*S,3.6,12); place('pill2',2160*S,180*S,1.6,-30)
place('plus',1080*S,1130*S,1.5,30); place('pill',3150*S,1270*S,1.4,-60,4*S); place('plus',90*S,1200*S,1.2,-15,4*S)
# grain
img=img.resize((3240,1350),Image.LANCZOS)
a=np.asarray(img).astype(np.float32); a+=np.random.default_rng(1).normal(0,7,a.shape[:2])[...,None]
img=Image.fromarray(np.clip(a,0,255).astype(np.uint8))
# MedTech line drawn clean after grain: bigger, white, thin rounded border
dd=ImageDraw.Draw(img); fm=ImageFont.truetype(R+'src/fonts/mn-charcoal/MNCharcoal-Bold.ttf',46)
t='MedTech & Digital Health'; tw=dd.textlength(t,font=fm); my=int(yb/S)
bx=(1620-tw/2-34,my-14,1620+tw/2+34,my+66)
ov=Image.new('L',img.size,0); ImageDraw.Draw(ov).rounded_rectangle(bx,radius=36,fill=255)
img=Image.composite(Image.new('RGB',img.size,(232,86,143)),img,ov); dd=ImageDraw.Draw(img)
dd.rounded_rectangle(bx,radius=36,outline=(255,255,255),width=2)
dd.text((1620-tw/2,my),t,font=fm,fill=(255,255,255))
img.save('panorama.png')
names=['post-1-left','post-2-middle','post-3-right']
for i,n in enumerate(names): img.crop((i*1080,0,i*1080+1080,1350)).save(n+'.png')
gp=Image.new('RGB',(1012*3+8*2,1350),'white')
for i in range(3): gp.paste(img.crop((i*1080+34,0,i*1080+34+1012,1350)),(i*1020,0))
gp.save('grid-preview.png')
