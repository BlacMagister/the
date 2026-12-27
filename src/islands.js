// Metres, sea level = 0. Routes and scenery share the same coordinate system.
export const arches = [
  { x:126, z:-330, y:67, a:53, b:36, yaw:0.04 },
  { x:408, z:-770, y:72, a:55, b:41, yaw:-.49 },
]
const terrain = [
  // Entrance to the lagoon
  [-167, 139, 79, 91, 86], [-103, 32, 47, 66, 48], [-218, 12, 116, 118, 177],
  [-291, 58, 95, 78, 142], [-131,-108, 65, 68, 85], [-61, -120, 28, 34, 50],
  [-91, -191, 32, 42, 41], [-176,-258, 112, 113, 144], [-276,-220, 92, 110, 201],
  [148, 131, 56, 65, 51], [112, 95, 27, 29, 24], [183, 36, 51, 81, 81],
  [251, -17, 82, 110, 156], [206,-78, 47, 65, 114], [299, 85, 46, 82, 94],
  [298,-119, 62, 72, 134], [347, 57, 24, 48, 61], [87, 40, 23, 25, 23],
  [103,-72, 21, 19, 35], [178,-193, 31, 41, 92], [228,-226, 42, 49, 68],
  [6,-248,43,43,85], [-31,-347,67,89,152], [-3,-483,47,64,115],
  [-81,-473,52,70,86], [220,-411,48,91,133], [243,-516,32,32,62],
  // North coast
  [-153,-601,70,71,124], [-242,-538,82,96,186], [-286,-638,88,84,91],
  [173,-625,62,73,94], [33,-808,88,87,181], [186,-802,118,95,151],
  [244,-749,56,75,55], [228,-951,49,89,103], [355,-971,40,53,105],
  [-344,-797,97,117,133], [-372,-966,72,139,204], [-110,-937,41,47,76],
  [-329,-1143,45,73,62], [-298,-1216,47,57,89], [-55,-1062,89,68,132],
  [-19,-1108,47,55,86], [98,-1053,110,142,166], [184,-1136,82,94,103],
  [260,-1159,41,52,88], [335,-1083,38,60,82], [214,-1451,67,48,117],
  [-122,-1446,131,78,207], [78,-1526,139,103,174], [343,-1470,97,104,138],
  [554,-1376,96,109,183], [599,-1218,76,75,130], [617,-1001,83,123,137],
  // Eastern strait
  [630,-747,126,138,160], [533,-671,58,62,71], [445,-530,64,56,112],
  [506,-459,86,75,146], [613,-278,93,119,168], [567,-161,42,55,108],
  [574, -46,43,75,71], [609, 122,89,122,134], [529, 252,52,87,79],
  [536, 423,95,116,142], [259, 349,41,76,110], [219, 223,62,54,78],
  [58, 460,111,105,161], [-155,414,66,75,107], [-307,324,92,118,191],
  [-511,100,142,144,226], [-521,-194,132,204,211], [-572,-538,131,182,184],
]
export function randomSeed(seed) {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    return (seed >>> 0) / 4294967296
  }
}
const rnd = randomSeed(444)
const field = Float32Array.from({ length: 65536 }, () => rnd() * 2 - 1)
const at = (a,b) => field[(a & 255) + ((b & 255) << 8)]
export function noise(x,z) {
  const a = Math.floor(x), b = Math.floor(z)
  let t = x - a, u = z - b
  t *= t * (3 - 2 * t)
  u *= u * (3 - 2 * u)
  return (at(a,b) * (1-t) + at(a+1,b) * t) * (1-u) + (at(a,b+1) * (1-t) + at(a+1,b+1) * t) * u
}
function ease(x) {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}

function grid([x, z, w, d, h], seed) {
  const rand = randomSeed(13343 + seed * 5625)
  const n = Math.min(49, 12 + Math.round((w+d)*.156))
  const heights = new Float32Array((n+1)**2)
  const steep = .235 + rand() * .28, key = seed * 7.15
  const teeth = rand() * .075 + .08
  for (let row = 0, k = 0; row <= n; row++) {
    for (let col = 0; col <= n; col++,k++) {
      const a = 2 * col/n - 1, b = 2*row/n - 1
      const r = Math.hypot(a,b)
      const crag = noise(key + 4*a, b*4)
      const rough = noise(9*a, 9*b + key) * .045 + (rand()-.5) * .044
      const slope = r + .052*noise(7*a+key,b*6.1) + crag * teeth + noise(2*a, b*2+key)*.098 + rough
      const peak = 1 - .37*r + noise(2*a+key, b*2)*.17 - .086 * crag
      const top = ease((.831 - slope) / steep) * peak
      const shore = (.92 - slope) * 22
      heights[k] = Math.min((1 - r) * h * 9 - 4, top * (h - 14) + shore + rough*h)
    }
  }
  return { x,z,w,d,n,h,heights }
}
export const islands = terrain.map(grid)
for (const arch of arches) {
  for (const s of [1,-1]) {
    const {x,z,a,y,yaw} = arch
    islands.push(grid([x + Math.cos(yaw)*a*s, z - Math.sin(yaw)*a*s, 27, 38, y+20], islands.length))
  }
}
export function elevation(island, x, z) {
  const {w,d,n,heights} = island
  const a = ((x-island.x)/w + 1) * .5*n
  const b = ((z-island.z)/d + 1) * .5*n
  if (a < 0 || b < 0 || a >= n || b >= n) return -10
  const ix = Math.floor(a), iz = Math.floor(b), i = ix + iz*(n+1)
  const t = a-ix, u = b-iz
  if (t+u < 1) return heights[i]*(1-t-u) + heights[i+1]*t + heights[i+n+1]*u
  return heights[i+n+2]*(t+u-1) + heights[i+1]*(1-u) + heights[i+n+1]*(1-t)
}
export function ground(x,z) {
  let y = 0
  for (const p of islands) {
    if (Math.abs(x-p.x) < p.w && Math.abs(z-p.z) < p.d) y = Math.max(y, elevation(p,x,z))
  }
  return y
}

export const lighthouseSite = {x:147, z:132, y:ground(147,132)-2}

export function collides({x,y,z}) {
  if (y < lighthouseSite.y + 40 && Math.hypot(x-lighthouseSite.x,z-lighthouseSite.z)<6.1) return true
  if (ground(x,z) + 2 >= y) return true
  for (const arch of arches) {
    const a = Math.cos(arch.yaw), b = Math.sin(arch.yaw)
    const lateral = Math.abs((x-arch.x)*a - (z-arch.z)*b)
    const depth = (x-arch.x)*b + (z-arch.z)*a
    if (lateral > arch.a || Math.abs(depth) > 16) continue
    const height = arch.y - arch.b * (1-Math.sqrt(1-(lateral/arch.a)**2))
    if (Math.abs(y-height) < 11) return true
  }
  return false
}
