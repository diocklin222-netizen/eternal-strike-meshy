#!/usr/bin/env python3
"""
Prepara as texturas geradas no Meshy (text-to-image) para o jogo:
  1. recorta bordas ruins, 2. encontra o período do padrão (tijolo, telha, chapa ondulada...)
  e recorta um número inteiro de repetições, 3. costura as bordas (blend por deslocamento de meia-tela),
  4. salva albedo (JPEG) e mapa normal (JPEG) calculado a partir da luminância.

Uso:  python3 tools/make_tileable.py <pasta_com_pngs> <pasta_saida> [--size 1024] [--nsize 512]
"""
import sys, os, json, argparse
import numpy as np
from PIL import Image, ImageFilter

# modo por textura: crop=(l,t,r,b) em fração; per=('x'|'y'|'xy', even_y) tenta recorte por período
CFG = {
    'concrete_slab':   dict(crop=(0, 0, .94, 1)),
    'limestone_blocks': dict(crop=(.07, .06, .93, .94), per='xy', even_y=True),
    'brick_red':       dict(per='xy', even_y=True),
    'ceramic_tile':    dict(per='xy'),
    'corrugated_metal': dict(per='x'),
    'painted_steel':   dict(per='x'),
    'roof_tiles':      dict(per='xy', even_y=True),
    'wood_planks':     dict(per='y'),
    'sandstone_paving': dict(per='xy', even_y=True),
    'rock_cliff':      dict(),
    'concrete_raw':    dict(),
    # --- novas (construções do Battle Royale) ---
    'brick_dark':      dict(per='xy', even_y=True),
    'white_brick':     dict(per='xy', even_y=True),
    'facade_panel':    dict(per='x'),
    'clinic_floor':    dict(per='xy', even_y=True),
    'marble_floor':    dict(per='xy'),
    'parquet':         dict(per='x'),
    'terracotta_floor': dict(per='xy'),
    'log_wall':        dict(per='y'),
    'rust_roof':       dict(per='x'),
    'epoxy_floor':     dict(),
    'gravel_yard':     dict(),
}
QUALITY = 82
NORMAL_STRENGTH = {'default': 2.2, 'plaster_ochre': 2.6, 'plaster_cream': 2.6, 'plaster_neutral': 2.6, 'sand_ground': 1.6,
                   'beach_sand': 1.4, 'fabric_canvas': 2.4, 'rock_cliff': 3.2, 'asphalt_worn': 2.6, 'brick_red': 3.0, 'limestone_blocks': 3.0,
                   'roof_tiles': 3.0, 'sandstone_paving': 2.8, 'concrete_slab': 2.4, 'concrete_raw': 2.4, 'corrugated_metal': 3.0,
                   'wood_planks': 2.8, 'dirt_packed': 2.4, 'grass_lawn': 2.0, 'pavers': 3.0, 'ceramic_tile': 2.6, 'painted_steel': 2.2,
                   'brick_dark': 3.0, 'white_brick': 3.0, 'facade_panel': 2.0, 'clinic_floor': 1.6, 'marble_floor': 1.6, 'parquet': 2.2,
                   'terracotta_floor': 2.6, 'log_wall': 3.0, 'rust_roof': 3.0, 'epoxy_floor': 2.4, 'gravel_yard': 2.6}

def lum(a): return a[..., 0] * .299 + a[..., 1] * .587 + a[..., 2] * .114

def period(a, axis, lo=.06, hi=.5):
    """período dominante (px) ao longo do eixo; usa autocorrelação (FFT) do perfil de contraste de borda."""
    g = lum(a)
    d = np.abs(np.diff(g, axis=axis)) if True else g
    prof = d.mean(axis=1 - axis) if axis == 1 else d.mean(axis=1)
    if axis == 0: prof = np.abs(np.diff(g, axis=0)).mean(axis=1)
    else: prof = np.abs(np.diff(g, axis=1)).mean(axis=0)
    prof = prof - prof.mean()
    n = len(prof); F = np.fft.rfft(prof, 2 * n); ac = np.fft.irfft(F * np.conj(F))[:n]; ac /= ac[0] + 1e-9
    a0, a1 = int(n * lo), int(n * hi)
    k = a0 + int(np.argmax(ac[a0:a1]))
    # refina por pico local
    return k, float(ac[k])

