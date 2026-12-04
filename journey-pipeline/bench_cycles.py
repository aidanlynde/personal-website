# Phase 0 render benchmark: 1M-quad displaced terrain, Nishita sky, sun, volumetric haze, 1280x720.
# Usage: .venv/bin/python bench_cycles.py -- <samples>
import bpy, time, math, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
bpy.ops.mesh.primitive_grid_add(x_subdivisions=1000,y_subdivisions=1000,size=2000)
g=bpy.context.object
tex=bpy.data.textures.new("n","CLOUDS");tex.noise_scale=0.3
m=g.modifiers.new("d","DISPLACE");m.texture=tex;m.strength=300
bpy.ops.object.modifier_apply(modifier="d")
mat=bpy.data.materials.new("m");mat.use_nodes=True;g.data.materials.append(mat)
cam=bpy.data.cameras.new("c");co=bpy.data.objects.new("c",cam);s.collection.objects.link(co);s.camera=co
co.location=(0,-900,400);co.rotation_euler=(math.radians(80),0,0)
sun=bpy.data.objects.new("s",bpy.data.lights.new("s","SUN"));s.collection.objects.link(sun);sun.rotation_euler=(math.radians(36),0,math.radians(20))
w=bpy.data.worlds.new("w");s.world=w;w.use_nodes=True
sky=w.node_tree.nodes.new("ShaderNodeTexSky");w.node_tree.links.new(sky.outputs[0],w.node_tree.nodes["Background"].inputs[0])
vol=w.node_tree.nodes.new("ShaderNodeVolumeScatter");vol.inputs["Density"].default_value=0.0003
w.node_tree.links.new(vol.outputs[0],w.node_tree.nodes["World Output"].inputs["Volume"])
s.render.engine="CYCLES";s.cycles.device="CPU";s.cycles.samples=int(sys.argv[-1]);s.cycles.use_denoising=True
s.render.resolution_x,s.render.resolution_y=1280,720;import os;s.render.filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)),"work","bench.png")
t=time.time();bpy.ops.render.render(write_still=True);print("SECONDS",round(time.time()-t,1))
