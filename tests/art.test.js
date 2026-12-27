import {test} from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { centerZ, coastSize, coastTransform, radius, regions } from '../src/region.js'
import { islands, arches } from '../src/islands.js'
import { start,route } from '../src/flight.js'

const asset = name=>readFile(new URL('../public/'+name,import.meta.url))
test('Blender export has UVs and independent moving surfaces with hinge origins',async()=>{
  const bytes=await asset('aruna07.glb')
  assert.equal(bytes.toString('utf8',0,4),'glTF')
  assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const nodes=Object.fromEntries(gltf.nodes.map(n=>[n.name,n]))
  for(const name of ['AileronL','AileronR','Elevator','Rudder','Blade','BladeTips']){
    const obj=nodes[name]
    assert.equal(obj.translation.length,3)
    const attr=gltf.meshes[obj.mesh].primitives[0].attributes
    assert.equal(gltf.accessors[attr.TEXCOORD_0].count,gltf.accessors[attr.POSITION].count)
  }
  assert.equal(nodes.AileronL.translation[0],-nodes.AileronR.translation[0])
  assert.deepEqual(nodes.Blade.translation,nodes.BladeTips.translation)
  for(const name of ['racer','racer-orm','racer-normal','limestone','strata','cirrus','scrub','crown']){
    const webp=await asset(name+'.webp')
    const mobile=await asset('mobile/'+name+'.webp')
    assert.equal(webp.toString('utf8',8,12),'WEBP')
    assert.equal(mobile.toString('utf8',8,12),'WEBP')
    assert.ok(mobile.length<webp.length,name)
  }
})

test('every marked region and all gates are within the free-flight boundary and coastal map',()=>{
  assert.equal(arches.length,4)
  const total=route.reduce((n,p,i)=>n+p.distanceTo(route[i-1]||start),0)
  assert.ok(total>8600)
  const [scale,tx,tz]=coastTransform
  assert.equal(Math.floor(coastSize*(centerZ*scale+tz)),coastSize/2)
  assert.equal(Math.floor(coastSize*tx),coastSize/2)
  const points=[...route,...islands,...regions.map(([,x,z])=>({x,z}))]
  for(const {x,z} of points){
    assert.ok(Math.hypot(x,z-centerZ)<radius)
    assert.ok(x*scale+tx>0 && x*scale+tx<1)
    assert.ok(z*scale+tz>0 && z*scale+tz<1)
  }
})