def seam_blend(img, band=.14):
    """torna a imagem repetível: mistura com a versão deslocada por metade, com máscara que vale 1 no centro e 0 nas bordas."""
    a = np.asarray(img).astype(np.float32); h, w = a.shape[:2]
    j = np.roll(a, (h // 2, w // 2), axis=(0, 1))
    def ramp(n):
        t = np.arange(n, dtype=np.float32) / (n - 1); d = np.minimum(t, 1 - t) / band
        d = np.clip(d, 0, 1); return d * d * (3 - 2 * d)
    m = (ramp(h)[:, None] * ramp(w)[None, :])[..., None]
    # normaliza brilho médio entre as duas versões para não aparecer "fantasma" de cor
    jm = j.mean((0, 1)); am = a.mean((0, 1)); j = j + (am - jm) * 0
    return Image.fromarray(np.clip(a * m + j * (1 - m), 0, 255).astype(np.uint8))

def make_normal(img, strength, size):
    g = lum(np.asarray(img.resize((size, size), Image.LANCZOS)).astype(np.float32)) / 255.
    # passa-alta: remove variações grandes de cor (manchas) e fica só relevo fino
    blur = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(size / 40))).astype(np.float32) / 255.
    h = g - blur * .85
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength * size / 256.
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength * size / 256.
    nz = 1.0 / np.sqrt(dx * dx + dy * dy + 1)
    n = np.stack([-dx * nz * .5 + .5, dy * nz * .5 + .5, nz * .5 + .5], -1)   # y para baixo (convenção OpenGL no three.js)
    return Image.fromarray(np.clip(n * 255, 0, 255).astype(np.uint8))

def process(path, name, size, nsize, outdir, info):
    img = Image.open(path).convert('RGB'); c = CFG.get(name, {})
    W, H = img.size
    if 'crop' in c:
        l, t, r, b = c['crop']; img = img.crop((int(l * W), int(t * H), int(r * W), int(b * H))); W, H = img.size
    note = []
    per = c.get('per')
    if per:
        a = np.asarray(img).astype(np.float32)
        x0, y0, x1, y1 = 0, 0, W, H
        if 'x' in per:
            p, s = period(a, 1); k = max(1, int(W // p)); L = int(round(k * p)); x0 = (W - L) // 2; x1 = x0 + L; note.append(f'px={p}({s:.2f})x{k}')
        if 'y' in per:
            p, s = period(a, 0); k = max(1, int(H // p))
            if c.get('even_y') and k > 1 and k % 2: k -= 1
            L = int(round(k * p)); y0 = (H - L) // 2; y1 = y0 + L; note.append(f'py={p}({s:.2f})x{k}')
        img = img.crop((x0, y0, x1, y1))
    img = img.resize((size, size), Image.LANCZOS)
    img = seam_blend(img, band=.07 if per else .12)
    alb = os.path.join(outdir, name + '.jpg'); img.save(alb, quality=QUALITY, optimize=True, progressive=True)
    nrm = make_normal(img, NORMAL_STRENGTH.get(name, NORMAL_STRENGTH['default']), nsize)
    nrm.save(os.path.join(outdir, name + '_n.jpg'), quality=max(70, QUALITY - 4), optimize=True)
    a = np.asarray(img).astype(np.float32); avg = a.reshape(-1, 3).mean(0)
    info[name] = dict(avg=[int(v) for v in avg], note=' '.join(note), kb=os.path.getsize(alb) // 1024)
    print(f'{name:18s} {" ".join(note):40s} {info[name]["kb"]} KB')

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('dst'); ap.add_argument('--size', type=int, default=1024); ap.add_argument('--nsize', type=int, default=512)
    ap.add_argument('--only', default=''); ap.add_argument('--quality', type=int, default=82)
    o = ap.parse_args(); QUALITY = o.quality; os.makedirs(o.dst, exist_ok=True); info = {}
    names = sorted(f[:-4] for f in os.listdir(o.src) if f.endswith('.png') and not f.startswith('sheet'))
    if o.only: names = [n for n in names if n in o.only.split(',')]
    for n in names:
        if n == 'rug_persian':
            im = Image.open(os.path.join(o.src, n + '.png')).convert('RGB').resize((o.size, o.size), Image.LANCZOS)
            im.save(os.path.join(o.dst, n + '.jpg'), quality=QUALITY + 4, optimize=True); info[n] = dict(note='sem repetição'); print(n, 'sem repetição'); continue
        process(os.path.join(o.src, n + '.png'), n, o.size, o.nsize, o.dst, info)
    json.dump(info, open(os.path.join(o.dst, '_info.json'), 'w'), indent=1)
