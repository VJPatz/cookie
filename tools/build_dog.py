"""Build assets/models/cookie.glb from the CC BY base mesh (see CREDITS.txt).

Usage: python3 tools/build_dog.py <source.glb> assets/models/cookie.glb
Needs: numpy scipy opencv-python fast-simplification
Re-rigs the mesh on a clean sagittal skeleton, adds a blink morph, grades the texture
to a pale honey coat, turns the adult into a puppy and writes per-vertex coat data (length + combing direction).
"""
import io, json, struct, sys
import cv2, numpy as np, fast_simplification
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

def load(f):
    d=open(f,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); b=d[28+n:]
    T={5120:'i1',5121:'u1',5122:'i2',5123:'u2',5125:'u4',5126:'f4'}; C={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); dt=np.dtype('<'+T[a['componentType']]); c=C[a['type']]; st=v.get('byteStride',0) or dt.itemsize*c
        x=np.ndarray((a['count'],c),dt,b,o,(st,dt.itemsize)).copy()
        if a.get('normalized'): x=x.astype('f4')/np.iinfo(dt).max
        return x
    return j,b,acc

SRC, OUT = sys.argv[1:3]
S = 0.26                       # source units -> metres
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---------------------------------------------------------------- source
j, b, acc = load(SRC)
prim = j['meshes'][0]['primitives'][0]; A = prim['attributes']
P, UV, J, W = acc(A['POSITION']), acc(A['TEXCOORD_0']), acc(A['JOINTS_0']), acc(A['WEIGHTS_0'])
I = acc(prim['indices']).reshape(-1, 3).astype(int)
names = [j['nodes'][n]['name'] for n in j['skins'][0]['joints']]
v = j['bufferViews'][j['images'][0]['bufferView']]; o = v.get('byteOffset', 0)
tex = cv2.imdecode(np.frombuffer(b[o:o + v['byteLength']], 'u1'), 1)
def old(*ns): return sum((W * (J == names.index(n))).sum(1) for n in ns)

# welded topology (texture seams split vertices)
u, inv = np.unique(np.round(P, 4), axis=0, return_inverse=True); inv = inv.ravel(); n = len(u)
F = inv[I]; E = np.r_[F[:, :2], F[:, 1:], F[:, [2, 0]]]
adj = coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); adj.data[:] = 1
lap = diags(1 / np.maximum(adj.sum(1).A1 if hasattr(adj.sum(1), 'A1') else np.asarray(adj.sum(1)).ravel(), 1)) @ adj
_, comp = connected_components(adj, False); main = comp == np.bincount(comp).argmax()
def weld(x): c = np.bincount(inv, minlength=n); return np.stack([np.bincount(inv, x[:, k], n) / c for k in range(x.shape[1])], 1)

# ---------------------------------------------------------------- face paint: no scowl shadows, thin soft lips
h, w = tex.shape[:2]
yy, xx = np.mgrid[:h, :w]; uu, vv = xx / w, yy / h
face = cv2.GaussianBlur(((uu > .715) & (uu < .895) & (vv > .325) & (vv < .585)).astype('f4'), (0, 0), 14)
t_ = tex.astype('f4'); lum_ = t_.mean(2)
navy = ((lum_ < 70) & (uu > .69) & (uu < .81) & (vv > .31) & (vv < .60)).astype('u1')
nose = (uu < .762) & (vv > .405) & (vv < .497)
pos3 = np.zeros((h, w, 3), 'f4') # adult position of every face texel, to tell nose leather from lip
for t in I[(P[I][:, :, 2] > 2.1).all(1) & (P[I][:, :, 1] > 1.9).all(1) & (old('Neck3.002_10')[I] < .4).all(1) & (np.ptp(UV[I], 1) < .06).all(1)]:
    cv2.fillConvexPoly(pos3, np.round(UV[t] * [w, h]).astype('i4'), P[t].mean(0).tolist()); cv2.polylines(pos3, [np.round(UV[t] * [w, h]).astype('i4')], True, P[t].mean(0).tolist(), 3)
