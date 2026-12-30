import math, os, random, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, features

W, H, FPS, SEC = 720, 1280, 30, 45
FONT = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
random.seed(19)
rng = np.random.default_rng(19)

def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def ease(x):
    x = clamp(x)
    return x*x*(3.0-2.0*x)
def lerp(a,b,t): return a+(b-a)*t

# A softly textured, warm sky is cached; moving elements are drawn per frame.
yy = np.linspace(0, 1, H)[:,None,None]
top = np.array([76,105,111], dtype=float)
bottom = np.array([235,184,119], dtype=float)
sky_arr = np.broadcast_to(top*(1-yy)+bottom*yy, (H,W,3)).copy()
sky_arr += rng.normal(0, 1.8, (H,W,1))
SKY = Image.fromarray(np.uint8(np.clip(sky_arr,0,255)), "RGB")
FONT_OBJ = ImageFont.truetype(FONT, 30)
FONT_SMALL = ImageFont.truetype(FONT, 18)
GRAIN = rng.normal(0, 1.7, (H,W,1)).astype(np.float32)
GRASS = [(random.randrange(-30,W+30), random.randrange(820,1320), random.randrange(25,95), random.random()*6.28, random.choice([0,1,2])) for _ in range(230)]
CLOUDS = [(random.randrange(-80,800), random.randrange(90,410), random.uniform(.45,1.15), random.uniform(0,6.28)) for _ in range(9)]

def gradient_ellipse(draw, box, base, highlight, outline=None):
    x0,y0,x1,y1=box
    draw.ellipse(box, fill=base, outline=outline)
    draw.ellipse((x0+(x1-x0)*.18,y0+(y1-y0)*.08,x0+(x1-x0)*.78,y0+(y1-y0)*.65), fill=highlight)

def text_center(draw, text, y, font, fill, shadow=True):
    box=draw.textbbox((0,0),text,font=font,direction="rtl" if features.check("raqm") else None)
    x=(W-(box[2]-box[0]))//2
    if shadow: draw.text((x+2,y+3),text,font=font,fill=(48,43,35,130),direction="rtl" if features.check("raqm") else None)
    draw.text((x,y),text,font=font,fill=fill,direction="rtl" if features.check("raqm") else None)

def draw_clouds(d,t,alpha=1):
    for x,y,s,p in CLOUDS:
        xx=(x+t*5+math.sin(t*.2+p)*12)%(W+180)-90
        col=(255,238,211,int(130*alpha))
        d.ellipse((xx-44*s,y-15*s,xx+40*s,y+17*s),fill=col)
        d.ellipse((xx-18*s,y-29*s,xx+26*s,y+20*s),fill=col)
        d.ellipse((xx+15*s,y-16*s,xx+62*s,y+16*s),fill=col)

def draw_hills(d,t,warm):
    d.polygon([(0,690),(95,580),(205,655),(330,560),(470,650),(590,575),(720,650),(720,930),(0,930)],fill=(94,119,103))
    d.polygon([(0,770),(135,660),(270,750),(390,650),(555,735),(720,660),(720,980),(0,980)],fill=(117,132,88))
    # tiny distant trees create scale and depth
    for i in range(13):
        x=i*63-15; y=720+(i%3)*16
        d.rectangle((x-3,y,x+3,y+42),fill=(83,91,67))
        d.ellipse((x-18,y-25,x+18,y+18),fill=(74,105,77))

def draw_tree(d,t):
    sway=math.sin(t*2.15)*8
    d.line([(96,850),(112,470)],fill=(76,57,43),width=30)
    d.line([(108,640),(48+sway,520),(20+sway,455)],fill=(76,57,43),width=16)
    d.line([(108,605),(190+sway,485),(218+sway,450)],fill=(76,57,43),width=14)
    for x,y,rx,ry in [(45,470,62,54),(112,445,77,65),(188,462,58,50),(88,530,61,49),(168,530,56,48)]:
        gradient_ellipse(d,(x+sway*.3-rx,y-ry,x+sway*.3+rx,y+ry),(73,105,72),(111,135,86))

