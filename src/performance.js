// Many Android phones report eight CPU cores even with a modest GPU.
export function graphicsProfile(device, coarsePointer) {
  const phone=coarsePointer || device.userAgentData?.mobile || /Android|iPhone|iPad/i.test(device.userAgent)
  const low=(device.deviceMemory||8)<=4 || (device.hardwareConcurrency||8)<=4
  const small=!!phone || low
  return {small, pixels:low ? 330000 : phone ? 465000 : 1410000}
}

// Step down quickly. Require several seconds of headroom before raising
// resolution to avoid repeatedly reallocating the framebuffer near a threshold.
export function frameBudget({small,pixels}) {
  const scales=small ? [1,.84,.71,.6] : [1,.92,.84]
  let tier=0, samples=0, elapsed=0, fast=0, cooldown=0
  return {
    get detail(){ return (small ? .74 : 1)-tier*.1 },
    size(width,height,dpr) {
      const ratio=Math.min(dpr,small ? 1.6 : 2.5,Math.sqrt(pixels/(width*height)))*scales[tier]
      return [Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio))]
    },
    sample(dt) {
      // Do not count the cost of resizing the GPU buffers as another slowdown.
      if(cooldown>0) {
        cooldown-=dt
        return false
      }
      elapsed+=Math.min(.15,dt)
      samples++
      if(elapsed<.6 || samples<5) return false
      const fps=samples/elapsed
      const previous=tier
      fast=fps>48 ? fast+elapsed : 0
      if(fps<29) tier=Math.min(scales.length-1,tier+(fps<18 ? 2 : 1))
      else if(fast>=4) {tier=Math.max(0,tier-1);fast=0}
      samples=elapsed=0
      if(tier!==previous) cooldown=.6
      return tier!==previous
    },
  }
}