under = (navy > 0) & (pos3[..., 1] > 0) & (pos3[..., 1] < 2.165) & (np.abs(pos3[..., 0]) > .006) & (pos3[..., 2] > 2.22)
print('lip texels', under.sum())
jp = np.zeros((h, w), 'u1'); jw = old('Neck3.002_10')
for t in I[(jw[I] > .5).all(1) & (np.ptp(UV[I], 1) < .06).all(1)]: cv2.fillConvexPoly(jp, np.round(UV[t] * [w, h]).astype('i4'), 1); cv2.polylines(jp, [np.round(UV[t] * [w, h]).astype('i4')], True, 1, 3)
lipdark = ((lum_ < 75) & (np.ptp(tex.astype('i4'), 2) < 45)).astype('u1') * jp
red = cv2.morphologyEx((tex[..., 2].astype('i4') - tex[..., 1] > 45).astype('u1'), cv2.MORPH_OPEN, np.ones((5, 5)))
chin = lipdark * (1 - cv2.dilate(red, np.ones((19, 19))))
lipbrown = cv2.GaussianBlur(cv2.dilate(chin, np.ones((5, 5))).astype('f4'), (0, 0), 2)[..., None]; t_ = t_ * (1 - lipbrown) + np.array([26, 30, 42], 'f4') * lipbrown
lipfur = under.astype('f4')
philtrum = cv2.GaussianBlur(cv2.dilate(under.astype('u1'), np.ones((5, 5))).astype('f4'), (0, 0), 2.5)[..., None]
cream = np.array([112, 158, 186], 'f4') + np.array([46, 34, 24], 'f4') * np.maximum(sm(.80, .755, uu), .8 * sm(.05, .012, abs(vv - .4515)) * sm(.90, .84, uu))[..., None].astype('f4')
fur = np.where((navy == 0)[..., None], 1., 0.).astype('f4') * face[..., None]
flat = cream * (.93 + .07 * (lum_ / np.maximum(cv2.GaussianBlur(lum_, (0, 0), 12), 20)))[..., None]
t_ = t_ * (1 - fur * .85) + flat * fur * .85
warm = navy.astype('f4') * ~nose; warm = cv2.GaussianBlur(warm, (0, 0), 3)[..., None]; t_ = t_ * (1 - warm) + (lum_[..., None] * np.array([.62, .62, .66], 'f4') + 6) * warm
t_ = t_ * (1 - philtrum) + cream * philtrum
tex = np.clip(t_, 0, 255).astype('u1')
hs = cv2.cvtColor(tex, cv2.COLOR_BGR2HSV); body = cv2.erode(((hs[..., 0] > 9) & (hs[..., 0] < 36) & (hs[..., 2] > 95)).astype('u1'), np.ones((3, 3)))
body = cv2.GaussianBlur(body.astype('f4'), (0, 0), 3)[..., None] * (1 - face[..., None]) # seam lines would show through the coat as scratches
tex = np.clip(tex * (1 - body) + cv2.medianBlur(tex, 61).astype('f4') * body, 0, 255).astype('u1')

# ---------------------------------------------------------------- texture classes
px = lambda uv: tex[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]
blur = cv2.GaussianBlur(tex, (0, 0), 5); hsv = cv2.cvtColor(blur, cv2.COLOR_BGR2HSV).astype('f4')
tan = sm(6, 11, hsv[..., 0]) * (1 - sm(30, 40, hsv[..., 0])) * sm(60, 115, hsv[..., 2])
vtan = tan[np.clip((UV[:, 1] * h).astype(int), 0, h - 1), np.clip((UV[:, 0] * w).astype(int), 0, w - 1)]
eyeuv = np.array([[.683, .483], [.302, .762]])
eye = np.min(np.linalg.norm(UV[:, None] - eyeuv, axis=2), 1) < .045
eye &= (P[:, 1] > 2.3) & (P[:, 2] > 1.85)
eyeT = eye[I].all(1)

# ---------------------------------------------------------------- skeleton (source units)
B = [  # name, parent, (x, y, z)
 ('pelvis', None, (0, 1.75, -.95)), ('spine', 'pelvis', (0, 1.85, -.35)), ('chest', 'spine', (0, 1.85, .35)),
 ('neck', 'chest', (0, 1.95, 1.15)), ('neck2', 'neck', (0, 2.15, 1.45)), ('head', 'neck2', (0, 2.35, 1.75)), ('jaw', 'head', (0, 2.2, 1.85)),
 ('tail0', 'pelvis', (0, 1.95, -1.32)), ('tail1', 'tail0', (0, 1.8, -1.6)), ('tail2', 'tail1', (0, 1.66, -1.85)), ('tail3', 'tail2', (0, 1.6, -2.1)), ('tail4', 'tail3', (0, 1.6, -2.35)), ('tail5', 'tail4', (0, 1.65, -2.6))]
for s, k in ((1, 'L'), (-1, 'R')):
    B += [(f'ear{k}', 'head', (s * .3, 2.68, 1.74)), (f'earTip{k}', f'ear{k}', (s * .42, 2.45, 1.8)),
          (f'upperF{k}', 'chest', (s * .43, 1.6, 1.12)), (f'lowerF{k}', f'upperF{k}', (s * .43, 1.02, .82)), (f'pawF{k}', f'lowerF{k}', (s * .42, .27, 1.02)),
          (f'upperH{k}', 'pelvis', (s * .42, 1.6, -1.0)), (f'lowerH{k}', f'upperH{k}', (s * .44, 1.12, -.76)), (f'hock{k}', f'lowerH{k}', (s * .43, .56, -1.4)), (f'pawH{k}', f'hock{k}', (s * .45, .17, -1.24))]
bi = {q[0]: i for i, q in enumerate(B)}; Bp = np.array([q[2] for q in B], float)

