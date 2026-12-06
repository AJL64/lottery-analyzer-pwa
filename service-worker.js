const CACHE_NAME = 'lottery-analyzer-pwa-v1-1-4';
const ASSETS = ['./index.html','./app.js','./style.css','./manifest.json','./icon-192.png','./icon-512.png'];
self.addEventListener('install', e => e.waitUntil((async()=>{const c=await caches.open(CACHE_NAME);await c.addAll(ASSETS.map(x=>new Request(x,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate', e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('lottery-analyzer-pwa-')&&k!==CACHE_NAME)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch', e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 if(new URL(e.request.url).pathname.endsWith('/lottery_history.csv')){e.respondWith(fetch(e.request,{cache:'no-store'}));return;}
 e.respondWith((async()=>{try{const r=await fetch(e.request,{cache:'no-cache'});if(r.ok){const c=await caches.open(CACHE_NAME);await c.put(e.request,r.clone());}return r;}catch(err){const r=await caches.match(e.request)||(e.request.mode==='navigate'&&await caches.match('./index.html'));if(r)return r;throw err;}})());
});
