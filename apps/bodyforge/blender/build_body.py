# BodyForge: one tunable human as one mesh, one skeleton and one picture, built from MakeHuman's
# base mesh through the MPFB add-on.
#
#   blender -b --python-exit-code 1 --python build_body.py -- <job.json>
#
# Needs MPFB with its asset packs installed in this Blender (so no --factory-startup). The job is
# written by src/recipe.mjs (resolve): macro sliders, a list of shape files with weights, the look,
# the detail level and where to write. This file only does what the job says.
#
# What comes out: mesh "body" on armature "rig". Eyes sit in the same mesh and the same picture;
# brows, cropped hair and underwear are painted into it. A second, small picture holds the shade of
# the hollows (red) and the roughness (green). Joints and weights are MakeHuman's own, folded onto
# fewer bones. Blender frame while working: z up, the figure looks along -y, its left is +x.

import bpy, bmesh, glob, importlib, json, math, os, sys, tempfile, time
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

STARTED = time.time()
JOB = json.load(open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8"))
T = int(JOB["texture"])
TRIS = int(JOB["triangles"])
INFLUENCES = int(JOB["influences"])
WARNINGS = []


def log(*a):
    print("[bodyforge]", *a, flush=True)


def warn(text):
    WARNINGS.append(text)
    log("warning:", text)


def stop(text):
    print("[bodyforge] error: " + text, flush=True)
    raise SystemExit(1)


def mpfb(module):
    for root in ("bl_ext.user_default.mpfb", "bl_ext.blender_org.mpfb", "mpfb"):
        try:
            return importlib.import_module(root + ".services." + module)
        except ImportError:
            continue
    stop("the MPFB add-on is not installed in this Blender (https://static.makehumancommunity.org/mpfb.html)")


HumanService = mpfb("humanservice").HumanService
TargetService = mpfb("targetservice").TargetService
LocationService = mpfb("locationservice").LocationService
DATA = [LocationService.get_user_data()]
try:
    DATA.append(LocationService.get_mpfb_data(""))
except Exception:
    pass
DATA = [d for d in DATA if d and os.path.isdir(d)]


def find(kind, name, ext, must=True):
    for d in DATA:
        g = glob.glob(os.path.join(d, kind, name, "*." + ext)) + glob.glob(os.path.join(d, kind, "*", name + "." + ext))
        if g:
            return g[0]
    if must:
        stop("no %s named %s is installed (asset packs: https://static.makehumancommunity.org/assets/assetpacks.html)" % (kind, name))
    return None


# ---- the person ---------------------------------------------------------------

bpy.ops.wm.read_factory_settings(use_empty=True)
macro = TargetService.get_default_macro_info_dict()
macro.update(JOB["macro"])
base = HumanService.create_human(scale=0.1, macro_detail_dict=macro)
for t in JOB["targets"]:
    hits = [TargetService.target_full_path(side + t["name"]) for side in ("", "l-", "r-")]
    hits = [h for h in hits if h and os.path.basename(h).split(".")[0] in (t["name"], "l-" + t["name"], "r-" + t["name"])]
    if not hits:
        stop("this MPFB has no shape named " + t["name"])
    for h in hits:
        TargetService.load_target(base, h, weight=t["weight"])
log("shapes", len(JOB["targets"]))
HumanService.add_builtin_rig(base, "game_engine")
before = set(bpy.data.objects)
HumanService.add_mhclo_asset(find("eyes", "low-poly", "mhclo"), base, asset_type="Eyes", subdiv_levels=0, material_type="MAKESKIN")
eyes_src = (set(bpy.data.objects) - before).pop()
eye_file = find("eyes", JOB["eyes"] + "_eye", "png")
brows_src = None
if JOB.get("brows"):
    before = set(bpy.data.objects)
    HumanService.add_mhclo_asset(find("eyebrows", JOB["brows"], "mhclo"), base, asset_type="Eyebrows", subdiv_levels=0, material_type="MAKESKIN")
    brows_src = (set(bpy.data.objects) - before).pop()
HumanService.set_character_skin(find("skins", JOB["skin"], "mhmat"), base, skin_type="MAKESKIN")
rig_src = next(o for o in bpy.data.objects if o.type == "ARMATURE")
bpy.context.view_layer.update()

# MakeHuman stands with its forearms held forward. Game poses are written for a straight arm held away
# from the body, so the elbows are opened (all but a few degrees) before the mesh is taken.
BEND = math.radians(JOB.get("elbow", 8))
for s in ("l", "r"):
    up, low = rig_src.pose.bones["upperarm_" + s], rig_src.pose.bones["lowerarm_" + s]
    a, b = (up.tail - up.head).normalized(), (low.tail - low.head).normalized()
    turn = b.rotation_difference(a)
    if turn.angle > BEND:
        turn = Quaternion(turn.axis, turn.angle - BEND)
        at = Matrix.Translation(low.head)
        low.matrix = at @ turn.to_matrix().to_4x4() @ at.inverted() @ low.matrix
        bpy.context.view_layer.update()

# joints of MakeHuman's rig as it stands now, in the world
MH = {}
for b in rig_src.pose.bones:
    MH[b.name] = np.array(rig_src.matrix_world @ b.head)
    MH[b.name + "/end"] = np.array(rig_src.matrix_world @ b.tail)


def image_of(o, skip=("normal",)):
    for mat in o.data.materials:
        for n in (mat.node_tree.nodes if mat and mat.node_tree else []):
            if n.type == "TEX_IMAGE" and n.image and not any(s in n.image.filepath.lower() for s in skip):
                return n.image
    return None


def plain(o, name):
    """The mesh as it stands (shapes in, posed, helpers masked away), as an object of its own, in the world."""
    groups = [g.name for g in o.vertex_groups]
    for m in list(o.modifiers):
        if m.type == "SUBSURF":
            o.modifiers.remove(m)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    n = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(n)
    for g in groups:
        n.vertex_groups.new(name=g)
    return n


skin_img, eye_img = image_of(base), bpy.data.images.load(eye_file)
if skin_img is None:
    stop("the skin %s has no picture" % JOB["skin"])
brow_img = image_of(brows_src) if brows_src else None
body = plain(base, "body")
eyes = plain(eyes_src, "eyes")
brows = plain(brows_src, "brows") if brows_src else None
for o in list(bpy.data.objects):
    if o not in (body, eyes, brows):
        bpy.data.objects.remove(o)


def coords(me):
    a = np.empty(len(me.vertices) * 3, np.float64)
    me.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


# ---- size: feet on the floor, the given height, the feet around the origin ------------

co = coords(body.data)
k = JOB["height"] / (co[:, 2].max() - co[:, 2].min())
feet = co[co[:, 2] < co[:, 2].min() + 0.06 / k]
shift = np.array([0.0, -(feet[:, 1].min() + feet[:, 1].max()) / 2, -co[:, 2].min()])
for o in (body, eyes, brows):
    if o:
        c = (coords(o.data) + shift) * k
        o.data.vertices.foreach_set("co", c.ravel())
        o.data.update()
MH = {n: (p + shift) * k for n, p in MH.items()}
co = coords(body.data)
H = co[:, 2].max()

# ---- weights: MakeHuman's own, folded onto fewer bones ---------------------------
# game: 29 bones, one chain for the four fingers and one thumb bone per hand, a twist bone in the forearm
# tiny: 19 bones, hand and foot in one piece each

TINY = JOB["bones"] == "tiny"
MERGE = {"roll": "fore", "fing": "hand", "tip": "hand", "thumb": "hand", "toe": "foot"} if TINY else {}
NAMES = ["hips", "spine", "chest", "neck", "head"]
for s in ("r", "l"):
    NAMES += [b + s for b in ("clav", "arm", "fore", "roll", "hand", "fing", "tip", "thumb", "leg", "shin", "foot", "toe") if b not in MERGE]
IDX = {n: i for i, n in enumerate(NAMES)}
FOLD = {"Root": "hips", "pelvis": "hips", "spine_01": "spine", "spine_02": "spine", "spine_03": "chest", "neck_01": "neck", "head": "head"}
for s in ("r", "l"):
    side = {"clavicle": "clav", "upperarm": "arm", "lowerarm": "fore", "hand": "hand", "thumb_01": "hand", "thumb_02": "thumb", "thumb_03": "thumb",
            "thigh": "leg", "calf": "shin", "foot": "foot", "ball": "toe"}
    for f in ("index", "middle", "ring", "pinky"):
        side.update({f + "_01": "fing", f + "_02": "tip", f + "_03": "tip"})
    FOLD.update({mh + "_" + s: MERGE.get(ours, ours) + s for mh, ours in side.items()})

names = [g.name for g in body.vertex_groups]
W = np.zeros((len(body.data.vertices), len(NAMES)))
for v in body.data.vertices:
    for g in v.groups:
        to = FOLD.get(names[g.group])
        if to:
            W[v.index, IDX[to]] += g.weight
bare = W.sum(1) < 1e-4
if bare.any():
    warn("%d points had no bone and were given to the head" % int(bare.sum()))
W[bare, IDX["head"]] = 1
if not TINY:
    for s in ("r", "l"):
        # the twist of the hand spreads evenly from the elbow to the wrist
        a, b = MH["lowerarm_" + s], MH["hand_" + s]
        t = np.clip(((co - a) @ (b - a)) / float((b - a) @ (b - a)), 0, 1)
        both = W[:, IDX["fore" + s]].copy()
        W[:, IDX["fore" + s]], W[:, IDX["roll" + s]] = both * (1 - t), both * t
W /= W.sum(1, keepdims=True)

# ---- joints ---------------------------------------------------------------------

J = {"hips": MH["pelvis"], "spine": MH["spine_01"], "chest": MH["spine_03"], "neck": MH["neck_01"], "head": MH["head"],
     "crown": np.array([MH["head"][0], MH["head"][1], H])}
for s in ("r", "l"):
    e = lambda n, end=False: MH[n + "_" + s + ("/end" if end else "")]
    J.update({"clav." + s: e("clavicle"), "shoulder." + s: e("upperarm"), "elbow." + s: e("lowerarm"), "wrist." + s: e("hand"),
              "knuckle." + s: e("middle_01"), "fingermid." + s: e("middle_02"), "fingertip." + s: e("middle_03", True),
              "thumb." + s: e("thumb_02"), "thumbtip." + s: e("thumb_03", True),
              "hip." + s: e("thigh"), "knee." + s: e("calf"), "ankle." + s: e("foot"), "ball." + s: e("ball"), "toe." + s: e("ball", True)})
    J["mid." + s] = (J["elbow." + s] + J["wrist." + s]) / 2
    J["wide." + s] = e("index_01") - e("pinky_01")       # across the hand, towards the thumb

# ---- the picture ------------------------------------------------------------------


def pixels(img, size=None):
    img = img.copy()
    if size and tuple(img.size) != (size, size):
        img.scale(size, size)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)


