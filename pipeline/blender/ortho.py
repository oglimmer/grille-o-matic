# Front and side orthographic renders of normalized models, to find part boxes for split_parts.
#   Blender -b --factory-startup --python pipeline/blender/ortho.py -- <out_dir> <glb...>
# Image: 520 px = 1.3 m; centre of the image is (x 0, y 0.65). Side view: game front (+Z) is on the LEFT.
import math
import os
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1 :]
out, files = args[0], args[1:]
sc = bpy.context.scene
for o in list(sc.objects):
    bpy.data.objects.remove(o, do_unlink=True)
sc.render.resolution_x = sc.render.resolution_y = 520
sc.world = bpy.data.worlds.new("w")
sc.world.color = (0.8, 0.8, 0.8)
light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
light.rotation_euler = (0.6, 0.3, 0.4)
sc.collection.objects.link(light)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.3
sc.collection.objects.link(cam)
sc.camera = cam
for f in files:
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    new = [o for o in sc.objects if o not in before]
    name = os.path.basename(f).split(".")[0]
    red = bpy.data.materials.new("red")
    red.diffuse_color = (1, 0, 0, 1)
    red.use_nodes = True
    bsdf = next(n for n in red.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1, 0, 0, 1)
    for o in new:  # cut-out parts (normalize.py) in red
        if o.name.startswith("part_") and o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(red)
    for view, loc, rot in [
        ("front", (0, -5, 0.65), (math.pi / 2, 0, 0)),
        ("side", (5, 0, 0.65), (math.pi / 2, 0, math.pi / 2)),
    ]:
        cam.location, cam.rotation_euler = loc, rot
        sc.render.filepath = f"{out}/{name}_{view}.png"
        bpy.ops.render.render(write_still=True)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
print("ortho: done")
