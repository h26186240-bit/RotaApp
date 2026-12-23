const C = 'rotaizmir-v1';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(['./','./index.html','./data_izmir.js','./app.js']))); self.skipWaiting(); });
self.addEventListener('fetch', e => { if(e.request.method==='GET') e.respondWith(fetch(e.request).catch(()=>caches.match(e.request))); });