def draw_field(d,t,depth=1.0):
    d.polygon([(0,820),(720,815),(720,1280),(0,1280)],fill=(174,139,73))
    for idx,(x,y,h,ph,layer) in enumerate(GRASS):
        sway=math.sin(t*2.0+ph+x*.012)* (5+layer*3)
        xx=x+(t*depth*(2+layer*1.5))%34-17
        col=[(103,112,62),(137,132,65),(190,158,83)][layer]
        d.line([(xx,y),(xx+sway,y-h)],fill=col,width=2+layer)
        d.line([(xx+sway,y-h),(xx+sway+4,y-h-11)],fill=(222,188,112),width=3+layer)
    # close foreground blades frame the lower corners
    for i in range(16):
        x=i*53-30; sway=math.sin(t*2.4+i)*12
        d.line([(x,1280),(x+sway,1110-(i%4)*22)],fill=(82,101,55),width=5)

def draw_girl(d,x,ground,t,pose="still",scale=1.0):
    # Contact shadow and a softly shaded, continuous silhouette.
    d.ellipse((x-55*scale,ground-7*scale,x+58*scale,ground+12*scale),fill=(43,42,32,85))
    run = pose=="run"
    phase=t*7.0
    swing=math.sin(phase)*22 if run else 0
    # Legs with rounded joints and shoes
    hip_y=ground-105*scale
    legs=[(-15,swing),(15,-swing)]
    for side,step in legs:
        knee_x=x+side*scale+step*.48
        foot_x=x+side*scale+step
        d.line([(x+side*scale,hip_y),(knee_x,ground-47*scale),(foot_x,ground-15*scale)],fill=(132,83,66),width=max(8,int(16*scale)))
        d.ellipse((knee_x-8*scale,ground-56*scale,knee_x+8*scale,ground-40*scale),fill=(218,160,127))
        d.ellipse((foot_x-19*scale,ground-18*scale,foot_x+13*scale,ground-5*scale),fill=(61,72,65))
    # Dress body, side shading and hem
    d.polygon([(x-28*scale,ground-205*scale),(x+25*scale,ground-205*scale),(x+47*scale,ground-108*scale),(x-47*scale,ground-108*scale)],fill=(36,133,132))
    d.polygon([(x-19*scale,ground-198*scale),(x+8*scale,ground-198*scale),(x+36*scale,ground-118*scale),(x-35*scale,ground-118*scale)],fill=(65,169,157))
    d.line([(x-38*scale,ground-110*scale),(x+40*scale,ground-110*scale)],fill=(22,104,108),width=4)
    # Arms, with distinct gesture for fear/release
    if pose=="release":
        left=[(x-22*scale,ground-188*scale),(x-55*scale,ground-218*scale),(x-68*scale,ground-246*scale)]
        right=[(x+20*scale,ground-185*scale),(x+54*scale,ground-213*scale),(x+72*scale,ground-228*scale)]
    elif pose=="fear":
        left=[(x-22*scale,ground-188*scale),(x-53*scale,ground-166*scale),(x-65*scale,ground-145*scale)]
        right=[(x+20*scale,ground-185*scale),(x+52*scale,ground-165*scale),(x+64*scale,ground-145*scale)]
    else:
        left=[(x-22*scale,ground-188*scale),(x-49*scale,ground-158*scale),(x-56*scale,ground-135*scale)]
        right=[(x+20*scale,ground-185*scale),(x+51*scale,ground-162*scale),(x+62*scale,ground-145*scale)]
    for pts in (left,right):
        d.line(pts,fill=(218,158,126),width=max(7,int(13*scale)))
        px,py=pts[-1];d.ellipse((px-7*scale,py-7*scale,px+7*scale,py+7*scale),fill=(231,177,142))
    # Neck, head and hair mass
    d.rounded_rectangle((x-9*scale,ground-232*scale,x+10*scale,ground-205*scale),radius=5,fill=(202,143,112))
    d.ellipse((x-37*scale,ground-300*scale,x+38*scale,ground-220*scale),fill=(214,157,125))
    d.ellipse((x-40*scale,ground-309*scale,x+38*scale,ground-250*scale),fill=(69,48,42))
    d.ellipse((x-40*scale,ground-282*scale,x-22*scale,ground-226*scale),fill=(69,48,42))
    d.ellipse((x+23*scale,ground-281*scale,x+42*scale,ground-230*scale),fill=(69,48,42))
    # Facial expression changes through brows and mouth
    eye_y=ground-267*scale
    d.ellipse((x-18*scale,eye_y,x-12*scale,eye_y+7*scale),fill=(47,39,35))
    d.ellipse((x+11*scale,eye_y,x+17*scale,eye_y+7*scale),fill=(47,39,35))
    if pose=="fear":
        d.arc((x-10*scale,ground-255*scale,x+15*scale,ground-235*scale),190,345,fill=(117,63,57),width=2)
        d.line([(x-20*scale,eye_y-8*scale),(x-10*scale,eye_y-10*scale)],fill=(79,49,42),width=2)
        d.line([(x+10*scale,eye_y-10*scale),(x+20*scale,eye_y-8*scale)],fill=(79,49,42),width=2)
    else:
        d.arc((x-5*scale,ground-255*scale,x+19*scale,ground-238*scale),5,150,fill=(117,63,57),width=2)
    d.ellipse((x+23*scale,ground-305*scale,x+38*scale,ground-290*scale),fill=(238,192,69))

