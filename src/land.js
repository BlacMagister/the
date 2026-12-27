import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sun, shoreUV } from './sea.js'

const tau = Math.PI*2
const light = new THREE.Vector3(.81,.72,-.62).normalize()
const haze = /* glsl */`
  uniform vec3 solar;
  ${shoreUV}
  vec3 aerial(vec3 col, vec3 pos){
    vec3 d = pos-cameraPosition;
    float range=max(0.,length(d)-82.);
    // Higher optical density just above the sea. The first 82 m stay clear.
    float layer=exp(-max(0.,pos.y)*.023)*exp(-abs(cameraPosition.y)*.004);
    float h=1.-exp(-range*(.00116+layer*.00091));
    float glow=pow(max(dot(normalize(d),solar),0.),10.);
    vec3 air=mix(vec3(.244,.509,.757),vec3(1.,.689,.37),glow);
    air+=vec3(.113,.096,.058)*layer;
    return mix(col,air,h*(.16+.84*h));
  }
`
function landMaterial(rock, foliage, coast, surface, small) {
  for (const t of [rock, foliage, surface]) {
    t.wrapS=t.wrapT=THREE.RepeatWrapping
    t.anisotropy=small ? 1 : 3
    t.colorSpace=t===surface ? THREE.NoColorSpace : THREE.SRGBColorSpace
  }
  return new THREE.ShaderMaterial({
    uniforms:{ normals:{value:surface}, crag:{value:rock}, coastTransform:{value:coast.userData.transform}, shore:{value:coast}, moss:{value:foliage}, solar:{value:sun}, key:{value: light} },
    vertexShader:`
      varying vec3 vPos,vNormal;
      varying float exposure;
      attribute float occlusion;
      void main(){
        vPos=position;
        vNormal=normal;
        exposure=occlusion;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 vPos,vNormal;
      varying float exposure;
      uniform vec3 key;
      uniform sampler2D normals,crag,moss,shore;
      ${haze}
      void main(){
        if(vPos.y<-.12) discard;
        vec3 n=normalize(vNormal);
        vec3 grass=texture2D(moss,vPos.xz*.0175).rgb;
        float angle=smoothstep(.24,.84,abs(n.x));
        vec2 wall=vec2(vPos.x,vPos.y)*vec2(.031,.044);
        vec2 wall2=vec2(vPos.z,vPos.y)*vec2(.031,.044);
        // Project the matched limestone albedo, normal and roughness maps
        // onto both steep axes. AO is baked into the albedo.
        vec3 stone=mix(texture2D(crag,wall).rgb,texture2D(crag,wall2).rgb,angle);
        vec3 tex=mix(texture2D(normals,wall).rgb,texture2D(normals,wall2).rgb,angle);
        vec3 seam=texture2D(crag,vec2(vPos.x+vPos.z,-vPos.y)*vec2(.013,.007)).rgb;
        float strata=stone.g*1.2+seam.g*.85-.37;
        float volcano=smoothstep(138.,210.,vPos.y+strata*31.);
        float cover=smoothstep(.19,.76,n.y+strata*.62+grass.g*.86-.125)
                    *smoothstep(2.4,7.,vPos.y)*(1.-volcano);
        vec2 perturb=tex.xy*2.-1.;
        vec3 tangent=vec3(1.-angle,0.,angle);
        vec3 detail=normalize(n+(perturb.x*tangent+vec3(0.,perturb.y,0.))*(1.14-.87*cover));
        float sand=(1.-smoothstep(1.5,4.8,vPos.y+strata*4.))*max(.0,n.y);
        float wet=smoothstep(.4,3.5,vPos.y+strata*.8);
        vec3 base=stone*vec3(1.58,1.61,1.59)*(.57+1.85*seam.g)+vec3(.036,.041,.042);
        base=mix(base,base*vec3(.43,.291,.218),volcano);
        vec3 forest=grass*vec3(.36,1.18,.45)+vec3(.012,.044,.011);
        vec3 col=mix(base,forest,cover);
        col=mix(col,vec3(.82,.651,.38)*(.57+grass.r*2.8),sand);
        float shade=texture2D(shore,coastUV(vPos.xz)).b;
        float diffuse=max(0.,dot(detail,key)+.065)*(1.-.81*shade);
        vec3 ambient=vec3(.315,.47,.61)*(.52+.47*n.y);
        col*=exposure*(ambient+diffuse*vec3(1.67,1.39,.96))*(.59+.41*wet);
        // GGX distribution with Schlick Fresnel and Smith visibility. Wet
        // stone produces a narrower highlight than dry or mossy limestone.
        vec3 view=normalize(cameraPosition-vPos), halfDir=normalize(key+view);
        float nv=max(.06,dot(detail,view)),nl=max(0.,dot(detail,key));
        float nh=max(0.,dot(detail,halfDir));
        float r=mix(.24,clamp(tex.z,.44,1.),wet);
        float a=r*r,k=(r+1.)*(r+1.)*.125;
        float den=nh*nh*(a*a-1.)+1.;
        float D=a*a/(3.14159*den*den);
        float F=.035+.965*pow(clamp(1.-dot(view,halfDir),0.,1.),5.);
        float V=.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));
        col+=vec3(1.,.89,.68)*D*F*V*nl*(1.-shade)*(1.-cover*.89);
        col+=vec3(.003,.011,.021)*(1.-diffuse);
        gl_FragColor=vec4(aerial(col,vPos),1.);
        #include <colorspace_fragment>
      }`,
  })
}

