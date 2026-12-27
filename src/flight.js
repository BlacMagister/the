import { centerZ, radius } from './region.js'
import { Vector3 } from "three/src/math/Vector3.js"
import { MathUtils } from "three/src/math/MathUtils.js"

export const start = new Vector3(0, 62, 295)
export const route = [
  [0, 62, 145], [20, 49, -26], [84, 40, -180], [126, 37, -330],
  [110, 52, -497], [24, 75, -642], [-109, 82, -762], [-215, 58, -940],
  [-216, 36, -1120], [-121, 34, -1260], [38, 49, -1350], [227, 74, -1340],
  [389, 96, -1245], [480, 73, -1084], [483, 50, -920], [408, 40, -770],
  [318, 44, -590], [345, 68, -400], [435, 82, -245], [472, 64, -55],
  [440, 46, 123], [369, 58, 289],
  // Southern atolls, the volcanic caldera, and the western sea arches
  [306, 77, 462], [219, 97, 636], [80, 106, 797], [-106, 81, 882],
  [-312, 53, 936], [-510, 43, 884], [-703, 58, 758], [-863, 94, 592],
  [-1048, 139, 489], [-1254, 159, 433], [-1440, 139, 312], [-1510, 106, 112],
  [-1470, 75, -105], [-1336, 55, -280], [-1169, 44, -407], [-1060, 55, -603],
  [-1090, 84, -806], [-1227, 105, -968], [-1280, 126, -1173], [-1184, 102, -1377],
  [-999, 80, -1481], [-790, 58, -1510],
].map(([x, y, z]) => new Vector3(x, y, z))

export const gates = route.map((center, i) => {
  const before = route[i - 1] || start
  const after = route[i + 1] || center
  const normal = after.clone().sub(before).normalize()
  return { center, normal, radius: [3,15,27,36].includes(i) ? 22 : 25 }
})

const { clamp, damp } = MathUtils
const delta = new Vector3()
const dir = new Vector3()
const angle = a => Math.atan2(Math.sin(a), Math.cos(a))
export function formatTime(seconds) {
  const units = Math.floor(seconds * 100)
  const pad = n => String(n).padStart(2, '0')
  return pad(Math.floor(units / 6000)) + ':' + pad(Math.floor(units / 100) % 60) + '.' + pad(units % 100)
}

export class Flight {
  position = start.clone()
  constructor() { this.reset(false) }

  reset(free) {
    this.free = free
    this.count = this.time = this.penalties = this.distance = 0
    this.charge = 1
    this.restore()
  }

  restore() {
    this.position.copy(route[this.count - 1] || start)
    // Resume on the incoming course so the pilot still has to fly the turn.
    if (this.count) delta.subVectors(this.position, route[this.count - 2] || start)
    else delta.subVectors(route[0], start)
    this.yaw = Math.atan2(-delta.x, -delta.z)
    this.pitch = Math.asin(delta.y / delta.length())
    this.roll = this.turn = this.turbo = 0
    this.speed = 42
    this.locked = false
    this.charge = Math.max(0.35, this.charge)
  }

  // Called in fixed time steps. The visual bank lags a little behind the rudder.
  step(dt, input, collides) {
    const { position, free, count } = this
    if (count === gates.length) return
    const gate = gates[count]
    delta.subVectors(gate.center, position)
    const range = delta.length()
    const error = angle(Math.atan2(-delta.x, -delta.z) - this.yaw)
    const slope = Math.asin(clamp(delta.y / (range || 1), -1, 1))
    this.time += dt
    if (!input.boost || this.charge >= 0.36) this.locked = false
    const boost = input.boost && this.charge > 0 && !this.locked
    this.charge = clamp(this.charge + (boost ? -0.18 : 0.064) * dt, 0, 1)
    if (!this.charge) this.locked = true
    this.turbo = damp(this.turbo, +boost, 5, dt)
    this.speed = damp(this.speed, 46 + this.turbo * 29 - this.pitch * 9, 3, dt)

    const assist = !free && range > 8 && Math.abs(error) < 0.23
    const yawRate = input.x ? -input.x * 1.08 : assist ? error * 1.65 : 0
    const level = assist && Math.abs(slope) < 0.135 ? slope : 0
    let tilt = input.y ? input.y * 0.62 : level
    if (position.y > 320) tilt = Math.min(tilt, (328 - position.y) * 0.05)
    this.turn = damp(this.turn, yawRate, 7.5, dt)
    this.roll = damp(this.roll, this.turn * 0.89, 5.6, dt)
    this.yaw = angle(this.yaw + this.turn * dt)
    this.pitch = damp(this.pitch, tilt, 5.8, dt)
    dir.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch))
    position.addScaledVector(dir, this.speed * dt)
    this.distance += this.speed * dt
    if (position.y < 1.6 || collides(position)) return this.recover('crash')
    if (free) {
      if (Math.hypot(position.x, position.z - centerZ) > radius) return this.recover('boundary')
      return
    }

    const fromPlane = delta.dot(gate.normal)
    delta.subVectors(gate.center, position)
    const toPlane = delta.dot(gate.normal)
    if (fromPlane >= 0 && toPlane <= 0 && delta.length() < gate.radius + 0.8) {
      this.count++
      this.charge = Math.min(1, this.charge + 0.19)
      return this.count === gates.length ? 'finish' : 'gate'
    }
    if (toPlane < -12 || range > 310 || (Math.abs(error) > 2.35 && range > 42)) return this.recover('miss')
  }

  recover(reason) {
    if (!this.free) {
      this.time += 3
      this.penalties++
    }
    this.restore()
    return reason
  }
}
