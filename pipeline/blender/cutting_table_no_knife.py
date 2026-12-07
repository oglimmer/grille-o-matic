# Removes the knife from the cutting table (it distracted players). Run after normalize, before optimize:
#   Blender -b --factory-startup --python pipeline/blender/cutting_table_no_knife.py -- "$PWD"
#   npm run optimize -- cutting_table
# Edits assets/raw/cutting_table.norm.glb in place: cuts out the knife faces above the board and
# puts a flat wood face just under the board top, so only the cut-out spot shows it.
import bpy, sys, bmesh
from mathutils import Vector
root = sys.argv[sys.argv.index('--')+1]
path = f"{root}/assets/raw/cutting_table.norm.glb"
X0, X1, Y0, Y1 = -0.265, 0.235, -0.195, 0.035  # knife box (measured), Blender coords
TOP = 0.811  # board top height
for o in list(bpy.context.scene.objects): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=path)
m = [o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bm = bmesh.new(); bm.from_mesh(m.data); uvl = bm.loops.layers.uv.active
inside = lambda v: X0 <= v.co.x <= X1 and Y0 <= v.co.y <= Y1
ref = min((f for f in bm.faces if f.normal.z > 0.95 and abs(f.calc_center_median().z - TOP) < 0.004
           and not any(inside(v) for v in f.verts)),
          key=lambda f: (f.calc_center_median() - Vector((0, Y0 - 0.03, TOP))).length)
uv = ref.loops[0][uvl].uv.copy()
cut = [f for f in bm.faces if f.calc_center_median().z > TOP - 0.004
       and X0 <= f.calc_center_median().x <= X1 and Y0 <= f.calc_center_median().y <= Y1]
bmesh.ops.delete(bm, geom=cut, context='FACES')
# A flat wood face just under the board top shows only where the knife was cut out.
q = [bm.verts.new((x, y, TOP - 0.002)) for x, y in ((-0.24, -0.215), (0.245, -0.215), (0.245, 0.055), (-0.24, 0.055))]
plate = bm.faces.new(q)
plate.material_index = ref.material_index; plate.smooth = True
for l in plate.loops: l[uvl].uv = uv
print("cutting_table: knife removed,", len(cut), "faces cut")
bm.normal_update(); bm.to_mesh(m.data)
bpy.context.view_layer.objects.active = m
bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.export_scene.gltf(filepath=path, export_format='GLB')
