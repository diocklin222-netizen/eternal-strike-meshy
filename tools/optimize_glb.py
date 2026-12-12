#!/usr/bin/env python3
"""Reduz o tamanho de um GLB do Meshy recomprimindo a textura (a geometria e o rig não mudam).

Uso:  python3 tools/optimize_glb.py entrada.glb saida.glb [--quality 88] [--max-size 2048]
Requer Pillow (pip install pillow).
"""
import argparse, io, json, struct
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('dst')
ap.add_argument('--quality', type=int, default=88)
ap.add_argument('--max-size', type=int, default=2048)
a = ap.parse_args()

raw = open(a.src, 'rb').read()
assert raw[:4] == b'glTF', 'não é um GLB'
off, js, bn = 12, None, None
while off < len(raw):
    n, t = struct.unpack('<II', raw[off:off + 8]); d = raw[off + 8:off + 8 + n]
    if t == 0x4E4F534A: js = json.loads(d)
    elif t == 0x004E4942 and bn is None: bn = d
    off += 8 + n

views = js['bufferViews']; blobs = []
img_views = {im['bufferView']: im for im in js.get('images', []) if 'bufferView' in im}
for i, v in enumerate(views):
    o = v.get('byteOffset', 0); b = bn[o:o + v['byteLength']]
    if i in img_views:
        im = Image.open(io.BytesIO(b)).convert('RGB')
        if max(im.size) > a.max_size:
            s = a.max_size / max(im.size); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        out = io.BytesIO(); im.save(out, 'JPEG', quality=a.quality, optimize=True, progressive=True, subsampling=0)
        b = out.getvalue(); img_views[i]['mimeType'] = 'image/jpeg'
    blobs.append(b)

pos = bytearray()
for v, b in zip(views, blobs):
    while len(pos) % 4: pos.append(0)
    v['byteOffset'] = len(pos); v['byteLength'] = len(b); pos += b
while len(pos) % 4: pos.append(0)
js['buffers'][0]['byteLength'] = len(pos)
jb = json.dumps(js, separators=(',', ':')).encode()
while len(jb) % 4: jb += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(pos)) + struct.pack('<II', len(jb), 0x4E4F534A) + jb + struct.pack('<II', len(pos), 0x004E4942) + bytes(pos)
open(a.dst, 'wb').write(glb)
print(f'{a.src}: {len(raw)/1e6:.2f} MB -> {a.dst}: {len(glb)/1e6:.2f} MB')
