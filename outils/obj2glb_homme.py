# outils/obj2glb_homme.py — convertit l'homme (OBJ en T-pose de l'archive « male bodybuilder ») en homme.glb pour avatar-partner.js :
# squelette (pelvis, spine, chest, neck, head, clavicle/upperarm/lowerarm/hand, thigh/calf/foot/ball, penis), poids calculés,
# TÊTE ANONYMISÉE (visage ramené sur un ellipsoïde, texture du visage remplacée par la peau), textures 2048 en JPEG.
# Usage : python3 obj2glb_homme.py dossier/model homme.glb   (le dossier contient bodybuilder.obj et textures/Diffuse.png, normal.png)
# PARAMÈTRES MODIFIABLES : TEX (taille des textures, variable d'environnement), positions des articulations (section « articulations »).
# Convertit l'homme (OBJ en T-pose) en .glb avec squelette + poids, tête anonymisée (sans visage), textures allégées.
# Usage : python3 -I obj2glb.py dossier_model sortie.glb
import sys, os, io, json, struct, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, out = sys.argv[1], sys.argv[2]
TEX = int(os.environ.get('TEX', '2048'))

# ---------- lecture OBJ ----------
V, VT, VN, F = [], [], [], []
mat = None
for line in open(os.path.join(src, 'bodybuilder.obj')):
    t = line.split()
    if not t: continue
    if t[0] == 'v': V.append([float(x) for x in t[1:4]])
    elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
    elif t[0] == 'vn': VN.append([float(x) for x in t[1:4]])
    elif t[0] == 'usemtl': mat = t[1]
    elif t[0] == 'f' and mat != 'rl':
        idx = [[int(c) - 1 if c else -1 for c in (p.split('/') + ['', ''])[:3]] for p in t[1:]]
        for k in range(1, len(idx) - 1): F.append((idx[0], idx[k], idx[k + 1]))
V = np.array(V); VT = np.array(VT); VN = np.array(VN)
print('triangles', len(F))

# ---------- articulations (repère du modèle, mètres, +Y haut, +Z devant, +X à SA gauche) ----------
body = V[4:]
def cs_arm(X):  # centre de la section du bras à l'abscisse X
    s = body[(np.abs(body[:, 0] - X) < 0.01) & (body[:, 1] > 1.2)]
    return np.array([X, (s[:, 1].min() + s[:, 1].max()) / 2, (s[:, 2].min() + s[:, 2].max()) / 2])
def cs_leg(Y):
    s = body[(np.abs(body[:, 1] - Y) < 0.01) & (body[:, 0] > 0.02) & (body[:, 0] < 0.4)]
    return np.array([(s[:, 0].min() + s[:, 0].max()) / 2, Y, (s[:, 2].min() + s[:, 2].max()) / 2])
def cs_mid(Y, w=0.12):
    s = body[(np.abs(body[:, 1] - Y) < 0.01) & (np.abs(body[:, 0]) < w)]
    return np.array([0, Y, (s[:, 2].min() + s[:, 2].max()) / 2])
J = {}
J['pelvis'] = cs_mid(1.02); J['spine'] = cs_mid(1.17); J['chest'] = cs_mid(1.36); J['neck'] = cs_mid(1.66, 0.08); J['head'] = cs_mid(1.75, 0.08)
J['head_end'] = np.array([0, 1.965, J['head'][2] + 0.01])
for s, sg in (('l', 1), ('r', -1)):
    M = lambda p: p * np.array([sg, 1, 1])
    J['upperarm_' + s] = M(cs_arm(0.2)); J['lowerarm_' + s] = M(cs_arm(0.45)); J['hand_' + s] = M(cs_arm(0.685)); J['hand_end_' + s] = M(cs_arm(0.84))
    J['clavicle_' + s] = M(np.array([0.035, J['upperarm_l' if False else 'chest'][1] + 0.2, J['chest'][2] + 0.03]))
    th = cs_leg(0.97); th[0] = 0.1; J['thigh_' + s] = M(th); J['calf_' + s] = M(cs_leg(0.57)); f = cs_leg(0.1); J['foot_' + s] = M(f)
    J['ball_' + s] = M(np.array([f[0] + 0.02, 0.03, f[2] + 0.13])); J['toe_end_' + s] = M(np.array([f[0] + 0.03, 0.02, f[2] + 0.21]))
J['penis'] = np.array([0, 0.985, 0.175]); J['penis_end'] = np.array([0, 0.865, 0.228])
for k in sorted(J): print(k, np.round(J[k], 3))

BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
         'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'penis']
PARENT = {'spine': 'pelvis', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'clavicle_l': 'chest', 'upperarm_l': 'clavicle_l', 'lowerarm_l': 'upperarm_l', 'hand_l': 'lowerarm_l',
          'clavicle_r': 'chest', 'upperarm_r': 'clavicle_r', 'lowerarm_r': 'upperarm_r', 'hand_r': 'lowerarm_r', 'thigh_l': 'pelvis', 'calf_l': 'thigh_l', 'foot_l': 'calf_l', 'ball_l': 'foot_l',
          'thigh_r': 'pelvis', 'calf_r': 'thigh_r', 'foot_r': 'calf_r', 'ball_r': 'foot_r', 'penis': 'pelvis'}
END = {'pelvis': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'head': 'head_end', 'clavicle_l': 'upperarm_l', 'upperarm_l': 'lowerarm_l', 'lowerarm_l': 'hand_l', 'hand_l': 'hand_end_l',
       'clavicle_r': 'upperarm_r', 'upperarm_r': 'lowerarm_r', 'lowerarm_r': 'hand_r', 'hand_r': 'hand_end_r', 'thigh_l': 'calf_l', 'calf_l': 'foot_l', 'foot_l': 'ball_l', 'ball_l': 'toe_end_l',
       'thigh_r': 'calf_r', 'calf_r': 'foot_r', 'foot_r': 'ball_r', 'ball_r': 'toe_end_r', 'penis': 'penis_end'}
BI = {b: i for i, b in enumerate(BONES)}

# ---------- tête anonymisée : on lisse le visage (plus de nez, d'yeux ni de bouche) ----------
Pn = V.copy()
adj = [set() for _ in range(len(V))]
for tri in F:
    a, b, c = tri[0][0], tri[1][0], tri[2][0]
    adj[a] |= {b, c}; adj[b] |= {a, c}; adj[c] |= {a, b}