# ---------------------------------------------------------------- weights
X = P.astype(float); w2 = np.zeros((len(P), len(B)))
def chain(mass, bones, pts, soft):
    """Spread `mass` over a bone chain; each joint blends across `soft` units along the limb."""
    pts = np.array(pts, float); rest = np.ones(len(X))
    for a in range(len(bones) - 1, 0, -1):
        t = pts[a] - pts[a - 1]; t2 = (pts[a + 1] - pts[a]) if a + 1 < len(pts) else t
        d = t / np.linalg.norm(t) + t2 / np.linalg.norm(t2); d /= np.linalg.norm(d)
        k = sm(-soft[a], soft[a], (X - pts[a]) @ d); w2[:, bi[bones[a]]] += mass * rest * k; rest = rest * (1 - k)
    w2[:, bi[bones[0]]] += mass * rest
J_ = lambda q: Bp[bi[q]]
body = old('GLTF_created_0_rootJoint', 'Body_43', 'Back_38', 'Torso_23', 'Torso2_22', 'Torso3_15', 'Neck1_14', 'Neck2_13', 'BackShoulder.L_27', 'BackShoulder.R_31')
for s, k, F_, H_ in ((1, 'L', ('FrontShoulder.L_18', 'FrontUpperLeg.L_17', 'FrontLowerLeg.L_16', 'IKFrontLeg.L_47', 'FF.L_46'), ('BackLeg.L_26', 'BackUpperLeg.L_25', 'BackLowerLeg.L_24', 'IKBackLeg.L_45', 'FFB.L_44')),
                      (-1, 'R', ('FrontShoulder.R_21', 'FrontUpperLeg.R_20', 'FrontLowerLeg.R_19', 'IKFrontLeg.R_51', 'FF.R_50'), ('BackLeg.R_30', 'BackUpperLeg.R_29', 'BackLowerLeg.R_28', 'IKBackLeg.R_49', 'FFB.R_48'))):
    claw = old('neutral_bone_52') * (X[:, 0] * s > 0)
    f = old(*F_); keep = 1 - .92 * sm(1.35, 1.95, X[:, 1]); body = body + f * (1 - keep)
    chain(f * keep + claw * (X[:, 2] > 0), [f'upperF{k}', f'lowerF{k}', f'pawF{k}'], [J_(f'upperF{k}'), J_(f'lowerF{k}'), J_(f'pawF{k}'), (s * .45, .08, 1.35)], [0, .16, .12])
    f = old(*H_); keep = (1 - .95 * sm(1.45, 2.0, X[:, 1])) * (.25 + .75 * sm(.08, .3, X[:, 0] * s)); body = body + f * (1 - keep)
    chain(f * keep + claw * (X[:, 2] < 0), [f'upperH{k}', f'lowerH{k}', f'hock{k}', f'pawH{k}'], [J_(f'upperH{k}'), J_(f'lowerH{k}'), J_(f'hock{k}'), J_(f'pawH{k}'), (s * .5, .06, -.95)], [0, .24, .1, .1])
    dot = '.' + k; e1 = sum(old(q) for q in names if q.startswith(('Ear1' + dot, 'Ear2' + dot))); e2 = sum(old(q) for q in names if q.startswith(('Ear3' + dot, 'Ear4' + dot)))
    w2[:, bi[f'ear{k}']] += e1; w2[:, bi[f'earTip{k}']] += e2
nk = old('Neck3_12'); body = body + nk * .5; w2[:, bi['head']] += nk * .5 + old('Head_1', 'Neck3.001_11', 'Object_18')
w2[:, bi['jaw']] += old('Neck3.002_10')
sp = ['pelvis', 'spine', 'chest', 'neck', 'neck2']; chain(body, sp, [J_(q) for q in sp] + [J_('head')], [0, .35, .35, .3, .2])
tb = [f'tail{i}' for i in range(6)]
chain(sum(old(q) for q in names if q.startswith('Tail')), tb, [J_(q) for q in tb] + [(0, 1.76, -2.88)], [0] + [.13] * 5)
Ww = weld(w2); q = Ww.copy(); mouthy = weld((1 - vtan)[:, None])[:, 0] > .4
for it in range(8): q = np.where((main & ~mouthy)[:, None], .5 * q + .5 * (lap @ q), q)
Ww = q / q.sum(1, keepdims=True)

# ---------------------------------------------------------------- shape: melt the blocky belly and throat facets
uh = u.copy(); hd = Ww[:, [bi['head'], bi['jaw'], bi['earL'], bi['earR'], bi['earTipL'], bi['earTipR']]].sum(1); pw = Ww[:, [i for i, q in enumerate(B) if q[0][:3] in ('paw', 'hoc')]].sum(1)
ed = np.min([np.linalg.norm(uh - [s * .157, 2.453, 2.117], axis=1) for s in (1, -1)], 0)
brow = main * (1 - sm(.20, .36, ed)) * .9
k = np.maximum(brow, main * (1 - sm(.1, .5, hd)) * (1 - sm(.05, .3, pw)) * .6)[:, None]
for it in range(14): uh = uh + k * (lap @ uh - uh)
for it in range(110): uh = uh + (main * (1 - sm(.15, .32, ed)) * .9)[:, None] * (lap @ uh - uh) # old sockets melt away
X = uh[inv]

