// Gera sw.js com a lista de arquivos e um número de versão que muda quando qualquer arquivo muda.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
const raiz = join(import.meta.dirname, '..');
const andar = d => readdirSync(join(raiz, d), { withFileTypes: true }).flatMap(x => (x.isDirectory() ? andar(join(d, x.name)) : [join(d, x.name)]));
const arquivos = ['index.html', 'estilo.css', 'manifest.webmanifest', ...andar('js'), ...andar('icones').filter(a => a.endsWith('.png') && !a.includes('abertura'))].map(a => relative('.', a)).sort();
const h = createHash('sha256'); for (const a of arquivos) h.update(a).update(readFileSync(join(raiz, a)));
const versao = h.digest('hex').slice(0, 10), lista = arquivos.map(a => (a === 'index.html' ? './' : a));
writeFileSync(join(raiz, 'sw.js'), `// Guarda o app no aparelho para abrir sem internet. Gerado por ferramentas/versao.mjs: não edite à mão.
const nome = 'prumo-${versao}';
const arquivos = ${JSON.stringify(lista)};
self.addEventListener('install', e => e.waitUntil(caches.open(nome).then(c => c.addAll(arquivos.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('prumo-') && k !== nome).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Só os arquivos do próprio app saem do cache. Cotações vão sempre à rede e nunca são guardadas aqui.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(nome).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
`);
console.log(`versão ${versao}, ${lista.length} arquivos`);
