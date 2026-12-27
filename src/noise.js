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
export function ease(x) {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}
