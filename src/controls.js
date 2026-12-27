import { MathUtils } from "three/src/math/MathUtils.js"

// Each thumb owns a separate pointer, including when one slides over the other control.
export function controls(onSteer) {
  const zone = document.querySelector('#zone')
  const pad = document.querySelector('#stick')
  const knob = document.querySelector('#knob')
  const boost = document.querySelector('#boost')
  const axes = {x:0, y:0, boost:false}
  let steeringId = null, boostId = null, centerX, centerY, limit

  function steer(e) {
    if (e.pointerId !== steeringId) return
    const dx = e.clientX - centerX, dy = e.clientY - centerY
    const len = Math.max(.01,Math.hypot(dx,dy))
    const fraction = Math.min(1,len/limit)
    const strength = response(fraction)
    axes.x = dx/len * strength
    axes.y = -dy/len * strength
    if (Math.abs(axes.x) < .075) axes.x = 0
    if (Math.abs(axes.y) < .08) axes.y = 0
    knob.style.transform = 'translate(' + [dx,dy].map(v => v/len*fraction*limit*.79+'px').join(',') + ')'
    if (strength > .14) onSteer()
  }

  function releaseStick(e) {
    if (e && e.pointerId !== steeringId) return
    steeringId = null
    axes.x = axes.y = 0
    pad.classList.remove('held')
    pad.style.transform = knob.style.transform = ''
  }
  function releaseBoost(e) {
    if (e && e.pointerId !== boostId) return
    boostId = null
    axes.boost = false
    boost.classList.remove('held')
  }

  zone.addEventListener('pointerdown',e=>{
    if (steeringId !== null || e.button !== 0) return
    steeringId = e.pointerId
    zone.setPointerCapture(e.pointerId)
    const {width,left,top} = pad.getBoundingClientRect()
    const x = left+width/2, y = top+width/2
    const floating = Math.hypot(e.clientX-x,e.clientY-y)>width*.55
    centerX = floating ? e.clientX : x
    centerY = floating ? e.clientY : y
    limit = width*.405
    pad.classList.add('held')
    pad.style.transform = 'translate('+(centerX-x)+'px,'+(centerY-y)+'px)'
    steer(e)
  })
  zone.addEventListener('pointermove', steer)
  boost.addEventListener('pointerdown',e=>{
    if (boostId !== null || e.button !== 0) return
    boostId = e.pointerId
    boost.setPointerCapture(e.pointerId)
    axes.boost = true
    boost.classList.add('held')
  })
  for (const type of ['pointercancel','lostpointercapture','pointerup']) {
    zone.addEventListener(type,releaseStick)
    boost.addEventListener(type,releaseBoost)
  }
  function clear() {
    releaseStick()
    releaseBoost()
  }
  window.addEventListener('resize',clear)
  return {axes, clear}
}

function response(fraction) {
  return MathUtils.clamp((fraction-.1)/.9,0,1)**1.17
}
