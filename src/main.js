import { chart } from './chart.js'
import { Vector3 } from 'three/src/math/Vector3.js'
import { prepareAtlas } from './native.js'
import { Flight, formatTime, gates } from './flight.js'
import * as terrain from './islands.js'
import { controls } from './controls.js'
import { Sound } from './sound.js'

const id = name => document.getElementById(name)
const scene = id('scene')
const flash = id('flash')
const message = id('feedback')
const aim = id('aim')
const sound = new Sound()
const flight = new Flight()
const projected = new Vector3()
const step = 1/90
let state = 'loading', previous = '', time = 0, countIn = 0, accumulator = 0
let lastFrame = 0, messageUntil = 0, lastCount = 0, world, navigation
let steered = false, needsDraw = true
let queuedFlight = null
const session = new AbortController()
let best = +read('best44') || 0
sound.muted = read('muted') === '1'

function read(key) {
  try { return localStorage.getItem('skybound:'+key) } catch { return null }
}
function save(key,value) {
  try { localStorage.setItem('skybound:'+key,value) } catch { /* Private browsing can deny storage. */ }
}
const input = controls(()=>{
  steered = true
  id('hint').hidden = true
})
function show(name, yes) { id(name).hidden = !yes }
function label(name,text) {
  if (id(name).textContent !== text) id(name).textContent = text
}
function icon(name, ref, title) {
  id(name).querySelector('use').setAttribute('href','#'+ref)
  id(name).setAttribute('aria-label',title)
}
function notice(text,duration,style='') {
  message.className = style
  message.textContent = text
  messageUntil = time + duration
}
function pulse(hit) {
  flash.classList.remove('flash')
  flash.style.setProperty('--tint',hit ? '#ffd349' : '#ff7044')
  void flash.offsetWidth
  flash.classList.add('flash')
}
function screen(value) {
  state = document.body.dataset.screen = value
  const home = state === 'home'
  const playing = state === 'playing' || state === 'ready'
  const help = state === 'help'
  const finished = state === 'finish'
  const paused = state === 'pause'
  const modal = help || paused || finished
  show('home-screen',home)
  show('hud',playing)
  show('utilities',!modal)
  show('full',home && document.fullscreenEnabled && (document.fullscreenElement || !matchMedia('(display-mode: fullscreen)').matches))
  show('hold',playing)
  show('overlay',modal)
  show('guide',help)
  show('dismiss',help)
  show('results',finished)
  show('resume',!finished)
  show('again',!help)
  show('back',!help)
  id('again').className = 'action ' + (finished ? 'gold' : 'blue')
  id('resume').querySelector('span').textContent = help ? 'Mengerti' : 'Lanjutkan'
  label('heading',help ? 'Cara bermain' : finished ? 'Garis finis' : 'Jeda')
  label('best', best ? formatTime(best) : '--:--.--')
  show('hint',playing && !steered && flight.time<6)
  show('timer',!flight.free)
  show('progress',!flight.free)
  show('distance',flight.free)
  const largeMap=paused && flight.free
  show('radar',flight.free && playing)
  show('map',largeMap)
  id('map').parentNode.classList.toggle('with-map',largeMap)
  if(largeMap) {
    label('heading','Peta Aruna')
    navigation.draw(flight,true)
  }
  if (modal) id('overlay').scrollTop = 0
  if (!playing) input.clear()
  needsDraw = true
  sound.update(state === 'playing',flight.speed)
}

