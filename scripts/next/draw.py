"""Drawing on a playne's pictures (Test3): colour, how rough and how metallic, all at once.
Everything is drawn twice as big and shrunk at the end."""
import io
import numpy as np
from PIL import Image, ImageDraw, ImageFont
SS = 2
FD = "/usr/share/fonts/opentype/inter/"
def rgb(c): return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(c, str) else tuple(int(min(255, max(0, round(float(v))))) for v in c)
def font(px, w="Bold"): return ImageFont.truetype(f"{FD}Inter-{w}.otf", max(4, int(round(px * SS))))
def spline(keys, n=400):
    """A smooth line through points: gives f(x)."""
    from scipy.interpolate import PchipInterpolator
    k = np.array(sorted(keys), float); f = PchipInterpolator(k[:, 0], k[:, 1], extrapolate=True); return lambda x: f(np.clip(x, k[0, 0] - .02, k[-1, 0] + .02))
def cloud(rng, h, w, s):
    from scipy.ndimage import zoom
    g = rng.random((h // s + 3, w // s + 3)); return zoom(g, s, order=1)[:h, :w]

class Canvas:
    def __init__(s, w, h, base=(244, 245, 246), ro=64):
        s.w, s.h = w, h; S = (w * SS, h * SS)
        s.col, s.ro, s.me = Image.new("RGB", S, rgb(base)), Image.new("L", S, ro), Image.new("L", S, 0); s.pens()
    def pens(s): s.dc, s.dr, s.dm = (ImageDraw.Draw(i) for i in (s.col, s.ro, s.me))
    def each(s, c, ro, me): return [(d, v) for d, v in ((s.dc, None if c is None else rgb(c)), (s.dr, ro), (s.dm, me)) if v is not None]
    def poly(s, pts, c=None, ro=None, me=None):
        q = [(x * SS, y * SS) for x, y in pts]
        for d, v in s.each(c, ro, me): d.polygon(q, fill=v)
    def line(s, pts, c=None, w=1, ro=None, me=None):
        q = [(x * SS, y * SS) for x, y in pts]
        for d, v in s.each(c, ro, me): d.line(q, fill=v, width=max(1, int(round(w * SS))), joint="curve")
    def rect(s, x, y, w, h, c=None, ro=None, me=None, r=0):
        for d, v in s.each(c, ro, me): d.rounded_rectangle([x * SS, y * SS, max(x * SS, (x + w) * SS - 1), max(y * SS, (y + h) * SS - 1)], r * SS, fill=v)
    def frame(s, x, y, w, h, c, t=1, r=0):
        q, k = [x * SS, y * SS, max(x * SS, (x + w) * SS - 1), max(y * SS, (y + h) * SS - 1)], max(1, int(round(t * SS)))
        if min(q[2] - q[0], q[3] - q[1]) > 2 * (r * SS + k): s.dc.rounded_rectangle(q, r * SS, outline=rgb(c), width=k)
        else: s.dc.rectangle(q, outline=rgb(c), width=k)
    def disc(s, x, y, r, c=None, ro=None, me=None):
        for d, v in s.each(c, ro, me): d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=v)
    def ring(s, x, y, r, c, t=1): s.dc.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], outline=rgb(c), width=max(1, int(round(t * SS))))
    def arc(s, x, y, r, a, b, c, t=1): s.dc.arc([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], a, b, fill=rgb(c), width=max(1, int(round(t * SS))))
    def text(s, x, y, t, h, c, w="Bold", a="mm"): s.dc.text((x * SS, y * SS), t, fill=rgb(c), font=font(h / .727, w), anchor=a)
    def shade(s, x, y, w, h, f):
        """Multiplies the colour in a box by f(height px, width px)."""
        b = tuple(int(v * SS) for v in (x, y, x + w, y + h)); a = np.asarray(s.col.crop(b)).astype(np.float32); k = f(a.shape[0], a.shape[1])
        s.col.paste(Image.fromarray((a * (k[..., None] if k.ndim == 2 else k)).clip(0, 255).astype("uint8")), b[:2]); s.pens()
    def put(s, x, y, arr): s.col.paste(Image.fromarray(np.asarray(arr).clip(0, 255).astype("uint8")), (int(x * SS), int(y * SS))); s.pens()
    def seam(s, pts, w=1.0, c=(172, 177, 182)):
        """A skin joint: a thin dark line with a light edge, a touch rougher than the paint."""
        s.line([(x, y + w * .7) for x, y in pts], (252, 252, 253) if sum(c) > 380 else None, w * .7); s.line(pts, c, w, ro=130)
    def dots(s, pts, step, r=.45, c=(206, 210, 214)):
        for (a, b), (a2, b2) in zip(pts, pts[1:]):
            L = np.hypot(a2 - a, b2 - b)
            for t in np.arange(step / 2, L, step) / max(L, 1e-6): s.disc(a + (a2 - a) * t, b + (b2 - b) * t, r, c)
    def out(s, size=None):
        size = size or (s.w, s.h); orm = Image.merge("RGB", (Image.new("L", s.ro.size, 255), s.ro, s.me))
        return s.col.resize(size, Image.LANCZOS), orm.resize((size[0] // 2, size[1] // 2), Image.LANCZOS)
def jpg(im, q=88): f = io.BytesIO(); im.save(f, "JPEG", quality=q, subsampling=0 if q > 85 else 2, optimize=True); return f.getvalue()
