import math, os, random, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont, features

W, H, FPS, SEC, SS = 1080, 1920, 24, 8, 1.5
BW, BH = int(W*SS), int(H*SS)
random.seed(7)
FONT = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

def ease(t):
    t = max(0.0, min(1.0, t)); return t*t*(3-2*t)

def gradient(top, bottom):
    a = np.linspace(0, 1, BH)[:, None, None]
    g = np.array(top)*(1-a) + np.array(bottom)*a
    return Image.fromarray(np.repeat(g, BW, 1).astype(np.uint8))

SKY = gradient((245, 170, 120), (255, 232, 190))
GRAIN = np.random.default_rng(3).normal(0, 5, (H, W, 1)).astype(np.int16)
WHEAT = [(random.uniform(-300, 1400), random.uniform(1560, 2050), random.uniform(90, 190), random.random()*6) for _ in range(420)]

def frame(t):
    img = SKY.copy(); d = ImageDraw.Draw(img, "RGBA")
    k = ease((t-1.2)/4.3)
    zoom = 4.2 + (1.0-4.2)*k
    cx, cy = 700 + (540-700)*k, 1170 + (960-1170)*k

    def P(x, y, par=1.0):
        z = 1 + (zoom-1)*par
        ox, oy = 540 + (cx-540)*par, 960 + (cy-960)*par
        return (((x-ox)*z+540)*SS, ((y-oy)*z+960)*SS)

    def poly(pts, col, par=1.0, shadow=True):
        q = [P(x, y, par) for x, y in pts]
        if shadow:
            d.polygon([(x+10*SS, y+12*SS) for x, y in q], fill=(70, 30, 20, 55))
        d.polygon(q, fill=col)

    def line(pts, col, w, par=1.0):
        z = 1 + (zoom-1)*par
        d.line([P(x, y, par) for x, y in pts], fill=col, width=max(1, int(w*z*SS)), joint="curve")

    def disc(x, y, r, col, par=1.0):
        a, b = P(x-r, y-r, par); c, e = P(x+r, y+r, par)
        d.ellipse([a, b, c, e], fill=col)

    def hill(base, amp, phase, col, par):
        pts = [(x, base + amp*math.sin(x/260+phase)) for x in range(-600, 1701, 60)]
        poly(pts + [(1700, 2600), (-600, 2600)], col, par)

    disc(230, 520, 130, (255, 244, 214, 255), 0.1)
    hill(1280, 60, 1.0, (214, 140, 105), 0.3)
    hill(1400, 75, 3.4, (232, 172, 88), 0.55)
    line([(930, 1420), (922, 1190)], (105, 62, 48), 34, 0.55)
    for x, y, r in [(925, 1140, 105), (850, 1195, 72), (1000, 1190, 80)]:
        disc(x, y, r, (112, 126, 82), 0.55)
    hill(1550, 40, 5.2, (240, 188, 76), 1.0)

    wind = math.sin(t*2.3)
    for x in (395, 455):
        line([(x, 1450), (x-4, 1570)], (120, 74, 60), 22)
    poly([(385, 1310), (465, 1310), (515+6*wind, 1490), (340+10*wind, 1490)], (42, 160, 165))
    disc(425, 1245, 72, (74, 42, 40))
    disc(438, 1256, 60, (244, 194, 158))
    disc(462, 1246, 7, (55, 35, 35))
    line([(440, 1282), (458, 1290), (474, 1280)], (150, 70, 65), 5)
    poly([(372, 1218), (300, 1235+14*wind), (262, 1280+22*wind), (330, 1270+10*wind), (385, 1248)], (74, 42, 40))
    poly([(380, 1205), (338, 1180+10*wind), (345, 1228)], (250, 204, 40))
    poly([(380, 1205), (376, 1160-6*wind), (412, 1198)], (250, 204, 40))
    hand = (590, 1300)
    line([(440, 1345), (515, 1345), hand], (244, 194, 158), 19)

    lift = ease((t-5.0)/3.0)
    kx = 700 + 60*lift + 8*wind
    ky = 1170 - 420*lift + 7*math.sin(t*5)
    a = 0.22 + 0.08*math.sin(t*3.1)
    def rot(dx, dy):
        return (kx + dx*math.cos(a) - dy*math.sin(a), ky + dx*math.sin(a) + dy*math.cos(a))
    bottom = rot(0, 130)
    line([hand, bottom], (110, 70, 55), 2.5)
    tail = [(bottom[0] - i*22, bottom[1] + i*24 + 18*math.sin(t*6-i*0.8)*(i/8)) for i in range(9)]
    line(tail, (120, 70, 50), 3)
    for x, y in tail[2::2]:
        poly([(x-20, y-11), (x, y), (x-20, y+11)], (228, 82, 60))
        poly([(x+20, y-11), (x, y), (x+20, y+11)], (228, 82, 60))
    top, right, left = rot(0, -115), rot(88, -20), rot(-88, -20)
    poly([top, right, bottom, left], (242, 112, 32))
    poly([top, right, (kx, ky)], (255, 140, 48), shadow=False)
    poly([(kx, ky), left, bottom], (226, 94, 28), shadow=False)
    line([top, bottom], (150, 70, 30), 4); line([left, right], (150, 70, 30), 4)

    for x, y, h, ph in WHEAT:
        sway = 16*math.sin(t*2.3 + ph + x/150)
        line([(x, y), (x+sway, y-h)], (196, 138, 46), 5, 1.12)
        line([(x+sway, y-h), (x+sway*1.4+4, y-h-30)], (252, 208, 100), 12, 1.12)

    out = img.resize((W, H), Image.LANCZOS)
    out = Image.fromarray(np.clip(np.asarray(out, np.int16) + GRAIN, 0, 255).astype(np.uint8))
    alpha = ease((t-6.0)/0.8)
    if alpha > 0:
        layer = Image.new("RGBA", (W, H))
        kw = {"direction": "rtl", "language": "fa"} if features.check("raqm") else {}
        ImageDraw.Draw(layer).text((540, 300), "بادبادک نارنجی", font=ImageFont.truetype(FONT, 96),
                                   fill=(105, 48, 34, int(255*alpha)), anchor="mm", **kw)
        out = Image.alpha_composite(out.convert("RGBA"), layer).convert("RGB")
    return out

def audio(path, sr=44100):
    n = SEC*sr; t = np.arange(n)/sr
    noise = np.random.default_rng(1).normal(0, 1, n)
    noise = np.convolve(noise, np.ones(120)/120, "same")
    mix = noise*(0.6 + 0.4*np.sin(t*1.7))*0.5
    for i, f in enumerate([523, 659, 784, 659, 880, 784, 1047]):
        s = int((0.6 + i*0.95)*sr); u = t[:n-s]
        mix[s:] += 0.16*np.exp(-u*3)*np.minimum(1, u*200)*(np.sin(2*np.pi*f*u) + 0.3*np.sin(4*np.pi*f*u))
    mix *= np.minimum(1, np.minimum(t/0.5, (SEC-t)/0.8))
    mix *= 0.8/np.abs(mix).max()
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((mix*32767).astype(np.int16).tobytes())

audio("audio.wav")
p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
    "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", "audio.wav", "-c:v", "libx264", "-crf", "20",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart",
    "kite-sample.mp4"], stdin=subprocess.PIPE)
for i in range(SEC*FPS):
    p.stdin.write(frame(i/FPS).tobytes())
p.stdin.close()
if p.wait():
    sys.exit("ffmpeg failed")
print("done")
