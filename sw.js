// Guarda o app no aparelho para abrir sem internet. Gerado por ferramentas/versao.mjs: não edite à mão.
const nome = 'prumo-bac5782a0e';
const arquivos = ["estilo.css","icones/icone-180.png","icones/icone-192.png","icones/icone-512.png","./","js/animacao.js","js/app.js","js/atualizar.js","js/cofre.js","js/cripto.js","js/datas.js","js/demo.js","js/estado.js","js/fontes/bcb.js","js/fontes/brapi.js","js/fontes/cotahist.js","js/fontes/logos.js","js/fontes/proventos.js","js/fontes/rede.js","js/fontes/tesouro.js","js/fontes/twelvedata.js","js/formato.js","js/formularios.js","js/geometria.js","js/graficos.js","js/importar/banco.js","js/importar/conferir.js","js/importar/global.js","js/importar/pdf.js","js/importar/planilha.js","js/importar/reconhecer.js","js/importar/zip.js","js/juntar.js","js/motor/alocacao.js","js/motor/caixa.js","js/motor/impostos.js","js/motor/indices.js","js/motor/posicoes.js","js/motor/precos.js","js/motor/rentabilidade.js","js/motor/tesouro.js","js/sincronia.js","js/telas/ajustes.js","js/telas/ativo.js","js/telas/comum.js","js/telas/importar.js","js/telas/metodos.js","js/telas/operacoes.js","js/telas/painel.js","js/telas/posicoes.js","js/telas/proventos.js","js/telas/rentabilidade.js","js/telas/repetidos.js","js/ui.js","js/visao.js","manifest.webmanifest"];
self.addEventListener('install', e => e.waitUntil(caches.open(nome).then(c => c.addAll(arquivos.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('prumo-') && k !== nome).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Só os arquivos do próprio app saem do cache. Cotações vão sempre à rede e nunca são guardadas aqui.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(nome).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
