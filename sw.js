const CACHE = 'pdf-atual';
const base = new URL('./', self.location).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Guarda apenas o último PDF; o anterior é apagado.
async function guardar(file) {
  const nome = (file.name || 'documento.pdf').replace(/[^\p{L}\p{N}._ -]/gu, '_');
  const url = base + 'pdf/' + Date.now() + '/' + encodeURIComponent(nome);
  await caches.delete(CACHE);
  const c = await caches.open(CACHE);
  await c.put(url, new Response(file, {headers: {
    'Content-Type': 'application/pdf',
    'Content-Length': String(file.size),
    'Content-Disposition': 'inline'
  }}));
  return url;
}

self.addEventListener('fetch', e => {
  const u = e.request.url;
  if (e.request.method === 'POST' && u === base + 'receber') {
    e.respondWith((async () => {
      let q = 'erro=1';
      try {
        const f = (await e.request.formData()).get('pdf');
        if (f && f.size) q = 'origem=compartilhar&pdf=' + encodeURIComponent(await guardar(f));
      } catch (_) {}
      return Response.redirect(base + 'index.html?' + q, 303);
    })());
  } else if (u.startsWith(base + 'pdf/')) {
    e.respondWith((async () =>
      (await caches.match(u)) || new Response('PDF não encontrado. Compartilhe de novo.',
        {status: 404, headers: {'Content-Type': 'text/plain; charset=utf-8'}}))());
  }
});

self.addEventListener('message', e => {
  if (e.data && e.data.file) e.waitUntil(
    guardar(e.data.file).then(url => e.ports[0].postMessage({url}),
                              () => e.ports[0].postMessage({erro: true})));
});
