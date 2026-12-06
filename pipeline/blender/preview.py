# Blender -b --factory-startup --python pipeline/blender/preview.py -- <out.png> <glb> [<glb> ...]
# Renders each model from the front-left (the game's camera side) in a row, for a quick check.
import math
import sys

import bpy
from mathutils import Vector

out, *files = sys.argv[sys.argv.index("--") + 1 :]
sc = bpy.context.scene
for o in list(sc.objects):
    bpy.data.objects.remove(o, do_unlink=True)
x = 0.0
for f in files:
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=f)
    new = [o for o in sc.objects if o not in before and o.parent is None]
    for o in new:
        o.location.x += x
    x += 2.2
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = x + 0.4
mid = Vector(((x - 2.2) / 2, 0, 0.9))
cam.location = mid + Vector((-4, -9, 5))
cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
sc.collection.objects.link(sun)
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (0.6, 0.6, 0.6)
sc.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
sc.render.resolution_x, sc.render.resolution_y = 300 * len(files), 420
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print("preview:", out)
