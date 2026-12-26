"""Makes two small invented test figures as .glb files, for trying FigureForge without any project's assets.

  blender -b --factory-startup --python blender/make_test_figure.py -- <folder>

Writes into <folder>:
  test_figure.glb   "Figurine": 8 bones, idle and walk. Front faces -Y in Blender (+Z in glTF), so the nose points at the camera.
  library.glb       "Tallie": the same body with other bone names, 20 % taller, clips "wave" and "dance".
  library.map.json  how the library's bones map onto the figure's bones (for --library / --map).
Each part has its own colour: red left arm, blue right arm, a backpack behind, a nose at the front, so that a
mirrored or turned sprite sheet is easy to see.
"""
import json, math, os, sys

import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else "test_figure_out")
os.makedirs(OUT, exist_ok=True)

# logical name -> (figure bone, library bone), head and tail in metres, z up, front = -Y
BONES = [
    ("hips", None, (0, 0, 0.95), (0, 0, 1.05), None),
    ("spine", None, (0, 0, 1.05), (0, 0, 1.35), "hips"),
    ("head", None, (0, 0, 1.35), (0, 0, 1.62), "spine"),
    ("upper_arm_L", None, (0.22, 0, 1.30), (0.24, 0, 1.00), "spine"),
    ("forearm_L", None, (0.24, 0, 1.00), (0.24, 0, 0.74), "upper_arm_L"),
    ("upper_arm_R", None, (-0.22, 0, 1.30), (-0.24, 0, 1.00), "spine"),
    ("forearm_R", None, (-0.24, 0, 1.00), (-0.24, 0, 0.74), "upper_arm_R"),
    ("thigh_L", None, (0.10, 0, 0.95), (0.10, 0, 0.52), "hips"),
    ("shin_L", None, (0.10, 0, 0.52), (0.10, 0, 0.06), "thigh_L"),
    ("thigh_R", None, (-0.10, 0, 0.95), (-0.10, 0, 0.52), "hips"),
    ("shin_R", None, (-0.10, 0, 0.52), (-0.10, 0, 0.06), "thigh_R"),
]
FIG = {b[0]: b[0] for b in BONES}
LIB = {"hips": "pelvis", "spine": "chest", "head": "head", "upper_arm_L": "arm_up_L", "forearm_L": "arm_lo_L",
       "upper_arm_R": "arm_up_R", "forearm_R": "arm_lo_R", "thigh_L": "leg_up_L", "shin_L": "leg_lo_L",
       "thigh_R": "leg_up_R", "shin_R": "leg_lo_R"}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
    return m


def build(names, scale, parts_for, clips, out_name):
    """names: logical -> bone name in this file. scale: height factor. clips: list of (clip name, frames, function)."""
    reset()
    arm_data = bpy.data.armatures.new("rig")
    arm = bpy.data.objects.new("rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for logical, _, head, tail, parent in BONES:
        eb = arm_data.edit_bones.new(names[logical])
        eb.head = Vector(head) * Vector((1, 1, scale))
        eb.tail = Vector(tail) * Vector((1, 1, scale))
        if parent:
            eb.parent = arm_data.edit_bones[names[parent]]
    bpy.ops.object.mode_set(mode="OBJECT")

    for part in parts_for(names, scale):
        name, dims, center, rgb, bone = part
        if name == "head":
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=1, location=(0, 0, center[2] * scale))
        else:
            bpy.ops.mesh.primitive_cube_add(size=1, location=(center[0], center[1], center[2] * scale))
        obj = bpy.context.active_object
        obj.name = name
        obj.dimensions = Vector(dims) * Vector((1, 1, scale))
        obj.data.materials.append(material(name, rgb))
        group = obj.vertex_groups.new(name=names[bone])
        group.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
        mod = obj.modifiers.new("arm", "ARMATURE")
        mod.object = arm
        obj.parent = arm

    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="POSE")
    for cname, frames, fn in clips:
        act = bpy.data.actions.new(cname)
        arm.animation_data_create()
        arm.animation_data.action = act
        for f in range(1, frames + 1):
            fn(arm, names, f, frames)
        arm.animation_data.action = None
    bpy.ops.object.mode_set(mode="OBJECT")
    # every clip is its own action; the glTF exporter writes each one as an animation
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, out_name), export_format="GLB", export_animations=True,
                              export_apply=False)
    print("WROTE", os.path.join(OUT, out_name))


def rot(pb, frame, x=0.0, y=0.0, z=0.0):
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = (math.radians(x), math.radians(y), math.radians(z))
    pb.keyframe_insert("rotation_euler", frame=frame)


def loc(pb, frame, v):
    pb.location = v
    pb.keyframe_insert("location", frame=frame)


