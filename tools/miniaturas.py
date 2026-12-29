#!/usr/bin/env python3
"""Miniaturas livianas de las fotos de la Vitrina, servidas desde la página (no gastan Supabase).
Uso: python3 tools/miniaturas.py vitrina.json [carpeta_cache]   (vitrina.json = respuesta de guest_vitrina)
Solo baja las fotos nuevas, borra las que ya no se usan y reescribe app/pv/lista.js."""
import json, sys, os, io, hashlib, urllib.request, concurrent.futures as cf
from PIL import Image, ImageOps
APP = os.environ.get('APP', 'app')   # APP=villago para VillaGo
OUT = os.path.join(os.path.dirname(__file__), '..', APP, 'pv')
def key(u):                      # mismo cálculo que tn() en app/vitrina.js
    h = 5381
    for c in u: h = (h * 33 ^ ord(c)) & 0xFFFFFFFF
    d = '0123456789abcdefghijklmnopqrstuvwxyz'; s = ''
    while h: h, r = divmod(h, 36); s = d[r] + s
    return s or '0'
def main():
    d = json.load(open(sys.argv[1])); cache = sys.argv[2] if len(sys.argv) > 2 else None; todo = {}
    for p in d['prod']:
        if p['photo_url']: todo[p['photo_url']] = 420
    for b in d['biz']:
        if b['logo_url']: todo[b['logo_url']] = 200
        if b['cover_url']: todo[b['cover_url']] = 760
    os.makedirs(OUT, exist_ok=True)
    keys = {key(u) for u in todo}; assert len(keys) == len(todo), 'claves repetidas'
    viejas = [f for f in os.listdir(OUT) if f.endswith('.webp')]
    if len(keys) < len(viejas) / 2: sys.exit('La lista llegó incompleta: no se cambia nada')
    malas = set()
    def one(it):
        u, w = it; f = os.path.join(OUT, key(u) + '.webp')
        if os.path.exists(f): return
        c = cache and os.path.join(cache, hashlib.md5(u.encode()).hexdigest()[:10])
        try:
            raw = open(c, 'rb').read() if c and os.path.exists(c) else urllib.request.urlopen(u, timeout=30).read()
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))); im.load()
        except Exception as e: print('sin miniatura:', u, e); malas.add(key(u)); return   # la app usa la original
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        m = min(im.size) if w < 700 else im.size[0]
        if m > w: im = im.resize((round(im.size[0] * w / m), round(im.size[1] * w / m)), Image.LANCZOS)
        im.save(f, 'WEBP', quality=68, method=5)
    with cf.ThreadPoolExecutor(8) as ex: list(ex.map(one, todo.items()))
    keys -= malas
    for f in os.listdir(OUT):
        if f.endswith('.webp') and f[:-5] not in keys: os.remove(os.path.join(OUT, f))
    open(os.path.join(OUT, 'lista.js'), 'w').write("window.MGPV=new Set('" + ' '.join(sorted(keys)) + "'.split(' '));\n")
    print(len(keys), 'miniaturas')
if __name__ == '__main__': main()