# ---------------------------------------------------------------- blink morph
D = np.zeros_like(X); eyes = []
for s in (1, -1):
    e = eye & (X[:, 0] * s > 0); pe = X[e]; M = np.c_[2 * pe, np.ones(len(pe))]; c = np.linalg.lstsq(M, (pe ** 2).sum(1), rcond=None)[0]; r = np.sqrt(c[3] + c[:3] @ c[:3])
    lo, hi = pe.min(0), pe.max(0); mid = (lo + hi) / 2; eyes.append((mid, c[:3], r)); print('eye', s, e.sum(), lo.round(3), hi.round(3), 'sphere', c[:3].round(3), r.round(3))
    half = (hi - lo) / 2
    near = ~eye & main[inv] & (np.linalg.norm(X - mid, axis=1) < .2)
    y = X[near, 1]; zc = (X[near, 2] - mid[2]) / max(half[2], 1e-3)
    ylow = mid[1] - half[1] * .75
    dist = np.linalg.norm((X[near] - mid) / np.array([1, 1, 1]), axis=1)
    up = sm(-.05, .1, (y - ylow) / half[1]); fall = 1 - sm(.085, .16, dist)
    ny = y + (ylow - y) * up * fall; q = X[near].copy(); q[:, 1] = ny
    # the lid slides over the eyeball instead of jutting out like a shelf
    dd, nn = cKDTree(X[e][:, :2]).query(q[:, :2]); zs = X[e][nn, 2] + .007 - .5 * dd; m = up * fall; q[:, 2] = X[near, 2] * (1 - m) + zs * m
    D[near] = q - X[near]; D[e, 1] = (lo[1] + half[1] * .3 - X[e, 1]) * .8; D[e, 2] = -.06; D[e, 0] = -s * .02

# ---------------------------------------------------------------- tongue morphs: hang out over the lip / flick up over the nose
D_pant, D_lick = np.zeros_like(X), np.zeros_like(X)
tg = (np.linalg.norm(UV - [.65, .39], axis=1) < .07) & (abs(X[:, 0]) < .13) & (w2[:, bi['jaw']] > .4) & (X[:, 2] > 1.8); t = sm(1.95, 2.36, X[:, 2]) * tg
D_pant[:, 2] = .24 * t; D_pant[:, 1] = .10 * np.sin(np.pi * np.clip(t, 0, 1)) - .24 * t ** 3; D_pant[:, 0] = X[:, 0] * .15 * t
D_lick[:, 2] = .29 * t; D_lick[:, 1] = .04 * t + .25 * t ** 3; D_lick[:, 0] = -X[:, 0] * .2 * t

# ---------------------------------------------------------------- texture grade: labrador tan -> golden
f = tex.astype('f4') / 255; lum = f @ np.array([.114, .587, .299], 'f4'); lo = cv2.GaussianBlur(lum, (0, 0), 40)
det = lum / np.maximum(lo, .05); ramp = np.clip((lo * det ** 1.15 - .18) / .58, 0, 1.1)[..., None]
dark, midc, light = [np.array(c, 'f4')[::-1] / 255 for c in ((166, 104, 48), (228, 164, 90), (253, 224, 170))]
g = np.where(ramp < .55, dark + (midc - dark) * ramp / .55, midc + (light - midc) * (ramp - .55) / .45)
out = f * (1 - tan[..., None]) + g * tan[..., None]
yy, xx = np.mgrid[:h, :w]
for cu, cv_ in eyeuv:  # warm dark-brown irises
    d = np.hypot(xx / w - cu, yy / h - cv_); m = (1 - sm(.026, .034, d))[..., None]; iris = lum[..., None] * np.array([.26, .56, 1.15], 'f4')
    out = out * (1 - m) + np.clip(iris, 0, 1) * m
out = (np.clip(out, 0, 1) * 255).astype('u1')

