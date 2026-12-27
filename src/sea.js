import * as THREE from 'three'

export const sun = new THREE.Vector3(.398,.182,-1).normalize()

export const shoreUV = `
  uniform vec3 coastTransform;
  vec2 coastUV(vec2 p){ return p*coastTransform.x+coastTransform.yz; }
`

const atmosphere = /* glsl */`
  uniform vec3 solar;
  uniform sampler2D skyMap;
  uniform float t;
  vec3 sky(vec3 d) {
    float u=atan(d.x,-d.z)*.15915494+.127;
    float v=asin(max(0.,min(d.y,.99999)))*.63662;
    vec3 photo=texture2D(skyMap,vec2(u+t*.000075,min(1.,v*1.2))).rgb;
    float facing=max(dot(d,solar),0.);
    float halo=pow(facing,12.);
    float low=1.-smoothstep(.0,.42,d.y);
    float cloud=smoothstep(.42,.93,photo.g);
    vec3 ambient=mix(vec3(.025,.222,.499),vec3(.39,.719,.88),low);
    vec3 light=mix(ambient,photo*vec3(.72,1.25,1.32),.52);
    vec3 cumulus=photo*mix(vec3(.91,.98,1.),vec3(1.30,1.01,.73),halo);
    light=mix(light,cumulus,cloud);
    light=mix(light,vec3(1.,.683,.374),halo*(.42+.21*low)*(1.-.58*cloud));
    light+=vec3(1.0,.53,.24)*pow(facing,75.)*.48;
    light+=vec3(1.0,.67,.33)*pow(facing,630.)*.58;
    light+=vec3(2.5,2.2,1.6)*smoothstep(.99982,.99991,facing);
    return light;
  }
`

export function skyDome(texture) {
  texture.wrapS=THREE.RepeatWrapping
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3900,32,12),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{solar:{value:sun},skyMap:{value:texture},t:{value:0}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader:`
      varying vec3 direction;
      ${atmosphere}
      void main(){
        gl_FragColor=vec4(sky(normalize(direction)),1.);
        #include <colorspace_fragment>
      }`,
  }))
  // Draw the sky last so the depth buffer rejects covered fragments.
  mesh.renderOrder=4
  mesh.frustumCulled=false
  return mesh
}

function data(bytes,n,repeat=false) {
  const texture=new THREE.DataTexture(bytes,n,n)
  texture.magFilter=texture.minFilter=THREE.LinearFilter
  if(repeat) {
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping
    texture.generateMipmaps=true
    texture.minFilter=THREE.LinearMipmapLinearFilter
  }
  texture.needsUpdate=true
  return texture
}

