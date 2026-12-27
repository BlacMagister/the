import { coastSize, coastTransform } from './region.js'
import bytesURL from './aruna.wasm?url&inline'
import { islands, arches, lighthouseSite } from './islands.js'

// Both the elevation grids and WASM work run off the input/render thread.
async function prepareAtlas() {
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
  // WebAssembly.Memory cannot be transferred. Copy only the two finished
  // textures, then hand their buffers and the original height grids to the UI.
  const coast=new Uint8Array(buffer,kernel.address(1),coastSize*coastSize*4).slice()
  const waves=new Uint8Array(buffer,kernel.address(2),256*256*4).slice()
  self.postMessage({
    terrain:{islands,arches,lighthouseSite},
    atlas:{coastSize,coastTransform,coast,waves},
  },[coast.buffer,waves.buffer,...islands.map(p=>p.heights.buffer)])
}

prepareAtlas().catch(error=>self.postMessage({error:String(error)}))
