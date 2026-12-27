import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { gates, route, start } from '../src/flight.js'
import { arches, collides, islands, stacks } from '../src/islands.js'
import { hitsArch, seaStacks } from '../src/karst.js'
import { archGeometry } from '../src/land.js'

test('seeded stacks leave the full corridor clear, including turns',()=>{
  const path=[start,...route]
  const generated=seaStacks(path,()=>0)
  assert.deepEqual(generated,seaStacks(path,()=>0))
  assert.ok(stacks.length>0 && stacks.length<generated.length)
  for(const p of stacks){
    assert.ok(islands.includes(p))
    assert.ok(Math.max(...p.heights)>0)
    for(let i=0;i<=p.n;i++){
      const edge=i*(p.n+1)
      for(const k of [i,edge,edge+p.n,p.n*(p.n+1)+i]) assert.ok(p.heights[k]<0)
    }
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const dir=new Vector3(b.x-a.x,0,b.z-a.z)
      const center=new Vector3(p.x-a.x,0,p.z-a.z)
      const t=Math.max(0,Math.min(1,center.dot(dir)/dir.lengthSq()))
      assert.ok(center.distanceTo(dir.multiplyScalar(t))>=43+Math.hypot(p.w,p.d))
    }
  }
})

test('all four openings clear the full tilted ring and its outer glow',()=>{
  for(const arch of arches){
    const gate=gates.find(g=>g.center.x===arch.x && g.center.z===arch.z)
    const right=new Vector3(0,1,0).cross(gate.normal).normalize()
    const up=gate.normal.clone().cross(right)
    for(let i=0;i<72;i++){
      const t=i*Math.PI/36, r=gate.radius*1.1
      const p=gate.center.clone().addScaledVector(right,r*Math.cos(t)).addScaledVector(up,r*Math.sin(t))
      assert.equal(collides(p),false)
    }
  }
})

test('collision follows the roof and underside of the actual 3D triangles',()=>{
  const ray=new Raycaster()
  const material=new MeshBasicMaterial({side:DoubleSide})
  for(const arch of arches){
    const mesh=new Mesh(archGeometry(arch),material)
    const far=archGeometry(arch,2)
    assert.ok(far.index.count<mesh.geometry.index.count/3)
    const c=Math.cos(arch.yaw),s=Math.sin(arch.yaw)
    for(const u of [-.88,-.57,-.23,.037,.33,.61,.89]){
      for(const depth of [-7,0,6]){
        const x=arch.x+u*arch.a*c+depth*s, z=arch.z-u*arch.a*s+depth*c
        ray.set(new Vector3(x,200,z),new Vector3(0,-1,0))
        const hits=ray.intersectObject(mesh)
        assert.equal(hits.length,2)
        const [top,bottom]=hits.map(hit=>hit.point.y)
        assert.equal(hitsArch(arch,x,top+.05,z),false)
        assert.equal(hitsArch(arch,x,top-.05,z),true)
        assert.equal(hitsArch(arch,x,bottom+.05,z),true)
        assert.equal(hitsArch(arch,x,bottom-.05,z),false)
      }
    }
  }
})