export function ocean(atlas,small) {
  const coast=data(atlas.coast,atlas.coastSize)
  coast.userData.transform=new THREE.Vector3(...atlas.coastTransform)
  const reflection=small ? null : new THREE.WebGLRenderTarget(320,180)
  const mirror=new THREE.PerspectiveCamera()
  const look=new THREE.Vector3()
  const proj=new THREE.Matrix4()
  const uniforms={
    coastTransform:{value:coast.userData.transform},
    solar:{value:sun}, waves:{value:data(atlas.waves,256,true)}, coast:{value:coast},
    reflected:{value:reflection?.texture ?? null}, mirrorProjection:{value:proj}, t:{value:0},
  }
  // A camera-centred grid with dense vertices nearby and long cells at the horizon.
  const divisions=small ? 40 : 68
  const grid=new THREE.PlaneGeometry(2,2,divisions,divisions)
  const water=new THREE.Mesh(grid,new THREE.ShaderMaterial({
    uniforms,
    defines:small ? {MOBILE_SEA:1} : {},
    vertexShader:`
      varying vec3 world;
      varying vec4 reflectedUv;
      uniform mat4 mirrorProjection;
      uniform float t;
      void main(){
        vec2 p=position.xy;
        p=p*51.+p*p*p*530.+p*p*p*p*p*4400.;
        p+=vec2(cameraPosition.x,-cameraPosition.z);
        vec2 q=vec2(p.x,-p.y);
        float swell=.16*sin(dot(q,vec2(.104,.225))-1.52*t)
                    +.081*sin(dot(q,vec2(-.33,.15))-1.92*t);
        float fade=1.-smoothstep(48.,166.,length(cameraPosition.xz-q));
        world=vec3(q.x,swell*fade,q.y);
        reflectedUv=mirrorProjection*vec4(world,1.);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      varying vec4 reflectedUv;
      uniform sampler2D coast, waves, reflected;
      ${shoreUV}
      uniform vec3 solar;
      uniform float t;
      void main() {
        vec3 ray=world-cameraPosition;
        float dist=length(ray);
        vec3 d=ray/dist;
        vec2 p=world.xz;
        vec3 map=texture2D(coast,coastUV(p)).rgb;
        // Two crossing wave trains, plus a longer swell to break up their patterns.
        vec3 a=texture2D(waves,p*.009+t*vec2(.003,-.005)).rgb-.5;
        vec3 b=texture2D(waves,mat2(.78,-.63,.63,.78)*p*.021+t*vec2(-.006,-.012)).rgb-.5;
        vec3 c=texture2D(waves,p*.00235+t*vec2(-.001,.002)).rgb-.5;
        vec3 micro=texture2D(waves,p*.07+vec2(.006,.024)*t+a.rg*.03).rgb-.5;
        vec2 tilt=a.rg*.23+b.gr*.146+c.rg*.14+micro.rg*.094;
        tilt-=vec2(.016,.035)*cos(dot(p,vec2(.104,.225))-1.52*t)*
              (1.-smoothstep(48.,166.,dist));
        vec3 normal=normalize(vec3(tilt.x,1.,tilt.y));
        float grazing=clamp(1.+dot(d,normal),0.,1.);
        float fresnel=.055+.86*grazing*grazing*grazing*grazing;
        #ifdef MOBILE_SEA
          // Approximate sky reflection without rendering the islands twice.
          vec3 reflectedColor=mix(vec3(.08,.29,.5),vec3(.56,.78,.88),grazing);
          reflectedColor+=vec3(.56,.33,.12)*pow(max(0.,dot(reflect(d,normal),solar)),14.);
        #else
          vec2 uv=reflectedUv.xy/reflectedUv.w*.5+.5+tilt*vec2(.16,.27);
          vec3 reflectedColor=texture2D(reflected,clamp(uv,.002,.998)).rgb;
        #endif
        float depth=clamp(map.r+.25*c.b+.093*a.b,0.,1.);
        float reef=1.-smoothstep(.03,.67,depth);
        vec3 deep=mix(vec3(.001,.053,.127),vec3(.001,.203,.266),.46+.71*c.b+.32*a.b);
        vec3 shallows=mix(vec3(.001,.385,.38),vec3(.163,.83,.612),1.-smoothstep(.04,.29,depth));
        vec3 color=mix(deep,shallows,reef);
        float rippled=sin(p.y*.69+p.x*.36+24.*b.b+7.*a.g+.87*t);
        color*=1.+.36*b.g+.22*micro.b+reef*.11*rippled;
        color=mix(color,reflectedColor,fresnel+.08);
        // Fresnel reflection, a broad warm sun path and tight specular glints.
        float alignment=max(dot(normal,normalize(solar-d)),0.);
        float shine=pow(alignment,1150.)*3.5+pow(alignment,140.)*.48+pow(alignment,27.)*.14;
        color+=vec3(1.,.745,.405)*shine;
        float surf=map.r+.03*b.b+.024*micro.g;
        float edge=1.-smoothstep(.012,.097,surf);
        float breakers=sin(surf*129.-t*2.1+c.b*7.+a.r*2.)*.5+.5;
        float foam=smoothstep(.25,.87,edge*.64+breakers*.5+b.g*.59+micro.r*.5)*edge;
        float caps=smoothstep(.51,.71,a.b+.62*micro.g+.34*c.b)
                   *(1.-smoothstep(70.,340.,dist));
        color=mix(color,vec3(.88,1.,.98),min(.96,foam*.95+caps*.63));
        color*=1.-map.b*.57;
        float haze=1.-exp(-dist*.00094);
        color=mix(color,vec3(.46,.715,.82),haze*haze);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  }))
  water.frustumCulled=false
  water.renderOrder=2
  return {
    water,coast,
    dispose(){
      coast.dispose()
      uniforms.waves.value.dispose()
      reflection?.dispose()
    },
    resize(width,height) {
      if(!reflection) return
      const k=Math.min(.42,420/Math.max(width,height))
      reflection.setSize(Math.max(1,Math.round(width*k)),Math.max(1,Math.round(height*k)))
    },
    draw(renderer,scene,camera,time,update) {
      uniforms.t.value=time
      if(!update) return
      // Reproject the last texture between reflection passes.
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.position.copy(camera.position)
      mirror.position.y*=-1
      camera.getWorldDirection(look)
      look.y*=-1
      mirror.up.set(0,1,0).applyQuaternion(camera.quaternion)
      mirror.up.y*=-1
      mirror.lookAt(look.add(mirror.position))
      mirror.updateMatrixWorld()
      proj.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
      water.visible=false
      renderer.setRenderTarget(reflection)
      renderer.render(scene,mirror)
      renderer.setRenderTarget(null)
      water.visible=true
    },
  }
}