def raster(me, size, extra):
    """Per texel: where on the body it lies (x, y, z) and more values per vertex. NaN where nothing is drawn."""
    me.calc_loop_triangles()
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    tl = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("loops", tl)
    tv = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("vertices", tv)
    tl, tv = tl.reshape(-1, 3), tv.reshape(-1, 3)
    val = np.concatenate([coords(me), extra], 1)
    pos = np.full((size, size, val.shape[1]), np.nan, np.float32)
    for a, b in zip(uv[tl] * size, val[tv]):
        x0, y0 = np.floor(a.min(0) - 1).astype(int)
        x1, y1 = np.ceil(a.max(0) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        d = (a[1, 1] - a[2, 1]) * (a[0, 0] - a[2, 0]) + (a[2, 0] - a[1, 0]) * (a[0, 1] - a[2, 1])
        if abs(d) < 1e-9:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        u = ((a[1, 1] - a[2, 1]) * (gx - a[2, 0]) + (a[2, 0] - a[1, 0]) * (gy - a[2, 1])) / d
        v = ((a[2, 1] - a[0, 1]) * (gx - a[2, 0]) + (a[0, 0] - a[2, 0]) * (gy - a[2, 1])) / d
        t = 1 - u - v
        m = (u > -0.15) & (v > -0.15) & (t > -0.15)
        cell = pos[y0:y1 + 1, x0:x1 + 1]
        cell[m] = (u[..., None] * b[0] + v[..., None] * b[1] + t[..., None] * b[2])[m]
    return pos


px = pixels(skin_img, T)
px[..., 3] = 1
px[..., :3] *= np.array(JOB["skinGain"], np.float32)
# 1 on the trunk and the thighs, 0 on arms and hands: briefs must not reach the hands hanging next to them
trunk = W[:, [IDX[n] for n in ("hips", "spine", "legr", "legl")]].sum(1)
chest = W[:, [IDX[n] for n in ("chest", "spine", "clavr", "clavl")]].sum(1)
# MakeHuman's skin is one even tone. The body's own shape gives it depth: against a smoothed copy of
# itself, what lies in a hollow (between muscles, under the chest, around the nose) is drawn darker.
ed = np.empty(len(body.data.edges) * 2, np.int32)
body.data.edges.foreach_get("vertices", ed)
ed = ed.reshape(-1, 2)
nrm = np.empty(len(co) * 3, np.float32)
body.data.vertices.foreach_get("normal", nrm)
nrm = nrm.reshape(-1, 3)
deg = np.maximum(np.bincount(ed.ravel(), minlength=len(co)), 1)[:, None]


def spread(v, rounds):
    for _ in range(rounds):
        acc = np.zeros_like(v)
        np.add.at(acc, ed[:, 0], v[ed[:, 1]])
        np.add.at(acc, ed[:, 1], v[ed[:, 0]])
        v = 0.5 * v + 0.5 * acc / (deg if v.ndim > 1 else deg[:, 0])
    return v


# definition: 0 an even skin, 1 the hollows between the muscles drawn in. Kept light: drawn strongly, the
# spine's channel and the pit between the collar bones turn into dark smears.
hollow = spread(((spread(co.copy(), 12) - co) * nrm).sum(1) / (0.0016 * H), 4)
shade = 1 - np.clip(hollow, -0.4, 0.6) * (0.1 + 0.2 * JOB["definition"])
hair_v = np.zeros(len(co))
suit = None
if JOB["hair"] == "cropped":
    # MakeHuman's "special suit" skin has cropped hair painted on the same layout. Read per point of the
    # mesh as well, it closes the gap the picture leaves along the layout's seam on the back of the head.
    suit_file = find("skins", "young_caucasian_male_special_suit", "png", must=False)
    if not suit_file:
        warn("no hair was painted: it is taken from the skin young_caucasian_male_special_suit, which is not installed")
    else:
        suit = pixels(bpy.data.images.load(suit_file), T)
        luv = np.empty(len(body.data.loops) * 2, np.float32)
        body.data.uv_layers.active.data.foreach_get("uv", luv)
        luv = np.clip((luv.reshape(-1, 2) * T).astype(int), 0, T - 1)
        lv = np.empty(len(body.data.loops), np.int32)
        body.data.loops.foreach_get("vertex_index", lv)
        np.maximum.at(hair_v, lv, np.clip((0.3 - suit[luv[:, 1], luv[:, 0], :3].max(-1)) / 0.12, 0, 1))
        for _ in range(2):      # a point among hair is hair: the picture's own seam is bare
            hair_v = np.maximum(hair_v, np.where(spread(hair_v, 1) > 0.55, 1.0, 0.0))
pos = raster(body.data, T, np.stack([trunk, shade, chest, hair_v], 1))
drawn = ~np.isnan(pos[..., 0])
z, on_trunk = pos[..., 2], np.nan_to_num(pos[..., 3])
shade = np.nan_to_num(pos[..., 4], nan=1.0)
on_chest = np.nan_to_num(pos[..., 5])
rough = np.full((T, T), JOB["roughness"], np.float32)
rng = np.random.default_rng(7)
soft = lambda d, width: np.clip(np.nan_to_num(d, nan=-1.0) / width, 0, 1)
hair_tone = np.array(JOB.get("hairColour") or [0.09, 0.075, 0.065], np.float32)

if suit is not None:
    in_picture = np.clip((0.3 - suit[..., :3].max(-1)) / 0.12, 0, 1)
    dark = np.maximum(in_picture, np.clip((np.nan_to_num(pos[..., 6]) - 0.75) / 0.2, 0, 1)) * soft(z - (J["head"][2] + 0.01 * H), 0.01 * H)
    strands = np.where(in_picture > 0.5, np.clip(suit[..., :3].max(-1) / 0.12, 0.55, 1.3), 0.9)
    hair = np.minimum(hair_tone * strands[..., None], 0.6)        # white hair must not glow under bright lamps
    px[..., :3] = px[..., :3] * (1 - dark[..., None]) + hair * dark[..., None]
    rough = np.maximum(rough, dark * 0.95)

if brows and brow_img:
    # the brows are small cards with a see-through picture: each skin texel under a card takes the card's colour
    bm_ = bmesh.new()
    bm_.from_mesh(brows.data)
    bmesh.ops.triangulate(bm_, faces=bm_.faces)
    bm_.to_mesh(brows.data)
    bm_.free()
    bw = pixels(brow_img)
    # a brow is only some thirty texels wide on the skin: single hairs of the card would be hit or
    # missed by chance, so the card is averaged down first and its hair counts for more
    step = max(1, bw.shape[0] // 96)
    bw = bw[:bw.shape[0] // step * step, :bw.shape[1] // step * step]
    solid = bw[..., 3:4]
    solid = solid.reshape(bw.shape[0] // step, step, bw.shape[1] // step, step, 1).sum((1, 3))
    bw = np.clip(solid[..., 0] / step ** 2 * 2.6, 0, 1)
    bh_, bw_ = bw.shape[:2]
    bco = coords(brows.data)
    tree = BVHTree.FromPolygons([Vector(p) for p in bco.tolist()], [tuple(p.vertices) for p in brows.data.polygons])
    lo, hi = bco.min(0) - 0.012, bco.max(0) + 0.012
    buv = brows.data.uv_layers.active.data
    near = np.argwhere(drawn & np.all((np.nan_to_num(pos[..., :3]) >= lo) & (np.nan_to_num(pos[..., :3]) <= hi), -1))
    brow_tone = np.array(JOB.get("browColour") or (hair_tone * 1.25).tolist(), np.float32)
    got = 0
    for ty, tx in near:
        p = Vector(pos[ty, tx, :3].tolist())
        hit, normal, face, dist = tree.find_nearest(p, 0.012)
        if hit is None:
            continue
        off = p - hit
        if (off - normal * off.dot(normal)).length > 0.0012:
            continue        # next to the card, not under it: its rim would be smeared outwards
        poly = brows.data.polygons[face]
        a, b, c = (brows.data.vertices[i].co for i in poly.vertices)
        ua, ub, uc = (Vector((*buv[l].uv, 0)) for l in poly.loop_indices)
        uv_ = barycentric_transform(hit, a, b, c, ua, ub, uc)
        al = float(bw[min(bh_ - 1, max(0, int(uv_.y * bh_))), min(bw_ - 1, max(0, int(uv_.x * bw_)))]) * 0.92
        px[ty, tx, :3] = px[ty, tx, :3] * (1 - al) + brow_tone * al
        got += al > 0.3
    if not got:
        warn("the brows are too small to show at a picture of %d pixels" % T)

weave = 1 + (rng.random((T, T), np.float32) - 0.5) * 0.18
if JOB.get("briefs"):
    top, low = J["spine"][2] - 0.012 * H, J["hip.r"][2] - 0.075 * H
    inside = soft(top - z, 0.004 * H) * soft(z - low, 0.004 * H) * np.clip((on_trunk - 0.5) / 0.2, 0, 1) * drawn
    band = inside * soft(z - (top - 0.016 * H), 0.002 * H)
    cloth = np.array(JOB["briefs"], np.float32) * weave[..., None] * (1 + 0.5 * band[..., None])
    px[..., :3] = px[..., :3] * (1 - inside[..., None]) + cloth * inside[..., None]
    rough = np.maximum(rough, inside * 0.9)
if JOB.get("top"):
    # a plain band around the chest, in the cloth of the briefs
    top, low = J["shoulder.r"][2] - 0.032 * H, J["chest"][2] + 0.012 * H
    inside = soft(top - z, 0.004 * H) * soft(z - low, 0.004 * H) * np.clip((on_chest - 0.6) / 0.15, 0, 1) * drawn
    cloth = np.array(JOB["top"], np.float32) * weave[..., None]
    px[..., :3] = px[..., :3] * (1 - inside[..., None]) + cloth * inside[..., None]
    rough = np.maximum(rough, inside * 0.9)

# the eyes get the largest empty square of the skin's layout
ep = pixels(eye_img)
eme = eyes.data
if ep[..., 3].min() < 0.5:        # a clear shell over the iris would be drawn black: it goes
    bm_ = bmesh.new()
    bm_.from_mesh(eme)
    lay = bm_.loops.layers.uv.active
    gone = []
    for f in bm_.faces:
        c = np.mean([l[lay].uv[:] for l in f.loops], 0)
        if ep[min(ep.shape[0] - 1, int(c[1] * ep.shape[0])), min(ep.shape[1] - 1, int(c[0] * ep.shape[1])), 3] < 0.5:
            gone.append(f)
    bmesh.ops.delete(bm_, geom=gone, context="FACES")
    bm_.to_mesh(eme)
    bm_.free()
G = min(64, T)
used = drawn.reshape(G, T // G, G, T // G).any((1, 3))
best = (0, 0, 0)
free = np.zeros((G + 1, G + 1), int)
for i in range(G - 1, -1, -1):
    for j in range(G - 1, -1, -1):
        free[i, j] = 0 if used[i, j] else 1 + min(free[i + 1, j], free[i, j + 1], free[i + 1, j + 1])
        if free[i, j] > best[0]:
            best = (int(free[i, j]), i, j)
side = min(best[0], G // 8) * (T // G)
if side < 8:
    stop("the skin's layout leaves no room for the eyes at %d pixels" % T)
y0, x0 = best[1] * (T // G), best[2] * (T // G)
euv = np.empty(len(eme.loops) * 2, np.float32)
eme.uv_layers.active.data.foreach_get("uv", euv)
euv = euv.reshape(-1, 2)
lo_, hi_ = euv.min(0), euv.max(0)
grid = (np.arange(side) + 0.5) / side
sx = np.clip(((lo_[0] + grid * (hi_[0] - lo_[0])) * ep.shape[1]).astype(int), 0, ep.shape[1] - 1)
sy = np.clip(((lo_[1] + grid * (hi_[1] - lo_[1])) * ep.shape[0]).astype(int), 0, ep.shape[0] - 1)
px[..., :3] *= shade[..., None]
# colour runs on past the edges of every piece of skin, or the seams would show the layout's background
known = drawn.copy()
for _ in range(8):
    acc, cnt = np.zeros((T, T, 4), np.float32), np.zeros((T, T), np.float32)
    both = np.concatenate([px[..., :3], rough[..., None]], -1)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        k_ = np.roll(known, (dy, dx), (0, 1))
        acc += np.roll(both, (dy, dx), (0, 1)) * k_[..., None]
        cnt += k_
    new = ~known & (cnt > 0)
    px[new, :3] = (acc[new] / cnt[new][:, None])[:, :3]
    rough[new] = (acc[new] / cnt[new][:, None])[:, 3]
    known |= new
px[y0:y0 + side, x0:x0 + side, :3] = ep[sy][:, sx, :3]
rough[y0:y0 + side, x0:x0 + side] = 0.12
shade[y0:y0 + side, x0:x0 + side] = 1
pad = 1.5 / side
euv = (euv - lo_) / (hi_ - lo_) * (1 - 2 * pad) + pad
euv = (euv * side + [x0, y0]) / T
eme.uv_layers.active.data.foreach_set("uv", euv.astype(np.float32).ravel())


def new_image(name, a, colour):
    img = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False)
    if not colour:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel())
    img.pack()
    return img


orm = np.zeros((T, T, 4), np.float32)
orm[..., 0], orm[..., 1], orm[..., 3] = np.clip(shade, 0, 1), rough, 1          # shade of the hollows, roughness, no metal
small = max(min(64, T), T // 4)
orm = orm.reshape(small, T // small, small, T // small, 4).mean((1, 3))
mat = bpy.data.materials.new(JOB["name"])
mat.use_nodes = True
mat.use_backface_culling = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
tex = nodes.new("ShaderNodeTexImage")
tex.image = new_image(JOB["name"] + "_skin", np.clip(px, 0, 1), True)
links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
tex2 = nodes.new("ShaderNodeTexImage")
tex2.image = new_image(JOB["name"] + "_orm", orm, False)
split = nodes.new("ShaderNodeSeparateColor")
links.new(tex2.outputs["Color"], split.inputs["Color"])
links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])

# ---- one mesh ---------------------------------------------------------------------

for o in (body, eyes):
    o.data.materials.clear()
    o.data.materials.append(mat)
    for l in list(o.data.uv_layers)[1:]:
        o.data.uv_layers.remove(l)
    o.data.uv_layers[0].name = "UVMap"
    o.vertex_groups.clear()
if brows:
    bpy.data.objects.remove(brows)
order = np.argsort(-W, 1)[:, :INFLUENCES]
groups = [body.vertex_groups.new(name=n) for n in NAMES]
for i in range(len(W)):
    ws = W[i, order[i]]
    ws = ws / ws.sum()
    for j, w_ in zip(order[i], ws):
        if w_ > 0.004:
            groups[j].add([i], float(w_), "REPLACE")
for o in (body, eyes):
    bm_ = bmesh.new()
    bm_.from_mesh(o.data)
    bmesh.ops.triangulate(bm_, faces=bm_.faces)
    bm_.to_mesh(o.data)
    bm_.free()
full = len(body.data.polygons) + len(eyes.data.polygons)
# the body is thinned before the eyes join it: thinned with it, the small eyes break apart first
bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.context.view_layer.objects.active = body
if TRIS and TRIS < full:
    mod = body.modifiers.new("less", "DECIMATE")
    mod.ratio = max(TRIS - len(eyes.data.polygons), 200) / len(body.data.polygons)
    mod.use_symmetry = True
    mod.symmetry_axis = "X"
    bpy.ops.object.modifier_apply(modifier="less")
eyes.vertex_groups.new(name="head").add(list(range(len(eyes.data.vertices))), 1.0, "REPLACE")
eyes.select_set(True)
bpy.ops.object.join()
me = body.data
for p in me.polygons:
    p.use_smooth = True
# thinning blends the weights of the points it merges: back to the allowed number of bones per point
over = 0
for v in me.vertices:
    gs = sorted(((g.group, g.weight) for g in v.groups), key=lambda g: -g[1])
    if len(gs) > INFLUENCES:
        over += 1
        for gi, _ in gs[INFLUENCES:]:
            body.vertex_groups[gi].remove([v.index])
        gs = gs[:INFLUENCES]
    total = sum(w_ for _, w_ in gs)
    for gi, w_ in gs:
        body.vertex_groups[gi].add([v.index], w_ / total if total else 1.0, "REPLACE")

# ---- skeleton ---------------------------------------------------------------------

bones = [("hips", None, "hips", "spine"), ("spine", "hips", "spine", "chest"), ("chest", "spine", "chest", "neck"),
         ("neck", "chest", "neck", "head"), ("head", "neck", "head", "crown")]
for s in ("r", "l"):
    if TINY:
        bones += [("clav" + s, "chest", "clav." + s, "shoulder." + s), ("arm" + s, "clav" + s, "shoulder." + s, "elbow." + s),
                  ("fore" + s, "arm" + s, "elbow." + s, "wrist." + s), ("hand" + s, "fore" + s, "wrist." + s, "knuckle." + s),
                  ("leg" + s, "hips", "hip." + s, "knee." + s), ("shin" + s, "leg" + s, "knee." + s, "ankle." + s),
                  ("foot" + s, "shin" + s, "ankle." + s, "ball." + s)]
    else:
        bones += [("clav" + s, "chest", "clav." + s, "shoulder." + s), ("arm" + s, "clav" + s, "shoulder." + s, "elbow." + s),
                  ("fore" + s, "arm" + s, "elbow." + s, "mid." + s), ("roll" + s, "fore" + s, "mid." + s, "wrist." + s),
                  ("hand" + s, "roll" + s, "wrist." + s, "knuckle." + s),
                  ("fing" + s, "hand" + s, "knuckle." + s, "fingermid." + s), ("tip" + s, "fing" + s, "fingermid." + s, "fingertip." + s),
                  ("thumb" + s, "hand" + s, "thumb." + s, "thumbtip." + s),
                  ("leg" + s, "hips", "hip." + s, "knee." + s), ("shin" + s, "leg" + s, "knee." + s, "ankle." + s),
                  ("foot" + s, "shin" + s, "ankle." + s, "ball." + s), ("toe" + s, "foot" + s, "ball." + s, "toe." + s)]
ad = bpy.data.armatures.new("skeleton")
arm = bpy.data.objects.new("rig", ad)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for name, parent, a, b in bones:
    e = ad.edit_bones.new(name)
    e.head, e.tail = Vector(J[a].tolist()), Vector(J[b].tolist())
    e.roll = 0
    if name[:-1] == "hand":
        e.align_roll(Vector(J["wide." + name[-1]].tolist()))      # the hand bone's z points towards the thumb
    if parent:
        e.parent = ad.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
body.parent = arm
body.modifiers.new("skin", "ARMATURE").object = arm

os.makedirs(os.path.dirname(JOB["out"]), exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=JOB["out"], export_format="GLB", use_selection=True, export_skins=True, export_animations=False,
                          export_image_format="WEBP", export_image_quality=90, export_tangents=False, export_yup=True)

# ---- preview: front, side, back and the face in one picture --------------------------

if JOB.get("preview"):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = 420, 600
    sc.render.image_settings.file_format = "PNG"
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    eye = bpy.data.objects.new("c", cam)
    sc.collection.objects.link(eye)
    sc.camera = eye
    tiles = []
    tmp = tempfile.mkdtemp(prefix="bodyforge-")
    views = (("front", H * 1.06, (0, -5, H / 2), (90, 0, 0)), ("side", H * 1.06, (5, 0, H / 2), (90, 0, 90)),
             ("back", H * 1.06, (0, 5, H / 2), (90, 0, 180)), ("face", 0.42, (0, -5, J["head"][2] + 0.065 * H / 1.9), (90, 0, 0)))
    for tag, scale, loc, rot in views:
        cam.ortho_scale = scale
        eye.location = loc
        eye.rotation_euler = [math.radians(a) for a in rot]
        sc.render.filepath = os.path.join(tmp, tag + ".png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(sc.render.filepath)
        tiles.append(pixels(img))
        os.remove(sc.render.filepath)
    os.rmdir(tmp)
    sheet = np.concatenate(tiles, 1)
    img = bpy.data.images.new("preview", sheet.shape[1], sheet.shape[0], alpha=True)
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw = JOB["preview"]
    img.file_format = "PNG"
    img.save()

# glTF frame: x left... y up, z front
god = lambda p: [round(float(p[0]), 4), round(float(p[2]), 4), round(float(-p[1]), 4)]
report = {
    "name": JOB["name"],
    "glb": JOB["out"],
    "preview": JOB.get("preview"),
    "bytes": os.path.getsize(JOB["out"]),
    "vertices": len(me.vertices),
    "triangles": len(me.polygons),
    "fullTriangles": full,
    "bones": len(bones),
    "boneNames": [b[0] for b in bones],
    "influences": INFLUENCES,
    "texture": T,
    "height": round(float(H), 4),
    "joints": {n: god(p) for n, p in J.items() if not n.startswith(("wide.", "mid."))},
    "pointsCutToInfluences": over,
    "warnings": WARNINGS,
    "seconds": round(time.time() - STARTED, 1),
}
if JOB.get("report"):
    json.dump(report, open(JOB["report"], "w", encoding="utf-8"), indent=1)
log("done", json.dumps({k: report[k] for k in ("bytes", "vertices", "triangles", "bones", "texture", "seconds")}))