def draw_kite(d,x,y,t,scale=1.0,tilt=0.0):
    # Rotate a diamond and draw paper facets with a wood spar and fabric bows.
    ca,sa=math.cos(tilt),math.sin(tilt)
    def tr(px,py): return (x+(px*ca-py*sa)*scale,y+(px*sa+py*ca)*scale)
    top,right,bottom,left=tr(0,-82),tr(64,-10),tr(0,82),tr(-64,-10)
    d.polygon([top,right,bottom,left],fill=(116,67,40,80))
    d.polygon([top,right,(x,y)],fill=(255,161,70))
    d.polygon([top,(x,y),left],fill=(248,126,43))
    d.polygon([(x,y),right,bottom],fill=(221,91,35))
    d.polygon([(x,y),left,bottom],fill=(246,143,49))
    d.line([top,bottom],fill=(139,79,42),width=max(2,int(4*scale)))
    d.line([left,right],fill=(139,79,42),width=max(2,int(3*scale)))
    p1,p2,p3=tr(0,82),tr(8,119),tr(-1,154)
    d.line([p1,p2,p3],fill=(139,73,53),width=max(2,int(3*scale)))
    for i in range(4):
        bx,by=tr(6,116+i*13)
        d.polygon([(bx-11*scale,by),(bx,by+7*scale),(bx+11*scale,by)],fill=(237,196,120))