function start(free) {
  sound.unlock()
  // An early tap should start the countdown only after the first 3D frame.
  if (!world) {
    queuedFlight = free
    show('loading',true)
    return
  }
  input.clear()
  flight.reset(free)
  countIn = 2.55
  lastCount = 0
  accumulator = 0
  lastFrame = performance.now()
  aim.hidden = true
  screen('ready')
  updateHUD()
  notice('3',.85,'large')
}
function finish() {
  const record = !best || flight.time<best
  if (record) {
    best = flight.time
    save('best44', best)
  }
  label('record',record ? 'Rekor baru!' : 'Terbaik  '+formatTime(best))
  label('result-time',formatTime(flight.time))
  label('summary',gates.length+' cincin  ·  '+(flight.penalties ? 'Penalti +'+3*flight.penalties+' detik' : 'Tanpa penalti'))
  sound.cue('finish')
  screen('finish')
}
function pause() {
  if (state !== 'playing' && state !== 'ready') return
  previous = state
  screen('pause')
}
function resume() {
  if (state === 'help') return screen('home')
  if (state !== 'pause') return
  sound.unlock()
  lastFrame = performance.now()
  screen(previous)
}
function soundIcon() {
  icon('volume',sound.muted ? 'muted' : 'sound',sound.muted ? 'Aktifkan suara' : 'Matikan suara')
}
soundIcon()
id('race').onclick = ()=>start(false)
id('fly').onclick = ()=>start(true)
id('learn').onclick = ()=>screen('help')
id('dismiss').onclick = id('back').onclick = ()=>screen('home')
id('hold').onclick = id('radar').onclick = pause
id('again').onclick = ()=>start(flight.free)
id('resume').onclick = resume
id('volume').onclick = ()=>{
  sound.muted = !sound.muted
  save('muted',sound.muted ? '1' : '0')
  sound.unlock()
  soundIcon()
  sound.update(state === 'playing',flight.speed)
  sound.cue('tick')
}
id('full').onclick = async ()=>{
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({navigationUI:'hide'})
    else await document.exitFullscreen()
  } catch { show('full',false) }
}
document.addEventListener('fullscreenchange',()=>{
  const full = !!document.fullscreenElement
  icon('full',full ? 'shrink' : 'expand',full ? 'Keluar layar penuh' : 'Layar penuh')
  needsDraw = true
})
window.addEventListener('resize',()=>{ needsDraw = true })
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) pause()
  sound.update(state === 'playing', flight.speed)
  lastFrame = performance.now()
})
window.addEventListener('pagehide',pause)
window.addEventListener('blur',pause)
document.addEventListener('contextmenu',e=>e.preventDefault())

function event(result) {
  if (result === 'finish') return finish()
  if (result === 'gate') {
    sound.cue('gate')
    pulse(true)
    notice(flight.count+' / '+gates.length,.58,'hit')
  } else {
    sound.cue('miss')
    pulse(false)
    input.clear()
    const reason = result === 'crash' ? 'Menabrak' : result === 'miss' ? 'Cincin terlewat' : 'Batas area'
    notice(reason + (flight.free ? ' · Kembali ke awal' : '  +3 dtk'),1.45)
  }
}
function updateHUD() {
  if (flight.free) {
    label('km',(flight.distance/1000).toFixed(1).replace('.',',')+' km')
    navigation.draw(flight)
  }
  else {
    label('time',formatTime(flight.time))
    label('count',flight.count+' / '+gates.length)
  }
  label('speed', String(Math.round(flight.speed*3.6)))
  label('altitude', String(Math.round(flight.position.y)))
  id('boost').style.setProperty('--energy',flight.charge*100+'%')
  id('boost').classList.toggle('empty',flight.locked)
  if (flight.time > 6) id('hint').hidden=true
}
function guide() {
  if (flight.free || state !== 'playing') {
    aim.hidden = true
    return
  }
  projected.copy(gates[flight.count].center).project(world.camera)
  const {x,y,z} = projected
  const sx = x*innerWidth*.5, sy = -y*innerHeight*.5
  const k = Math.max(Math.abs(x)/.8,Math.abs(y)/.66)
  aim.hidden = k < 1 || z > 1
  if (aim.hidden) return
  aim.style.transform = 'translate(-50%,-50%) translate('+sx/k+'px,'+sy/k+'px) rotate('+Math.atan2(sx,-sy)+'rad)'
}

