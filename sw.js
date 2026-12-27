const VERSAO = 'casca-2';
const PDFS = 'pdf-atual';
const base = new URL('./', self.location).href;
const CASCA = ['index.html', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png',
  ...['pdf.min.mjs', 'pdf.renderer.min.mjs', 'pdf.worker.min.mjs', 'pdf_viewer.mjs', 'pdf_viewer.css',
    'jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm',
    'FoxitDingbats.pfb', 'FoxitFixed.pfb', 'FoxitFixedBold.pfb', 'FoxitFixedBoldItalic.pfb', 'FoxitFixedItalic.pfb',
    'FoxitSerif.pfb', 'FoxitSerifBold.pfb', 'FoxitSerifBoldItalic.pfb', 'FoxitSerifItalic.pfb', 'FoxitSymbol.pfb',
    'LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf', 'LiberationSans-Italic.ttf', 'LiberationSans-BoldItalic.ttf'
  ].map(f => 'pdfjs/' + f)];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA.map(f => new Request(base + f, {cache: 'reload'})))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('casca-') && k !== VERSAO) await caches.delete(k);
  await self.clients.claim();
})()));

// Guarda apenas o último PDF; o anterior é apagado.
async function guardar(file) {
  const nome = (file.name || 'documento.pdf').replace(/[^\p{L}\p{N}._ ()-]/gu, '_');
  const url = base + 'pdf/' + Date.now() + '/' + encodeURIComponent(nome);
  await caches.delete(PDFS);
  await (await caches.open(PDFS)).put(url, new Response(file, {headers: {
    'Content-Type': 'application/pdf', 'Content-Length': String(file.size), 'Content-Disposition': 'inline'
  }}));
}

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), limpa = u.origin + u.pathname;
  if (r.method === 'POST' && limpa === base + 'receber') {
    e.respondWith((async () => {
      let q = 'erro=1';
      try {
        const f = (await r.formData()).get('pdf');
        if (f && f.size) { await guardar(f); q = 'origem=compartilhar'; }
      } catch (_) {}
      return Response.redirect(base + 'index.html?' + q, 303);
    })());
  } else if (r.method === 'GET' && limpa.startsWith(base + 'pdf/')) {
    e.respondWith((async () => (await caches.match(limpa)) || new Response('PDF não encontrado. Compartilhe de novo.',
      {status: 404, headers: {'Content-Type': 'text/plain; charset=utf-8'}}))());
  } else if (r.method === 'GET' && limpa.startsWith(base)) {
    const alvo = limpa === base ? base + 'index.html' : limpa;
    e.respondWith((async () => (await (await caches.open(VERSAO)).match(alvo)) || fetch(r))());
  }
});
