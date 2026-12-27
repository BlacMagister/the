import { centerZ, cell, coastSize } from '../src/region.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { islands } from '../src/islands.js'

const wasm = await readFile(new URL('../src/aruna.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(wasm)
const kernel = instance.exports
const buffer = kernel.memory.buffer
const grid = new Float32Array(buffer, kernel.address(0), 64 * 64)
for (const p of islands) {
  assert.ok(p.n < 64 && p.heights.length === (p.n + 1) ** 2)
  grid.set(p.heights)
  kernel.island(p.x, p.z, p.w, p.d, p.n)
}
kernel.bake()

test('WASM distinguishes the starting channel from a karst island and makes wave normals', () => {
  const coast = new Uint8Array(buffer, kernel.address(1), coastSize * coastSize * 4)
  const distance = (x, z) => coast[4 * ((coastSize/2 + Math.round((z-centerZ)/cell)) * coastSize + coastSize/2 + Math.round(x/cell))]
  assert.equal(distance(-166, 140), 0)
  assert.equal(distance(-1165, 113), 0)
  assert.equal(distance(-1803, -481), 0)
  assert.ok(distance(0, 294) > 200)
  const waves = new Uint8Array(buffer, kernel.address(2), 256 * 256 * 4)
  const normals = new Set()
  for (let i = 0; i < waves.length; i += 4) normals.add(waves[i])
  assert.ok(normals.size > 100)
})

test('Lite renders animated terrain and water with transparent sky and a fixed buffer', () => {
  const w = 200, h = 360
  const output = new Uint32Array(buffer, kernel.address(3), w * h)
  const draw = (angle, t) => kernel.draw(w, h, 0, 65, 310, Math.cos(angle), Math.sin(angle), 275, 154, t)
  draw(0, 0)
  const first = output.slice()
  assert.equal(first[w / 2], 0)
  assert.equal(first[w * (h - 1) + w / 2] >>> 24, 255)
  assert.ok(first.subarray(0, w * 154).some(pixel => pixel !== 0))
  draw(0, 1)
  assert.notDeepEqual(output.subarray(w * 300), first.subarray(w * 300))
  draw(1.2, 0)
  assert.notDeepEqual(output.subarray(0, w * 154), first.subarray(0, w * 154))
  for (const z of [510, -1536, -1660, 1793, -2813]) {
    kernel.draw(608, 300, 1022, 2, z, 0, 1, 240, 100, 0)
  }
  assert.equal(kernel.memory.buffer, buffer)
})