def frame(t):
    im=SKY.copy().convert("RGBA"); d=ImageDraw.Draw(im,"RGBA")
    # Color temperature warms as the girl chooses to let go.
    warm=ease((t-24)/15)
    overlay=Image.new("RGBA",(W,H),(255,178,93,int(42*warm)))
    im=Image.alpha_composite(im,overlay);d=ImageDraw.Draw(im,"RGBA")
    draw_clouds(d,t,1-warm*.25)
    sunx=530+math.sin(t*.04)*16; suny=370+warm*115
    glow=Image.new("RGBA",(W,H));gd=ImageDraw.Draw(glow)
    gd.ellipse((sunx-180,suny-180,sunx+180,suny+180),fill=(255,218,156,65))
    glow=glow.filter(ImageFilter.GaussianBlur(65));im=Image.alpha_composite(im,glow);d=ImageDraw.Draw(im,"RGBA")
    d.ellipse((sunx-48,suny-48,sunx+48,suny+48),fill=(255,226,169,245))
    draw_hills(d,t,warm)
    draw_field(d,t)
    draw_tree(d,t)
    # 8 distinct story beats, with camera scale and composition changing at cuts.
    if t<5:
        # Opening hook: tight detail of trembling kite and taut thread.
        kx,ky=500,410+math.sin(t*7)*9; draw_kite(d,kx,ky,t,1.2,math.sin(t*4)*.12)
        d.line([(kx+5,ky+92),(420,790)],fill=(99,66,47),width=3)
        text_center(d,"باد، نخ را می‌کشد",180,FONT_OBJ,(255,247,226,255))
    elif t<10:
        gx=340
        draw_girl(d,gx,1020,t,"still",1.12)
        draw_kite(d,500+math.sin(t*1.5)*12,390+math.sin(t*2)*8,t,.9,.18)
        d.line([(gx+65,880),(450,520),(500,470)],fill=(100,69,47),width=2)
    elif t<15:
        gx=365
        draw_girl(d,gx,1030,t,"fear",1.05)
        # kite caught at the tree branch
        draw_kite(d,190+math.sin(t*4)*4,490,t,.82,.22)
        d.line([(gx+60,880),(280,650),(190,570)],fill=(92,62,44),width=2)
        d.line([(190,520),(190,570)],fill=(95,58,39),width=4)
    elif t<20:
        gx=390
        draw_girl(d,gx,1030,t,"fear",1.06)
        draw_kite(d,190+ease((t-15)/5)*20,485,t,.82,.18)
        d.line([(gx+55,880),(300,680),(210,560)],fill=(92,62,44),width=2)
        # loose leaves mark the tug and stumble
        for i in range(8):
            x=125+i*26+math.sin(t*5+i)*12;y=520+math.cos(t*4+i)*20
            d.ellipse((x,y,x+8,y+5),fill=(177,143,77,210))
    elif t<26:
        gx=385
        draw_girl(d,gx,1030,t,"fear",1.06)
        q=(t-20)/6;kx=205+q*115;ky=475-q*65
        draw_kite(d,kx,ky,t,.84,.35+math.sin(t*4)*.1)
        d.line([(gx+60,880),(330,680),(kx,ky+70)],fill=(88,59,43),width=3)
        # gust lines emphasize the crisis, not decoration
        for i in range(6):
            yy=330+i*65;d.line([(30+i%2*90,yy),(155+i%2*90,yy-13)],fill=(255,241,213,95),width=3)
    elif t<32:
        gx=390
        draw_girl(d,gx,1030,t,"release",1.06)
        q=ease((t-26)/6);kx=330+q*150;ky=410-q*215+math.sin(t*4)*8
        draw_kite(d,kx,ky,t,.84,.18+math.sin(t*3)*.1)
        # string visibly slackens then separates
        d.line([(gx+70,785),(gx+95,650),(kx,ky+70)],fill=(90,63,47,190),width=2)
        text_center(d,"گاهی باید رها کرد",180,FONT_OBJ,(255,246,221,255))
    elif t<39:
        gx=lerp(365,500,ease((t-32)/7))
        draw_girl(d,gx,1030,t,"run",1.05)
        q=ease((t-32)/7);kx=480+q*90;ky=195-q*55+math.sin(t*3)*9
        draw_kite(d,kx,ky,t,.65,.25+math.sin(t*3)*.1)
        d.line([(gx+60,785),(450,500),(kx,ky+58)],fill=(91,64,48,180),width=2)
    else:
        gx=475
        draw_girl(d,gx,1040,t,"still",.9)
        q=ease((t-39)/6);kx=570+q*35;ky=140-q*45
        draw_kite(d,kx,ky,t,.34,.15)
        # final horizon glow and distant village
        for i in range(7):
            x=30+i*100;y=760+(i%3)*12
            d.rectangle((x,y-40,x+48,y+20),fill=(75,91,69,180))
            d.polygon([(x-5,y-40),(x+24,y-65),(x+53,y-40)],fill=(65,82,63,190))
        text_center(d,"بادبادک نارنجی",175,FONT_OBJ,(255,246,221,255))
        text_center(d,"آسمان دیگر دور نیست",220,FONT_SMALL,(255,235,204,255))
    # vignette and fine film grain
    arr=np.asarray(im.convert("RGB"),dtype=np.float32)
    arr=np.clip(arr+GRAIN,0,255).astype(np.uint8)
    out=Image.fromarray(arr,"RGB")
    vign=Image.new("L",(W,H));v=np.zeros((H,W),dtype=np.uint8)
    yy,xx=np.mgrid[0:H,0:W];dist=((xx-W/2)/(W*.75))**2+((yy-H/2)/(H*.72))**2
    v[:]=np.uint8(np.clip(255-dist*52,170,255));vign=Image.fromarray(v)
    dark=Image.new("RGB",(W,H),(20,28,25));out=Image.composite(out,dark,vign)
    return out

