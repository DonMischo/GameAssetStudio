"""FigureForge render job: draws the frames of a rigged .glb for every clip, direction and camera preset.

  blender -b --factory-startup --python-exit-code 1 --python blender/render_figure.py -- <job.json>

Called by src/blender.mjs; the job file is written there (see README, "Job file"). Output: PNG frames in the job's
work folder and <work>/manifest.json, which Node reads to build the sheets. Blender itself does no sheet work.

Conventions: Blender Z up, the figure stands on the origin and faces -Y (glTF +Z). Direction k turns the figure
k * 360 / N degrees about Z (after the job's "turn"), the camera does not move between directions; direction 0 faces
the camera in the front preset. Framing is one sphere around the figure's axis, computed from every frame of every
clip, so the pivot does not move between frames.
"""
import json
import math
import os
import sys
import traceback

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

FPS = 24.0          # the rate the clips are read at (their keyframes are in frames of this rate)
MARGIN = 1.08       # how much empty space the sphere leaves around the figure


def log(*a):
    print("FIGUREFORGE", *a, flush=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arms = [o for o in new if o.type == "ARMATURE"]
    if not arms:
        raise RuntimeError(f"{path} has no armature (a skeleton) in it")
    return new, arms[0]


def depth(bone):
    d = 0
    while bone.parent:
        bone, d = bone.parent, d + 1
    return d


def set_action(arm, act):
    if arm.animation_data is None:
        arm.animation_data_create()
    anim = arm.animation_data
    if anim.action is not act:
        anim.action = act
    if hasattr(anim, "action_slot") and anim.action_slot is None and len(act.slots):
        anim.action_slot = act.slots[0]


def set_time(t):
    f = math.floor(t)
    bpy.context.scene.frame_set(int(f), subframe=t - f)
    bpy.context.view_layer.update()


def sample_times(act, fps):
    start, end = act.frame_range[0], act.frame_range[1]
    seconds = max(0.0, (end - start) / FPS)
    n = max(1, round(seconds * fps))
    return [start + i * (end - start) / n for i in range(n)] if end > start else [start], n


def own_clip(name, act, arm, fps):
    times, n = sample_times(act, fps)

    def apply(i):
        set_action(arm, act)
        set_time(times[i])
    return {"name": name, "n": n, "apply": apply}


def retarget_clip(name, lib, act, fig_arm, fig_bones_mapped, fps):
    """Samples a library action and turns it into poses for the figure's mapped bones.

    The rotation of every mapped bone is taken relative to its rest pose in world space and applied to the figure's rest
    pose of the same bone, so the two rigs may have different bone roll. The root moves with the library's root, scaled
    by the ratio of the two root heights. Limb lengths are not adapted: no IK, feet may slide or float."""
    lib_arm, bone_map = lib["arm"], lib["map"]
    lw = lib_arm.matrix_world.copy()
    fw = fig_arm.matrix_world.copy()
    lw3, fw3 = lw.to_3x3(), fw.to_3x3()
    fw_inv = fw.inverted()
    lib_root_name = lib.get("root") or next(b.name for b in lib_arm.data.bones if b.parent is None and b.name in bone_map)
    fig_root_name = bone_map[lib_root_name]
    lib_rest_root = lw @ lib_arm.data.bones[lib_root_name].head_local
    fig_rest_root = fw @ fig_arm.data.bones[fig_root_name].head_local
    scale = (fig_rest_root.z / lib_rest_root.z) if abs(lib_rest_root.z) > 1e-6 else 1.0
    times, n = sample_times(act, fps)
    frames = []
    set_action(lib_arm, act)
    for t in times:
        set_time(t)
        row = []
        for lname, fname in bone_map.items():
            lpb = lib_arm.pose.bones[lname]
            # rotation of the library bone relative to its rest pose, in its armature space ...
            rel = lpb.matrix.to_3x3() @ lib_arm.data.bones[lname].matrix_local.to_3x3().inverted()
            # ... moved into world space, then applied to the figure's rest orientation of the same bone, in
            # the figure's armature space
            rel_w = lw3 @ rel @ lw3.inverted()
            tgt_rest = fig_arm.data.bones[fname].matrix_local.to_3x3()
            desired = fw3.inverted() @ rel_w @ fw3 @ tgt_rest
            head = None
            if fname == fig_root_name:
                head_w = lw @ lib_arm.pose.bones[lib_root_name].matrix.translation
                head = fw_inv @ (fig_rest_root + (head_w - lib_rest_root) * scale)
            row.append((fname, desired, head))
        frames.append(row)

    order = sorted(bone_map.values(), key=lambda name: depth(fig_arm.data.bones[name]))
    rank = {name: i for i, name in enumerate(order)}

    def apply(i):
        if fig_arm.animation_data is not None:
            fig_arm.animation_data.action = None
        for pb in fig_arm.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        for fname, rot, head in sorted(frames[i], key=lambda r: rank[r[0]]):
            pb = fig_arm.pose.bones[fname]
            pivot = head if head is not None else pb.matrix.translation.copy()
            pb.matrix = Matrix.Translation(pivot) @ rot.to_4x4()
            bpy.context.view_layer.update()
    return {"name": name, "n": n, "apply": apply}


def mesh_points(meshes, dg):
    """World positions of the deformed vertices, for the current pose."""
    pts = []
    for o in meshes:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        try:
            pts += [o.matrix_world @ v.co for v in me.vertices]
        finally:
            ev.to_mesh_clear()
    return pts


def fit_ortho(points, centre, cam, n, turn, w, h):
    """The orthographic size at which every point of every direction lies inside the frame, with MARGIN around."""
    m = cam.matrix_world.to_3x3()
    right, up = m @ Vector((1, 0, 0)), m @ Vector((0, 1, 0))
    half_w = half_h = 0.0
    for k in range(n):
        a = math.radians(turn + k * 360.0 / n)
        c, s = math.cos(a), math.sin(a)
        for p in points:
            v = p - centre
            x, y = c * v.x - s * v.y, s * v.x + c * v.y
            sx = x * right.x + y * right.y + v.z * right.z
            sy = x * up.x + y * up.y + v.z * up.z
            half_w = max(half_w, abs(sx))
            half_h = max(half_h, abs(sy))
    ax, ay = w / max(w, h), h / max(w, h)     # visible share of the ortho size, per axis
    return max(2 * half_w * MARGIN / ax, 2 * half_h * MARGIN / ay, 0.1)


def main():
    with open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8") as fh:
        job = json.load(fh)
    work = job["work"]
    os.makedirs(work, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")
    sc = bpy.context.scene
    sc.render.fps, sc.render.fps_base = int(FPS), 1.0

    fig_objs, fig_arm = import_glb(job["figure"])
    fig_meshes = [o for o in fig_objs if o.type == "MESH"]
    fig_roots = [o for o in fig_objs if o.parent is None]
    fig_base = {o: o.matrix_world.copy() for o in fig_roots}
    own = {a.name: a for a in bpy.data.actions}
    fig_fw = fig_arm.matrix_world.copy()
    log("figure", fig_arm.name, "bones", len(fig_arm.data.bones), "clips", sorted(own))

    libs = []
    for L in job.get("libraries", []):
        before = set(bpy.data.actions)
        objs, arm = import_glb(L["glb"])
        acts = {a.name: a for a in bpy.data.actions if a not in before}
        libs.append({"objs": objs, "arm": arm, "acts": acts, "map": L["map"]["bones"], "root": L["map"].get("root")})
        log("library", L["glb"], "clips", sorted(acts))

    fps = float(job["fps"])
    clips = []
    for spec in job["anims"]:
        if spec["from"] == "figure":
            act = own.get(spec["clip"])
            if act is None:
                raise RuntimeError(f"no clip '{spec['clip']}' in the figure")
            clips.append(own_clip(spec["name"], act, fig_arm, fps))
        else:
            lib = libs[spec["library"]]
            act = lib["acts"].get(spec["clip"])
            if act is None:
                raise RuntimeError(f"no clip '{spec['clip']}' in library {spec['library']}")
            clips.append(retarget_clip(spec["name"], lib, act, fig_arm, lib["map"], fps))
    for lib in libs:
        for o in lib["objs"]:
            bpy.data.objects.remove(o, do_unlink=True)

    # framing: every frame of every clip, measured with the figure facing the default way
    corners = []
    dg = bpy.context.evaluated_depsgraph_get()
    for clip in clips:
        for i in range(clip["n"]):
            clip["apply"](i)
            bpy.context.view_layer.update()
            corners += mesh_points(fig_meshes, bpy.context.evaluated_depsgraph_get())
    if not corners:
        raise RuntimeError("the figure has no mesh to draw")
    zc = (min(p.z for p in corners) + max(p.z for p in corners)) / 2
    centre = Vector((0, 0, zc))
    log("framing centre z", round(zc, 3), "points", len(corners))

    W, H, S = int(job["width"]), int(job["height"]), int(job["supersample"])
    N, turn = int(job["directions"]), float(job["turn"])
    world = bpy.data.worlds.new("figureforge_world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.45  # world + sun stay near 1x, so lit surfaces keep their colour
    sc.world = world
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 1.8
    sun_obj = bpy.data.objects.new("sun", sun)
    sc.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(50), 0, math.radians(25))

    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = int(job["samples"])
    sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.render.resolution_x, sc.render.resolution_y = W * S, H * S
    sc.render.resolution_percentage = 100

    cam_data = bpy.data.cameras.new("figureforge_camera")
    cam_data.type = "ORTHO"
    cam_data.clip_start, cam_data.clip_end = 0.01, 200.0
    cam = bpy.data.objects.new("figureforge_camera", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    presets = []
    ortho_of = {}
    for p in job["presets"]:
        el, az = math.radians(p["elevation"]), math.radians(p["azimuth"])
        offset = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * 20.0
        cam.location = centre + offset
        cam.rotation_mode = "QUATERNION"
        cam.rotation_quaternion = (centre - cam.location).normalized().to_track_quat("-Z", "Y")
        bpy.context.view_layer.update()
        cam_data.ortho_scale = fit_ortho(corners, centre, cam, N, turn, W, H)
        x, y, _ = world_to_camera_view(sc, cam, Vector((0, 0, 0)))
        anchor = [round(x * W, 3), round((1 - y) * H, 3)]
        presets.append({"name": p["name"], "anchor": anchor})
        ortho_of[p["name"]] = cam_data.ortho_scale
        log("preset", p["name"], "anchor", anchor)

        for clip in clips:
            out_dir = os.path.join(work, p["name"], clip["name"])
            os.makedirs(out_dir, exist_ok=True)
            for k in range(N):
                ang = math.radians(turn + k * 360.0 / N)
                for root in fig_roots:
                    root.matrix_world = Matrix.Rotation(ang, 4, "Z") @ fig_base[root]
                bpy.context.view_layer.update()
                for i in range(clip["n"]):
                    clip["apply"](i)
                    sc.render.filepath = os.path.join(out_dir, f"d{k}_f{i:03d}.png")
                    bpy.ops.render.render(write_still=True)
            log("rendered", p["name"], clip["name"], clip["n"] * N, "frames")

    manifest = {
        "ok": True,
        "width": W, "height": H, "supersample": S, "directions": N, "fps": fps,
        "presets": presets,
        "anims": [{"name": c["name"], "frames": c["n"]} for c in clips],
        "framing": {"centre_z": zc, "ortho": {p["name"]: round(ortho_of[p["name"]], 4) for p in presets}},
    }
    with open(os.path.join(work, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    log("done")


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
