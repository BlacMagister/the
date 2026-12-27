import { hitsArch } from './karst.js'

function elevation(island, x, z) {
  const {w,d,n,heights} = island
  const a = ((x-island.x)/w + 1) * .5*n
  const b = ((z-island.z)/d + 1) * .5*n
  if (a < 0 || b < 0 || a >= n || b >= n) return -10
  const ix = Math.floor(a), iz = Math.floor(b), i = ix + iz*(n+1)
  const t = a-ix, u = b-iz
  if (t+u < 1) return heights[i]*(1-t-u) + heights[i+1]*t + heights[i+n+1]*u
  return heights[i+n+2]*(t+u-1) + heights[i+1]*(1-u) + heights[i+n+1]*(1-t)
}
export function groundAt(islands,x,z) {
  let y = 0
  for (const p of islands) {
    if (Math.abs(x-p.x) < p.w && Math.abs(z-p.z) < p.d) y = Math.max(y, elevation(p,x,z))
  }
  return y
}

// The worker sends only data. Physics reads its grids directly on the main thread.
export function collisionCheck({islands,arches,lighthouseSite}) {
  return ({x,y,z})=>{
    if (y < lighthouseSite.y + 40 && Math.hypot(x-lighthouseSite.x,z-lighthouseSite.z)<6.1) return true
    if (groundAt(islands,x,z) + 2 >= y) return true
    for (const arch of arches) if (hitsArch(arch,x,y,z)) return true
    return false
  }
}