hz = J['head'][2]
def smooth01(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
mask = smooth01(1.70, 1.745, V[:, 1]) * smooth01(hz - 0.03, hz + 0.03, V[:, 2])
# 1) le devant du visage est ramené sur un ellipsoïde lisse (visage de mannequin) ; crâne, oreilles et nuque restent
hv = V[(V[:, 1] > 1.70) & (np.abs(V[:, 0]) < 0.12)]
C = np.array([0.0, (1.69 + hv[:, 1].max()) / 2, (hv[:, 2].min() + hv[:, 2].max()) / 2 - 0.01])
R = np.array([0.093, (hv[:, 1].max() - 1.69) / 2, (hv[:, 2].max() - hv[:, 2].min()) / 2 - 0.012])
face = smooth01(1.685, 1.725, V[:, 1]) * smooth01(hz - 0.005, hz + 0.045, V[:, 2]) * smooth01(0.095, 0.07, np.abs(V[:, 0]))
dvec = (V - C) / R; rr = np.linalg.norm(dvec, axis=1, keepdims=True) + 1e-9
ell = C + dvec / rr * R
Pn = Pn + (ell - Pn) * face[:, None]
mask = np.maximum(mask, face)
# 2) puis un lissage pour fondre les bords
idx = np.where(mask > 0)[0]; nb = [np.array(sorted(adj[i])) for i in idx]
for it in range(30):
    newp = Pn.copy()
    for k, i in enumerate(idx):
        if len(nb[k]): newp[i] = Pn[i] + 0.5 * mask[i] * (Pn[nb[k]].mean(0) - Pn[i])
    Pn = newp
print('visage lissé :', len(idx), 'sommets')

# ---------- sommets uniques (position, uv, normale) ----------
key = {}; P, UV, N, SRC = [], [], [], []
I = []
for tri in F:
    for vi, ti, ni in tri:
        k = (vi, ti, ni)
        if k not in key:
            key[k] = len(P); P.append(Pn[vi]); UV.append(VT[ti] if ti >= 0 else [0, 0]); N.append(VN[ni] if ni >= 0 else [0, 1, 0]); SRC.append(vi)
        I.append(key[k])
P = np.array(P, dtype=np.float32); UV = np.array(UV, dtype=np.float32); N = np.array(N, dtype=np.float32); I = np.array(I, dtype=np.uint32)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
# normales recalculées sur la tête lissée
tri = I.reshape(-1, 3); fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
_, SRCa = np.unique(np.round(P.astype(np.float64), 5), axis=0, return_inverse=True); SRCa = SRCa.reshape(-1)   # cumul par POSITION : pas de couture (sommets en double)
acc = np.zeros((SRCa.max() + 1, 3), np.float32)
for c in range(3): np.add.at(acc, SRCa[tri[:, c]], fn)
accn = (acc / (np.linalg.norm(acc, axis=1, keepdims=True) + 1e-12))[SRCa]
hm = (mask[np.array(SRC)] > 0)[:, None]; N = np.where(hm, accn, N).astype(np.float32)
print('sommets', len(P))

# ---------- poids : régions + distance aux os ----------
def segdist(p, a, b):
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)
Q = V[np.array(SRC)]                      # positions d'origine (avant lissage)
x, y, z = Q.T; ax = np.abs(x); side = np.where(x >= 0, 'l', 'r')
D = {b: segdist(Q, J[b], J[END[b]]) for b in BONES}
W = np.zeros((len(Q), len(BONES)))
penis_axis = segdist(Q, J['penis'], J['penis_end'] + (J['penis_end'] - J['penis']) * 0.08)
for i in range(len(Q)):
    s = side[i]
    if ax[i] > 0.19 and y[i] > 1.22: allowed = ['clavicle_' + s, 'upperarm_' + s, 'lowerarm_' + s, 'hand_' + s] + (['chest'] if ax[i] < 0.27 else [])
    elif y[i] > 1.64 and ax[i] < 0.15: allowed = ['neck', 'head'] + (['chest'] if y[i] < 1.72 else [])
    elif penis_axis[i] < 0.032 and z[i] > 0.15 and y[i] < 1.0 and y[i] > 0.84: allowed = ['penis'] + (['pelvis'] if y[i] > 0.965 else [])
    elif y[i] < 0.93 and ax[i] > 0.012 and not (ax[i] < 0.07 and z[i] > 0.06 and y[i] > 0.84):
        allowed = ['thigh_' + s, 'calf_' + s, 'foot_' + s, 'ball_' + s] + (['pelvis'] if y[i] > 0.8 else [])
    else:
        allowed = ['pelvis', 'spine', 'chest', 'neck'] + (['clavicle_' + s] if y[i] > 1.38 else []) + (['upperarm_' + s] if ax[i] > 0.13 and y[i] > 1.3 else []) + (['thigh_' + s] if y[i] < 1.04 and ax[i] > 0.03 else [])
    d = np.array([D[b][i] for b in allowed]); w = 1.0 / (d ** 4 + 1e-7)
    if 'penis' in allowed: w[allowed.index('penis')] *= 40
    for b, ww in zip(allowed, w): W[i, BI[b]] = ww
top = np.argsort(-W, axis=1)[:, :4]
Wt = np.take_along_axis(W, top, 1); Wt[:, 2:] *= (Wt[:, 2:] > Wt[:, :1] * 0.02); Wt /= Wt.sum(1, keepdims=True)
JOINTS = top.astype(np.uint16); WEIGHTS = Wt.astype(np.float32)
print('poids ok ; os dominants :', {BONES[k]: int(v) for k, v in zip(*np.unique(top[:, 0], return_counts=True))})

# ---------- textures : tête sans visage (peau unie), allégées ----------
dif = Image.open(os.path.join(src, 'textures', 'Diffuse.png')).convert('RGB'); Wd, Hd = dif.size
nrm_path = os.path.join(os.path.dirname(os.path.dirname(src)), '..', 'textures', 'normal.png')
for cand in [os.path.join(src, 'textures', 'normal.png'), os.path.join(src, '..', '..', 'textures', 'normal.png')]:
    if os.path.exists(cand): nrm_path = cand; break
nrm = Image.open(nrm_path).convert('RGB').resize((Wd, Hd))
headm = Image.new('L', (Wd, Hd), 0); neckpx = []
dr = ImageDraw.Draw(headm)
uvpx = lambda uv: (uv[0] * Wd, (1 - uv[1]) * Hd)
for t in tri:
    yc = Q[t, 1].mean(); zc = Q[t, 2].mean(); m = max(smooth01(1.70, 1.745, yc), smooth01(1.655, 1.69, yc) * smooth01(0.0, 0.04, zc))   # tête + dessous du menton (barbe)
    if m > 0: dr.polygon([uvpx(UV[k]) for k in t], fill=int(255 * m))
    elif 1.58 < yc < 1.66 and Q[t, 2].mean() > 0.0: neckpx.append(np.mean([uvpx(UV[k]) for k in t], 0))
