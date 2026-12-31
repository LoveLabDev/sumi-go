const prefix='sumi-go-'+self.registration.scope+'-'
const name=prefix+'v5'
const files=['./','style.css','go.js','board.js','bot.js','neural.js','app.js','manifest.webmanifest','assets/ink.svg','assets/sumi.webp','assets/noise.png','assets/b6.bin','assets/mix.wasm','assets/apple.png','assets/icon-192.png','assets/icon-512.png','assets/maskable.png']
const urls=files.map(f=>new URL(f,self.registration.scope).href)
const index=new URL('index.html',self.registration.scope).href
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name)
  await Promise.all(urls.map(async (url,i)=>{
    try{
      const response=await fetch(url,{cache:'reload',credentials:'same-origin'})
      if(!response.ok||new URL(response.url).origin!==self.location.origin)throw Error('HTTP '+response.status)
      if(!i&&!((await response.clone().text()).includes('<title>Sumi Go</title>')))throw Error('HTML')
      if(i&&response.headers.get('content-type')?.includes('text/html'))throw Error('HTML')
      await cache.put(url,response.redirected?new Response(await response.arrayBuffer(),{headers:{'Content-Type':response.headers.get('content-type')}}):response)
    }catch(e){
      const windows=await self.clients.matchAll({includeUncontrolled:true,type:'window'})
      for(const win of windows)win.postMessage({cacheFailed:files[i]+' · '+e.message})
      throw e
    }
  }))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==name)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const u=new URL(event.request.url)
  u.search='';u.hash=''
  const key=u.href===index?urls[0]:u.href
  if(!urls.includes(key))return
  event.respondWith(caches.open(name).then(async c=>(await c.match(key))||fetch(event.request)))
})
