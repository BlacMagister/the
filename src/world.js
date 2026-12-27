import { flightEffects } from './effects.js'
import * as THREE from 'three'
import { makePlane, loadAirframe } from './plane.js'
import { landscape } from './land.js'
import { ocean, skyDome } from './sea.js'

function ringCourse(scene,gates) {
  const course=new THREE.Group()
  scene.add(course)
  const rings=[]
  const rim=new THREE.TorusGeometry(1,.036,8,72)
  const circle=new THREE.TorusGeometry(.952,.006,6,72)
  const pulse=new THREE.TorusGeometry(1.064,.008,5,22,1.1)
  const yellow=new THREE.MeshBasicMaterial({color:0xffad0d})
  const ivory=new THREE.MeshBasicMaterial({color:0xfffcd1})
  const next=new THREE.MeshBasicMaterial({color:0xffe7a1,transparent:true,opacity:.66})
  const soft=new THREE.MeshBasicMaterial({color:0xffab05,transparent:true,opacity:.13,depthWrite:false})
  const aura=new THREE.TorusGeometry(1,.098,6,72)
  for(let i=0; i<4; i++){
    const group=new THREE.Group()
    const track=new THREE.Mesh(rim, i===0 ? yellow : next)
    const spin=new THREE.Group()
    group.add(track)
    if(i===0){
      group.add(spin,new THREE.Mesh(circle,ivory),new THREE.Mesh(aura,soft))
      for(let part=0; part<3; part++){
        const arc=new THREE.Mesh(pulse,ivory)
        arc.rotation.z=part*Math.PI*2/3
        spin.add(arc)
      }
    }
    course.add(group)
    rings.push({group,spin})
  }
  return (index,time,show)=>{
    course.visible=show
    if(!show)return
    rings.forEach(({group,spin},j)=>{
      const g=gates[index+j]
      group.visible=!!g
      if(!g)return
      group.position.copy(g.center)
      group.quaternion.setFromUnitVectors(axis,g.normal)
      group.scale.setScalar(g.radius)
      spin.rotation.z=time*1.2
    })
  }
}
const axis=new THREE.Vector3(0,0,1)
const vertex=new THREE.Vector3()
const orbit=new THREE.Euler()