# ---------------------------------------------------------------- coat map (metres) and combing direction
wn = Ww[inv]; g_ = lambda *q: wn[:, [bi[a] for a in q]].sum(1)
x, y, z = X.T; ax = abs(x)
Fn = np.cross(uh[F[:, 1]] - uh[F[:, 0]], uh[F[:, 2]] - uh[F[:, 0]]); Nw = np.zeros((n, 3)); [np.add.at(Nw, F[:, i], Fn) for i in range(3)]
Nw /= np.maximum(np.linalg.norm(Nw, axis=1, keepdims=True), 1e-9); N = Nw[inv]
head = g_('head', 'jaw'); ear = g_('earL', 'earR', 'earTipL', 'earTipR'); tail = g_(*tb); neck = g_('neck', 'neck2')
fore = g_('lowerFL', 'lowerFR', 'pawFL', 'pawFR'); upF = g_('upperFL', 'upperFR'); thigh = g_('upperHL', 'upperHR'); shin = g_('lowerHL', 'lowerHR'); foot = g_('hockL', 'hockR', 'pawHL', 'pawHR')
torso = g_('pelvis', 'spine', 'chest'); front = sm(.1, .7, N[:, 2]); back = sm(.1, .8, -N[:, 2]); under = sm(.0, .8, -N[:, 1])
muzzle = sm(1.95, 2.15, z)
L = torso * (.030 + .030 * under + .034 * front * sm(1.0, 1.4, z) + .012 * sm(.35, .55, ax))
L += neck * (.040 + .030 * front + .012 * under)
L += head * (.017 * (1 - muzzle) + .004) * (1 + .7 * sm(2.35, 2.15, y) * (1 - muzzle))
L += ear * (.014 + .030 * sm(2.5, 2.2, y))
L += tail * (.050 + .045 * sm(.3, -.6, N[:, 1])) * (1 - .3 * sm(-2.5, -2.88, z))
L += upF * (.026 + .036 * back) + fore * (.013 + .046 * back * sm(.32, .5, y)) + thigh * (.030 + .045 * back) + shin * (.016 + .040 * back) + foot * (.013 + .012 * back)
eyeD = np.min([np.linalg.norm(X - e[0], axis=1) for e in eyes], 0)
furry = np.maximum(sm(.45, .75, vtan), sm(.4, .7, ear)) * main[inv]
L = np.where(L > .028, .028 + (L - .028) * 1.75, L)
L *= furry * sm(.045, .12, eyeD) * 1; L[eye] = 0
d = np.zeros_like(X); add = lambda m, vec: d.__iadd__(m[:, None] * np.asarray(vec, float))
add(torso, (0, -.55, -1)); d[:, 1] -= torso * 1.1 * front; add(neck, (0, -1, -.45)); add(ear, (0, -1, -.15)); add(tail, (0, -.45, -1))
add(upF + thigh, (0, -1, -.45)); add(fore + shin + foot, (0, -1, -.35)); hv = X - np.array([0, 2.3, 2.6]); hv /= np.linalg.norm(hv, axis=1, keepdims=True); d += head[:, None] * hv
d -= (d * N).sum(1, keepdims=True) * N; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
dw, Lw = weld(d), weld(L[:, None])
for it in range(6): dw = .5 * dw + .5 * (lap @ dw); Lw = np.where(main[:, None], .6 * Lw + .4 * (lap @ Lw), Lw)
L = np.minimum(Lw[inv, 0], np.where(furry > .3, 1, .0)); L[eye] = 0; d = dw[inv]; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)

# ---------------------------------------------------------------- adult -> puppy
# One smooth warp for skin, skeleton and expression shapes: big round head, short muzzle, wide-set
# large eyes with lifted corners, short thick legs, short back and tail.
EYES = np.array([e[0] for e in eyes])
def puppy(p, hm, em, lm, tm):
    p = np.array(p, float); o = p.copy(); s_ = np.sign(p[:, 0])
    # nose: a small button
    r = p - [0, 2.30, 2.50]; p = p - r * (.12 * hm * (1 - sm(.06, .24, np.linalg.norm(o - [0, 2.30, 2.50], axis=1))))[:, None]
    # mouth corners up: a smile at rest
    r = np.linalg.norm((o - np.c_[s_ * .20, np.full(len(o), 2.12), np.full(len(o), 2.10)]) * [1, 1, .8], axis=1); p[:, 1] += .105 * hm * (1 - sm(.02, .32, r))
    # ears: smaller and higher
    base = np.c_[s_ * .3, np.full(len(p), 2.66), np.full(len(p), 1.76)]; p = p + (base - p) * (.24 * em)[:, None]; p[:, 0] += s_ * .10 * em
    # muzzle: short and slightly lifted; skull: domed
    z = p[:, 2]; m = np.maximum(z - 2.06, 0); q = p.copy(); q[:, 2] = z - .60 * m; q[:, 1] += 0
    f = sm(2.04, 2.30, z)                                            # muzzle: nose low, mouth tucked right under it
    yy_ = q[:, 1]; low = np.minimum(yy_ - 2.18, 0); q[:, 1] = yy_ - f * (.080 + low * .45)
    q[:, 0] *= 1 - .04 * f
    q[:, 1] += .02 * sm(2.45, 2.75, q[:, 1]) * (1 - em); c = np.array([0, 2.33, 1.72]); q = c + (q - c) * [1.34, 1.30, 1.30]
    q[:, 2] += .02; q[:, 1] -= .10; p = p + (q - p) * hm[:, None]
    # legs: thick, then short
    y = o[:, 1]; f_ = o[:, 2] > 0
    az = np.where(f_, np.interp(y, [0, .27, 1.02, 1.6], [1.2, 1.02, .82, 1.12]), np.interp(y, [0, .17, .56, 1.12, 1.6], [-1.12, -1.24, -1.4, -.76, -1.0]))
    k = (.62 - .34 * sm(.42, .12, y)) * lm * (1 - .75 * sm(.9, 1.5, y)) * sm(.08, .32, abs(o[:, 0])); p[:, 0] += (p[:, 0] - s_ * .44) * k; p[:, 2] += (p[:, 2] - az) * k
    p[:, 1] -= .42 * sm(.12, 1.40, y)
    # trunk: short and round
    p[:, 0] *= 1 - .07 * (1 - hm) * (1 - lm); p[:, 1] += .16 * (1 - hm) * (1 - lm) * (1 - tm) * sm(1.75, 1.15, o[:, 1]); p[:, 2] -= .42 * np.tanh(o[:, 2] / .65)
    k = tm * sm(-1.4, -1.9, o[:, 2]); p[:, 2] += k * (-1.65 - p[:, 2]) * .30
    return p
