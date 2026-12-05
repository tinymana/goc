"""Builds the trackside sponsor strips (public/ads/strip-a.webp, strip-b.webp) from
assets/ads/strips.json: ARENA 50's board art plus Palm Valley's own drawn boards."""
import json, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = json.load(open(os.path.join(ROOT, 'assets/ads/strips.json')))
W, H = cfg['boardSize']
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'

def fit(draw, text, max_w, size):
    while size > 8:
        f = ImageFont.truetype(BOLD, size)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 2
    return ImageFont.truetype(BOLD, size)

def own(spec):
    title, tag, bg, fg, accent = spec
    s = 3  # draw large, then scale down for clean edges
    im = Image.new('RGB', (W * s, H * s), bg)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W * s, int(H * s * 0.07)], fill=accent)
    f1 = fit(d, title, W * s * 0.86, int(H * s * 0.46))
    f2 = fit(d, tag, W * s * 0.8, int(H * s * 0.17))
    d.text((W * s / 2, H * s * 0.47), title, font=f1, fill=fg, anchor='mm')
    d.text((W * s / 2, H * s * 0.8), tag, font=f2, fill=accent, anchor='mm')
    return im.resize((W, H), Image.LANCZOS)

for n, strip in enumerate(cfg['strips']):
    out = Image.new('RGB', (W * len(strip), H))
    for i, bid in enumerate(strip):
        if bid.startswith('goc:'):
            board = own(cfg['own'][bid])
        else:
            board = Image.open(os.path.join(ROOT, f'assets/ads/board-{bid}.png')).convert('RGB').resize((W, H), Image.LANCZOS)
        out.paste(board, (i * W, 0))
    path = os.path.join(ROOT, f'public/ads/strip-{"ab"[n]}.webp')
    out.save(path, 'WEBP', quality=86, method=6)
    print(path, out.size, os.path.getsize(path) // 1024, 'KB')
    # Other raceways: strip A with their own name board where Palm Valley's sits.
    if n == 0:
        for key, bid in cfg.get('trackStrips', {}).items():
            if key.startswith('_'):
                continue
            alt = out.copy()
            alt.paste(own(cfg['own'][bid]), (strip.index('goc:palm') * W, 0))
            p2 = os.path.join(ROOT, f'public/ads/strip-a-{key}.webp')
            alt.save(p2, 'WEBP', quality=86, method=6)
            print(p2, os.path.getsize(p2) // 1024, 'KB')
