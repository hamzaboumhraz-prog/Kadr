"""Builds web/real/mh.bin + mh.json: Kadr's realistic body library from MakeHuman (all assets CC0).
Input: a checkout of github.com/makehumancommunity/makehuman (makehuman/data).
Output: base mesh (metres), sparse shape targets, 25-bone skin weights mapped to Kadr's rig, joint vertex lists."""
import json, sys, os, struct, collections, re
import numpy as np
D = sys.argv[1] if len(sys.argv) > 1 else '/tmp/mh/makehuman/data'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'web', 'real')
os.makedirs(OUT, exist_ok=True)
S = 0.1  # MakeHuman works in decimetres

V, VT, G, GT, g = [], [], collections.defaultdict(list), collections.defaultdict(list), None
for line in open(f'{D}/3dobjs/base.obj'):
    if line.startswith('v '): V.append(list(map(float, line.split()[1:4])))
    elif line.startswith('vt '): VT.append(list(map(float, line.split()[1:3])))
    elif line.startswith('g '): g = line.split()[1]
    elif line.startswith('f '):
        t = line.split()[1:]; G[g].append([int(x.split('/')[0]) - 1 for x in t]); GT[g].append([int(x.split('/')[1]) - 1 if '/' in x and x.split('/')[1] else 0 for x in t])
V = np.array(V, dtype=np.float64) * S
N = len(V)

def read_target(path):
    idx, d = [], []
    for line in open(path):
        if not line.strip() or line[0] == '#': continue
        p = line.split(); idx.append(int(p[0])); d.append([float(p[1]) * S, float(p[2]) * S, float(p[3]) * S])
    return np.array(idx, dtype=np.int64), np.array(d, dtype=np.float64).reshape(-1, 3)

T = []
for sex in ('female', 'male'):
    for mu in ('min', 'average', 'max'):
        for we in ('min', 'average', 'max'):
            T.append((f'u-{sex}-{mu}m-{we}w', f'{D}/targets/macrodetails/universal-{sex}-young-{mu}muscle-{we}weight.target'))
for m in ('shoulder-dist', 'waist-circ', 'hips-circ', 'bust-circ', 'upperarm-circ', 'thigh-circ', 'neck-circ', 'upperleg-height', 'lowerleg-height', 'napetowaist-dist'):
    for s in ('incr', 'decr'): T.append((f'{m}-{s}', f'{D}/targets/measure/measure-{m}-{s}.target'))
for s in ('incr', 'decr'): T.append((f'belly-{s}', f'{D}/targets/stomach/stomach-pregnant-{s}.target'))
for h in ('oval', 'round', 'square', 'triangular', 'rectangular', 'diamond'): T.append((f'head-{h}', f'{D}/targets/head/head-{h}.target'))
for s in ('incr', 'decr'): T.append((f'headfat-{s}', f'{D}/targets/head/head-fat-{s}.target'))

# ---- bones: MakeHuman's 163 are folded into the joints Kadr animates ----
sk = json.load(open(f'{D}/rigs/default.mhskel'))
J = sk['joints']
def jpos(name): return V[J[name]].mean(0)
W = json.load(open(f'{D}/rigs/{sk["weights_file"]}'))['weights']
mouthY = np.mean([jpos(f'{b}____head')[1] for b in sk['bones'] if b.startswith('oris')])
def group(b):
    side = b[-1] if b.endswith(('.L', '.R')) else ''
    if b in ('root', 'spine05', 'pelvis.L', 'pelvis.R'): return 'pelvis'
    if b.startswith(('spine', 'clavicle', 'breast', 'shoulder01')): return 'spine'
    if b.startswith('neck'): return 'neck'
    if b.startswith(('upperarm',)): return 'ua' + side
    if b.startswith(('lowerarm', 'wrist', 'metacarpal', 'finger')): return 'fa' + side
    if b.startswith('upperleg'): return 'th' + side
    if b.startswith(('lowerleg', 'foot', 'toe')): return 'sh' + side
    if b == 'jaw' or b.startswith('tongue'): return 'jaw'
    if b.startswith('oris') and jpos(f'{b}____head')[1] < mouthY - .002: return 'jaw'
    if b.startswith('orbicularis03'): return 'lid' + side
    if b.startswith('oculi01'): return 'brow' + side
    if b.startswith('risorius'): return 'corner' + side
    return 'head'