function update(dt) {
  if (state === 'ready') {
    countIn = Math.max(0,countIn-dt)
    const n = Math.ceil(countIn/.85)
    if (lastCount !== n) {
      lastCount = n
      notice(n || 'Terbang!',n ? .88 : .56,'large')
      sound.cue(n ? 'tick' : 'start')
    }
    if (!countIn) screen('playing')
  } else if (state === 'playing') {
    accumulator += dt
    while (accumulator >= step && state === 'playing') {
      const result = flight.step(step,input.axes,terrain.collides)
      accumulator -= step
      if (result) event(result)
    }
    updateHUD()
    sound.update(state === "playing",flight.speed)
  }
  if (time >= messageUntil && message.textContent) message.textContent = ''
}
function frame(now) {
  requestAnimationFrame(frame)
  if (document.hidden || !id('loading').hidden) return
  const menu = state === 'home' || state === 'help'
  const playing = state === 'playing' || state === 'ready'
  if (!needsDraw && !playing && state !== 'home') return
  const elapsed = (now-lastFrame)/1000
  // Save power on the title screen and on high refresh rate displays.
  if (!needsDraw && elapsed < (playing ? .014 : .031)) return
  lastFrame = now
  const dt = Math.max(0, Math.min(.12,elapsed))
  time += dt
  update(dt)
  try {
    world.render(time,flight,menu,state === 'ready' ? countIn : 0)
  } catch (error) {
    console.error(error)
    pause()
    window.showLoadError('Grafis 3D terhenti. Muat ulang untuk memulai lagi.')
    session.abort()
    return
  }
  if (playing) guide()
  if (playing && !needsDraw) world.adapt(elapsed)
  needsDraw = false
}

// Three.js restores its GPU resources on webglcontextrestored. Keep the
// simulation paused until the pilot can see the course and resume manually.
scene.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  pause()
  window.showLoadError('Grafis 3D terputus. Tunggu hingga pulih atau muat ulang untuk memulai lagi.')
})
scene.addEventListener('webglcontextrestored',()=>{
  if (!world || session.signal.aborted) return
  world.resize()
  show('loading',false)
  needsDraw = true
})

async function init() {
  screen('home')
  show('loading',false)
  document.body.dataset.ready='1'
  if(window.pendingMode) id(window.pendingMode).click()
  if (!window.WebAssembly) {
    return window.showLoadError('Skybound memerlukan WebAssembly. Gunakan browser yang mendukung WebAssembly.')
  }
  const small=(navigator.deviceMemory||6)<=4 || navigator.hardwareConcurrency<=4
  const context=window.WebGL2RenderingContext && scene.getContext('webgl2',{antialias:!small,alpha:false})
  if (!context) {
    return window.showLoadError('WebGL 2 tidak tersedia. Aktifkan akselerasi grafis atau gunakan browser lain.')
  }

  const deadline=setTimeout(()=>{
    window.showLoadError('Dunia 3D masih dimuat. Tunggu sebentar atau periksa koneksi internet lalu muat ulang.')
  },30000)
  try {
    const [atlas,{createWorld}]=await Promise.all([prepareAtlas(),import('./world.js')])
    navigation=chart(id('mini-map'),id('map'),id('place'),atlas.coast)
    const next=await createWorld(context,atlas,session.signal,{terrain,gates,small})
    next.render(time,flight,true)
    world=next
    show('scene',true)
    show('cover',false)
    show('loading',false)
    document.body.dataset.renderer='3d'
    lastFrame=performance.now()
    if(queuedFlight!==null) start(queuedFlight)
    requestAnimationFrame(frame)
  } catch (error) {
    console.error(error)
    session.abort()
    window.showLoadError('Dunia 3D gagal dimuat. Periksa koneksi internet dan dukungan grafis perangkat, lalu muat ulang.')
  } finally {
    clearTimeout(deadline)
  }
}
init()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const worker=navigator.serviceWorker
  const saveOffline=()=>worker.controller?.postMessage('save-offline')
  worker.addEventListener('controllerchange',saveOffline)
  worker.register(import.meta.env.BASE_URL+'sw.js',{updateViaCache:'none'})
    .then(()=>worker.ready).then(saveOffline)
    .catch(()=>{ /* Offline storage is optional. */ })
}
