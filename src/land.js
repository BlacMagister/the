import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { islands, arches, lighthouseSite, randomSeed, noise } from './islands.js'
import { sun } from './sea.js'

const rand = randomSeed(7532)
const tau = Math.PI*2
const light = new THREE.Vector3(.81,.72,-.62).normalize()
const haze = /* glsl */`
  uniform vec3 solar;
  vec3 aerial(vec3 col, vec3 pos){
    vec3 d = pos-cameraPosition;
    float h = 1.-exp(-max(0., length(d)-42.)*.00136);
    float glow = pow(max(dot(normalize(d),solar),0.),9.);
    vec3 air=mix(vec3(.28,.61,.82),vec3(1.,.69,.364),glow);
    return mix(col,air,h*h*(1.33-.33*h));
  }
`
function landMaterial(rock, foliage) {
  for (const t of [rock, foliage]) {
    t.wrapS=t.wrapT=THREE.RepeatWrapping
    t.anisotropy=2
    t.colorSpace=THREE.SRGBColorSpace
  }
  return new THREE.ShaderMaterial({
    uniforms:{ crag:{value:rock}, moss:{value:foliage}, solar:{value:sun}, key:{value: light} },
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
      uniform sampler2D crag,moss;
      ${haze}
      void main(){
        if(vPos.y<-.12) discard;
        vec3 n=normalize(vNormal);
        vec3 blend=pow(abs(n),vec3(4.0));
        blend/=dot(blend,vec3(1.0));
        vec3 p=vPos*vec3(.013,.024,.013);
        vec3 sampleX=texture2D(crag,p.zy).rgb;
        vec3 sampleZ=texture2D(crag,p.xy).rgb;
        vec3 grass=texture2D(moss,p.xz*.68).rgb;
        vec3 stone=sampleX*blend.x+sampleZ*(blend.y+blend.z);
        float height=grass.r+stone.r-.28;
        float shrub=smoothstep(.23,.74,n.y+height*1.86)*smoothstep(1.6,7.,vPos.y);
        float sand=1.-smoothstep(1.3,5.4,vPos.y+height*9.);
        vec3 rockColor=mix(stone.bgr*vec3(.86,.78,.68),stone*vec3(1.36,1.46,1.38),.67);
        vec3 green=grass*vec3(.34,.91,.23)+vec3(.013,.051,.011);
        vec3 col=mix(rockColor,green,shrub);
        col=mix(col,vec3(.66,.54,.319)*(.54+grass.r*3.),sand*max(.0,n.y));
        float diffuse=max(0.,dot(n,key)+.035);
        vec3 ambient=vec3(.22,.4,.61)*(.46+.45*n.y);
        col*=exposure*(ambient+diffuse*vec3(1.48,1.22,.73));
        col+=vec3(.003,.015,.025)*(1.-diffuse);
        gl_FragColor=vec4(aerial(col,vPos),1.);
        #include <colorspace_fragment>
      }`,
  })
}

// Static scenery is batched into spatial cells so the GPU can skip entire islands.
function chunk(map, x,z) {
  const id=Math.floor(x/365)+32*Math.floor(z/365)
  if(!map.has(id)) map.set(id,{ rocks:[], leaves:[], colors:[] })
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
function canopyMap() {
  const c=document.createElement('canvas')
  c.width=512
  c.height=128
  const ctx=c.getContext('2d')
  const r=randomSeed(753)
  for(let i=0; i<4; i++){
    const x=i*128+64
    for(let j=0; j<100; j++){
      const a=r()*tau
      const d=Math.sqrt(r())*48
      const dx=Math.cos(a)*d, dy=Math.sin(a)*d*.90
      const k=r()*9+4
      const brightness=.59+(dx-dy)*.006+r()*.33
      for(let l=0; l<45; l++){
        const theta=r()*tau
        const mx=Math.sin(theta)*r()*k, my=Math.cos(theta)*r()*k
        const value=brightness*(.76+(mx-my)*.025+r()*.36)
        const size=1+r()*3.5
        ctx.fillStyle='rgb('+Math.round(98*value*value)+','+Math.round(149*value)+','+Math.round(60*value+16)+')'
        ctx.beginPath()
        ctx.ellipse(x+dx+mx,64+dy+my,size,size*.7,theta,0,tau)
        ctx.fill()
      }
    }
  }
  const tex=new THREE.CanvasTexture(c)
  tex.colorSpace=THREE.SRGBColorSpace
  return tex
}
function tree(cell,x,y,z,r) {
  const value=.44+rand()*.67, h=(.68+rand()*.6)*r, id=Math.floor(rand()*4)
  // Vertex xyz stores the center, and uv.w stores the atlas column and brightness.
  for(const k of [0,1,2,2,1,3]){
    cell.leaves.push(x,y,z)
    cell.colors.push(k%2 ? r : -r,k>1 ? h : -h,id,value)
  }
}
function islandGeometry(p, cell) {
  const {x,z,n,w,d,heights}=p
  const positions=[],indices=[],shade=[]
  for(let j=0; j<=n; j++) for(let i=0; i<=n; i++) {
    const k=j*(n+1)+i
    const px=x+(i*2/n-1)*w, pz=z+(j*2/n-1)*d, h=heights[k]
    positions.push(px,h,pz)
    const relief = h-(heights[k+1]+heights[k-1]+heights[k+n+1]+heights[k-n-1])*.25
    let ao=.8+THREE.MathUtils.clamp((relief || 0)*.062,-.39,.25)
    if (i<n && j<n && Math.max(h,heights[k+1],heights[k+n+1],heights[k+n+2])>-.4) {
      indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)
      if(h>3.8 && Math.abs(relief)<6.8 && rand()<.46+noise(px*.071,pz*.071)*.34) {
        const r=2.1+rand()*4.3
        tree(cell,px,h+.5,pz,r)
        if(rand()>.52) tree(cell,px+r*.7,h,pz-r*.84,r*.76)
        ao *= .51
      }
    }
    shade.push(ao)
  }
  return geometry(positions,indices,shade)
}

function rockArch({x,z,y,a,b,yaw}, cell) {
  const positions=[],indices=[],shade=[], rings=38, sides=17
  for(let i=0; i<=rings; i++) {
    const t=Math.PI*i/rings
    const r=11+5*Math.abs(Math.cos(t))+rand()*1.2
    for(let j=0; j<sides; j++) {
      const u=j*tau/sides, dr=r+rand()*3.8
      const dx=Math.cos(t)*(a+Math.cos(u)*dr)
      const dz=Math.sin(u)*dr*1.33
      const px=x+dx*Math.cos(yaw)+dz*Math.sin(yaw), pz=z+dz*Math.cos(yaw)-dx*Math.sin(yaw)
      const py=y-b+Math.sin(t)*(b+Math.cos(u)*dr)
      positions.push(px,py,pz)
      shade.push(.75+.21*Math.cos(u)+.14*rand())
      if(Math.cos(u)>.76 && rand()<.24) tree(cell,px,py,pz,rand()*3.4+1.8)
      if(i<rings) {
        const k=i*sides+j, next=i*sides+(j+1)%sides
        indices.push(k,k+sides,next,next,k+sides,next+sides)
      }
    }
  }
  return geometry(positions,indices,shade)
}

function mountainRange(scene) {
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
  for (let layer=0; layer<2; layer++) {
    const pts=[],indices=[]
    for(let i=0; i<=512; i++) {
      const t=tau*i/512, a=Math.cos(t), b=Math.sin(t)
      const h=(255+layer*85+175*noise(a*7,b*7)+63*noise(a*21,b*21)+46*noise(a*75,b*75))
      for(let j=0; j<=6; j++){
        const r=1270+layer*520+j*64+62*noise(a*27+j,b*27)
        pts.push(75+a*r,j*(h+44*noise(a*26,j+b*26))/6-20,b*r-536)
        if(i<512 && j<6){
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

export function landscape(scene, rock, foliage) {
  const terrain=landMaterial(rock,foliage)
  const plants=new THREE.ShaderMaterial({
    uniforms:{ solar:{value:sun}, atlas:{value:canopyMap()} },
    vertexShader:`
      varying vec2 tex;
      varying float tint;
      varying vec3 world;
      attribute vec4 leaf;
      void main(){
        world=position;
        tex=vec2((step(0.,leaf.x)+leaf.z)*.25,step(0.,leaf.y));
        tint=leaf.w;
        vec4 center=modelViewMatrix*vec4(position,1.);
        center.xy+=leaf.xy;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`
      varying vec2 tex;
      varying float tint;
      varying vec3 world;
      uniform sampler2D atlas;
      ${haze}
      void main(){
        vec4 leaf=texture2D(atlas,tex);
        if(leaf.a<.45)discard;
        vec3 lit=leaf.rgb*tint*vec3(.69,.68,.51)*(.34+.97*tex.y);
        gl_FragColor=vec4(aerial(lit+vec3(.002,.012,.018),world),1.);
        #include <colorspace_fragment>
      }`,
  })
  const cells=new Map()
  for (const p of islands) {
    const cell=chunk(cells,p.x,p.z)
    cell.rocks.push(islandGeometry(p,cell))
  }
  for(const arch of arches) {
    const cell=chunk(cells,arch.x,arch.z)
    cell.rocks.push(rockArch(arch,cell))
  }
  const groves=[]
  for(const cell of cells.values()){
    const mesh=new THREE.Mesh(mergeGeometries(cell.rocks),terrain)
    scene.add(mesh)
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(cell.leaves,3))
    g.setAttribute('leaf',new THREE.Float32BufferAttribute(cell.colors,4))
    g.computeBoundingSphere()
    const grove=new THREE.Mesh(g,plants)
    groves.push(grove)
    scene.add(grove)
  }
  mountainRange(scene)
  const beacon=lighthouse(scene,lighthouseSite)
  const flock=birds(scene)
  return function animate(camera,time) {
    for(const grove of groves){
      const sphere=grove.geometry.boundingSphere
      grove.visible=sphere.center.distanceTo(camera.position)<560+sphere.radius
    }
    beacon.rotation.y=time*.82
    flock(time)
  }
}

