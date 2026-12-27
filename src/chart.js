import { regions, centerZ, radius, coastSize, span } from './region.js'
import { islands } from './islands.js'

// North-up chart. Sample the same shoreline as the sea shader once, then
// only update the small heading marker a few times per second.
export function chart(radar,overview,place) {
  const map=document.createElement('canvas')
  const n=512
  map.width=map.height=n
  const ctx=map.getContext('2d')
  let next=0, coast, baked=false
  const pos=x=>n*(.5+x/span)
  function bake() {
    if(coast) {
      const image=ctx.createImageData(n,n)
      const rgba=image.data
      for(let i=0;i<n*n;i++) {
        const x=Math.floor((i%n)*coastSize/n)
        const z=Math.floor(Math.floor(i/n)*coastSize/n)
        const k=(z*coastSize+x)*4
        const sea=coast[k]
        const shading=coast[k+1]*.285
        rgba[4*i]=sea?16:78+shading
        rgba[4*i+1]=sea?108-sea*.23:154+shading
        rgba[4*i+2]=sea?144-sea*.25:106+shading
        rgba[4*i+3]=255
      }
      ctx.putImageData(image,0,0)
    } else {
      ctx.fillStyle='#0d4058'
      ctx.fillRect(0,0,n,n)
      ctx.fillStyle='#6db68b'
      for(const p of islands){
        ctx.beginPath()
        ctx.ellipse(pos(p.x),pos(p.z-centerZ),p.w*n/span,p.d*n/span,0,0,Math.PI*2)
        ctx.fill()
      }
    }
    ctx.lineWidth=1.4
    ctx.strokeStyle='#b3edff27'
    for(let i=1;i<8;i++){
      const r=n*i/8
      ctx.beginPath()
      ctx.moveTo(0,r);ctx.lineTo(n,r);ctx.moveTo(r,0);ctx.lineTo(r,n)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(256,256,radius*n/span,0,Math.PI*2)
    ctx.lineWidth=2
    ctx.strokeStyle='#f0fbff96'
    ctx.setLineDash([5,6])
    ctx.stroke()
    ctx.setLineDash([])
    baked=true
  }
  function draw(flight,large=false){
    if(!large && flight.time<next && next-flight.time<.2) return
    next=flight.time+.10
    if(!baked)bake()
    const canvas=large?overview:radar
    const c=canvas.getContext('2d')
    const {x,z}=flight.position
    const dx=pos(x),dy=pos(z-centerZ)
    let nearest=Infinity,region
    for(const [name,rx,rz] of regions){
      const d=(rx-x)**2+(rz-z)**2
      if(d<nearest) {nearest=d;region=name}
    }
    if(place.textContent!==region)place.textContent=region
    c.save()
    c.scale(canvas.width/n,canvas.width/n)
    if (large){
      c.drawImage(map,0,0)
      c.font='bold 19px Outfit, sans-serif'
      c.lineJoin='round'
      c.lineWidth=5
      c.textAlign='center'
      c.strokeStyle='#063451'
      for(const [name,rx,rz] of regions){
        c.fillStyle=region===name?'#ffe082':'#f3fbff'
        c.strokeText(name,pos(rx),pos(rz-centerZ))
        c.fillText(name,pos(rx),pos(rz-centerZ))
      }
    } else {
      c.fillStyle='#172f41'
      c.fillRect(0,0,n,n)
      c.translate(256,256)
      c.scale(2.85,2.85)
      c.translate(-dx,-dy)
      c.drawImage(map,0,0)
    }
    c.translate(dx,dy)
    c.rotate(-flight.yaw)
    c.beginPath()
    c.moveTo(0,-17);c.lineTo(12,12);c.lineTo(0,7);c.lineTo(-12,12);c.closePath()
    c.lineWidth=5;c.strokeStyle='#002538';c.stroke()
    c.fillStyle='#ffda46';c.fill()
    c.restore()
  }
  return {draw,setAtlas(atlas){coast=atlas.coast;baked=false}}
}
