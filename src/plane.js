import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const base = import.meta.env.BASE_URL
export async function loadAirframe(loader) {
  const [model,paint,normal,orm] = await Promise.all([
    new GLTFLoader().loadAsync(base+'aruna07.glb'),
    ...['racer','racer-normal','racer-orm'].map(name=>loader.loadAsync(base+name+'.webp')),
  ])
  for(const map of [paint,normal,orm]) {
    map.flipY=false
    map.anisotropy=4
  }
  paint.colorSpace=THREE.SRGBColorSpace
  return {plane:model.scene,paint,normal,orm}
}

export function makePlane(envMap, {plane,paint,normal,orm}) {
  const part=name=>plane.getObjectByName(name)
  const glass=part('Glass').material
  const lacquer=part('Paint').material
  // The three maps share one Blender UV set, including the moving surfaces.
  lacquer.color.set(0xffffff)
  Object.assign(lacquer,{
    map:paint,normalMap:normal,roughnessMap:orm,roughness:1,metalnessMap:orm,
    metalness:1,aoMap:orm,aoMapIntensity:.68,
  })
  lacquer.normalScale.set(.75,.75)
  const rotor=part('Blade'),tips=part('BladeTips')
  const port=part('AileronL'),starboard=part('AileronR')
  const elevator=part('Elevator'),rudder=part('Rudder')
  plane.traverse(piece=>{
    if (!piece.isMesh) return
    const m=piece.material
    m.envMap=envMap
    m.envMapIntensity=m===glass?1.66:.82
    if(piece===rotor || piece===tips || m===glass){
      m.transparent=true
      m.depthWrite=false
      m.opacity=m===glass ? .71 : piece===tips ? .68 : .40
      if(m!==glass) m.side=THREE.DoubleSide
    } else {
      piece.castShadow=piece.receiveShadow=true
    }
  })
  // Two navigation lamps and an aft anti-collision strobe.
  const lamps=new THREE.BufferGeometry()
  lamps.setAttribute('position',new THREE.Float32BufferAttribute([-5.205,.047,-.28,5.205,.047,-.28,0,1.8,3.51],3))
  lamps.setAttribute('color',new THREE.Float32BufferAttribute([1,.046,.014,.06,1,.53,1,.93,.79],3))
  const glow=new THREE.ShaderMaterial({
    uniforms:{blink:{value:0},pixels:{value:1}},
    vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float pixels,blink;
      varying vec3 hue;
      void main(){
        hue=color*(position.y>1.?blink:.95);
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(pixels/(-p.z),3.,26.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        float r=distance(gl_PointCoord,vec2(.5))*2.;
        gl_FragColor=vec4(hue,pow(max(0.,1.-r),2.)*1.85);
      }`,
  })
  plane.add(new THREE.Points(lamps,glow))
  let spin=0, last=0
  function animate(time,flight,menu,height) {
    const throttle=menu ? 0 : flight.turbo
    const turn=menu ? Math.sin(time*.76)*.24 : flight.turn
    const pitch=menu ? Math.sin(time*1.15)*.12 : flight.pitch
    spin=(spin+Math.min(.12,time-last)*(menu ? 18 : 28+throttle*11))%(Math.PI*2)
    last=time
    rotor.rotation.z=tips.rotation.z=spin
    rotor.material.opacity=(menu ? .54 : .34)-.15*throttle
    port.rotation.x=-.32*turn
    starboard.rotation.x=.32*turn
    rudder.rotation.y=-.245*turn
    elevator.rotation.x=-.58*pitch
    glow.uniforms.blink.value=Math.pow(Math.max(0,Math.cos(time*5.6)),60)*2.5
    glow.uniforms.pixels.value=height*.261
    if(!menu) {
      const buffet=.6+throttle
      plane.rotateZ(.007*Math.sin(time*3.1)*buffet)
      plane.rotateX(.005*Math.cos(time*4.3)*buffet)
      plane.translateY(.019*Math.sin(time*7.)*buffet)
    }
  }
  return {plane,animate,dispose(){normal.dispose();orm.dispose()}}
}