function lighthouse(scene,{x,y,z}) {
  const model = new THREE.Group()
  model.position.set(x,y,z)
  const white=new THREE.MeshStandardMaterial({color:0xffefcd})
  const red=new THREE.MeshStandardMaterial({color:0xd43121})
  const dark=new THREE.MeshStandardMaterial({color:0x24313a})
  function part(top,base,height,y,mat) {
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(top,base,height,16),mat)
    mesh.position.y=y
    model.add(mesh)
    return mesh
  }
  part(6,7,6,0,white)
  for(let i=0; i<5; i++) part(4.85-i*.35,5.2-i*.35,5.2,5.6+5.2*i,i%2 ? red : white)
  part(4.71,3.4,1.75,29.6,dark)
  part(2.9,2.9,5.2,33.1,new THREE.MeshStandardMaterial({color:0xffdf93,emissive:0xffab39}))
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
  scene.add(model)
  return beacon
}

function birds(scene) {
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
  return t=>flock.forEach(({gull,x,y,z},i)=>{
    const a=t*.09+i*.67
    gull.position.set(x+Math.sin(a)*52,y+Math.sin(a*3)*3,z+42*Math.cos(a))
    gull.rotation.y=-a+1
    gull.children.forEach(part=>part.rotation.z=.38*Math.sin(t*5.7+i)*Math.max(.0, Math.sin(t+i))*part.scale.x)
  })
}
