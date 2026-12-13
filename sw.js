const VERSION = 'jarvis-v3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function openDB(){
  return new Promise((res, rej) => {
    const r = indexedDB.open('jarvis-shared', 1);
    r.onupgradeneeded = () => {
      try { r.result.createObjectStore('files', { autoIncrement: true }); } catch (e) {}
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function storeFile(f){
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').add({ name: f.name, type: f.type, blob: f });
    tx.oncomplete = () => res(true);
    tx.onerror = () => rej(tx.error);
  });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/shared')) {
    event.respondWith((async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll('media');
        for (const f of files) { if (f && f.size) await storeFile(f); }
      } catch (e) {}
      return Response.redirect('/jarvis-upload/?shared=1', 303);
    })());
  }
});
