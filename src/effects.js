import * as THREE from 'three'

// Two transparent draws for the whole aircraft wake. The ribbons retain actual
// wing-tip positions, so they curl around a turn and disappear on a reset.
export function flightEffects(scene, plane, random, small) {
  const object = new THREE.Group()
  scene.add(object)
  const length=20
  const centres = Array.from({length:length*2},()=>new THREE.Vector3())
  const vertices=new THREE.BufferAttribute(new Float32Array(length*4*3),3)
  vertices.setUsage(THREE.DynamicDrawUsage)
  const strips=new THREE.BufferGeometry()
  const uv=[],indices=[]
  for(let k=0;k<2;k++) for(let i=0;i<length;i++) {
    const j=2*(i+k*length),t=i/(length-1)
    uv.push(0,t,1,t)
    if(i>0) indices.push(j-2,j-1,j,j,j-1,j+1)
  }
  strips.setAttribute('position',vertices)
  strips.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  strips.setIndex(indices)
  const strength={value:0}
  const ribbons=new THREE.Mesh(strips,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{strength},
    vertexShader:`
      varying vec2 coords;
      void main(){coords=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform float strength;
      varying vec2 coords;
      void main(){
        float core=1.-abs(coords.x*2.-1.);
        gl_FragColor=vec4(.85,.975,1.,core*core*(1.-coords.y)*strength*.71);
      }
    `,
  }))
  ribbons.frustumCulled=false
  object.add(ribbons)

  // A single GPU particle pool. The three groups are spray, highlights
  // rushing past the canopy, and a small burst of warm light per gate.
  const geometry=new THREE.BufferGeometry()
  const data=new Float32Array((small?118:206)*3)
  for(let i=0;i<data.length;i++)data[i]=random()
  geometry.setAttribute('position',new THREE.BufferAttribute(data,3))
  const uniforms={
    clock:{value:0}, pixels:{value:1}, drift:{value:0}, spray:{value:0},
    burst:{value:2}, boost:{value:0},
  }
  const dots=new THREE.Points(geometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms,
    vertexShader:`
      uniform float clock,pixels,drift,spray,burst,boost;
      varying vec4 tint;
      void main(){
        vec3 seed=position;
        float angle=seed.x*6.283185;
        float age=fract(seed.y+clock*(1.2+seed.z*.58));
        float size=seed.y*2.6+1.6;
        vec3 p;
        if(seed.z<.41){
          float side=seed.x<.5?-1.:1.;
          p=vec3(side*(1.6+age*(2.+10.*seed.z)),age*(1.-age)*(3.+seed.x*10.)-drift,.3+age*15.);
          tint=vec4(.72,.93,1.,spray*(1.-age)*.70);
          size+=2.5;
        }else if(seed.z<.77){
          p=vec3(cos(angle)*(6.+seed.z*6.),sin(angle)*7.,mix(-35.,18.,age));
          tint=vec4(.93,.98,1.,(.18+boost*.64)*sin(age*3.14159));
        }else{
          float life=clamp(burst,0.,1.);
          float dist=3.+life*(3.+seed.y*9.);
          p=vec3(cos(angle)*dist,sin(angle)*dist-life*life*2.,life*13.-3.);
          tint=vec4(1.,.78,.26,(1.-life)*.96);
          size+=3.6;
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(size*pixels/max(1.,-v.z),1.,11.);
        gl_Position=projectionMatrix*v;
      }
    `,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float k=max(0.,1.-dot(p,p));
        gl_FragColor=vec4(tint.rgb,tint.a*k*k);
      }
    `,
  }))
  dots.frustumCulled=false
  object.add(dots)
  const right=new THREE.Vector3()
  const previous=new THREE.Vector3()
  let count=0,hit=-10,last=-10,clock=0
  function update(flight,t,playing,canvasHeight){
    object.visible=playing
    if(!playing) {
      last=-10
      count=flight.count
      hit=-10
      return
    }
    const dt=Math.min(.1,t-last)
    strength.value=THREE.MathUtils.clamp(.94*flight.turbo+Math.abs(flight.turn)*.64+Math.abs(flight.pitch)*.45,0,1)
    const reset=t<last || t-last>.24 || previous.distanceToSquared(plane.position)>150
    previous.copy(plane.position)
    right.set(1,0,0).applyQuaternion(plane.quaternion)
    for(let k=0;k<2;k++) {
      const start=k*length
      const first=centres[start]
      if(!reset) for(let j=length-1;j>0;j--)centres[start+j].copy(centres[start+j-1])
      first.set(k?5.16:-5.16,.036,.04).applyQuaternion(plane.quaternion).add(plane.position)
      for(let j=0;j<length;j++){
        const point=centres[start+j]
        if(reset)point.copy(first)
        const width=.038+j*.013
        const v=(start+j)*2
        vertices.setXYZ(v,point.x-width*right.x,point.y-width*right.y,point.z-width*right.z)
        vertices.setXYZ(v+1,point.x+width*right.x,point.y+width*right.y,point.z+width*right.z)
      }
    }
    ribbons.visible=strength.value>.04 && !reset
    vertices.needsUpdate=true
    dots.position.copy(plane.position)
    dots.rotation.y=flight.yaw
    if (count<flight.count) hit=t
    count=flight.count
    clock+=dt*(flight.speed/50)
    uniforms.clock.value=clock
    uniforms.pixels.value=canvasHeight*.026
    uniforms.burst.value=(t-hit)*1.65
    uniforms.boost.value=flight.turbo
    uniforms.drift.value=flight.position.y
    uniforms.spray.value=Math.max(0,1-flight.position.y/10)
    last=t
  }
  return {object,update}
}
