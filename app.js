const $ = i => document.getElementById(i);
const PDFS = 'pdf-atual', LIB = new URL('pdfjs/', location.href).href;
let pdfjs, V, viewer, bus, link, find, doc, tarefa, atual, medidas = {}, seq = 0;

let tAviso;
function avisar(t) { $('aviso').textContent = t; clearTimeout(tAviso); tAviso = setTimeout(() => $('aviso').textContent = '', 3500); }

async function carregarLib() {
  if (viewer) return;
  pdfjs = await import('./pdfjs/pdf.min.mjs');
  globalThis.pdfjsLib = pdfjs;
  pdfjs.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';
  pdfjs.GlobalWorkerOptions.rendererSrc = LIB + 'pdf.renderer.min.mjs';
  V = await import('./pdfjs/pdf_viewer.mjs');
  bus = new V.EventBus();
  link = new V.PDFLinkService({eventBus: bus, externalLinkTarget: V.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow'});
  find = new V.PDFFindController({eventBus: bus, linkService: link});
  viewer = new V.PDFViewer({container: $('rolagem'), eventBus: bus, linkService: link, findController: find,
    annotationMode: pdfjs.AnnotationMode.ENABLE, removePageBorders: true});
  link.setViewer(viewer);
  bus.on('pagesinit', () => { viewer.currentScaleValue = 'page-width'; });
  bus.on('pagechanging', e => pagina(e.pageNumber));
  bus.on('pagerendered', e => {
    if (e.error) medidas.erros = (medidas.erros || 0) + 1;
    if (!medidas.primeira) medidas.primeira = performance.now() - medidas.t0;
  });
  bus.on('updatefindmatchescount', e => contar(e.matchesCount));
  bus.on('updatefindcontrolstate', e => { contar(e.matchesCount); if (e.state === V.FindState.NOT_FOUND) $('achados').textContent = 'nada'; });
}
const contar = m => $('achados').textContent = m && m.total ? m.current + '/' + m.total : '';
const pagina = n => $('pagina').textContent = 'Página ' + n + ' de ' + (doc ? doc.numPages : '…');

async function ultimo() {
  if (!await caches.has(PDFS)) return null;
  const c = await caches.open(PDFS), k = (await c.keys())[0];
  if (!k) return null;
  return {url: k.url, nome: decodeURIComponent(new URL(k.url).pathname.split('/').pop()), blob: await (await c.match(k)).blob()};
}
async function guardar(file) {
  const nome = (file.name || 'documento.pdf').replace(/[^\p{L}\p{N}._ ()-]/gu, '_');
  await caches.delete(PDFS);
  await (await caches.open(PDFS)).put(new URL('pdf/' + Date.now() + '/' + encodeURIComponent(nome), location.href).href,
    new Response(file, {headers: {'Content-Type': 'application/pdf', 'Content-Length': String(file.size), 'Content-Disposition': 'inline'}}));
}

function pedirSenha(errada) {
  return new Promise(ok => {
    $('rsenha').textContent = errada ? 'Senha incorreta. Tente de novo' : 'Este PDF pede senha';
    $('senha').value = '';
    const d = $('dsenha');
    d.returnValue = '';
    d.onclose = () => ok(d.returnValue === 'ok' ? $('senha').value : null);
    d.showModal();
  });
}

async function abrir(item, origem) {
  const vez = ++seq;
  medidas = {t0: performance.now(), origem};
  atual = item;
  $('inicio').hidden = true; $('leitor').hidden = false;
  document.body.classList.remove('lendo');
  $('nome').textContent = item.nome; $('pagina').textContent = 'Abrindo…';
  try {
    await carregarLib();
    await soltar();
    const t = tarefa = pdfjs.getDocument({data: await item.blob.arrayBuffer(), wasmUrl: LIB, standardFontDataUrl: LIB, enableXfa: false});
    t.onPassword = async (usar, motivo) => {
      const s = await pedirSenha(motivo === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
      if (s === null) { t.destroy(); if (vez === seq) inicio('Abertura cancelada.'); } else usar(s);
    };
    const d = await t.promise;
    if (vez !== seq) return void t.destroy();
    doc = d;
    medidas.aberto = performance.now() - medidas.t0;
    viewer.setDocument(doc); link.setDocument(doc, null);
    pagina(1); $('rolagem').focus({preventScroll: true});
  } catch (e) {
    if (vez !== seq) return;
    console.error(e);
    inicio(e.name === 'InvalidPDFException' ? 'O arquivo não é um PDF válido ou está corrompido.' : 'Não consegui abrir este PDF: ' + e.message);
  }
}
async function soltar() {
  if (viewer && doc) { viewer.setDocument(null); link.setDocument(null); find.setDocument(null); }
  doc = null;
  const t = tarefa; tarefa = null;
  if (t) await t.destroy().catch(() => {});
}
async function inicio(texto) {
  seq++;
  fecharBusca();
  $('leitor').hidden = true; $('inicio').hidden = false;
  await soltar();
  const u = await ultimo();
  $('continuar').hidden = $('apagar').hidden = !u;
  if (u) $('continuar').textContent = 'Reabrir: ' + u.nome;
  $('msg').textContent = texto || 'Compartilhe um PDF com este app ou escolha um arquivo.';
}

// Barras: um toque esconde ou mostra. Dois toques alternam o zoom.
const area = $('rolagem');
let tToque, ultToque = 0;
area.addEventListener('click', e => {
  if (e.target.closest('a,input,button,select,textarea') || !getSelection().isCollapsed) return;
  if (e.timeStamp - ultToque < 300) {
    clearTimeout(tToque); ultToque = 0;
    const cheio = viewer.currentScaleValue === 'page-width';
    if (cheio) viewer.updateScale({scaleFactor: 2.2, origin: [e.clientX, e.clientY]});
    else viewer.currentScaleValue = 'page-width';
    return;
  }
  ultToque = e.timeStamp;
  tToque = setTimeout(() => $('busca').hidden && document.body.classList.toggle('lendo'), 300);
});

// Pinça
let pinca = null;
const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
const meio = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
area.addEventListener('touchstart', e => { pinca = e.touches.length === 2 ? {d: dist(e.touches)} : null; }, {passive: true});
let quadro = 0;
area.addEventListener('touchmove', e => {
  if (e.touches.length !== 2 || !pinca || !doc) return;
  e.preventDefault();
  pinca.novo = dist(e.touches); pinca.o = meio(e.touches);
  if (quadro) return;
  quadro = requestAnimationFrame(() => {
    quadro = 0;
    if (!pinca || !pinca.novo) return;
    const antes = viewer.currentScale;
    let f = pinca.novo / pinca.d;
    f = Math.min(Math.max(antes * f, .2), 8) / antes;
    if (Math.abs(f - 1) < .015) return;
    viewer.updateScale({scaleFactor: f, origin: pinca.o, drawingDelay: 350});
    pinca.d *= viewer.currentScale / antes;
  });
}, {passive: false});
area.addEventListener('touchend', () => { pinca = null; }, {passive: true});
addEventListener('resize', () => { if (viewer && doc && isNaN(viewer.currentScaleValue)) viewer.currentScaleValue = viewer.currentScaleValue; });

// Busca
const buscar = (tipo, tras) => bus.dispatch('find', {source: window, type: tipo, query: $('termo').value, caseSensitive: false,
  entireWord: false, highlightAll: true, findPrevious: !!tras, matchDiacritics: false});
function fecharBusca() {
  if ($('busca').hidden) return;
  $('busca').hidden = true; document.body.classList.remove('buscando'); $('termo').value = ''; $('achados').textContent = '';
  if (bus) bus.dispatch('findbarclose', {source: window});
}
$('buscar').onclick = () => { $('busca').hidden = false; document.body.classList.add('buscando'); $('termo').focus(); };
$('fimbusca').onclick = fecharBusca;
let tBusca;
$('termo').oninput = () => { clearTimeout(tBusca); tBusca = setTimeout(() => buscar(''), 300); };
$('termo').onkeydown = e => { if (e.key === 'Enter') { buscar('again', e.shiftKey); $('termo').blur(); } };
$('prox').onclick = () => buscar('again'); $('ant').onclick = () => buscar('again', true);

$('fechar').onclick = () => inicio();
const arquivo = () => new File([atual.blob], atual.nome, {type: 'application/pdf'});
$('compartilhar').onclick = async () => {
  const d = {files: [arquivo()]};
  if (!navigator.canShare || !navigator.canShare(d)) return avisar('Este navegador não compartilha arquivos.');
  try { await navigator.share(d); } catch (e) { if (e.name !== 'AbortError') avisar('Não consegui compartilhar: ' + e.message); }
};
$('salvar').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(arquivo()); a.download = atual.nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('nochrome').onclick = async () => { const u = await ultimo(); if (u) location.href = u.url; };
$('pagina').onclick = () => {
  const s = v => v ? (v / 1000).toFixed(2).replace('.', ',') + ' s' : '…';
  const modo = ['fullscreen', 'standalone', 'minimal-ui', 'browser'].find(m => matchMedia('(display-mode:' + m + ')').matches);
  const linhas = [['Tamanho', (atual.blob.size / 1048576).toFixed(1).replace('.', ',') + ' MB'], ['Páginas', doc ? doc.numPages : '…'],
    ['Arquivo aberto em', s(medidas.aberto)], ['1ª página em', s(medidas.primeira)], ['Páginas com erro', medidas.erros || 0],
    ['Janela', {standalone: 'app instalado', browser: 'aba do navegador'}[modo] || modo], ['Chegou por', medidas.origem]];
  $('dados').replaceChildren(...linhas.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
  $('detalhes').showModal();
};
$('fechardet').onclick = () => $('detalhes').close();
$('continuar').onclick = async () => { const u = await ultimo(); if (u) abrir(u, 'reabertura'); };
$('apagar').onclick = async () => { await caches.delete(PDFS); inicio('PDF apagado.'); };

async function receber(file, origem) { await guardar(file); abrir(await ultimo(), origem); }
$('f').onchange = e => { const x = e.target.files[0]; e.target.value = ''; if (x) receber(x, 'seletor de arquivos'); };
let convite;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; $('instalar').hidden = false; });
$('instalar').onclick = () => { convite.prompt(); $('instalar').hidden = true; };

(async () => {
  if (!('serviceWorker' in navigator)) return void ($('msg').textContent = 'Abra esta página no Chrome, em endereço https.');
  navigator.serviceWorker.register('sw.js').catch(e => avisar('Falha ao preparar o uso offline: ' + e.message));
  const q = new URLSearchParams(location.search);
  if (location.search) history.replaceState(null, '', location.pathname);
  const u = q.get('origem') && await ultimo();
  if (u) abrir(u, 'compartilhar');
  else inicio(q.get('erro') ? 'O PDF não chegou. Tente compartilhar de novo.' : '');
  if ('launchQueue' in window) launchQueue.setConsumer(async p => { if (p.files && p.files.length) receber(await p.files[0].getFile(), 'Abrir com'); });
})();
