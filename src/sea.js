import * as THREE from 'three'
import { islands, randomSeed } from './islands.js'

export const sun = new THREE.Vector3(.49,.152,-1).normalize()

const atmosphere = /* glsl */`
  uniform vec3 solar;
  uniform sampler2D skyMap;
  vec3 sky(vec3 d) {
    float longitude = atan(d.x, -d.z) * 0.15915494 + .565;
    float latitude = asin(clamp(d.y, -.999, .999)) * .31831 + .5;
    vec3 light = texture2D(skyMap, vec2(longitude,latitude)).rgb;
    float facing = max(dot(d,solar),0.);
    float glow = pow(facing,14.);
    float horizon = 1.-smoothstep(0.,.16,d.y);
    // Grade the open sky towards turquoise and keep sunlight warm.
    light *= mix(vec3(.55,1.02,1.12),vec3(1.22,1.03,.87),glow);
    light += vec3(.13,.095,.046)*glow;
    light = mix(light,mix(vec3(.54,.80,.93),vec3(1.,.8,.52),glow),horizon*.64);
    light += vec3(1.,.64,.23)*pow(facing,350.)*.56;
    light += vec3(3.,2.6,1.8)*smoothstep(.9998,.99995,facing);
    return light;
  }
`

export function skyDome(texture) {
  texture.wrapS = THREE.RepeatWrapping
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3900,44,18), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite:false, depthTest:false,
    uniforms: { solar:{ value:sun }, skyMap:{ value:texture } },
    vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      ${atmosphere}
      void main(){
        gl_FragColor=vec4(sky(normalize(direction)),1.);
        #include <colorspace_fragment>
      }`,
  }))
  mesh.renderOrder = -100
  mesh.frustumCulled = false
  return mesh
}

// Bake the shoreline and the islands' shadows once, independent of screen resolution.
export function coastTexture() {
  const size = 1024
  const land = new Uint8Array(size*size)
  const shade = new Uint8Array(size*size)
  const rgba = new Uint8Array(size*size*4)
  for (const p of islands) {
    const {x,z,n,d,w,heights} = p
    const dx = w / n, dz = d / n
    for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
      const k = i+j*(n+1)
      const h = (heights[k]+heights[k+1]+heights[k+n+1]+heights[k+n+2])*.25
      const a = Math.round((x - w)*.5 + i*dx + 512)
      const b = Math.round((z - d)*.5 + j*dz + 768)
      for (let u=0; u<Math.ceil(dx); u++) for (let v=0; v<Math.ceil(dz); v++) {
        const offset = a+u + size*(b+v)
        land[offset] = Math.max(land[offset], Math.min(255, Math.max(0, 125+h*24)))
      }
      for (let s=0; s<h; s+=3) {
        const offset = a - Math.round(.52*s) + size*(b+Math.round(.82*s))
        for (let v=0; v<4; v++) shade.fill(255, offset+size*v, offset+size*v+4)
      }
    }
  }
  function blur(source, r) {
    const tmp = new Uint8Array(source.length)
    const out = new Uint8Array(source.length)
    const weight = 1 / (r*2+1)
    for (let i=0; i<size; i++) {
      let sum=0
      for (let j=-r; j<size; j++) {
        if (j+r<size) sum += source[i*size+j+r]
        if (j>r) sum -= source[i*size+j-r-1]
        if (j>=0) tmp[i*size+j] = sum*weight
      }
    }
    for (let i=0; i<size; i++) {
      let sum=0
      for (let j=-r; j<size; j++) {
        if (j+r<size) sum += tmp[(j+r)*size+i]
        if (j>r) sum -= tmp[(j-r-1)*size+i]
        if (j>=0) out[j*size+i] = sum*weight
      }
    }
    return out
  }
  const depth = blur(blur(land,11),10)
  const edge = blur(land,2)
  const shadow = blur(shade,2)
  for (let i=0; i<land.length; i++) {
    rgba[4*i]=edge[i]
    rgba[4*i+1]=depth[i]
    rgba[4*i+2]=shadow[i]
    rgba[4*i+3]=255
  }
  const texture = new THREE.DataTexture(rgba,size,size)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function waves() {
  const rand = randomSeed(3434), n = 256
  const data = new Uint8Array(n*n*4), heights = new Float32Array(n*n)
  for (let r=4; r<=128; r*=2) {
    const values = Float32Array.from({length:r*r}, rand)
    for (let i=0; i<n; i++) for (let j=0; j<n; j++) {
      const a=i*r/n, b=j*r/n, x=a|0, y=b|0
      const u=(a-x)**2*(3-2*(a-x)), v=(b-y)**2*(3-2*(b-y))
      const x1=(x+1)%r, y1=(y+1)%r
      heights[i+j*n] += ((values[x+r*y]*(1-u)+values[x1+r*y]*u)*(1-v)
        + (values[x+r*y1]*(1-u)+values[x1+r*y1]*u)*v)*4/r
    }
  }
  for (let i=0; i<n; i++) for (let j=0; j<n; j++) {
    const k=i+j*n
    data[4*k]=MathUtilsByte(128+1500*(heights[k]-heights[(i+1)%n+j*n]))
    data[4*k+1]=MathUtilsByte(128+1500*(heights[k]-heights[i+((j+1)%n)*n]))
    data[4*k+2]=MathUtilsByte(heights[k]*128)
    data[4*k+3]=255
  }
  const tex = new THREE.DataTexture(data,n,n)
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping
  tex.generateMipmaps=true
  tex.magFilter=THREE.LinearFilter
  tex.minFilter=THREE.LinearMipmapLinearFilter
  tex.needsUpdate=true
  return tex
}

function MathUtilsByte(v) { return Math.max(0,Math.min(255,v)) }

export function ocean(skyMap, coastMap) {
  const reflection = new THREE.WebGLRenderTarget(480,270)
  const mirror = new THREE.PerspectiveCamera()
  const look = new THREE.Vector3()
  const proj = new THREE.Matrix4()
  const uniforms = {
    solar: {value:sun}, skyMap:{value:skyMap}, waves:{value:waves()},
    coast:{value:coastMap}, reflected:{value:reflection.texture},
    mirrorProjection:{value:proj}, t:{value:0},
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(8600,8600),new THREE.ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec3 world;
      varying vec4 reflectedUv;
      uniform mat4 mirrorProjection;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        reflectedUv=mirrorProjection*vec4(world,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      varying vec4 reflectedUv;
      uniform sampler2D coast, waves, reflected;
      uniform float t;
      ${atmosphere}
      void main() {
        vec3 ray=world-cameraPosition;
        float dist=length(ray);
        vec3 d=ray/dist;
        vec2 p=world.xz;
        vec3 map=texture2D(coast,p/2048.+vec2(.5,.75)).rgb;
        vec3 a=texture2D(waves,p*vec2(.011,.024)+t*vec2(.006,-.009)).rgb-.5;
        vec3 b=texture2D(waves,p*.038-t*vec2(.015,.012)).rgb-.5;
        vec3 c=texture2D(waves,p*.0032+t*vec2(.002,.003)).rgb-.5;
        vec2 bend=(a.xy*.22+b.yx*.13+c.xy*.145) * mix(.58,1.,smoothstep(0.,150.,dist));
        vec3 normal=normalize(vec3(bend.x,1.,bend.y));
        float fresnel=.047+.85*pow(clamp(1.+dot(d,normal),0.,1.),3.65);
        vec2 uv=reflectedUv.xy/reflectedUv.w*.5+.5+bend*vec2(.12,.20);
        vec3 reflectedColor=texture2D(reflected,clamp(uv,.001,.999)).rgb;
        float diffuse=clamp(.21-.4*c.b+map.g*1.85+.04*b.g,0.,1.);
        vec3 deep=mix(vec3(.002,.092,.173), vec3(.009,.40,.44),diffuse);
        deep=mix(deep,vec3(.07,.74,.60),smoothstep(.07,.54,map.g+c.b*.12));
        vec3 color=mix(deep,reflectedColor,fresnel);
        vec3 h=normalize(solar-d);
        float shine=max(dot(normal,h),0.);
        float spark=pow(shine,1450.)*4.1+pow(shine,180.)*.46+pow(shine,24.)*.22;
        color+=vec3(1.,.775,.417)*spark;
        float edge=map.r+a.b*.21+sin(map.r*58.-t*2.+c.b*14.)*.044;
        float foam=smoothstep(.20,.43,edge)*smoothstep(-.24,.2,b.b+a.r);
        color=mix(color,vec3(.84,1.,.98),foam);
        color*=1.-map.b*.55;
        float haze=1.-exp(-dist*.00087);
        color=mix(color,sky(normalize(vec3(d.x,.0,d.z))),haze*haze);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  }))
  water.rotation.x = -Math.PI/2
  water.renderOrder = 2
  return {
    water,
    resize(width,height) {
      const k = Math.min(.5, 540/Math.max(width,height))
      reflection.setSize(Math.round(width*k),Math.round(height*k))
    },
    draw(renderer,scene,camera,time,update) {
      uniforms.t.value = time
      if (!update) return
      // Reproject the previous reflection when the phone skips a reflection pass.
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.position.copy(camera.position)
      mirror.position.y *= -1
      camera.getWorldDirection(look)
      look.y *= -1
      mirror.up.set(0,1,0).applyQuaternion(camera.quaternion)
      mirror.up.y *= -1
      mirror.lookAt(look.add(mirror.position))
      mirror.updateMatrixWorld()
      proj.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      water.visible = false
      renderer.setRenderTarget(reflection)
      renderer.render(scene,mirror)
      renderer.setRenderTarget(null)
      water.visible = true
    }
  }
}