def parts(names, scale):
    s = scale
    return [
        ("torso", (0.30, 0.18, 0.44), (0, 0, 1.00), (0.25, 0.45, 0.75), "spine"),
        ("hips_block", (0.28, 0.18, 0.14), (0, 0, 0.92), (0.25, 0.25, 0.55), "hips"),
        ("head", (0.24, 0.24, 0.26), (0, 0, 1.50), (0.95, 0.80, 0.60), "head"),
        ("nose", (0.06, 0.06, 0.08), (0, -0.15, 1.48), (1.0, 0.40, 0.20), "head"),
        ("backpack", (0.22, 0.08, 0.30), (0, 0.14, 1.02), (0.35, 0.35, 0.35), "spine"),
        ("arm_L", (0.09, 0.09, 0.30), (0.23, 0, 1.15), (0.85, 0.15, 0.15), "upper_arm_L"),
        ("forearm_L", (0.09, 0.09, 0.26), (0.24, 0, 0.87), (0.85, 0.15, 0.15), "forearm_L"),
        ("hand_L", (0.10, 0.10, 0.10), (0.24, 0, 0.70), (0.95, 0.80, 0.60), "forearm_L"),
        ("arm_R", (0.09, 0.09, 0.30), (-0.23, 0, 1.15), (0.15, 0.25, 0.85), "upper_arm_R"),
        ("forearm_R", (0.09, 0.09, 0.26), (-0.24, 0, 0.87), (0.15, 0.25, 0.85), "forearm_R"),
        ("hand_R", (0.10, 0.10, 0.10), (-0.24, 0, 0.70), (0.95, 0.80, 0.60), "forearm_R"),
        ("thigh_L", (0.11, 0.11, 0.43), (0.10, 0, 0.735), (0.20, 0.55, 0.25), "thigh_L"),
        ("shin_L", (0.10, 0.10, 0.44), (0.10, 0, 0.29), (0.20, 0.55, 0.25), "shin_L"),
        ("foot_L", (0.11, 0.22, 0.07), (0.10, -0.05, 0.03), (0.10, 0.10, 0.10), "shin_L"),
        ("thigh_R", (0.11, 0.11, 0.43), (-0.10, 0, 0.735), (0.20, 0.55, 0.25), "thigh_R"),
        ("shin_R", (0.10, 0.10, 0.44), (-0.10, 0, 0.29), (0.20, 0.55, 0.25), "shin_R"),
        ("foot_R", (0.11, 0.22, 0.07), (-0.10, -0.05, 0.03), (0.10, 0.10, 0.10), "shin_R"),
    ]


def idle(arm, names, f, n):
    t = 2 * math.pi * (f - 1) / n
    pb = arm.pose.bones
    loc(pb[names["hips"]], f, (0, 0, 0.012 * math.sin(t)))
    rot(pb[names["spine"]], f, x=2.0 * math.sin(t))
    rot(pb[names["head"]], f, z=6.0 * math.sin(t))
    rot(pb[names["upper_arm_L"]], f, x=4.0 * math.sin(t))
    rot(pb[names["upper_arm_R"]], f, x=-4.0 * math.sin(t))


def walk(arm, names, f, n):
    t = 2 * math.pi * (f - 1) / n
    pb = arm.pose.bones
    loc(pb[names["hips"]], f, (0, 0, 0.03 * abs(math.sin(t))))
    rot(pb[names["thigh_L"]], f, x=28 * math.sin(t))
    rot(pb[names["thigh_R"]], f, x=-28 * math.sin(t))
    rot(pb[names["shin_L"]], f, x=-22 * max(0.0, math.sin(t - 0.8)) ** 2 * 2)
    rot(pb[names["shin_R"]], f, x=-22 * max(0.0, -math.sin(t - 0.8)) ** 2 * 2)
    rot(pb[names["upper_arm_L"]], f, x=-22 * math.sin(t))
    rot(pb[names["upper_arm_R"]], f, x=22 * math.sin(t))


def wave(arm, names, f, n):
    t = 2 * math.pi * (f - 1) / n
    pb = arm.pose.bones
    rot(pb[names["upper_arm_R"]], f, x=-150, z=0)
    rot(pb[names["forearm_R"]], f, x=0, z=25 * math.sin(2 * t))
    rot(pb[names["spine"]], f, z=4 * math.sin(t))


def dance(arm, names, f, n):
    t = 2 * math.pi * (f - 1) / n
    pb = arm.pose.bones
    loc(pb[names["hips"]], f, (0, 0, 0.05 * abs(math.sin(t))))
    rot(pb[names["upper_arm_L"]], f, x=-80, z=40 * math.sin(t))
    rot(pb[names["upper_arm_R"]], f, x=-80, z=-40 * math.sin(t))
    rot(pb[names["spine"]], f, z=10 * math.sin(t))


def figure_parts(names, scale):
    return parts(names, scale)


build(FIG, 1.0, figure_parts, [("idle", 12, idle), ("walk", 16, walk)], "test_figure.glb")
build(LIB, 1.2, figure_parts, [("wave", 16, wave), ("dance", 16, dance)], "library.glb")

with open(os.path.join(OUT, "library.map.json"), "w", encoding="utf-8") as fh:
    json.dump({"root": LIB["hips"], "bones": {LIB[k]: FIG[k] for k in FIG}}, fh, indent=2)
    fh.write("\n")
print("DONE", OUT)