GROUPS = ['pelvis', 'spine', 'neck', 'head', 'jaw', 'lidL', 'lidR', 'browL', 'browR', 'cornerL', 'cornerR', 'uaL', 'faL', 'uaR', 'faR', 'thL', 'shL', 'thR', 'shR']
acc = [collections.defaultdict(float) for _ in range(N)]
for b, lst in W.items():
    gi = GROUPS.index(group(b))
    for vi, w in lst: acc[vi][gi] += w
BI = np.zeros((N, 4), np.uint8); BW = np.zeros((N, 4), np.uint8)
for i, a in enumerate(acc):
    top = sorted(a.items(), key=lambda kv: -kv[1])[:4]
    if not top: top = [(GROUPS.index('pelvis'), 1.0)]
    s = sum(w for _, w in top); ws = [w / s for _, w in top]
    q = [int(round(w * 255)) for w in ws]; q[0] += 255 - sum(q)
    for k, (gi, _) in enumerate(top): BI[i, k] = gi; BW[i, k] = q[k]

JN = {  # pivot joints Kadr needs, as vertex lists so they follow every shape change
    'hipL': 'upperleg01.L____head', 'hipR': 'upperleg01.R____head', 'spine': 'spine04____head', 'neck': 'neck01____head', 'head': 'head____head',
    'jaw': 'jaw____head', 'lidL': 'orbicularis03.L____head', 'lidR': 'orbicularis03.R____head', 'browL': 'oculi01.L____head', 'browR': 'oculi01.R____head',
    'cornerL': 'risorius03.L____head', 'cornerR': 'risorius03.R____head', 'eyeL': 'eye.L____head', 'eyeR': 'eye.R____head',
    'shL': 'upperarm01.L____head', 'shR': 'upperarm01.R____head', 'elL': 'lowerarm01.L____head', 'elR': 'lowerarm01.R____head',
    'wrL': 'wrist.L____head', 'wrR': 'wrist.R____head', 'kneeL': 'lowerleg01.L____head', 'kneeR': 'lowerleg01.R____head',
    'ankL': 'foot.L____head', 'ankR': 'foot.R____head', 'headTop': 'head____tail'}
joints = {k: J[v] for k, v in JN.items()}

blob = bytearray(); hdr = {'v': 1, 'license': 'CC0 (MakeHuman base mesh, targets, rig weights)', 'groups': GROUPS, 'joints': joints, 'targets': [], 'faces': {}}
def put(arr):
    off = len(blob); b = arr.tobytes(); blob.extend(b); pad = (-len(blob)) % 4; blob.extend(b'\0' * pad); return off
hdr['n'] = N; hdr['pos'] = put(V.astype(np.float32))
hdr['bi'] = put(BI); hdr['bw'] = put(BW)
for name in ('body', 'helper-skirt', 'helper-hair', 'helper-l-eye', 'helper-r-eye', 'helper-tights', 'helper-upper-teeth', 'helper-lower-teeth'):
    F = np.array(G[name], dtype=np.uint16); hdr['faces'][name] = {'off': put(F), 'n': len(F), 'uv': put(np.array(GT[name], dtype=np.uint16))}
hdr['vt'] = put(np.array(VT, dtype=np.float32)); hdr['nvt'] = len(VT)
Q = 1e-5
for key, path in T:
    idx, d = read_target(path)
    if len(idx) == 0: hdr['targets'].append({'k': key, 'n': 0, 'i': 0, 'd': 0}); continue
    q = np.clip(np.round(d / Q), -32767, 32767).astype(np.int16)
    hdr['targets'].append({'k': key, 'n': int(len(idx)), 'i': put(idx.astype(np.uint16)), 'd': put(q)})
hdr['q'] = Q
open(os.path.join(OUT, 'mh.bin'), 'wb').write(bytes(blob))
json.dump(hdr, open(os.path.join(OUT, 'mh.json'), 'w'), separators=(',', ':'))
print('bin', len(blob) // 1024, 'KB; targets', len(T), '; json', os.path.getsize(os.path.join(OUT, 'mh.json')) // 1024, 'KB')
print('mouthY', mouthY, 'groups used', collections.Counter(GROUPS[b] for b in BI[:13380, 0]))