hm = sm(.05, .95, g_('head', 'jaw', 'earL', 'earR', 'earTipL', 'earTipR') + .35 * g_('neck2')); em = ear; lm = np.clip(upF * .6 + fore + thigh * .6 + shin + foot, 0, 1); tm = tail
warp = lambda q: puppy(q, hm, em, lm, tm)
X0 = X; X = warp(X0); D, D_pant, D_lick = [warp(X0 + q) - X for q in (D, D_pant, D_lick)]; uh0 = uh; uh = weld(X)
jn = [q[0] for q in B]; is_ = lambda *ks: np.array([float(q.startswith(ks)) for q in jn])
Bp = puppy(Bp, is_('head', 'jaw', 'ear') + .35 * is_('neck2'), is_('ear') * 0, is_('lower', 'paw', 'hock') + .6 * is_('upper'), is_('tail'))
B = [(q[0], q[1], tuple(Bp[i])) for i, q in enumerate(B)]
Fn = np.cross(uh[F[:, 1]] - uh[F[:, 0]], uh[F[:, 2]] - uh[F[:, 0]]); Nw = np.zeros((n, 3)); [np.add.at(Nw, F[:, i], Fn) for i in range(3)]
Nw /= np.maximum(np.linalg.norm(Nw, axis=1, keepdims=True), 1e-9); N = Nw[inv]
d -= (d * N).sum(1, keepdims=True) * N; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
# coat length (metres): long soft puppy fluff, short on the muzzle and around the eyes
xa, ya, za = X0.T; axa = abs(xa)
ed_ = np.min([np.linalg.norm(X0 - [c * .178, 2.435, 2.115], axis=1) for c in (1, -1)], 0)
hz = sm(2.16, 1.92, za)                                         # 0 on the muzzle, 1 on the skull
Lh = .0070 + .0380 * hz + .016 * sm(2.2, 2.02, ya) * sm(2.42, 2.2, za)
Lh = Lh * (.2 + .8 * sm(.02, .10, cKDTree(X0[(ear > .6)]).query(X0)[0]))   # no fluff trapped under the ears
Lh = np.minimum(Lh, .0035 + .044 * sm(.045, .30, ed_)) * sm(.02, .07, np.linalg.norm(X0 - [0, 2.30, 2.52], axis=1))
L = head * Lh + ear * (.012 + .024 * sm(2.55, 2.2, ya)) + neck * .042 + torso * (.031 + .012 * front) + tail * .040
L = L + upF * .034 + thigh * .038 + (fore + shin) * (.024 + .016 * back) + foot * .013
L = L * np.maximum(np.maximum(furry, ear > .5), (lipfur[np.clip((UV[:, 1] * h).astype(int), 0, h - 1), np.clip((UV[:, 0] * w).astype(int), 0, w - 1)] > .5) * 1.); L[eye] = 0
Lw = weld(L[:, None])
for it in range(3): Lw = np.where(main[:, None], .6 * Lw + .4 * (lap @ Lw), Lw)
L = np.minimum(Lw[inv, 0], np.where(L > 0, 1, 0))
# coat colour (sRGB 0..1)
rgb = lambda *q: np.array(q) / 255.
K = np.tile(rgb(222, 199, 160), (len(X0), 1)); mix = lambda m, col: K + (rgb(*col) - K) * np.clip(m, 0, 1)[:, None]
K = mix(torso * sm(.2, .9, N[:, 1]) * .7, (208, 178, 132)); K = mix((fore + shin + foot) * .7, (232, 214, 182)); K = mix((torso + neck) * front * .7, (234, 217, 186))
K = mix(head, (224, 203, 166)); K = mix(head * sm(.10, .03, axa) * sm(2.42, 2.55, ya) * sm(1.7, 1.95, za) * .6, (196, 168, 126))
K = mix(head * sm(.10, .02, np.min([np.linalg.norm(X0 - [c * .165, 2.53, 2.08], axis=1) for c in (1, -1)], 0)) * .8, (240, 226, 198))
K = mix(head * sm(2.12, 2.3, za) * .8, (234, 217, 187)); K = mix(head * sm(.085, .05, ed_) * .75, (120, 86, 56)); K = mix(ear * .95, (170, 137, 102)); K = mix(tail * .5, (212, 180, 134))
K = K * [.985, .945, .885]
C8 = np.c_[np.where(K <= .04045, K / 12.92, ((K + .055) / 1.055) ** 2.4) * 255, np.full(len(K), 255)].round().clip(0, 255).astype('u1')
# puppies have no fangs
keep = np.ones(len(I), bool)
for c in range(1, comp.max() + 1):
    q = (comp == c)[inv]
    if q.sum() < 120 and ((X0[q, 1].min() > 1.9 and px(UV[q])[:, 0].mean() > 104) or X0[q, 1].max() < .15): keep &= ~q[I[:, 0]]