def make_audio(path):
    sr=44100;n=SEC*sr;t=np.arange(n,dtype=np.float32)/sr
    rng2=np.random.default_rng(7)
    noise=rng2.normal(0,1,n).astype(np.float32)
    # Gentle low-pass wind bed, with a stronger gust during the crisis.
    kernel=np.ones(180,dtype=np.float32)/180
    wind=np.convolve(noise,kernel,mode="same")
    gust=0.55+0.35*np.sin(t*.42)+0.65*np.exp(-((t-22.8)/3.2)**2)
    mix=wind*gust*.34
    # Original, simple harmonic score; changes from minor tension to warm resolution.
    bars=[(0,220.00),(5,196.00),(10,174.61),(15,164.81),(20,146.83),(26,196.00),(32,220.00),(39,261.63)]
    for start,root in bars:
        end=min(SEC,start+7)
        mask=(t>=start)&(t<end);u=t[mask]-start
        env=np.sin(np.pi*np.clip(u/(end-start),0,1))**1.3
        chord=(np.sin(2*np.pi*root*u)+.42*np.sin(2*np.pi*root*1.25*u)+.25*np.sin(2*np.pi*root*1.5*u))
        mix[mask]+=0.12*env*chord
        # Sparse bell notes
        for j,mul in enumerate((2,2.5,3)):
            onset=start+0.35+j*1.55
            sel=(t>=onset)&(t<min(onset+2,SEC));v=t[sel]-onset
            mix[sel]+=0.055*np.exp(-v*2.2)*np.sin(2*np.pi*root*mul*v)
    fade=np.minimum(1,np.minimum(t/1.1,(SEC-t)/1.8))
    mix*=np.clip(fade,0,1)
    peak=max(1e-6,float(np.max(np.abs(mix))))
    mix=np.clip(mix*(.78/peak),-.92,.92)
    with wave.open(path,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr)
        w.writeframes((mix*32767).astype(np.int16).tobytes())

def main():
    make_audio("kite-audio.wav")
    cmd=["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i","kite-audio.wav","-c:v","libx264","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k","-t",str(SEC),"-movflags","+faststart","kite-sample.mp4"]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    try:
        for i in range(SEC*FPS):
            p.stdin.write(frame(i/FPS).tobytes())
        p.stdin.close()
    except BrokenPipeError:
        pass
    code=p.wait()
    if code: raise SystemExit(f"ffmpeg failed with exit code {code}")
    print(f"Rendered {SEC}s, {W}x{H}, {FPS}fps")

if __name__=="__main__": main()
