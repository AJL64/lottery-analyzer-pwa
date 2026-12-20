// Lottery Analyzer PWA v1.2.0 — one versioned shell, fresh data on every request.
const CACHE_NAME = 'lottery-analyzer-pwa-v1-2-0';
const VERSION = '120';
const SCOPE = new URL(self.registration.scope);
const ASSETS = [
  'index.html','performance.html',
  'app.js?v='+VERSION,'style.css?v='+VERSION,
  'manual-form.js?v='+VERSION,
  'performance.js?v='+VERSION,'performance.css?v='+VERSION,
  'manifest.json?v='+VERSION,'icon-192.png','icon-512.png'
];
const SHELL = new Set(ASSETS.map(name=>new URL(name,SCOPE).href));
const LIVE = new Set(['lottery_history.csv','predictions.json','performance.json']);

self.addEventListener('install', event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll([...SHELL].map(url=>new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) {
      if(key.startsWith('lottery-analyzer-pwa-') && key!==CACHE_NAME) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
  const relative=url.pathname.slice(SCOPE.pathname.length);

  // Never substitute stale snapshots for actual lottery data.
  if(LIVE.has(relative)){
    event.respondWith(fetch(request,{cache:'no-store'}));
    return;
  }

  // Root, index.html, and index.html?anything are always checked against the
  // server. Offline use falls back to the right, versioned page only.
  if(request.mode==='navigate' && (relative===''||relative==='index.html'||relative==='performance.html')){
    const name=relative==='performance.html'?'performance.html':'index.html';
    event.respondWith((async()=>{
      try {
        return await fetch(request,{cache:'no-store'});
      } catch(error) {
        const cache=await caches.open(CACHE_NAME);
        const offline=await cache.match(new URL(name,SCOPE).href);
        if(offline)return offline;
        throw error;
      }
    })());
    return;
  }

  // Exact versioned assets are immutable within this release.
  if(SHELL.has(url.href)){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      return (await cache.match(url.href)) || fetch(request,{cache:'no-store'});
    })());
  }
  // Other requests use the browser normally; do not cache arbitrary content.
});