keep &= ~eyeT; I, eyeT = I[keep], eyeT[keep]
EP = []
for c in (1, -1): # seats for the round eyes that model.js adds
    w_ = np.exp(-((uh0 - [c * .178, 2.435, 2.115]) ** 2).sum(1) / .04 ** 2) * main * (hm[np.unique(inv, return_index=True)[1]] > .8); EP.append(((uh * w_[:, None]).sum(0) / w_.sum(), (Nw * w_[:, None]).sum(0) / w_.sum()))
print('EYE SEATS', [(a.round(3).tolist(), b.round(2).tolist()) for a, b in EP])
print('JOINTS', {q[0]: (round(q[2][1], 3), round(q[2][2], 3)) for q in B if q[0][-1] != 'R'})
print('nose tip', X[hm > .9].max(0).round(3), 'eyes', [X[eye & (X[:, 0] * s > 0)].mean(0).round(3).tolist() for s in (1, -1)])

# ---------------------------------------------------------------- GLB writer
bufs, views, accs = [], [], []; off = 0
def view(raw, target=None):
    global off
    raw += b'\0' * (-len(raw) % 4); views.append(dict(buffer=0, byteOffset=off, byteLength=len(raw), **({'target': target} if target else {}))); bufs.append(raw); off += len(raw); return len(views) - 1
def accessor(a, typ, target=34962, norm=False, mm=False):
    ct = {'f': 5126, 'H': 5123, 'B': 5121, 'b': 5120, 'I': 5125}[a.dtype.char if a.dtype.char != 'L' else 'I']
    r = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
    if norm: r['normalized'] = True
    if mm: r.update(min=a.min(0).tolist(), max=a.max(0).tolist())
    accs.append(r); return len(accs) - 1
def skinattrs(ww):
    k = np.argsort(-ww, 1)[:, :4]; q = np.take_along_axis(ww, k, 1); q /= q.sum(1, keepdims=True); q8 = np.floor(q * 255).astype(int); q8[:, 0] += 255 - q8.sum(1)
    return accessor(k.astype('u1'), 'VEC4'), accessor(q8.astype('u1'), 'VEC4', norm=True)
i8 = lambda a: np.c_[np.round(a * 127), np.zeros(len(a))].astype('i1')
def attrs(X_, N_, UV_, ww, L_, d_, C_=None):
    js, ws = skinattrs(ww); coat = np.c_[np.round(d_ * 127) , np.clip(np.round(L_ / .16 * 127), 0, 127)].astype('i1')
    extra = {} if C_ is None else dict(COLOR_0=accessor(C_, 'VEC4', norm=True))
    return dict(**extra, POSITION=accessor((X_ * S).astype('f4'), 'VEC3', mm=True), NORMAL=accessor(N_.astype('f4'), 'VEC3'), TEXCOORD_0=accessor(UV_.astype('f4'), 'VEC2'), JOINTS_0=js, WEIGHTS_0=ws, _COAT=accessor(coat, 'VEC4', norm=True))
