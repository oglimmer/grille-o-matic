# Runs in a separate, windowless Blender (never in the user's open Blender: scene switching there crashed it twice).
#   npm run normalize -- <id>      (pipeline/normalize.ts reads the prompt file and starts Blender)
#   Blender -b --factory-startup --python pipeline/blender/normalize.py -- <root> <id> <height> <slots> <yaw>
# assets/raw/<id>.glb -> assets/raw/<id>.norm.glb
#   - uniform scale so the model is `height` metres tall
#   - origin at the floor centre (bottom of the bounding box)
#   - front faces glTF +Z (the game's station front); `yaw` (degrees) turns it if Tripo got it wrong
#   - empties: anchor_interact (front edge, top), anchor_slot_0..n-1 (on top, in a row)
#   - parts: faces fully inside a box become their own node `part_<name>` with its origin at `pivot`
#     (game coordinates: x right, y up, z front), so the game can move them (oven door, fryer basket)
import json
import math
import sys

import bmesh

import bpy
from mathutils import Matrix, Vector


def normalize(root, asset_id, height, slots=1, yaw=0.0, parts=()):
    sc = bpy.context.scene
    for o in list(sc.objects):  # factory startup cube, camera, light
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=f"{root}/assets/raw/{asset_id}.glb")
    meshes = [o for o in sc.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"{asset_id}: no mesh in the GLB")

    # One root object; Tripo's node may carry its own transform, so bake everything into the mesh.
    for o in sc.objects:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.parent = None
    for o in list(sc.objects):
        if o is not obj:
            bpy.data.objects.remove(o, do_unlink=True)
    obj.matrix_world = Matrix.Rotation(math.radians(yaw), 4, "Z") @ obj.matrix_world
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Blender is Z-up; glTF +Z (game front) is Blender -Y.
    co = [v.co for v in obj.data.vertices]
    lo = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    hi = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    s = height / (hi.z - lo.z)
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    obj.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation(-centre))
    obj.name = asset_id
    w, d = (hi.x - lo.x) * s, (hi.y - lo.y) * s

    def empty(name, loc):
        e = bpy.data.objects.new(name, None)
        e.empty_display_size = 0.05
        e.location = loc
        sc.collection.objects.link(e)
        e.parent = obj

    empty("anchor_interact", (0, -d / 2, height))
    # shortcut: slots in a row on top of the bounding box; place them by hand (fryer basket, pan) when it looks wrong.
    for i in range(slots):
        x = (i - (slots - 1) / 2) * min(0.25, w / max(slots, 1))
        empty(f"anchor_slot_{i}", (x, 0, height))

    for part in parts:
        split_part(obj, part)

    out = f"{root}/assets/raw/{asset_id}.norm.glb"
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=False)
    print(f"{asset_id}: {w:.2f} x {height:.2f} x {d:.2f} m, {len(obj.data.polygons)} faces -> {out}")


def split_part(obj, part):
    g2b = lambda v: Vector((v[0], -v[2], v[1]))  # game (y up, z front) -> Blender (z up, -y front)
    lo, hi = g2b(part["min"]), g2b(part["max"])
    lo, hi = Vector(map(min, lo, hi)), Vector(map(max, lo, hi))
    inside = lambda c: all(lo[i] <= c[i] <= hi[i] for i in range(3))
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    picked = [f for f in bm.faces if all(inside(v.co) for v in f.verts)]
    if not picked:
        raise RuntimeError(f"part {part['name']}: no faces in the box")
    # Copy the picked faces into a new mesh, then delete them from the main one.
    new_bm = bm.copy()
    keep = {f.index for f in picked}
    bmesh.ops.delete(new_bm, geom=[f for f in new_bm.faces if f.index not in keep], context="FACES")
    bmesh.ops.delete(bm, geom=picked, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    me = bpy.data.meshes.new(f"part_{part['name']}")
    new_bm.to_mesh(me)
    new_bm.free()
    for m in obj.data.materials:
        me.materials.append(m)
    pivot = g2b(part["pivot"])
    me.transform(Matrix.Translation(-pivot))
    o = bpy.data.objects.new(f"part_{part['name']}", me)
    o.location = pivot
    bpy.context.scene.collection.objects.link(o)
    o.parent = obj
    print(f"part {part['name']}: {len(picked)} faces")

if __name__ == "__main__" and "--" in sys.argv:
    a = sys.argv[sys.argv.index("--") + 1 :]
    root, asset_id, height, slots, yaw = a[:5]
    normalize(root, asset_id, float(height), int(slots), float(yaw), json.loads(a[5]) if len(a) > 5 else [])
