import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight, formatTime, route, gates, start } from '../src/flight.js'
import { collides } from '../src/islands.js'

const dt = 1/90
const straight = {x:0,y:0,boost:false}
const clamp = n => Math.max(-1,Math.min(1,n))

test('every flight path segment clears land, including all four stone arches',()=>{
  for (const [i,end] of route.entries()) {
    for(let m=0; m<=100; m++){
      const p = (route[i-1] || start).clone().lerp(end,m*.01)
      assert.equal(collides(p),false,'gate '+(i+1))
    }
  }
})

test('the entire time trial is flyable with joystick input and boost',()=>{
  const f = new Flight()
  const events = []
  let stick = straight
  for(let i=0;i<90*240;i++){
    // Simulate a player adjusting the joystick every 100 ms to aim at the next gate.
    if (i%9 === 0) {
      const d = gates[f.count].center.clone().sub(f.position)
      const angle = Math.atan2(-d.x,-d.z) - f.yaw
      const steering = Math.atan2(Math.sin(angle),Math.cos(angle))
      const slope = Math.asin(d.y/d.length())
      stick = {
        x:Math.abs(steering)>.14 ? clamp(-steering*2.5) : 0,
        y:Math.abs(slope)>.095 ? clamp(slope*1.7) : 0,
        boost:i%480<260,
      }
    }
    const event = f.step(dt,stick,collides)
    if (event) events.push(event)
    if (event==='finish') break
  }
  assert.equal(f.count,44)
  assert.equal(f.penalties,0)
  assert.deepEqual(events,[...Array(43).fill('gate'),'finish'])
  assert.ok(f.time>115 && f.time<190)
})

test('a missed ring resets the aircraft and charges one penalty',()=>{
  const f = new Flight()
  let result
  while (f.count===0 && f.time<8) result=f.step(dt,straight,collides)
  assert.equal(result,'gate')
  f.position.copy(route[1]).addScaledVector(gates[1].normal,21)
  f.position.y+=40
  const before = f.time
  assert.equal(f.step(dt,straight,collides),'miss')
  assert.equal(f.count,1)
  assert.equal(f.penalties,1)
  assert.ok(Math.abs(f.time-before-3-dt)<1e-6)
  assert.ok(f.position.equals(route[0]))
})

test('free flight has manual steering, a rechargeable boost and no time penalties',()=>{
  const f=new Flight()
  f.reset(true)
  for(let i=0; i<145; i++) f.step(dt,{x:.45,y:.28,boost:true},collides)
  assert.ok(f.position.x>0 && f.position.y>start.y)
  assert.ok(f.speed>60 && f.charge<.8)
  const energy=f.charge
  for(let i=0; i<45; i++) f.step(dt,straight,collides)
  assert.ok(f.charge>energy)
  f.position.y=0
  assert.equal(f.step(dt,straight,collides),'crash')
  assert.equal(f.penalties,0)
  assert.ok(f.position.equals(start))
  f.position.x=2600
  assert.equal(f.step(dt,straight,collides),'boundary')
  assert.equal(f.count,0)
})

test('stopwatch has hundredths and rolls over into minutes',()=>{
  assert.equal(formatTime(0),'00:00.00')
  assert.equal(formatTime(59.999),'00:59.99')
  assert.equal(formatTime(125.257),'02:05.25')
})

test('checkpoint recovery does not automatically fly the course without steering',()=>{
  const f=new Flight()
  for (let i=0; i<90*240; i++) f.step(dt,straight,collides)
  assert.ok(f.penalties>0)
  assert.ok(f.count>0 && f.count<route.length)
})
