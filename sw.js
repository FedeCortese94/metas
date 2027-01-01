const shell='metas-shell-v1';
const assets=['/','/app.js','/style.css','/storage.mjs','/goals.mjs','/backup.mjs','/icon-192.png','/icon-512.png','/manifest.webmanifest'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(shell).then(cache=>cache.addAll(assets)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('metas-shell-')&&key!==shell).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin)return;
  if(event.request.mode==='navigate'||assets.includes(url.pathname)){
    event.respondWith(caches.open(shell).then(async cache=>
      (await cache.match(event.request.mode==='navigate'?'/':url.pathname))||fetch(event.request)));
  }
});
