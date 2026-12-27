"""Build Aruna 07 with Blender 4.3. Run from the repository root.
blender -b --factory-startup --python scripts/airframe.py -- path/to/Aruna.blend
"""
import sys
from pathlib import Path
from math import pi, cos, sin, sqrt, tau
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
public = root / 'public'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Daylight")
scene.world.color = (0.33, 0.44, 0.58)
models = {}
materials = {}


def surface(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (*color, 1.)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    materials[name] = m


surface('Paint', (0.83, .02, .012), .21, .31)
surface('Red', (.81, .021, .008), .18, .26)
surface('Stripe', (1., .81, .48), .25, .25)
surface('Alloy', (.64, .707, .72), .83, .23)
surface('Steel', (.052, .078, .094), .61, .34)
surface('Cabin', (.007, .014, .023), .08, .69)
surface('Gold', (1., .48, .041), .54, .25)
surface('Glass', (.035, .19, .31), .38, .14)
surface('Blade', (.027, .038, .054), .39, .37)
surface('BladeTips', (.99, .52, .065), .34, .30)


def model(name, material, origin=(0, 0, 0)):
    models[name] = (material, Vector(origin), [], [], [])
    return name


for name in ['Red', 'Stripe', 'Alloy', 'Steel', 'Cabin', 'Gold', 'Glass', 'Paint']:
    model(name, name)

# Model in flight coordinates (+Y up, -Z forward), convert to Blender Z-up on write.
def loft(name, rows, flip=False):
    mat, origin, verts, uv, faces = models[name]
    width = len(rows[0])
    for k, row in enumerate(rows):
        assert len(row) == width
        for j, item in enumerate(row):
            x, y, z = Vector(item[:3]) - origin
            verts.append((x, -z, y))
            u, v = item[3:] or (.0, .0)
            uv.append((u / 2048, 1. - v / 1536))
            if j and k:
                i = len(verts) - 1
                f = (i-width-1, i-1, i, i-width)
                faces.append(f[::-1] if flip else f)


def hull(name, stations, n=32, half=False):
    rows = []
    for z, rx, ry, height in stations:
        row = []
        for i in range(n+1):
            a = pi*(i/n-.5) if half else tau*i/n
            row.append((rx*sin(a), height+ry*cos(a), z,
                        2+2042*(z+2.55)/6.29, 2+764*i/n))
        rows.append(row)
    loft(name, rows)


def oval(name, center, size, n=10, count=7):
    x, y, z = center
    w, h, d = size
    rows = []
    for j in range(count+1):
        phi = pi*(j/count-.5)
        rows.append([(x+w*cos(phi)*sin(tau*i/n), y+h*cos(phi)*cos(tau*i/n),
                      z+d*sin(phi)) for i in range(n+1)])
    loft(name, rows)


def tube(name, points, size, n=6):
    rows, side = [], None
    points = [Vector(p) for p in points]
    for j, p in enumerate(points):
        axis = (points[min(j+1, len(points)-1)] - points[max(0, j-1)]).normalized()
        up = axis.orthogonal().normalized() if side is None else axis.cross(side).normalized()
        side = up.cross(axis).normalized()
        rows.append([tuple(p+size*(cos(tau*i/n)*up+sin(tau*i/n)*side)) for i in range(n+1)])
    loft(name, rows)


def hoop(name, z, radius, gauge):
    tube(name, [(radius*sin(tau*i/40), radius*cos(tau*i/40), z) for i in range(41)], gauge, 5)


# Compound curves through the engine cowling, the cockpit and the tail cone.
hull('Paint', [
    (-2.55,.535,.535,0),(-2.531,.64,.64,0),(-2.46,.712,.712,0),
    (-2.36,.756,.756,0),(-2.16,.79,.79,0),(-1.83,.81,.81,0),
    (-1.742,.797,.797,0),(-1.703,.75,.75,0),(-1.655,.756,.77,.006),
    (-1.46,.77,.786,.012),(-1,.765,.8,.01),(-.59,.735,.795,.024),
    (0,.672,.747,.035),(.72,.574,.637,.071),(1.52,.447,.477,.102),
    (2.5,.284,.30,.153),(3.32,.154,.18,.189),(3.59,.089,.106,.21),
    (3.73,0,0,.23)], 44)
for mat, z, r, gauge in [('Steel',-1.724,.785,.026), ('Alloy',-1.798,.805,.012),
                          ('Gold',-2.508,.675,.018), ('Alloy',-2.545,.552,.019)]:
    hoop(mat, z, r, gauge)
oval('Cabin', (0,0,-2.525), (.605,.605,.036), 32, 6)
for j in range(16):
    a=tau*j/16
    tube('Steel', [(r*sin(a),r*cos(a),-2.56) for r in [.28,.55]], .035)
    oval('Alloy', (.662*sin(a),.662*cos(a),-2.522), (.018,.018,.019), 6, 4)
hull('Red', [(-3.43,.004,.004,0),(-3.395,.092,.092,0),(-3.279,.215,.215,0),
             (-3.10,.307,.307,0),(-2.9,.36,.36,0),(-2.67,.375,.375,0),(-2.594,.366,.366,0)])
hoop('Stripe',-2.81,.371,.024)
hoop('Alloy',-2.635,.369,.018)
oval('Alloy',(0,0,-3.415),(.061,.061,.036))
# Propeller blade sweep and twist, with the tip paint as a separate primitive.
for name, table in [
        ('Blade',[(.27,.064,.47),(.49,.103,.42),(.86,.135,.33),(1.33,.116,.20),(1.60,.099,.14)]),
        ('BladeTips',[(1.60,.099,.14),(1.75,.075,.12),(1.829,.033,.11),(1.84,0.,.11)])]:
    model(name, name, (0,0,-2.716))
    for j in range(3):
        a=tau*j/3
        rows=[]
        for r,w,twist in table:
            row=[]
            for i in range(11):
                b=tau*i/10
                along=w*cos(b)
                x=along*cos(twist)-r*r*.029
                z=-2.716+along*sin(twist)+.026*sin(b)
                row.append((x*cos(a)-r*sin(a),x*sin(a)+r*cos(a),z))
            rows.append(row)
        loft(name, rows)

# Bubble canopy and a seated pilot with visor and headrest.
pane=[(-.94,.022,.016,.81),(-.79,.28,.306,.759),(-.52,.445,.526,.716),
      (-.24,.498,.658,.667),(.18,.503,.699,.608),(.48,.471,.677,.571),
      (.78,.437,.568,.545),(1.08,.342,.382,.527),(1.30,.246,.23,.522),(1.57,.025,.024,.533)]
hull('Glass',pane,26,True)
oval('Cabin',(0,.633,.21),(.519,.213,1.047))
oval('Steel',(0,.872,.58),(.346,.304,.155))
oval('Cabin',(0,.819,.253),(.286,.313,.271))
oval('Stripe',(0,1.052,.145),(.222,.223,.221),16)
oval('Steel',(0,1.074,-.009),(.218,.105,.154),16)
for index in [1,3,6,8]:
    z,rx,ry,y=pane[index]
    arc=[(rx*sin(a),y+ry*cos(a),z) for a in [pi*(i/18-.5) for i in range(19)]]
    tube('Red' if index==6 else 'Alloy', arc, .039 if index==6 else .019)
tube('Steel',[(0,y+ry,z) for z,rx,ry,y in pane],.013)
for s in [-1,1]:
    tube('Red',[(s*rx,y,z) for z,rx,ry,y in pane],.038)
    oval('Red',(.634*s,-.293,-.377),(.36,.22,1.249),16,10)
    for i in range(5):
        x,z=s*(.758-.007*i),-1.527+i*.136
        oval('Cabin',(x,.139,z),(.041,.136,.048),8,5)
        tube('Alloy',[(x,.026,z-.065),(x*1.011,.245,z-.017)],.016,5)
        tube('Steel',[(x*.85,-.127,z),(x*1.071,-.157,z+.041),(x*1.104,-.174,z+.168)],.055)
        tube('Alloy',[(x*1.1,-.172,z+.14),(x*1.104,-.174,z+.168)],.057)

# Each moving surface has its own origin on the actual hinge.
for side,label in [(-1,'L'),(1,'R')]:
    for tail in [False,True]:
        hinge = 3.015 if tail else .231
        base = .232 if tail else -.308
        name = 'Elevator' if tail else 'Aileron'+label
        if name not in models:
            model(name,'Paint',(0,base,hinge))
        if tail:
            stations=[(.01,2.13,3.53),(.28,2.108,3.565),(.585,2.185,3.56),
                      (1.22,2.348,3.524),(1.58,2.508,3.468),(1.749,2.640,3.362),
                      (1.849,2.731,3.179),(1.89,2.840,3.041),(1.90,2.969,2.97)]
            first,last=1,5
        else:
            stations=[(.0,-1.64,.674),(.75,-1.58,.669),(1.05,-1.496,.638),
                      (2.28,-1.239,.603),(3.29,-1.053,.578),(4.36,-.839,.529),
                      (4.71,-.763,.489),(4.955,-.70,.415),(5.091,-.58,.321),
                      (5.216,-.441,.185),(5.28,-.307,.056),(5.306,-.158,-.151)]
            first,last=3,6
        def airfoil(idx, section):
            x,lead,back=stations[idx]
            width=back-lead
            pivot=min(.94,max(.36,(hinge-lead)/width))
            front=.0 if section!='rear' else pivot+.007
            rear=1. if section!='front' else pivot-.006
            points=[]
            for i in range(25):
                a=tau*i/24
                u=front+(rear-front)*(.5-.5*cos(a))
                t=5*.147*(.2969*sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4)
                if tail: t*=.729
                if (section=='rear' and i in [0,24]) or (section=='front' and i==12):
                    t=0
                z=lead+width*u
                camber=(.0 if tail else .039)*sin(pi*u)
                height=base+(0 if tail else x*.065)+camber+width*t*(1 if i<12 else -1)
                points.append((side*x,height,z,10+x*(510 if tail else 223),784+502*u))
            return points
        for start,end,section in [(0,first,'full'),(first,last,'front'),
                                    (last,len(stations)-1,'full'),(first,last,'rear')]:
            loft(name if section=='rear' else 'Paint',
                 [airfoil(i,section) for i in range(start,end+1)],side>0)
        if not tail:
            # Move the hinge to the dihedral, retaining the same world-space vertices.
            pivot=Vector((3.5*side,base+.065*3.5,hinge))
            mat,old,verts,uv,faces=models[name]
            offset=pivot-old
            models[name]=(mat,pivot,[(x-offset.x,y+offset.z,z-offset.y) for x,y,z in verts],uv,faces)
            oval('Alloy',(side*5.168,.027,-.31),(.079,.048,.153))
            oval('Steel',(side*2.17,-.035,-1.194),(.173,.081,.093))
            oval('Stripe',(side*2.17,-.035,-1.241),(.118,.058,.071))

# Fin and rudder share an atlas, with the lettering readable from either side.
model('Rudder','Paint',(0,.225,3.267))
fin=[(.22,1.75,3.68),(.41,2.15,3.699),(.79,2.515,3.756),(1.16,2.704,3.787),
     (1.507,2.92,3.809),(1.689,3.08,3.764),(1.773,3.205,3.641),(1.791,3.254,3.484)]
for name in ['Paint','Rudder']:
    for s in [-1,1]:
        rows=[]
        for y,front,back in fin:
            row=[]
            a,b=(front,3.255) if name=='Paint' else (3.279,back)
            for j in range(7):
                z=a+(b-a)*j/6
                thick=.082*sqrt(max(0.,1.-((2*z-front-back)/(back-front))**2))
                x=s*(thick+.003)
                row.append((x,y,z,1656-(z-3.161)*312*s,794+(1.81-y)*349))
            rows.append(row)
        loft(name,rows,s<0)
tube('Steel',[(0,.512,1.67),(0,1.018,1.75)],.016)
tube('Cabin',[(0,1.018,1.75),(0,1.779,3.258)],.005,4)
for name,(mat,origin,verts,uv,faces) in models.items():
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    tex=mesh.uv_layers.new(name='Livery')
    for loop in mesh.loops:
        tex.data[loop.index].uv=uv[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth=True
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    obj.location=(origin.x,-origin.z,origin.y)
    obj.data.materials.append(materials[mat])

# Export lean geometry and material slots. Three.js binds the three shared WebPs.
bpy.ops.export_scene.gltf(filepath=str(public/'aruna07.glb'), export_format='GLB',
                         export_yup=True,export_animations=False,export_tangents=False,
                         export_cameras=False,export_extras=False)
# Author a self-contained editable Blender source, including a preview animation.
nodes=materials['Paint'].node_tree.nodes
connect=materials['Paint'].node_tree.links.new
shader=nodes.get('Principled BSDF')
def image(name, color, y):
    node=nodes.new('ShaderNodeTexImage')
    node.location=(-765,y)
    node.image=bpy.data.images.load(str(public/(name+'.webp')))
    node.image.colorspace_settings.name='sRGB' if color else 'Non-Color'
    node.image.pack()
    return node.outputs['Color']
connect(image('racer',True,475),shader.inputs['Base Color'])
normal=nodes.new('ShaderNodeNormalMap')
normal.location=(-370,-315)
connect(image('racer-normal',False,-315),normal.inputs['Color'])
connect(normal.outputs[0],shader.inputs['Normal'])
split=nodes.new('ShaderNodeSeparateColor')
split.location=(-366,112)
connect(image('racer-orm',False,76),split.inputs[0])
connect(split.outputs[1],shader.inputs['Roughness'])
connect(split.outputs[2],shader.inputs['Metallic'])
materials['Glass'].node_tree.nodes.get('Principled BSDF').inputs['Transmission Weight'].default_value=.65
for name,axis,amp in [('AileronL',0,-.33),('AileronR',0,.33),('Rudder',2,-.22),('Elevator',0,-.18),
                      ('Blade',1,-tau*20),('BladeTips',1,-tau*20)]:
    obj=bpy.data.objects[name]
    for j in range(5):
        obj.rotation_euler[axis]=amp*(j/4 if axis==1 else sin(j*pi/2))
        obj.keyframe_insert(data_path='rotation_euler',index=axis,frame=1+24*j)
    if axis==1:
        for curve in obj.animation_data.action.fcurves:
            for key in curve.keyframe_points:
                key.interpolation='LINEAR'
scene.frame_start=1
scene.frame_end=96
scene.frame_set(1)
bpy.ops.object.light_add(type='SUN',location=(5,5,8),rotation=(.36,.51,1.1))
bpy.context.object.data.energy=3.4
bpy.ops.object.camera_add(location=(9,8,4.2))
cam=bpy.context.object
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=39
scene.camera=cam
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.resolution_x=1100
scene.render.resolution_y=754
scene.render.film_transparent=True
target=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else root.parent/"Aruna-07.blend"
target.parent.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(target.resolve()),compress=True)
