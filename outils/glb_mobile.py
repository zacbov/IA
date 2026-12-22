# outils/glb_mobile.py — copie allégée du modèle Humanoit pour le téléphone : textures réduites (2048 pour le corps, 512 pour les dents,
# 1024 pour les collants), JPEG quand il n'y a pas de transparence, animation Idle retirée. Géométrie et squelette inchangés.
# Usage : python3 glb_mobile.py Petite-01-animation_1.glb Petite-01-mobile.glb
# PARAMÈTRES MODIFIABLES : MAX (index d'image -> côté maximal en pixels).
# Copie « mobile » du modèle : textures réduites (JPEG si pas de transparence), animation Idle retirée.
import json, struct, io, sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
MAX = {4: 2048, 5: 2048, 6: 2048, 9: 512, 10: 512, 11: 512, 12: 1024, 13: 1024, 14: 1024}   # index d'image -> côté maximal
data = open(src, 'rb').read()
l = struct.unpack('<I', data[12:16])[0]; j = json.loads(data[20:20 + l]); off = 20 + l
bl = struct.unpack('<I', data[off:off + 4])[0]; bin_ = data[off + 8:off + 8 + bl]
bv = j['bufferViews']
j.pop('animations', None)
new_imgs = {}
for i, im in enumerate(j['images']):
    b = bv[im['bufferView']]; raw = bin_[b.get('byteOffset', 0):b.get('byteOffset', 0) + b['byteLength']]
    I = Image.open(io.BytesIO(raw)); I.load()
    m = MAX.get(i)
    if m and max(I.size) > m:
        k = m / max(I.size); I = I.resize((max(1, round(I.width * k)), max(1, round(I.height * k))), Image.LANCZOS)
    alpha = I.mode == 'RGBA' and I.getchannel('A').getextrema()[0] < 250
    out = io.BytesIO()
    if alpha: I.save(out, 'PNG', optimize=True); mime = 'image/png'
    else: I.convert('RGB').save(out, 'JPEG', quality=90, subsampling=0 if i in (6, 11, 14, 3) else 2); mime = 'image/jpeg'
    new_imgs[i] = (out.getvalue(), mime)
# reconstruit le binaire : copie de toutes les vues, images remplacées
img_views = {im['bufferView']: i for i, im in enumerate(j['images'])}
used = set()
for a in j['accessors']:
    if 'bufferView' in a: used.add(a['bufferView'])
    if 'sparse' in a: used.add(a['sparse']['indices']['bufferView']); used.add(a['sparse']['values']['bufferView'])
for im in j['images']: used.add(im['bufferView'])
for e in [x for x in j.get('extensions', {}).values()]: pass
nb = bytearray(); new_bv = []; remap = {}
for vi, b in enumerate(bv):
    if vi not in used: continue
    if vi in img_views: payload, mime = new_imgs[img_views[vi]]; j['images'][img_views[vi]]['mimeType'] = mime
    else: payload = bin_[b.get('byteOffset', 0):b.get('byteOffset', 0) + b['byteLength']]
    while len(nb) % 4: nb.append(0)
    nbv = {k: v for k, v in b.items() if k not in ('byteOffset', 'byteLength')}; nbv['byteOffset'] = len(nb); nbv['byteLength'] = len(payload)
    remap[vi] = len(new_bv); new_bv.append(nbv); nb += payload
j['bufferViews'] = new_bv
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
    if 'sparse' in a:
        for k in ('indices', 'values'): a['sparse'][k]['bufferView'] = remap[a['sparse'][k]['bufferView']]
for im in j['images']: im['bufferView'] = remap[im['bufferView']]
while len(nb) % 4: nb.append(0)
j['buffers'] = [{'byteLength': len(nb)}]
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(nb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(nb), 0x004E4942) + bytes(nb)
open(dst, 'wb').write(glb)
print('ok', round(len(glb) / 1e6, 1), 'Mo')
