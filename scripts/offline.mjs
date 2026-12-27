// Inline the menu and flight controls. The terrain worker and 3D renderer
// download in parallel after the first menu paint.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const read = path => readFileSync('dist/'+path,'utf8')
let page = read('index.html')
const entry = page.match(/<script type="module"[^>]* src="\/the\/([^"]+)"><\/script>/)
const style = page.match(/<link rel="stylesheet"[^>]* href="\/the\/([^"]+)">/)
if (!entry || !style) throw new Error('Missing entry assets in Vite output')
const code = read(entry[1])
// The renderer must not import the startup module. It already ran inline,
// so importing it from a separate URL would start a second simulation.
for (const file of readdirSync('dist')) {
  if (file.endsWith('.js') && file!==entry[1] && read(file).includes(entry[1])) {
    throw new Error(file+' imports the inlined game entry')
  }
}
if (code.includes('</script>')) {
  throw new Error('Unexpected script end in startup module')
}
page = page.replace(entry[0],'').replace(style[0],()=>'<style>'+read(style[1])+'</style>')
page = page.replace('</body>',()=>'<script type="module">'+code+'</script></body>')
writeFileSync('dist/index.html',page)
// A fresh navigation path, including for older cache-first service workers
// that ignore query strings on the root page.
writeFileSync('dist/android.html',page)

const assets = readdirSync('dist', {recursive:true, withFileTypes:true})
  .filter(entry=>entry.isFile() && entry.name!=='sw.js')
  .map(entry=>(entry.parentPath+'/'+entry.name).replace(/^dist\//,''))
  .filter(path=>![entry[1],style[1],'android.html'].includes(path))
  .sort()
const workerPath=assets.find(path=>path.includes('terrain.worker-') && path.endsWith('.js'))
if (!workerPath || !read(workerPath).includes('data:application/wasm')) {
  throw new Error('Expected a terrain worker with embedded WASM')
}
const mobile=assets.filter(path=>path.startsWith('mobile/'))
const hash = createHash('sha256')
for (const path of assets) hash.update(path).update(readFileSync('dist/'+path))
const version = hash.digest('hex').slice(0,16)
const worker = `
const scope = self.registration.scope
const prefix = 'skybound:' + scope + ':'
const cacheName = prefix + '${version}'
const assets = new Set(${JSON.stringify(assets)}.map(name=>new URL(name,scope).href))
const originals = new Set(${JSON.stringify(mobile.map(path=>path.slice(7)))}.map(name=>scope+name))
const home = scope+'index.html'

self.addEventListener('install', event=>{
  event.waitUntil((async()=>{
    const cache = await caches.open(cacheName)
    await cache.add(new Request(home,{cache:'reload'}))
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event=>{
  event.waitUntil((async()=>{
    await self.clients.claim()
    const keys=await caches.keys()
    await Promise.all(keys.filter(k=>k.startsWith(prefix) && k!==cacheName).map(k=>caches.delete(k)))
  })())
})
// Cache the complete 3D game without blocking worker activation.
let pending
self.addEventListener('message',event=>{
  if(event.data?.type!=='save-offline') return
  if(!pending) pending=(async()=>{
    const cache=await caches.open(cacheName)
    const saved=new Set((await cache.keys()).map(req=>req.url))
    const missing=[...assets].filter(file=>!saved.has(file) &&
      (event.data.small ? !originals.has(file) : !file.startsWith(scope+'mobile/')))
    await Promise.allSettled(missing.map(file=>cache.add(file)))
  })().finally(()=>{pending=null})
  event.waitUntil(pending)
})
self.addEventListener('fetch', event=>{
  if (event.request.method!=='GET') return
  const url = new URL(event.request.url)
  url.search = ''
  const file = url.href===scope || url.href===scope+'android.html' ? home : url.href
  if (!assets.has(file)) return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    const stored=await cache.match(file)
    if (file===home) {
      try {
        const request=fetch(event.request,{cache:'no-cache'})
        const response=stored ? await Promise.race([request,new Promise(resolve=>setTimeout(()=>resolve(stored),1800))]) : await request
        return response.ok || !stored ? response : stored
      } catch {
        return stored || Response.error()
      }
    }
    if (stored) return stored
    const response=await fetch(event.request)
    if(response.ok) await cache.put(file,response.clone()).catch(()=>{})
    return response
  })())
})
`
writeFileSync('dist/sw.js',worker)
