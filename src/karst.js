import { ease, noise, randomSeed } from './noise.js'

// Three nested scarps, each with a different setback. Keep the submerged
// skirt in the same height grid used by flight, the chart and the coast shader.
function pinnacle(x,z,w,d,h,key) {
  const n=h>70 ? 24 : h>40 ? 18 : 12
  const heights=new Float32Array((n+1)**2)
  const lean=.16*noise(key,14)
  const split=.48+.17*noise(key,8)
  for(let j=0,k=0;j<=n;j++) for(let i=0;i<=n;i++,k++){
    const u=i*2/n-1, v=j*2/n-1
    const r=Math.hypot(u,v)
    const grooves=.094*noise(key+u*4,v*4)+.038*noise(u*10,v*10+key)
    const foot=r+grooves
    const crown=Math.hypot(u-lean,v+lean*.6)+grooves+.074*noise(u*3,key+v*3)
    const base=ease((.84-foot)*7)
    const wall=ease((.64-foot)*6)
    const spire=ease((.52-crown)*5)
    const ledges=.16*base+split*wall+(.84-split)*spire
    const y=h*ledges*(.97+.073*noise(key+u*5,v*5)-.1*r)
    heights[k]=Math.min((1-r)*h*7-3,y+(.84-foot)*9)
  }
  return {x,z,w,d,h,n,heights}
}

function clearOfCourse(path,x,z,r) {
  for(let i=1;i<path.length;i++){
    const a=path[i-1], b=path[i]
    const dx=b.x-a.x, dz=b.z-a.z
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)))
    if ((x-a.x-t*dx)**2+(z-a.z-t*dz)**2 < r*r) return false
  }
  return true
}

export function seaStacks(path,ground) {
  const stacks=[]
  for(let i=1;i<path.length;i++){
    const rand=randomSeed(73105+i*9739)
    if(i>2 && rand()<.42) continue
    const a=path[i-1], b=path[i]
    const dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz)
    const t=i===1 ? .92 : .22+rand()*.6
    const side=i===1 ? -73 : (rand()<.5 ? 1 : -1)*(74+rand()*72)
    const cx=a.x+dx*t-dz*side/length, cz=a.z+dz*t+dx*side/length
    const angle=rand()*Math.PI
    const height=i===1 ? 92 : 48+rand()*98
    // The smaller outcrops follow the dominant fracture of the main column.
    for(const [offset,scale] of [[0,1],[31,.63],[-28,.46],[52,.27]]){
      const x=cx+Math.cos(angle)*offset, z=cz+Math.sin(angle)*offset
      const w=(23+rand()*11)*scale, d=(22+rand()*13)*scale
      const h=height*scale*(.83+rand()*.27)
      // Reserve the whole flight corridor, including the inside of turns.
      if(ground(x,z)>4 || !clearOfCourse(path,x,z,43+Math.hypot(w,d))) continue
      stacks.push(pinnacle(x,z,w,d,h,i*17.73+offset))
    }
  }
  return stacks
}

// Sweep a stepped rock face along the span. Both ends of each section meet
// at the vault floor. The middle vertex is the crest, exposed to sunlight.
const face=[
  [0,0],[.45,.02],[.8,.1],[.94,.2],[1,.31],[.93,.36],[.99,.39],
  [.98,.65],[.88,.68],[.91,.74],[.78,.88],[.47,.97],[0,1],
]
export function carveArch(arch,index) {
  const key=81.7+index*35.2
  const sections=[]
  let reach=0
  for(let i=0;i<=64;i++){
    const u=i/32-1
    const flank=Math.abs(u)
    const fissure=noise(key,u*12)
    const fluting=noise(u*29,key)
    const floor=arch.y-2-arch.b*(1-Math.sqrt(1-u*u))
      - (1.8+3*flank)*Math.abs(fluting)-1.6*fissure
    const ridge=noise(key+u*3,5)
    const peak=arch.y+23+ridge*16+7*fissure+fluting*3-12*flank**4
    const depth=16+flank*4+3*fissure+1.7*fluting
    const mid=noise(key,u*3)*4
    const points=[]
    for(let j=0;j<2*(face.length-1);j++){
      const side=j<face.length ? 1 : -1
      const [s,v]=face[side===1 ? j : 2*(face.length-1)-j]
      const stratum=noise(key+u*8,v*6+side)
      const z=mid+side*s*(depth+2.3*stratum)
      const y=floor+v*(peak-floor)+s*(1.4*stratum+.65*noise(key+j,u*24))
      points.push({z,y})
      reach=Math.max(reach,Math.abs(z))
    }
    sections.push({x:u*arch.a,points})
  }
  return {...arch,sections,reach}
}

// Intersect the rendered triangle strip with the aircraft's lateral plane.
// Each quad contributes its longitudinal edge and its diagonal to the slice.
export function hitsArch(arch,x,y,z) {
  const c=Math.cos(arch.yaw), s=Math.sin(arch.yaw)
  const lateral=(x-arch.x)*c-(z-arch.z)*s
  const depth=(x-arch.x)*s+(z-arch.z)*c
  if(Math.abs(lateral)>arch.a || Math.abs(depth)>arch.reach) return false
  const last=arch.sections.length-1
  const u=(lateral/arch.a+1)*.5*last
  const i=Math.min(Math.floor(u),last-1), t=u-i
  const a=arch.sections[i].points, b=arch.sections[i+1].points
  let prevY=a[0].y*(1-t)+b[0].y*t, prevZ=a[0].z*(1-t)+b[0].z*t
  let inside=false
  function edge(p,q) {
    const py=p.y*(1-t)+q.y*t, pz=p.z*(1-t)+q.z*t
    if((prevY>y)!==(py>y) && depth<prevZ+(pz-prevZ)*(y-prevY)/(py-prevY)) inside=!inside
    prevY=py
    prevZ=pz
  }
  for(let j=0;j<a.length;j++){
    const next=(j+1)%a.length
    edge(a[next],b[j])
    edge(a[next],b[next])
  }
  return inside
}