export async function createWorld(canvas,atlas,signal,worldData) {
  const loader=new THREE.TextureLoader()
  const [model,sky,rock,foliage,leaves,surface]=await Promise.all([
    loadAirframe(loader),
    ...['cirrus','limestone','scrub','crown','strata'].map(name=>loader.loadAsync(import.meta.env.BASE_URL+name+'.webp')),
  ])
  if(signal.aborted) return
  const small=(navigator.deviceMemory||6)<=4 || navigator.hardwareConcurrency<=4
  const context=canvas.getContext('webgl2',{antialias:!small,alpha:false,powerPreference:'default'})
  if (!context || context.isContextLost()) throw new Error('WebGL 2 context unavailable')
  const renderer=new THREE.WebGLRenderer({canvas,context,alpha:false})
  renderer.debug.onShaderError=()=>{ throw new Error('Shader unsupported') }
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFShadowMap
  const scene=new THREE.Scene()
  const camera=new THREE.PerspectiveCamera(53,1,.35,4800)
  sky.colorSpace=THREE.SRGBColorSpace
  const dome=skyDome(sky)
  scene.add(dome)
  const env=document.createElement('canvas')
  env.width=256
  env.height=128
  const ctx=env.getContext('2d')
  ctx.fillStyle='#3a7984'
  ctx.fillRect(0,0,256,128)
  ctx.drawImage(sky.image,0,0,256,64)
  const envMap=new THREE.CanvasTexture(env)
  envMap.mapping=THREE.EquirectangularReflectionMapping
  envMap.colorSpace=THREE.SRGBColorSpace
  const sea=ocean(atlas)
  scene.add(sea.water)
  const terrain=landscape(scene,rock,foliage,sea.coast,leaves,worldData.terrain,surface)
  const course=ringCourse(scene,worldData.gates)
  const aircraft=makePlane(envMap,model)
  const {plane}=aircraft
  scene.add(plane)
  const effects=flightEffects(scene,plane,worldData.terrain.randomSeed(205),small)
  const fill=new THREE.HemisphereLight(0xfff8ea,0x87caf7,1.74)
  const key=new THREE.DirectionalLight(0xffe4bc,2.44)
  const edge=new THREE.DirectionalLight(0xffddac,1.88)
  key.castShadow=true
  key.shadow.mapSize.setScalar(small ? 256 : 512)
  Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:1,far:35})
  key.shadow.normalBias=.016
  key.shadow.bias=-.0004
  scene.add(fill,key,edge,key.target,edge.target)
  edge.position.set(4,5,-10)
  let frame=0, scale=1, detail=1, samples=0, accumulated=0
  function resize(){
    const w=window.innerWidth,h=window.innerHeight
    camera.aspect=w/h
    const target=Math.sqrt((small ? 740000 : 1410000)/(w*h))
    const ratio=Math.min(window.devicePixelRatio || 1,2.5*scale,target*scale)
    renderer.setSize(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)),false)
    sea.resize(w*ratio,h*ratio)
    frame=0
  }
  resize()
  window.addEventListener('resize',resize)
  signal.addEventListener('abort',()=>{
    window.removeEventListener('resize',resize)
    const materials=new Set()
    scene.traverse(obj=>{
      if(!obj.isMesh && !obj.isPoints) return
      obj.geometry.dispose()
      materials.add(obj.material)
    })
    for(const material of materials) {
      material.map?.dispose()
      material.dispose()
    }
    aircraft.dispose()
    for(const texture of [rock,leaves,sky,foliage,surface,envMap]) texture.dispose()
    sea.dispose()
    key.shadow.dispose()
    renderer.dispose()
  },{once:true})

  function title(time) {
    const ar=camera.aspect, portrait=ar<=1
    camera.fov=portrait ? 62 : 52
    camera.position.set(Math.sin(time*.078)*14,94+Math.sin(time*.27)*2,300+Math.cos(time*.075)*4)
    camera.rotation.set(portrait ? -.067 : -.098,portrait ? -.25 : .025,-.012,'YXZ')
    const visibleHeight=2*Math.tan(camera.fov*Math.PI/360)
    const size=portrait ? Math.min(1.065,.565/ar) : Math.min(.52, .95/ar)
    const depth=9.35/(visibleHeight*ar*size)
    const x=portrait ? .535 : .68, y=portrait ? .473 : .475
    plane.position.set((x-.5)*ar*depth*visibleHeight,(.5-y)*depth*visibleHeight+Math.sin(time*1.4)*.075,-depth)
    plane.position.applyQuaternion(camera.quaternion).add(camera.position)
    plane.rotation.set(-.027+.046*Math.cos(time*.85),-2.30-Math.atan((x-.5)*ar*visibleHeight)+.103*Math.sin(time*.5),-.55+.093*Math.sin(time*.78),'YXZ')
    plane.quaternion.premultiply(camera.quaternion)
  }

  function chase(flight,time,countIn) {
    camera.fov=(camera.aspect<1 ? 72 : 63)+flight.turbo*9
    plane.position.copy(flight.position)
    plane.rotation.set(flight.pitch,flight.yaw,flight.roll,'YXZ')
    const turn = THREE.MathUtils.smoothstep(countIn,.62,2.65)
    const yaw = flight.yaw + turn*1.56 - flight.turn*.071
    const d=(camera.aspect<1 ? 13.75/Math.max(.395,camera.aspect) : 16.5)*(1-.34*turn)
    vertex.set(0,0,d).applyEuler(orbit.set(flight.pitch*.69,yaw,0,'YXZ'))
    camera.position.copy(plane.position).add(vertex)
    camera.position.y+=d*.292+.074*Math.cos(time*2.8)
    camera.position.y=Math.max(2.6,camera.position.y)
    camera.rotation.set(flight.pitch*.69-.10-.09*turn,yaw,flight.roll*.108,'YXZ')
  }
  function render(time,flight,menu,countIn=0) {
    if(menu) title(time)
    else chase(flight,time,countIn)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    key.target.position.copy(plane.position)
    key.position.copy(plane.position).add(vertex.set(6,10,4))
    aircraft.animate(time,flight,menu,canvas.height)
    dome.material.uniforms.t.value=time
    course(flight.count,time,!menu && !flight.free)
    const quality=detail*(small ? .81 : 1.)
    const reflect=frame%(quality<.8 ? 5 : 3)===0 || countIn>.65
    if(reflect) {
      terrain(camera,time,true,quality)
      plane.visible=false
      effects.object.visible=false
      renderer.shadowMap.autoUpdate=false
    }
    sea.draw(renderer,scene,camera,time,reflect)
    terrain(camera,time,false,quality)
    plane.visible=true
    effects.update(flight,time,!menu && countIn===0,canvas.height)
    renderer.shadowMap.autoUpdate=true
    renderer.render(scene,camera)
    frame++
  }
  // Reduce pixel cost during play on slower GPUs. DOM controls stay at native resolution.
  function adapt(dt) {
    accumulated += Math.min(.15,dt)
    if (++samples < 30 && accumulated<.75) return
    const fps=samples/accumulated
    const previous=scale
    if (fps<34 && detail>.6) detail=Math.max(.6,detail-.2)
    else if (fps<26) scale=Math.max(.84,scale-.08)
    if (fps>51 && scale<1) scale=Math.min(1,scale+.04)
    else if (fps>54 && detail<1) detail=Math.min(1,detail+.08)
    if (previous!==scale) resize()
    samples=accumulated=0
  }
  return {render,camera,adapt,resize,renderer}
}
