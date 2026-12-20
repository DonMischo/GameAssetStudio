# Renders .glb models side by side for the README pictures. Not part of the package or the tests.
#   blender -b -P docs/render.py -- <out.png> <a.glb> [b.glb ...]
import math
import os
import sys

import bpy
from mathutils import Vector

out, *models = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def bounds(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects if o.type == "MESH" for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


groups, width = [], 0.0
for path in models:
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    new = [o for o in scene.objects if o not in before]
    bpy.context.view_layer.update()
    lo, hi = bounds(new)
    groups.append((new, lo, hi))
    width = max(width, hi[0] - lo[0])

step = width * 1.35
for i, (new, lo, hi) in enumerate(groups):
    shift = Vector(((i - (len(groups) - 1) / 2) * step - (lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    for o in new:
        if o.parent not in new:
            o.location += shift
bpy.context.view_layer.update()
lo, hi = bounds(scene.objects)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
tilt = math.radians(72)
cam.rotation_euler = (tilt, 0, 0)
middle = Vector((0, 0, (lo[2] + hi[2]) / 2))
cam.location = middle + Vector((0, -math.sin(tilt), math.cos(tilt))) * 20
cam.data.ortho_scale = (hi[0] - lo[0]) * 1.12
scene.collection.objects.link(cam)
scene.camera = cam

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 2.6
sun.rotation_euler = (math.radians(45), math.radians(-25), 0)
scene.collection.objects.link(sun)

world = bpy.data.worlds.new("w")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.75, 0.78, 0.85, 1)
bg.inputs["Strength"].default_value = 0.6
scene.world = world

r = scene.render
r.engine = "BLENDER_EEVEE"
r.resolution_x = 960
r.resolution_y = max(2, round(960 * (hi[2] - lo[2] + 0.45 * (hi[1] - lo[1])) * 1.15 / cam.data.ortho_scale))
r.film_transparent = True
r.filepath = os.path.abspath(out)
scene.view_settings.view_transform = "Standard"
bpy.ops.render.render(write_still=True)
print("RENDERED", out, r.resolution_x, r.resolution_y)
