// The same flight and gate simulation runs on phones without working WebGL.
// Rust paints the coast into a small RGBA buffer. Sprites and instruments
// stay sharp by compositing at the viewport resolution.
import { gates } from './flight.js'
import { arches, ground, islands, lighthouseSite } from './islands.js'

function image(name) {
  const img=new Image()
  img.src=import.meta.env.BASE_URL+name+'.webp'
  return img
}

export function lightweight(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false})
  const sky=image('clouds'), plane=image('angles')
  const tile=document.createElement('canvas')
  const blit=tile.getContext('2d')
  let width,height,pixels,atlas,scale=1,total=0,frames=0
  let x,y,z,cos,sin,focal,horizon
  const tau=Math.PI*2

  function resize() {
    const ratio=Math.min(devicePixelRatio || 1,2.5,1540/Math.max(1,innerWidth,innerHeight))
    width=canvas.width=Math.max(1,Math.round(innerWidth*ratio))
    height=canvas.height=Math.max(1,Math.round(innerHeight*ratio))
    if(atlas) {
      const k=scale*Math.min(1,860/Math.max(width,height),Math.sqrt(346000/(width*height)))
      tile.width=Math.max(1,Math.round(width*k))
      tile.height=Math.max(1,Math.round(height*k))
      pixels=atlas.pixels(tile.width,tile.height)
    }
  }

  function project(p) {
    const dx=p.x-x,dz=p.z-z,depth=-sin*dx-cos*dz
    const k=focal/Math.max(depth,1)
    return {x:width*.5+(dx*cos-dz*sin)*k,y:horizon+(y-p.y)*k,k,depth}
  }

  function drawSky(time) {
    const sunlight=focal*(cos*.398+sin)/Math.max(.01,cos-sin*.398)+width*.5
    const top=horizon-focal*1.1
    const grad=ctx.createLinearGradient(0,top,0,horizon)
    grad.addColorStop(0,'#1260a9')
    grad.addColorStop(1,'#bde9f3')
    ctx.fillStyle=grad
    ctx.fillRect(0,0,width,height)
    if (sky.naturalWidth) {
      const size=tau*focal
      const u=.127-Math.atan2(sin,cos)/tau+time*.000075
      const left=width*.5-(u-Math.floor(u))*size
      const h=size/4.8
      ctx.globalAlpha=.81
      for (let k=-1;k<=1;k++) ctx.drawImage(sky,left+k*size,horizon-h,size,h)
      ctx.globalAlpha=1
    }
    if (sunlight>-focal && sunlight<width+focal) {
      const cy=horizon-focal*.18
      const glow=ctx.createRadialGradient(sunlight,cy,0,sunlight,cy,focal*.68)
      glow.addColorStop(0,'#fffde7')
      glow.addColorStop(.15,'#ffe6bacc')
      glow.addColorStop(1,'#ffe2b000')
      ctx.fillStyle=glow
      ctx.fillRect(0,0,width,height)
      ctx.beginPath()
      ctx.arc(sunlight,cy,focal*.018,0,tau)
      ctx.fillStyle='#fff'
      ctx.fill()
    }
    for (let layer=0;layer<2;layer++) {
      ctx.beginPath()
      ctx.moveTo(0,horizon+1)
      for(let i=0;i<=width+9;i+=9) {
        const a=Math.atan((i-width*.5)/focal)-Math.atan2(sin,cos)
        const ridge=0.08+.033*Math.sin(a*13+layer)+.014*Math.sin(a*41)+.008*Math.sin(a*97+layer)
        ctx.lineTo(i,horizon-focal*ridge*(1.18-layer*.53))
      }
      ctx.lineTo(width,horizon+1)
      ctx.fillStyle=layer ? '#80a4b6' : '#b4c8ce'
      ctx.fill()
    }
  }

  // Last resort for Android browsers with both WebGL and WASM disabled.
  function silhouettes() {
    const water=ctx.createLinearGradient(0,horizon,0,height)
    water.addColorStop(0,'#9bdfe9')
    water.addColorStop(1,'#035076')
    ctx.fillStyle=water
    ctx.fillRect(0,horizon,width,height-horizon)
    const visible=islands.map(p=>({...project({x:p.x,y:0,z:p.z}),p})).filter(m=>m.depth>3)
    visible.sort((a,b)=>b.depth-a.depth)
    for (const m of visible) {
      const r=m.p.w*m.k, h=m.p.h*m.k
      ctx.fillStyle=m.depth>500 ? '#55858b' : '#29564f'
      ctx.beginPath()
      ctx.moveTo(m.x-r,m.y)
      ctx.bezierCurveTo(m.x-r*.6,m.y-h*1.43,m.x+r*.3,m.y-h*1.24,m.x+r,m.y)
      ctx.fill()
      ctx.strokeStyle='#b8ffeb'
      ctx.beginPath()
      ctx.ellipse(m.x,m.y,r,Math.max(1,r*.04),0,0,tau)
      ctx.stroke()
    }
  }

  function obstructed(p,top,depth) {
    for(let d=10;d<depth-16;d+=13) {
      const k=d/depth
      if(ground(x+(p.x-x)*k,z+(p.z-z)*k)>y+(top-y)*k) return true
    }
    return false
  }

  function landmarks() {
    for (const a of arches) {
      const p=project(a)
      if(p.depth<18 || p.depth>550 || obstructed(a,a.y+12,p.depth)) continue
      // Project both feet down to sea level so the opening remains grounded
      // even when approaching the arch obliquely.
      const dirX=Math.cos(a.yaw),dirZ=-Math.sin(a.yaw)
      function segment(x,y,move) {
        const point=project({x:a.x+x*dirX,y,z:a.z+x*dirZ})
        ctx[move?'moveTo':'lineTo'](point.x,point.y)
      }
      ctx.save()
      ctx.globalAlpha=Math.min(1,(550-p.depth)/130)
      ctx.beginPath()
      segment(-a.a-15,0,true)
      for (let i=0;i<=28;i++){
        const t=Math.PI*i/28
        segment(-Math.cos(t)*(a.a+13),a.y-a.b+Math.sin(t)*(a.b+13)+Math.sin(i*7)*2+Math.sin(i*2)*1.7)
      }
      segment(a.a+16,0)
      segment(a.a-12,0)
      for(let i=28;i>=0;i--) {
        const t=Math.PI*i/28
        segment(-Math.cos(t)*(a.a-11),a.y-a.b+Math.sin(t)*(a.b-10)+Math.sin(i*4))
      }
      segment(-a.a+12,0)
      ctx.closePath()
      const paint=ctx.createLinearGradient(p.x,p.y-15*p.k,p.x,p.y+(a.b+2)*p.k)
      paint.addColorStop(0,p.depth>250?'#658069':'#527531')
      paint.addColorStop(.26,p.depth>250?'#6b817c':'#424f45')
      paint.addColorStop(1,p.depth>250?'#84999c':'#7a7c65')
      ctx.fillStyle=paint
      ctx.fill()
      ctx.clip()
      for(let i=-30;i<30;i++) {
        const u=i*(a.a+16)/30
        const v=Math.sin(i*77.63)
        ctx.fillStyle=v<0 ? '#111e282c' : '#fff1bf1f'
        ctx.beginPath()
        segment(u,0,true)
        segment(u+v*3,a.y*.55)
        segment(u+v*7,a.y+18)
        segment(u+v*9,a.y+18)
        segment(u+v*5,a.y*.48)
        ctx.fill()
      }
      ctx.restore()
    }
    const light=project(lighthouseSite)
    if(light.depth<5 || light.depth>460 || obstructed(lighthouseSite,lighthouseSite.y+34,light.depth)) return
    ctx.save()
    ctx.translate(light.x,light.y)
    ctx.scale(light.k,light.k)
    for(let i=0;i<5;i++) {
      ctx.fillStyle=i%2?'#cf4632':'#fff3d2'
      ctx.fillRect(-5+i*.33,-(i+1)*6,10-i*.66,6)
    }
    ctx.fillStyle='#273644'
    ctx.fillRect(-5,-37,10,7)
    ctx.fillStyle='#ffd875'
    ctx.fillRect(-3,-36,6,5)
    ctx.restore()
  }

  function race(count,time) {
    for(let i=Math.min(gates.length-1,count+2);i>=count;i--){
      const g=gates[i],p=project(g.center)
      if(p.depth<3) continue
      const r=g.radius*p.k
      const rx=r*Math.max(.24,Math.abs(sin*g.normal.x+cos*g.normal.z))
      const active=i===count
      ctx.beginPath()
      ctx.ellipse(p.x,p.y,rx,r,0,0,tau)
      ctx.strokeStyle=active?'#ffaf08':'#ffe9ad9e'
      ctx.lineWidth=Math.max(2,r*.068)
      ctx.stroke()
      if(active) {
        ctx.lineWidth=Math.max(1,r*.012)
        ctx.strokeStyle='#fffad9'
        ctx.stroke()
        for(let s=0;s<3;s++) {
          const a=s*tau/3-time
          ctx.beginPath()
          ctx.ellipse(p.x,p.y,rx*1.065,r*1.065,0,a,a+1.1)
          ctx.stroke()
        }
      }
    }
  }

  let spin=0, last=0, burst=-2, previousCount=0
  function aircraft(flight,time) {
    const p=project(flight.position)
    const span=Math.min(.59*width,.59*height)*(.94-flight.turbo*.095)
    ctx.save()
    ctx.translate(p.x,p.y+span*.0027*Math.sin(time*5.))
    const wake=Math.min(1,.93*flight.turbo+Math.abs(flight.turn)*.53)
    const bank=-flight.roll+.005*Math.sin(time*4.)
    if (flight.count>previousCount) burst=time
    previousCount=flight.count
    const life=(time-burst)*1.5
    if (life<1) {
      ctx.globalAlpha=1-life
      ctx.fillStyle='#ffdd76'
      for(let i=0;i<33;i++){
        const a=i*2.4, r=span*(.3+life*(.32+(i%7)*.079))
        ctx.fillRect(Math.cos(a)*r,Math.sin(a)*r,span*.011,span*.006)
      }
      ctx.globalAlpha=1
    }
    if(wake>.03) {
      for(const dir of [-1,1]){
        const dx=Math.cos(bank)*span*.43*dir,dy=Math.sin(bank)*span*.43*dir
        const end=dx*2.1+flight.turn*span*.34
        const gradient=ctx.createLinearGradient(dx,dy,end,dy*2+span*.56)
        gradient.addColorStop(0,'#eaffffcc')
        gradient.addColorStop(1,'#eaffff00')
        ctx.strokeStyle=gradient
        ctx.lineWidth=span*.007
        ctx.globalAlpha=wake
        ctx.beginPath()
        ctx.moveTo(dx,dy)
        ctx.quadraticCurveTo(dx*1.4,dy*1.3+span*.22,end,dy*2+span*.56)
        ctx.stroke()
      }
      ctx.globalAlpha=1
    }
    if(flight.position.y<10) {
      ctx.fillStyle='#defdff'
      ctx.globalAlpha=1-flight.position.y/10
      for(let i=0;i<36;i++) {
        const a=(time*1.66+i*.618)%1
        ctx.fillRect((i%2?1:-1)*span*(.15+a*(.19+.34*Math.sin(i*2.5))),span*(.12+a*.42-.17*Math.sin(a*3+i)),span*.008,span*.01)
      }
      ctx.globalAlpha=1
    }
    ctx.rotate(bank)
    if(plane.naturalWidth) {
      const frame=flight.turn>.45?1:flight.turn<-.45?2:flight.pitch>.23?3:flight.pitch<-.23?4:0
      spin=(spin+Math.min(.12,time-last)*(25+flight.turbo*14))%tau
      last=time
      ctx.save()
      ctx.scale(span,span)
      ctx.translate(frame===1?-.047:frame===2?.047:0,-.052)
      ctx.rotate(spin)
      for(let i=0;i<3;i++){
        ctx.rotate(tau/3)
        ctx.fillStyle='#29354489'
        ctx.fillRect(-.006,.016,.012,.108)
        ctx.fillStyle='#ffb72aca'
        ctx.fillRect(-.005,.124,.01,.015)
      }
      ctx.restore()
      ctx.drawImage(plane,0,frame*320,768,320,-span/2,-span*5/24,span,span*5/12)
    } else {
      ctx.scale(span/100,span/100)
      ctx.fillStyle='#e73421'
      ctx.beginPath()
      ctx.ellipse(0,0,48,3,0,0,tau)
      ctx.fill()
      ctx.fillStyle='#ffefd5'
      for(const dx of [-40,36]) ctx.fillRect(dx,-2,4,4)
      ctx.beginPath()
      ctx.ellipse(0,0,7,10,0,0,tau)
      ctx.fillStyle='#b41e23'
      ctx.fill()
      ctx.fillStyle='#173755'
      ctx.fillRect(-4,-7,8,4)
    }
    ctx.restore()
  }
  function render(time,flight,menu) {
    if(menu) return
    cos=Math.cos(flight.yaw)
    sin=Math.sin(flight.yaw)
    const chase=width<height ? 13.75/Math.max(.395,width/height) : 16.5
    x=flight.position.x+sin*chase
    z=flight.position.z+cos*chase
    y=Math.max(2,flight.position.y+chase*(.27-flight.pitch*.7))
    focal=height/(1.31+flight.turbo*.21)
    horizon=height*.418+focal*flight.pitch*.70
    drawSky(time)
    if(pixels) {
      const factor=tile.height/height
      atlas.draw(tile.width,tile.height,x,y,z,cos,sin,focal*factor,horizon*factor,time)
      blit.putImageData(pixels,0,0)
      ctx.drawImage(tile,0,0,width,height)
    } else silhouettes()
    landmarks()
    if(!flight.free) race(flight.count,time)
    aircraft(flight,time)
  }
  function adapt(dt) {
    total+=Math.min(dt,.15)
    if(++frames<30) return
    const fps=frames/total
    if(fps<28 && scale>.78) {
      scale=Math.max(.78,scale-.11)
      resize()
    } else if (fps>54 && scale<1) {
      scale=Math.min(1,scale+.035)
      resize()
    }
    frames=total=0
  }
  window.addEventListener('resize',resize)
  resize()
  return { render,adapt,
    setAtlas(maps){atlas=maps;resize()},
    target(center,out){
      const p=project(center)
      return out.set(p.x*2/width-1,1-p.y*2/height,p.depth<0 ? 2 : 0)
    },
  }
}
