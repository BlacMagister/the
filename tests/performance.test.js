import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Texture, Vector3 } from 'three'
import { frameBudget, graphicsProfile } from '../src/performance.js'
import { landscape } from '../src/land.js'
import { randomSeed, noise } from '../src/noise.js'

const device={hardwareConcurrency:8,deviceMemory:8,userAgent:'Android'}
const phone=graphicsProfile(device,false)

test('Android phones with eight cores still get the mobile rendering budget',()=>{
  const desktop={...device,userAgent:'Linux'}
  assert.equal(phone.small,true)
  assert.deepEqual(graphicsProfile(desktop,true),phone)
  assert.deepEqual(graphicsProfile({...desktop,userAgentData:{mobile:true}},false),phone)
  assert.equal(graphicsProfile(desktop,false).small,false)
  for(const limited of [{deviceMemory:4},{hardwareConcurrency:4}]){
    const profile=graphicsProfile({...device,...limited},false)
    assert.ok(profile.pixels<phone.pixels)
  }
})

test('rotation preserves pixel budget and aspect on a high-density phone',()=>{
  const budget=frameBudget(phone)
  const [w,h]=budget.size(400,692,2.25)
  assert.ok(w*h<=470000)
  assert.ok(Math.abs(w/h-400/692)<.002)
  assert.deepEqual(budget.size(692,400,2.25),[h,w])
  assert.deepEqual(budget.size(320,480,1),[320,480])
})

test('sustained frame drops lower resolution, brief stalls and short recoveries do not cause repeated resizes',()=>{
  const budget=frameBudget(phone)
  const initial=budget.size(390,820,3)
  const detail=budget.detail
  const frames=(n,fps)=>{
    let changes=0
    for(let i=0;i<n;i++) if(budget.sample(1/fps)) changes++
    return changes
  }
  budget.sample(.4)
  assert.equal(frames(60,60),0)
  assert.equal(frames(24,20),1)
  assert.ok(budget.detail<detail)
  assert.ok(budget.size(390,820,3)[0]<initial[0])
  assert.equal(frames(180,60),0)
  assert.equal(frames(150,60),1)
  assert.deepEqual(budget.size(390,820,3),initial)
  frames(60,10)
  assert.equal(frames(60,10),0)
  assert.ok(budget.detail>0)
  assert.ok(budget.size(390,820,3)[0]>=initial[0]*.59)
})

test('mobile terrain reuses one quad per grove and restores the full mesh on approach',async()=>{
  const scene=new Scene()
  const coast=new Texture()
  coast.userData.transform=new Vector3()
  const island={x:0,z:0,w:32,d:32,n:16,heights:new Float32Array(17*17).fill(22)}
  const data={islands:[island],arches:[],lighthouseSite:{x:0,y:22,z:0},randomSeed,noise}
  const update=await landscape(scene,new Texture(),new Texture(),coast,new Texture(),data,new Texture(),true,()=>{})
  const grove=scene.children.find(o=>o.geometry?.isInstancedBufferGeometry)
  const rock=scene.children.find(o=>o.geometry?.getAttribute('occlusion'))
  const full=rock.geometry
  assert.equal(full.index.count,16*16*6)
  assert.equal(grove.geometry.index.count,6)
  assert.ok(grove.geometry.instanceCount>1)
  for(const attr of ['anchor','leaf']){
    assert.equal(grove.geometry.getAttribute(attr).count,grove.geometry.instanceCount)
  }
  const camera={position:new Vector3(0,70,800)}
  update(camera,0,false,.74)
  assert.equal(grove.visible,false)
  assert.ok(rock.visible && rock.geometry.index.count<full.index.count)
  camera.position.z=80
  update(camera,1,false,.44)
  assert.equal(grove.visible,true)
  assert.equal(rock.geometry,full)
})
