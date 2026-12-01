"""Builds Kadr's photo-head packs from Google's GNM Head (Apache 2.0), via the web assets of XR Blocks (Apache 2.0).
In:  github.com/xrblocks/assets-gnm (gnm_head_web.bin, gnm_head_uvs.bin, gnm_samplers_web.bin)
     github.com/google/xrblocks samples/avatar_lab/gnm/FaceCorrespondence.js
Out: web/real/gnm.bin + gnm.json     head topology, UVs, skin weights, named expression shapes (Kadr and the forge)
     web/forge/vendor/gnm-fit.bin + .json   identity basis and the MediaPipe correspondence (the forge only)"""
import json, struct, sys, os, re, base64
import numpy as np
A = sys.argv[1] if len(sys.argv) > 1 else '/tmp/assets-gnm'
XR = sys.argv[2] if len(sys.argv) > 2 else '/tmp/xrb/samples/avatar_lab/gnm'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
K_ID = 40

def gnmw(path):
    b = open(path, 'rb').read(); hl = struct.unpack('<I', b[8:12])[0]; H = json.loads(b[12:12 + hl]); base = 12 + hl
    dt = {'float32': np.float32, 'int8': np.int8, 'uint8': np.uint8, 'uint16': np.uint16, 'int32': np.int32}
    S = {s['name']: np.frombuffer(b, dt[s['dtype']], s['byteLength'] // np.dtype(dt[s['dtype']]).itemsize, base + s['offset']).reshape(s.get('shape') or (-1,)) for s in H['sections']}
    return H['meta'], S
M, S = gnmw(f'{A}/gnm_head_web.bin'); MU, SU = gnmw(f'{A}/gnm_head_uvs.bin'); MS, SS = gnmw(f'{A}/gnm_samplers_web.bin')
N = M['numVertices']; T = S['template'].astype(np.float64)
IB = S['identity_basis'].reshape(M['identityDim'], N, 3); IS = S['identity_scales']
EB = S['expression_basis'].reshape(M['expressionDim'], N, 3); ES = S['expression_scales']

# ---- MediaPipe <-> GNM correspondence ----
src = open(f'{XR}/FaceCorrespondence.js').read()
packed = ''.join(re.findall(r"'([A-Za-z0-9+/=]+)'", src[src.index('const PACKED'):src.index('function decode')]))
cb = base64.b64decode(packed); C = int(re.search(r'const COUNT = (\d+)', src).group(1))
ref = np.frombuffer(cb, np.float32, C * 3, 0).reshape(C, 3); lms = np.frombuffer(cb, np.uint16, C, 5676); vts = np.frombuffer(cb, np.uint16, C, 6622); rig = np.frombuffer(cb, np.uint8, C, 7568)

# ---- named expressions: GNM's semantic sampler at the centre of each class ----
em = MS['expression']
def decode(classname):
    x = np.zeros(em['inputDim'] if 'inputDim' in em else em['layers'][0]['inputDim'], np.float64); x[em['latentDim'] + em['labels'].index(classname)] = 1
    for L in em['layers']:
        W = SS[L['weights']].astype(np.float64).reshape(L['inputDim'], L['outputDim']); bb = SS[L['bias']].astype(np.float64)
        x = x @ W + bb
        if L['activation'] == 'relu': x = np.maximum(x, 0)
    return x
def shape_of(e): return np.tensordot(e * ES, EB.astype(np.float64), axes=(0, 0))
names = M['expressionNames']; lf = [i for i, n in enumerate(names) if n.startswith('lower_face')]
# landmark helpers on the neutral head
def lm(i): return T[vts[list(lms).index(i)]] if i in list(lms) else None
def first(*ids):
    for i in ids:
        p = lm(i)
        if p is not None: return p
    raise SystemExit(f'none of {ids} in correspondence')
mouthY = (first(13, 12, 0)[1] + first(14, 15, 17)[1]) / 2
noseY = first(2, 94, 1)[1]
browY = first(105, 66, 52)[1]
y = T[:, 1]
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
upper = smooth(noseY - .005, noseY + .015, y)[:, None]; lower = 1 - upper
X = {}
for cls, key, mask in [('happy', 'smile', None), ('smile_wide', 'smileWide', None), ('corners_down', 'frown', None), ('surprise', 'browUp', upper), ('compress_face', 'browDown', upper),
                       ('squint', 'squint', upper), ('wink_left', 'blinkL', None), ('wink_right', 'blinkR', None), ('pucker', 'pucker', None), ('funneler', 'funnel', None),
                       ('stretch_face', 'stretch', lower), ('snarl', 'sneer', None), ('disgust', 'disgust', None), ('mouth_left', 'mouthL', None), ('mouth_right', 'mouthR', None), ('lips_roll_in', 'rollIn', None)]:
    d = shape_of(decode(cls)); X[key] = d * mask if mask is not None else d
# jaw open: rotate the lower-face landmarks about the jaw hinge and solve GNM's lower-face components for it
ears = [first(234, 127, 93), first(454, 356, 323)]; hinge = np.array([0, (ears[0][1] + ears[1][1]) / 2 - .01, min(ears[0][2], ears[1][2]) + .01])
th = np.radians(14); R = np.array([[1, 0, 0], [0, np.cos(th), np.sin(th)], [0, -np.sin(th), np.cos(th)]])
P0 = T[vts]; moving = (P0[:, 1] < mouthY - .002) & (P0[:, 2] > hinge[2] - .02); tgt = P0.copy(); tgt[moving] = (P0[moving] - hinge) @ R.T + hinge
D = np.stack([(EB[k][vts].astype(np.float64) * ES[k]).reshape(-1) for k in lf], 1)
lam = 1e-3 * np.trace(D.T @ D) / len(lf)
e = np.linalg.solve(D.T @ D + lam * np.eye(len(lf)), D.T @ (tgt - P0).reshape(-1)); ev = np.zeros(len(names)); ev[lf] = e
X['jawOpen'] = shape_of(ev)
print('mouthY', mouthY, 'jaw max disp', np.abs(X['jawOpen']).max(), {k: float(np.abs(v).max()) for k, v in X.items()})

# ---- Kadr runtime pack ----
blob = bytearray(); hdr = {'v': 1, 'license': 'Apache-2.0 (Google GNM Head 3.0, via XR Blocks assets)', 'n': N, 'nr': int(MU['numRenderVertices']), 'meta': {k: M[k] for k in ('jointNames', 'componentNames', 'materialNames')}, 'morphs': {}, 'q': 1e-5}
def put(a):
    off = len(blob); blob.extend(np.ascontiguousarray(a).tobytes()); blob.extend(b'\0' * ((-len(blob)) % 4)); return off
UT = SU['uv_triangles'].reshape(-1, 3).astype(np.int64).copy(); src_ = SU['uv_source'].astype(np.int64); MT = S['triangles'].reshape(-1, 3).astype(np.int64)
# the UV triangles must turn the same way as the model's own triangles, or half of them face inwards
key = {tuple(sorted(t)): t for t in MT}; flips = 0
for i, t in enumerate(UT):
    m = key.get(tuple(sorted(src_[t])))
    if m is None: continue
    a0 = list(src_[t]); r = a0.index(m[0]); rot = a0[r:] + a0[:r]
    if rot[1] != m[1]: UT[i] = UT[i][[0, 2, 1]]; flips += 1
print('flipped', flips, 'of', len(UT))
hdr['template'] = put(T.astype(np.float32)); hdr['uv'] = put(SU['vertex_uvs'].astype(np.float32)); hdr['uvSrc'] = put(SU['uv_source'].astype(np.uint16)); hdr['tris'] = put(UT.reshape(-1).astype(np.uint16)); hdr['ntris'] = int(len(UT))
hdr['material'] = put(S['material_id']); hdr['component'] = put(S['component_id']); hdr['region'] = put(S['region_id'])
W = S['skinning_weights'].reshape(4, N).T; hdr['skin'] = put(np.round(W * 255).astype(np.uint8)); hdr['joints'] = put(S['template_joints'].astype(np.float32))
hdr['lm'] = {'mouthY': float(mouthY), 'noseY': float(noseY), 'browY': float(browY)}
for k, d in X.items():
    nz = np.where(np.abs(d).max(1) > 2e-5)[0]; q = np.clip(np.round(d[nz] / 1e-5), -32767, 32767).astype(np.int16)
    hdr['morphs'][k] = {'n': int(len(nz)), 'i': put(nz.astype(np.uint16)), 'd': put(q)}
os.makedirs(f'{ROOT}/real', exist_ok=True); open(f'{ROOT}/real/gnm.bin', 'wb').write(bytes(blob)); json.dump(hdr, open(f'{ROOT}/real/gnm.json', 'w'), separators=(',', ':'))
print('runtime pack', len(blob) // 1024, 'KB')

# ---- forge fitting pack ----
blob = bytearray(); fh = {'v': 1, 'license': hdr['license'], 'k': K_ID, 'n': N, 'count': C}
fh['basis'] = put(np.ascontiguousarray(S['identity_basis'].reshape(M['identityDim'], -1)[:K_ID])); fh['scales'] = put(IS[:K_ID].astype(np.float32))
fh['jointBasis'] = put(S['joint_identity_basis'].reshape(M['identityDim'], -1)[:K_ID].astype(np.float32))
fh['reference'] = put(ref.astype(np.float32)); fh['landmarks'] = put(lms.astype(np.uint16)); fh['vertices'] = put(vts.astype(np.uint16)); fh['rigid'] = put(rig.astype(np.uint8))
os.makedirs(f'{ROOT}/forge/vendor/gnm', exist_ok=True); open(f'{ROOT}/forge/vendor/gnm/gnm-fit.bin', 'wb').write(bytes(blob)); json.dump(fh, open(f'{ROOT}/forge/vendor/gnm/gnm-fit.json', 'w'))
print('fit pack', len(blob) // 1024, 'KB')