headm = headm.filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.GaussianBlur(5))
arr = np.array(dif).astype(np.float32)
cols = np.array([arr[int(min(Hd - 1, max(0, py))), int(min(Wd - 1, max(0, px)))] for px, py in neckpx]) if neckpx else np.array([[190, 140, 110]])
skin = np.median(cols, 0); print('teinte de peau', skin.round())
noise = np.array(Image.effect_noise((Wd, Hd), 6)).astype(np.float32)[..., None] - 128
fill = np.clip(skin[None, None, :] * (1 + noise / 900.0), 0, 255)
m = (np.array(headm).astype(np.float32) / 255)[..., None]
arr = arr * (1 - m) + fill * m
dif2 = Image.fromarray(arr.astype(np.uint8))
narr = np.array(nrm).astype(np.float32); narr = narr * (1 - m) + np.array([128, 128, 255], np.float32) * m
nrm2 = Image.fromarray(narr.astype(np.uint8))
def jpg(im, q):
    im = im.resize((TEX, TEX), Image.LANCZOS) if max(im.size) > TEX else im
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q); return b.getvalue()
dif_b, nrm_b = jpg(dif2, 88), jpg(nrm2, 92)
dif2.resize((512, 512)).save(os.path.join(os.path.dirname(out), 'apercu_texture.jpg'))

# ---------- écriture GLB ----------
buf = bytearray(); views = []; accs = []
def add(data, target=None):
    while len(buf) % 4: buf.append(0)
    off = len(buf); buf.extend(data); v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
    if target: v['target'] = target
    views.append(v); return len(views) - 1
def acc(arr, ctype, typ, target=None, minmax=False):
    vi = add(arr.tobytes(), target); a = {'bufferView': vi, 'componentType': ctype, 'count': len(arr), 'type': typ}
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
aP = acc(P, 5126, 'VEC3', 34962, True); aN = acc(N, 5126, 'VEC3', 34962); aT = acc(np.c_[UV[:, 0], 1 - UV[:, 1]].astype(np.float32), 5126, 'VEC2', 34962)
aJ = acc(JOINTS, 5123, 'VEC4', 34962); aW = acc(WEIGHTS, 5126, 'VEC4', 34962); aI = acc(I, 5125, 'SCALAR', 34963)
ibm = np.zeros((len(BONES), 16), np.float32)
for i, b in enumerate(BONES):
    m4 = np.eye(4, dtype=np.float32); m4[:3, 3] = -J[b]; ibm[i] = m4.T.reshape(-1)   # colonne par colonne
aIBM = acc(ibm, 5126, 'MAT4')
vD = add(dif_b); vN = add(nrm_b)
nodes = [{'name': 'Homme', 'children': [1, 2]}, {'name': 'Homme_corps', 'mesh': 0, 'skin': 0}]
bone_node = {}
for b in BONES: bone_node[b] = 2 + len(bone_node)
for b in BONES:
    p = PARENT.get(b); t = J[b] - (J[p] if p else 0)
    n = {'name': b, 'translation': [float(v) for v in t]}
    ch = [bone_node[c] for c in BONES if PARENT.get(c) == b]
    if ch: n['children'] = ch
    nodes.append(n)
G = {'asset': {'version': '2.0', 'generator': 'obj2glb.py (avatar RP)'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes,
     'meshes': [{'name': 'Homme_corps', 'primitives': [{'attributes': {'POSITION': aP, 'NORMAL': aN, 'TEXCOORD_0': aT, 'JOINTS_0': aJ, 'WEIGHTS_0': aW}, 'indices': aI, 'material': 0}]}],
     'skins': [{'joints': [bone_node[b] for b in BONES], 'inverseBindMatrices': aIBM, 'skeleton': bone_node['pelvis']}],
     'materials': [{'name': 'Peau homme', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.58}, 'normalTexture': {'index': 1, 'scale': 0.8}}],
     'textures': [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
     'images': [{'bufferView': vD, 'mimeType': 'image/jpeg'}, {'bufferView': vN, 'mimeType': 'image/jpeg'}],
     'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': 0}],
     'extras': {'joints': {k: [float(v) for v in J[k]] for k in J}, 'height': float(body[:, 1].max()), 'mouth': [0.0, 1.80, float(J['head'][2] + 0.1)]}}
while len(buf) % 4: buf.append(0)
G['buffers'][0]['byteLength'] = len(buf)
js = json.dumps(G, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)
open(out, 'wb').write(glb); print('écrit', out, round(len(glb) / 1e6, 1), 'Mo')