// Static scenery is batched into spatial cells so the GPU can skip entire islands.
function chunk(map, x,z,small) {
  const id=Math.floor(x/240)+32*Math.floor(z/240)
  if(!map.has(id)) map.set(id,{ rocks:[], distant:[], leaves:[], colors:[], small })
  return map.get(id)
}
function geometry(positions, indices, occlusion) {
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('occlusion',new THREE.Float32BufferAttribute(occlusion,1))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// Shaded leaf clusters are baked onto an atlas. One pair of triangles per crown.
function tree(rand,cell,x,y,z,r) {
  const value=.46+rand()*.75, h=(.79+rand()*.52)*r, id=y<8 && rand()<.36 ? 3 : Math.floor(rand()*3)
  // Keep the palms and large crowns, skip undergrowth hidden beneath them.
  if(cell.small && id!==3 && r<3.3) return
  // A single quad is reused by the entire grove. Store each crown once.
  cell.leaves.push(x,id===3 ? y+.72*h : y,z)
  cell.colors.push(r,h,id,value)
}
function islandGeometry(p, cell, rand, noise, step=1) {
  const {x,z,n,w,d,heights}=p
  const positions=[],indices=[],shade=[]
  const count=Math.ceil(n/step)
  for(let row=0;row<=count;row++) for(let col=0;col<=count;col++) {
    const j=Math.min(n,row*step),i=Math.min(n,col*step)
    const k=j*(n+1)+i
    const px=x+(i*2/n-1)*w, pz=z+(j*2/n-1)*d, h=heights[k]
    positions.push(px,h,pz)
    const relief = h-(heights[k+1]+heights[k-1]+heights[k+n+1]+heights[k-n-1])*.25
    let ao=.8+THREE.MathUtils.clamp((relief || 0)*.062,-.39,.25)
    const right=Math.min(step,n-i), down=Math.min(step,n-j)*(n+1)
    if (right && down && Math.max(h,heights[k+right],heights[k+down],heights[k+down+right])>-.4) {
      const a=row*(count+1)+col
      indices.push(a,a+count+1,a+1,a+1,a+count+1,a+count+2)
      if(step===1 && h>2.8 && h<168 && Math.abs(relief)<5.2 && rand()<.65+noise(px*.071,pz*.071)*.38) {
        const r=1.51+rand()*3.87
        tree(rand,cell,px,h+.22*r,pz,r)
        if(rand()>.53) tree(rand,cell,px+r*.88,h,pz-r*.72,r*.82)
        ao *= .51
      }
    }
    shade.push(ao)
  }
  return geometry(positions,indices,shade)
}

export function archGeometry({x,z,yaw,sections},step=1,plant) {
  const positions=[],indices=[],shade=[]
  const c=Math.cos(yaw), s=Math.sin(yaw)
  const sides=sections[0].points.length/step, spans=(sections.length-1)/step
  for(let i=0;i<=spans;i++) {
    const section=sections[i*step]
    const dx=section.x
    for(let j=0;j<sides;j++){
      const p=section.points[j*step]
      const px=x+dx*c+p.z*s, pz=z+p.z*c-dx*s
      const up=Math.min(j,sides-j)*2/sides
      positions.push(px,p.y,pz)
      shade.push(.51+.48*up)
      if(plant && up>.8) plant(px,p.y,pz)
      if(i<spans){
        // Use the same diagonal as the collision slice in hitsArch.
        const k=i*sides+j, next=i*sides+(j+1)%sides
        indices.push(k,k+sides,next,next,k+sides,next+sides)
      }
    }
  }
  // Close the two ends where the span joins the karst pillars.
  for(const i of [0,spans]){
    const k=i*sides, mid=positions.length/3
    for(let j=0;j<3;j++) positions.push((positions[k*3+j]+positions[(k+sides/2)*3+j])*.5)
    shade.push(.68)
    for(let j=0;j<sides;j++){
      const a=k+j, b=k+(j+1)%sides
      if(i===0) indices.push(mid,a,b)
      else indices.push(mid,b,a)
    }
  }
  return geometry(positions,indices,shade)
}

function mountainRange(scene,noise,small) {
  const material = new THREE.ShaderMaterial({
    uniforms:{solar:{ value:sun }},
    vertexShader:`
      varying vec3 vPos;
      varying float shade;
      void main(){
        vPos=position;
        shade=.5+.25*normal.x+.24*normal.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 vPos;
      varying float shade;
      ${haze}
      void main() {
        gl_FragColor=vec4(aerial(vec3(.072,.197,.275)*shade,vPos),1.);
        #include <colorspace_fragment>
      }`,
    side:THREE.DoubleSide,
  })
  const segments=small ? 256 : 512
  for (let layer=0; layer<2; layer++) {
    const pts=[],indices=[]
    for(let i=0; i<=segments; i++) {
      const t=tau*i/segments, a=Math.cos(t), b=Math.sin(t)
      const h=(255+layer*85+175*noise(a*7,b*7)+63*noise(a*21,b*21)+46*noise(a*75,b*75))
      for(let j=0; j<=6; j++){
        const r=2280+layer*460+j*64+62*noise(a*27+j,b*27)
        pts.push(a*r,j*(h+44*noise(a*26,j+b*26))/6-20,b*r-510)
        if(i<segments && j<6){
          const k=i*7+j
          indices.push(k,k+7,k+1,k+7,k+8,k+1)
        }
      }
    }
    const geo=new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    scene.add(new THREE.Mesh(geo,material))
  }
}

// Yield between chunks so loading progress, back and touch events can run.
export function nextTask() {
  return globalThis.scheduler?.yield?.() ?? new Promise(resolve=>setTimeout(resolve,0))
}

export async function landscape(scene, rock, foliage, coast, leaves, data, surface, small, progress) {
  const {islands, arches, lighthouseSite, randomSeed, noise}=data
  const rand=randomSeed(7532)
  const terrain=landMaterial(rock,foliage,coast,surface,small)
  leaves.colorSpace=THREE.SRGBColorSpace
  leaves.anisotropy=small ? 1 : 2
  const plants=new THREE.ShaderMaterial({
    uniforms:{ solar:{value:sun}, atlas:{value:leaves}, coastTransform:{value:coast.userData.transform}, shore:{value:coast} },
    vertexShader:`
      varying vec2 tex;
      varying float tint;
      varying vec3 world;
      attribute vec3 anchor;
      attribute vec4 leaf;
      void main(){
        world=anchor;
        tex=vec2((uv.x+leaf.z)*.25,uv.y);
        tint=leaf.w;
        vec4 center=modelViewMatrix*vec4(anchor,1.);
        center.xy+=position.xy*leaf.xy;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float tint;
      varying vec3 world;
      uniform sampler2D atlas,shore;
      ${haze}
      void main(){
        vec4 leaf=texture2D(atlas,tex);
        if(leaf.a<.36)discard;
        float sunlit=1.-.69*texture2D(shore,coastUV(world.xz)).b;
        vec3 lit=leaf.rgb*tint*vec3(.87,.94,.82)*(.35+.99*tex.y)*sunlit;
        gl_FragColor=vec4(aerial(lit+vec3(.002,.012,.018),world),1.);
        #include <colorspace_fragment>
      }`,
  })
  const cells=new Map()
  let since=performance.now()
  for (const [i,p] of islands.entries()) {
    const cell=chunk(cells,p.x,p.z,small)
    cell.rocks.push(islandGeometry(p,cell,rand,noise))
    cell.distant.push(islandGeometry(p,cell,rand,noise,small ? 4 : 3))
    if(performance.now()-since>9) {
      progress(59+Math.floor(19*i/islands.length),'Membentuk tebing dan pantai…')
      await nextTask()
      since=performance.now()
    }
  }
  for(const arch of arches) {
    const cell=chunk(cells,arch.x,arch.z,small)
    cell.rocks.push(archGeometry(arch,1,(x,y,z)=>{
      if(rand()<.28) tree(rand,cell,x,y,z,rand()*3.2+1.6)
    }))
    cell.distant.push(archGeometry(arch,2))
  }
  const sectors=[]
  const quad=new THREE.PlaneGeometry(2,2)
  for(const cell of cells.values()){
    const near=mergeGeometries(cell.rocks)
    const far=mergeGeometries(cell.distant)
    near.computeBoundingSphere()
    far.computeBoundingSphere()
    const mesh=new THREE.Mesh(near,terrain)
    scene.add(mesh)
    const g=new THREE.InstancedBufferGeometry()
    g.setIndex(quad.index)
    g.setAttribute('position',quad.attributes.position)
    g.setAttribute('uv',quad.attributes.uv)
    g.setAttribute('anchor',new THREE.InstancedBufferAttribute(new Float32Array(cell.leaves),3))
    g.setAttribute('leaf',new THREE.InstancedBufferAttribute(new Float32Array(cell.colors),4))
    g.instanceCount=cell.leaves.length/3
    // Include the crown extents rather than culling at the unit quad's origin.
    g.boundingSphere=near.boundingSphere.clone()
    g.boundingSphere.radius+=16
    const grove=new THREE.Mesh(g,plants)
    sectors.push({mesh,grove,near,far})
    scene.add(grove)
    cell.rocks=cell.distant=cell.leaves=cell.colors=null
    if(performance.now()-since>9) {
      progress(78+Math.floor(10*sectors.length/cells.size),'Menata pepohonan…')
      await nextTask()
      since=performance.now()
    }
  }
  mountainRange(scene,noise,small)
  const beacon=lighthouse(scene,lighthouseSite)
  const flock=birds(scene,rand)
  return function animate(camera,time,mirror,quality) {
    for(const {mesh,grove,near,far} of sectors){
      const sphere=near.boundingSphere
      const range=sphere.center.distanceTo(camera.position)-sphere.radius
      mesh.visible=range<(mirror ? 745 : 930+550*quality)
      mesh.geometry=range<(mirror ? 82 : 405*quality) ? near : far
      grove.visible=range<(mirror ? 80:421*quality)
    }
    beacon.parent.visible=beacon.parent.position.distanceTo(camera.position)<590
    beacon.rotation.y=time*.82
    scene.userData.nearLagoon=camera.position.z>-200
    flock(time,mirror)
  }
}

function lighthouse(scene,{x,y,z}) {
  const model = new THREE.Group()
  model.position.set(x,y,z)
  const white=new THREE.MeshLambertMaterial({color:0xffefcd})
  const red=new THREE.MeshLambertMaterial({color:0xd43121})
  const dark=new THREE.MeshLambertMaterial({color:0x24313a})
  function part(top,base,height,y,mat) {
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,base,height,16),mat)
    mesh.position.y=y
    model.add(mesh)
    return mesh
  }
  part(6,7,6,0,white)
  for(let i=0; i<5; i++) part(4.85-i*.35,5.2-i*.35,5.2,5.6+5.2*i,i%2 ? red : white)
  part(4.71,3.4,1.75,29.6,dark)
  part(2.9,2.9,5.2,33.1,new THREE.MeshLambertMaterial({color:0xffdf93,emissive:0xffab39}))
  part(.35,3.8,3.5,37.2,red)
  part(.17,.17,4,40,dark)
  for (let i=0; i<10; i++){
    const p=part(.13,.13,5.5,33,dark)
    p.position.x=Math.cos(i*tau/10)*3
    p.position.z=Math.sin(i*tau/10)*3
  }
  const beacon=new THREE.Group()
  model.add(beacon)
  const bulb=new THREE.Mesh(new THREE.SphereGeometry(1.15),new THREE.MeshBasicMaterial({color:0xfffdec}))
  bulb.position.set(3.13,33,0)
  beacon.add(bulb)
  const groups=new Map()
  for(const mesh of [...model.children]){
    if(!mesh.isMesh) continue
    mesh.updateMatrix()
    if(!groups.has(mesh.material)) groups.set(mesh.material,[])
    groups.get(mesh.material).push(mesh.geometry.applyMatrix4(mesh.matrix))
    model.remove(mesh)
  }
  for(const [mat,geos] of groups) model.add(new THREE.Mesh(mergeGeometries(geos),mat))
  scene.add(model)
  return beacon
}

