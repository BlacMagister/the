import { coastSize, coastTransform } from './region.js'
import bytesURL from './aruna.wasm?url&inline'
import { islands } from './islands.js'

// The small WASM module is bundled into the startup script. No extra round trip,
// Content-Type dependency, native library installation or shared memory required.
export async function prepareAtlas() {
  if (!globalThis.WebAssembly) return null
  const bytes = bytesURL.startsWith('data:')
    ? Uint8Array.from(atob(bytesURL.split(',')[1]), c=>c.charCodeAt(0))
    : await (await fetch(bytesURL)).arrayBuffer()
  const { instance } = await WebAssembly.instantiate(bytes)
  const kernel = instance.exports
  const buffer = kernel.memory.buffer
  const grid = new Float32Array(buffer,kernel.address(0),4096)
  for (const p of islands) {
    grid.set(p.heights)
    kernel.island(p.x,p.z,p.w,p.d,p.n)
  }
  kernel.bake()
  return {
    coastSize,coastTransform,
    coast:new Uint8Array(buffer,kernel.address(1),coastSize*coastSize*4),
    waves:new Uint8Array(buffer,kernel.address(2),256*256*4),
    pixels:(w,h)=>new ImageData(new Uint8ClampedArray(buffer,kernel.address(3),w*h*4),w,h),
    draw:kernel.draw,
  }
}
