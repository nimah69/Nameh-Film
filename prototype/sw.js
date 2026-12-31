const CACHE="nameh-film-engine-04";
const FILES=["./","./index.html","./style.css","./app.js","./engine.js","./story.json","./manifest.webmanifest","./assets/characters/construction-worker/character.json","./assets/characters/construction-worker/character.svg","./assets/backgrounds/worksite.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{if(e.request.method!=="GET")return;e.respondWith(caches.match(e.request).then(cached=>cached||fetch(e.request).then(r=>{if(r.ok&&new URL(e.request.url).origin===self.location.origin){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;})));});
