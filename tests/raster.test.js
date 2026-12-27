import { centerZ, cell, coastSize } from '../src/region.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { islands, stacks } from '../src/islands.js'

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

test('WASM maps the new stacks and keeps the starting channel open', () => {
  const coast = new Uint8Array(buffer, kernel.address(1), coastSize * coastSize * 4)
  const distance = (x, z) => coast[4 * ((coastSize/2 + Math.round((z-centerZ)/cell)) * coastSize + coastSize/2 + Math.round(x/cell))]
  assert.equal(distance(-166, 140), 0)
  assert.equal(distance(-1165, 113), 0)
  assert.equal(distance(-1803, -481), 0)
  assert.ok(distance(0, 294) > 200)
  for(const stack of stacks) assert.equal(distance(stack.x,stack.z),0)
})

test('WASM makes wave normals in the fixed atlas', () => {
  const waves = new Uint8Array(buffer, kernel.address(2), 256 * 256 * 4)
  const normals = new Set()
  for (let i = 0; i < waves.length; i += 4) normals.add(waves[i])
  assert.ok(normals.size > 100)
})
