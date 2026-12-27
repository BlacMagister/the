// One atomic, project-scoped cache per build. An incomplete install leaves the old one usable.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const assets = readdirSync('dist', {recursive:true, withFileTypes:true})
  .filter(entry=>entry.isFile() && entry.name!=='sw.js')
  .map(entry=>(entry.parentPath+'/'+entry.name).replace(/^dist\//,''))
  .sort()
const hash = createHash('sha256')
for (const path of assets) hash.update(path).update(readFileSync('dist/'+path))
const version = hash.digest('hex').slice(0,16)
const worker = `
const scope = self.registration.scope
const prefix = 'skybound:' + scope + ':'
const cacheName = prefix + '${version}'
const assets = new Set(${JSON.stringify(assets)}.map(name=>new URL(name,scope).href))

self.addEventListener('install', event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(
    Array.from(assets, url=>new Request(url,{cache:'reload'}))
  )))
})
self.addEventListener('activate', event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(k=>k.startsWith(prefix) && k!==cacheName).map(k=>caches.delete(k))
  )))
})
self.addEventListener('fetch', event=>{
  if (event.request.method!=='GET') return
  const url = new URL(event.request.url)
  url.search = ''
  const file = url.href===scope ? scope+'index.html' : url.href
  if (assets.has(file)) {
    event.respondWith(caches.open(cacheName).then(async cache=>
      (await cache.match(file)) || fetch(event.request)
    ))
  }
})
`
writeFileSync('dist/sw.js',worker)