function birds(scene,rand) {
  const flock=[]
  const mat=new THREE.MeshBasicMaterial({ color:0x293943, side:THREE.DoubleSide })
  const wing=new THREE.BufferGeometry()
  wing.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0, .82,.36,-.21, 1.86,.07,.27, .8,.36,.26, 0,.0,.27],3))
  wing.setIndex([0,1,3,3,1,2,0,3,4])
  for(let i=0; i<9; i++) {
    const gull=new THREE.Group()
    for(const side of [-1,1]) {
      const part=new THREE.Mesh(wing,mat)
      part.scale.x=side
      gull.add(part)
    }
    scene.add(gull)
    flock.push({gull,x:-68+rand()*160,y:110+rand()*36,z:-30+rand()*145})
  }
  return (t,mirror)=>flock.forEach(({gull,x,y,z},i)=>{
    gull.visible=!mirror && scene.userData.nearLagoon
    if(!gull.visible) return
    const a=t*.09+i*.67
    gull.position.set(x+Math.sin(a)*52,y+Math.sin(a*3)*3,z+42*Math.cos(a))
    gull.rotation.y=-a+1
    gull.children.forEach(part=>part.rotation.z=.38*Math.sin(t*5.7+i)*Math.max(.0, Math.sin(t+i))*part.scale.x)
  })
}