soft = cv2.GaussianBlur(out, (0, 0), 6); C = soft[np.clip((UV[:, 1] * h).astype(int), 0, h - 1), np.clip((UV[:, 0] * w).astype(int), 0, w - 1)][:, ::-1] / 255.0
C = weld(np.c_[C * furry[:, None], furry]); C = C[:, :3] / np.maximum(C[:, 3:], 1e-3); C[C.sum(1) < .3] = [.8, .56, .3]
bib = (np.clip(Ww[:, [bi['chest'], bi['neck'], bi['neck2']]].sum(1), 0, 1) * sm(.25, .8, Nw[:, 2]) * sm(.42, .1, abs(uh[:, 0])) + .8 * sm(.55, .1, uh[:, 1]))[:, None]; bib = .75 * np.clip(bib, 0, 1); C = C * (1 - bib) + np.array([.98, .90, .74]) * bib
er = Ww[:, [bi['earL'], bi['earR'], bi['earTipL'], bi['earTipR']]].sum(1)[:, None]; C = C * (1 - er * [.05, .13, .24])
tl = sm(-1.5, -2.0, uh[:, 2])[:, None]; C = C * (1 - tl) + np.array([.86, .62, .36]) * tl
for it in range(3): C = .5 * C + .5 * (lap @ C)
print('fur colour range', C[main & (Lw[:, 0] > .01)].min(0).round(2), C[main & (Lw[:, 0] > .01)].max(0).round(2))
C = np.clip(np.where(C <= .04045, C / 12.92, ((C + .055) / 1.055) ** 2.4), 0, 1)[inv]; 
a = attrs(X, N, UV, wn, L, d); a_coat = accessor(C8, 'VEC4', norm=True); a['_FURCOLOR'] = a_coat
morphs = [dict(POSITION=accessor((q * S).astype('f4'), 'VEC3', mm=True)) for q in (D, D_pant, D_lick)]
idx = lambda t: accessor(t.astype('u2' if t.max() < 65536 else 'u4').ravel(), 'SCALAR', 34963)
skin = dict(name='skin', primitives=[dict(attributes=a, indices=idx(I[~eyeT]), material=0, targets=morphs)], weights=[0, 0, 0], extras=dict(targetNames=['blink', 'pant', 'lick']))
# lightweight copy of the furry skin for the undercoat shells
ft = (Lw[F, 0] > .0015).all(1); fv = np.unique(F[ft]); mp = -np.ones(n, int); mp[fv] = np.arange(len(fv))
sv, sf = fast_simplification.simplify(uh[fv].astype('f4'), mp[F[ft]].astype('i4'), target_count=11000)
first = np.zeros(n, int); first[inv] = np.arange(len(inv)); sn = np.zeros_like(sv, float); fn = np.cross(sv[sf[:, 1]] - sv[sf[:, 0]], sv[sf[:, 2]] - sv[sf[:, 0]]); [np.add.at(sn, sf[:, i], fn) for i in range(3)]
sn /= np.maximum(np.linalg.norm(sn, axis=1, keepdims=True), 1e-9)
dk, nk_ = cKDTree(uh[fv]).query(sv, k=14)                    # match by position and facing: thin ears have two sides
nn = nk_[np.arange(len(sv)), np.argmin(dk + .12 * (1 - np.einsum('ij,ikj->ik', sn, Nw[fv][nk_])), axis=1)]; src = first[fv[nn]]
coat = dict(name='undercoat', primitives=[dict(attributes=attrs(sv, sn, UV[src], wn[src], L[src], d[src], C8[src]), indices=idx(sf), material=0)])
print('skin tris', len(I), 'undercoat tris', len(sf), 'furry verts', (L > .002).sum(), 'Lmax', L.max())
nodes = []; 
for nm, pa, p in B: nodes.append(dict(name=nm, translation=((np.array(p) - (Bp[bi[pa]] if pa else 0)) * S).tolist(), children=[bi[q[0]] for q in B if q[1] == nm] or None))
for c, k in zip(EP, 'LR'): nodes[bi['head']]['children'].append(len(B) + 2 + 'LR'.index(k))
nodes = [{k: v for k, v in q.items() if v is not None} for q in nodes]
ibm = np.tile(np.eye(4, dtype='f4'), (len(B), 1, 1)); ibm[:, 3, :3] = -Bp * S
nodes += [dict(name='skin', mesh=0, skin=0), dict(name='undercoat', mesh=1, skin=0)] + [dict(name='eye' + k, translation=((c[0] - Bp[bi['head']]) * S).tolist(), extras=dict(normal=(c[1] / np.linalg.norm(c[1])).tolist())) for c, k in zip(EP, 'LR')]
ok, img = cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 86]); iv = view(img.tobytes())
G = dict(asset=dict(version='2.0', generator='build_dog.py', copyright='CC BY 4.0, see CREDITS.txt'), scene=0, scenes=[dict(nodes=[0, len(B), len(B) + 1])], nodes=nodes, meshes=[skin, coat],
  skins=[dict(joints=list(range(len(B))), inverseBindMatrices=accessor(ibm, 'MAT4', None), skeleton=0)],
  materials=[dict(name='skin', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.8)), dict(name='eye', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.08))],
  textures=[dict(source=0, sampler=0)], samplers=[dict(magFilter=9729, minFilter=9987)], images=[dict(bufferView=iv, mimeType='image/jpeg')], accessors=accs, bufferViews=views, buffers=[dict(byteLength=off)])
js = json.dumps(G, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); bb = b''.join(bufs)
open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bb)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bb), 0x004E4942) + bb)
print('wrote', OUT, 28 + len(js) + len(bb), 'eyes(m)', [(e[0] * S).round(4).tolist() for e in eyes])
