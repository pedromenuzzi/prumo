import { html, acoes, icone, aviso } from './ui.js';
import { estado, assinar, iniciar, demo, lista, retrato, juntar, reler, gravarMercado } from './estado.js';
import { aoMudarEmOutraAba } from './cofre.js';
import { HaRepetidos } from './juntar.js';
import { perguntarRepetidos } from './telas/repetidos.js';
import { ligarGraficos } from './graficos.js';
import { novaVisita, contar, recontar, entrar, parar, parado, fotografar, fluir, esconderDica } from './animacao.js';
import { filtro } from './visao.js';
import { atualizar, semPreco } from './atualizar.js';
import { sincronizar, receberDoBanco } from './sincronia.js';
import './formularios.js';
import * as painel from './telas/painel.js';
import * as posicoes from './telas/posicoes.js';
import * as ativo from './telas/ativo.js';
import * as operacoes from './telas/operacoes.js';
import * as rentabilidade from './telas/rentabilidade.js';
import * as proventos from './telas/proventos.js';
import * as aportes from './telas/aportes.js';
import { vigiar, cruzaram } from './planos.js';
import * as importar from './telas/importar.js';
import * as ajustes from './telas/ajustes.js';
import * as metodos from './telas/metodos.js';

const TELAS = { painel, posicoes, ativo, operacoes, rentabilidade, proventos, aportes, importar, ajustes, metodos };
const NAV = [['painel', 'Painel'], ['posicoes', 'Posições', 'carteira'], ['rentabilidade', 'Rentabilidade'], ['proventos', 'Proventos'], ['aportes', 'Aportes'], ['operacoes', 'Operações'], ['importar', 'Importar'], ['ajustes', 'Ajustes']];
const DONA = { ativo: 'posicoes', metodos: 'ajustes' };
const $ = id => document.getElementById(id);
const rota = (hash = location.hash) => { const [nome, ...params] = hash.replace(/^#\/?/, '').split('/'); return { nome: TELAS[nome] ? nome : 'painel', params }; };
const valor = (x, p) => (typeof x === 'function' ? x(p) : x);
let anterior = null, ocupado = false, recolhido = localStorage.getItem('prumo-menu') === 'recolhido';
// Escolha de cada aparelho: não entra no backup nem na sincronia.
acoes.recolherMenu = () => { recolhido = !recolhido; localStorage.setItem('prumo-menu', recolhido ? 'recolhido' : 'aberto'); desenhar(); $('lateral').querySelector('.recolher').focus({ preventScroll: true }); };

/* ---------- Navegação ---------- */
// O app guarda a rolagem de cada tela. No Safari a escolha vale só para a página atual do histórico, então é refeita a cada tela.
const rolagemMinha = () => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; };
rolagemMinha();
const COM_FILTROS = new Set(['painel', 'posicoes', 'rentabilidade', 'proventos', 'operacoes']), COM_GRAFICOS = new Set(['painel', 'posicoes', 'ativo', 'rentabilidade', 'proventos']);
const rolagens = new Map(); // onde cada tela estava, para voltar ao mesmo ponto
let veioDe = null, origemDoAtivo = null, revisita = false;
const estreita = matchMedia('(max-width: 959px)');
/** Para onde o botão Voltar leva: o ativo volta para a tela de onde você o abriu. */
const destinoDeVoltar = (nome, params) => (nome === 'ativo' ? origemDoAtivo ?? '#/posicoes' : valor(TELAS[nome].voltar, params) ?? (nome === 'operacoes' ? '#/ajustes' : null));
const fundura = hash => { const [n, p] = hash.replace(/^#\/?/, '').split('/'); return ['ativo', 'metodos', 'importar', 'operacoes'].includes(n) || (n === 'ajustes' && p) ? 1 : 0; };
const logoDe = hash => { const id = hash.split('/')[2]; return [...document.querySelectorAll('#conteudo a')].filter(a => a.getAttribute('href') === `#/ativo/${id}`).map(a => a.querySelector('.marca-ativo') ?? a.closest('tr, .linha')?.querySelector('.marca-ativo')).find(x => x?.offsetParent); };
/** No celular, abrir um detalhe desliza para a frente e voltar desliza para trás. */
// Voltar deslizando da borda já é animado pelo próprio iPhone: a tela só troca, sem uma segunda animação.
let gestoDoSistema = false, semEntrada = false; addEventListener('popstate', e => { gestoDoSistema = Boolean(e.hasUAVisualTransition); });
function navegar() {
  if (location.hash === anterior) return;
  const jaAnimou = gestoDoSistema; gestoDoSistema = false;
  const de = anterior ?? '', para = location.hash, passo = fundura(para) - fundura(de), raiz = document.documentElement;
  if (jaAnimou || !passo || !estreita.matches || parado() || !document.startViewTransition || document.hidden) { semEntrada = jaAnimou; desenhar(); semEntrada = false; return; }
  raiz.dataset.vai = passo > 0 ? 'avanca' : 'volta';
  const antes = passo > 0 && para.startsWith('#/ativo/') ? logoDe(para) : de.startsWith('#/ativo/') ? document.querySelector('.identidade .marca-ativo') : null;
  const r = antes?.getBoundingClientRect(); if (r && r.top > 0 && r.bottom < innerHeight) antes.style.viewTransitionName = 'logo-do-ativo';
  const t = document.startViewTransition(() => {
    desenhar();
    if (antes?.style.viewTransitionName) { const novo = passo > 0 ? document.querySelector('.identidade .marca-ativo') : logoDe(de), q = novo?.getBoundingClientRect(); if (q && q.top > 0 && q.bottom < innerHeight) novo.style.viewTransitionName = 'logo-do-ativo'; }
  });
  t.finished.finally(() => { delete raiz.dataset.vai; document.querySelectorAll('.marca-ativo[style*=view-transition]').forEach(x => { x.style.viewTransitionName = ''; }); });
}
document.addEventListener('click', e => {
  // "Ir para o conteúdo" leva o foco, não a tela: o endereço depois do # é das telas.
  if (e.target.closest?.('.pular')) { e.preventDefault(); $('conteudo').focus(); return; }
  const a = e.target.closest?.('a[href^="#/"]'); if (!a) return;
  // Voltar de verdade, sem empilhar mais uma página no histórico.
  if (a.matches('.voltar') && a.getAttribute('href') === veioDe) { e.preventDefault(); history.back(); return; }
  // Tocar na aba em que você já está: sobe ao topo; se já está no topo, refaz a entrada.
  if (a.closest('#abas, #lateral') && a.getAttribute('href') === location.hash) { e.preventDefault(); if (scrollY > 4) scrollTo({ top: 0, behavior: parado() ? 'auto' : 'smooth' }); else rever(); }
});
/** Ponto no menu: um preço cruzou o teto e a pessoa ainda não viu. */
const sinalDe = r => (r === 'aportes' && cruzaram().length ? html`<i class="sinal"><span class="so-leitor">: há preço que cruzou o teto</span></i>` : '');
/** Mostra de novo a entrada da tela atual, sem sair dela. */
function rever() { if (!COM_GRAFICOS.has(rota().nome) || document.querySelector('dialog[open]')) return; revisita = true; recontar(); desenhar(); }

function desenhar() {
  const { nome, params } = rota(), tela = TELAS[nome], mudou = anterior !== location.hash, conteudo = $('conteudo'), nova = mudou || revisita; revisita = false;
  const saiuDe = anterior, voltou = mudou && saiuDe != null && destinoDeVoltar(rota(saiuDe).nome, rota(saiuDe).params) === location.hash;
  if (mudou && saiuDe != null) { rolagens.set(saiuDe, scrollY); if (nome === 'ativo' && !saiuDe.startsWith('#/ativo')) origemDoAtivo = saiuDe; }
  const foco = document.activeElement?.closest?.('#conteudo') && document.activeElement, marca = foco && ['name', 'data-acao', 'data-v', 'data-n', 'data-campo'].map(a => foco.hasAttribute(a) && `[${a}="${CSS.escape(foco.getAttribute(a))}"]`).filter(Boolean).join('');
  const rolos = mudou ? [] : [...conteudo.querySelectorAll('.filtros, .segmentos, .rolagem, .comparar')].map(x => x.scrollLeft), y = scrollY, antes = mudou ? null : fotografar(conteudo);
  esconderDica(); if (nova) novaVisita(); else parar(conteudo);
  const titulo = valor(tela.titulo, params), voltar = destinoDeVoltar(nome, params), dona = DONA[nome] ?? nome;
  document.title = nome === 'painel' ? 'Prumo' : `${titulo} · Prumo`;
  $('topo').innerHTML = html`${voltar ? html`<a class="redondo voltar ${nome === 'operacoes' ? 'so-abas' : ''}" href="${voltar}" aria-label="Voltar">${icone('voltar')}</a>` : ''}<h1 tabindex="-1">${titulo}</h1>${COM_FILTROS.has(nome) && lista('ativo').length ? html`<button class="redondo so-celular ${filtro.mercado || filtro.classe || filtro.conta ? 'ligado' : ''}" data-acao="abrirFiltros" aria-label="Filtrar">${icone('filtro')}</button>` : ''}<button class="redondo" data-acao="atualizar" aria-label="Atualizar cotações" title="Atualizar cotações" aria-busy="${String(ocupado)}">${icone('girar')}</button><button class="redondo primario" data-acao="novo" aria-label="Registrar" title="Registrar">${icone('soma')}</button>`;
  const acaoMenu = recolhido ? 'Abrir menu' : 'Recolher menu', rede = navigator.onLine ? '' : 'Sem internet. Seus dados continuam aqui.';
  $('app').classList.toggle('recolhido', recolhido);
  $('lateral').innerHTML = html`<div class="marca"><img src="icones/icone-192.png" alt=""><span class="rot">Prumo</span><button class="recolher" data-acao="recolherMenu" aria-expanded="${String(!recolhido)}" aria-controls="lateral" aria-label="${acaoMenu}" title="${acaoMenu}">${icone('menu')}</button></div>${NAV.map(([r, t, i]) => html`<a class="nav" href="#/${r}" ${recolhido ? html`title="${t}"` : ''} ${r === dona ? html`aria-current="page"` : ''}>${icone(i ?? r)}<span class="rot">${t}</span>${sinalDe(r)}</a>`)}<p class="rodape" title="${rede}">${rede && recolhido ? icone('alerta') : ''}<span class="rot">${rede || 'Dados salvos neste aparelho'}</span></p>`;
  const naAba = ['operacoes', 'importar'].includes(dona) ? 'ajustes' : dona;
  $('abas').innerHTML = html`${[...NAV.slice(0, 5), ['ajustes', 'Mais', 'mais']].map(([r, t, i]) => html`<a href="#/${r}" ${r === naAba ? html`aria-current="page"` : ''}>${icone(i ?? r)}${t}${sinalDe(r)}</a>`)}`;
  try { conteudo.innerHTML = html`${demo() ? html`<div class="demo" style="margin-bottom:14px"><span>Demonstração: ativos, preços e valores fictícios</span><button data-acao="sairDemo">Usar meus dados</button></div>` : ''}${tela.montar(params)}`; }
  catch (e) { console.error(e); conteudo.innerHTML = html`<div class="cartao vazio"><h2>Não foi possível montar esta tela</h2><p>${e.message}</p><p>Seus dados continuam salvos. Você pode fazer um backup em Ajustes.</p><a class="botao" href="#/ajustes/backup">Ir para backup</a></div>`; }
  ligarGraficos(conteudo, nova); contar(conteudo, nome + params.join('/')); tela.aposMontar?.(conteudo);
  if (mudou) { if (!document.documentElement.dataset.vai && !semEntrada) entrar(conteudo); scrollTo(0, voltou ? rolagens.get(location.hash) ?? 0 : 0); veioDe = voltou ? null : saiuDe; if (anterior != null) $('topo').querySelector('h1').focus({ preventScroll: true }); }
  else { conteudo.querySelectorAll('.filtros, .segmentos, .rolagem, .comparar').forEach((x, i) => { x.scrollLeft = rolos[i] ?? 0; }); scrollTo(0, y); if (marca) conteudo.querySelector(marca)?.focus({ preventScroll: true }); fluir(conteudo, antes); }
  anterior = location.hash; if (mudou) rolagemMinha();
}
// A linha inteira da tabela leva ao ativo, sem atrapalhar links, botões e seleção de texto.
document.addEventListener('click', e => { const tr = e.target.closest('tr[data-ir]'); if (tr && !e.target.closest('a, button, input, select') && !String(getSelection())) location.hash = tr.dataset.ir; });
let agendado = false;
acoes.redesenhar = () => { if (agendado) return; agendado = true; queueMicrotask(() => { agendado = false; desenhar(); }); };

acoes.atualizar = async () => {
  if (demo()) return aviso('Na demonstração os preços são fictícios e não mudam.');
  if (!navigator.onLine) return aviso('Sem internet. As últimas cotações continuam na tela, com a data de cada uma.', { erro: true });
  ocupado = true; acoes.redesenhar();
  try {
    const r = await atualizar({ manual: true }); sincronizarSe();
    if (r?.falhas.length) aviso([...new Set(r.falhas.slice(0, 2).map(x => x.texto))].join(' ') + (r.falhas.length > 2 ? ` E mais ${r.falhas.length - 2} avisos em Ajustes › Fontes.` : ''), { erro: true });
    else aviso('Cotações atualizadas.');
  } finally { ocupado = false; acoes.redesenhar(); }
};

let sincronizando = null, interromper = null, relogio;
acoes.sincronizarAgora = async () => concluirSincronia(await rodarSincronia());
acoes.conferirRepetidos = () => { aviso('Buscando os lançamentos do outro aparelho…'); return acoes.sincronizarAgora(); };
function concluirSincronia(r) {
  // A pergunta fica aberta o tempo que a pessoa precisar: quem chamou não espera por ela.
  if (r?.repetidos) responderRepetidos(r.repetidos).catch(e => { console.error(e); aviso(e.message, { erro: true }); });
  else if (r) aviso(r.recebidas ? 'Sincronizado: chegaram mudanças do outro aparelho.' : 'Sincronizado.');
}
async function responderRepetidos(pares) {
  const decisoes = await perguntarRepetidos(pares); if (!decisoes) return;
  await acoes.pararSincronia(); concluirSincronia(await rodarSincronia(decisoes)); // o outro aparelho pode ter mudado nesse meio-tempo: aí pergunta de novo
}
/** Cancela a sincronia em curso e espera ela sair: depois disto, nada dela grava mais neste aparelho. */
acoes.pararSincronia = async () => { clearTimeout(relogio); interromper?.abort(); await sincronizando?.catch(() => {}); };
function rodarSincronia(decisoes) {
  const c = estado.meta.sincronia; if (!c || demo()) return null;
  return (sincronizando ??= (async () => {
    interromper = new AbortController(); const sinal = interromper.signal, cfg = { ...c, sinal };
    // Vale só para a carteira e a configuração do início: se algo mudar no caminho, para sem gravar nem enviar.
    const valida = () => { const s = estado.meta.sincronia; return !sinal.aborted && !demo() && ['repo', 'token', 'senha'].every(k => s?.[k] === c[k]); };
    const anotar = x => gravarMercado({ meta: { sincronia: { ...estado.meta.sincronia, ...x } } });
    try {
      await reler({ soLancamentos: true }); // outra aba pode ter gravado: junta a partir do que está no aparelho
      const r = await sincronizar(cfg, { retrato, incorporar: j => juntar(j, decisoes), valida }).catch(e => { if (e instanceof HaRepetidos) return { recebidas: 0, repetidos: e.pares }; throw e; }); if (!valida()) return null;
      if (r.recebidas) atualizar({ manual: semPreco() }).catch(e => console.warn(e)); // ativo novo do outro aparelho: busca a cotação já
      await buscarDoBanco(cfg, valida); if (!valida()) return null;
      await anotar({ erro: undefined, repetidos: r.repetidos?.length, ...(!r.repetidos && { em: new Date().toISOString() }) }); return r;
    } catch (e) { if (!valida()) return null; await anotar({ erro: e.message }); throw e; }
  })().finally(() => { sincronizando = interromper = null; assinaturaSalva = resumoDosDados(); }));
}
/** O Mac deixa os dados do banco, cifrados, no mesmo repositório. Aqui só se lê: o que for novo aparece no Painel para conferir. */
async function buscarDoBanco(c, valida) {
  const b = await receberDoBanco(c, estado.meta.banco?.sha); if (!b || !valida()) return;
  const { erro, geradoEm, ...resto } = b.pacote;
  await gravarMercado({ meta: { banco: erro ? { ...estado.meta.banco, sha: b.sha, erro, erroEm: geradoEm } : { ...resto, geradoEm, sha: b.sha } } });
}
const sincronizarSe = () => { if (estado.meta.sincronia && navigator.onLine) rodarSincronia()?.catch(e => console.warn(e.message)); };
/** Muda só quando os lançamentos mudam; preços e chaves não disparam envio. */
const resumoDosDados = () => ['operacao', 'provento', 'evento', 'caixa', 'ativo', 'preferencia', 'plano'].map(t => { let m = ''; for (const r of lista(t)) if (r.atualizadoEm > m) m = r.atualizadoEm; return `${lista(t).length}${m}`; }).join('|') + estado.excluidos.size;
let assinaturaSalva = '';

async function comecar() {
  await iniciar(); assinaturaSalva = resumoDosDados();
  // O que outra aba grava aparece aqui também. Espera um instante, porque as gravações costumam vir em sequência.
  let espera; aoMudarEmOutraAba(() => { clearTimeout(espera); espera = setTimeout(() => reler().then(() => acoes.reverImportacao()).catch(e => console.warn(e)), 150); });
  assinar(() => {
    acoes.redesenhar(); vigiar().catch(e => console.warn(e)); const agora = resumoDosDados();
    if (agora !== assinaturaSalva && !demo() && !sincronizando) { assinaturaSalva = agora; navigator.storage?.persist?.(); clearTimeout(relogio); relogio = setTimeout(sincronizarSe, 6000); }
  });
  addEventListener('hashchange', navegar); addEventListener('online', () => { acoes.redesenhar(); renovar(); }); addEventListener('offline', acoes.redesenhar);
  // Reabrir o app depois de um tempo é uma visita nova: atualiza os preços e mostra a entrada outra vez.
  let saida = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) { saida = Date.now(); return; } if (saida && Date.now() - saida > 30000) rever(); renovar(); });
  puxarParaAtualizar();
  if (!location.hash) history.replaceState(null, '', '#/painel');
  desenhar(); vigiar().catch(e => console.warn(e)); renovar();
}
/** App instalado no iPhone: puxar a tela para baixo no topo atualiza as cotações. No navegador, esse gesto já é dele. */
function puxarParaAtualizar() {
  if (!(navigator.standalone || matchMedia('(display-mode: standalone)').matches)) return;
  const LIMITE = 72; let puxada = 0;
  addEventListener('scroll', () => { const y = Math.max(0, -scrollY); if (!y && !puxada) return; puxada = y; $('topo').style.setProperty('--puxada', Math.min(1, y / LIMITE).toFixed(3)); $('topo').classList.toggle('puxando', y > 4); }, { passive: true });
  addEventListener('touchend', () => { if (puxada >= LIMITE && !ocupado) acoes.atualizar(); }, { passive: true });
}
const renovar = () => { if (demo() || !navigator.onLine) return; atualizar().catch(e => console.warn(e)); sincronizarSe(); };

comecar().catch(e => { console.error(e); $('conteudo').innerHTML = html`<div class="cartao vazio"><h2>Não foi possível abrir seus dados</h2><p>${e.message || 'O navegador bloqueou o armazenamento.'}</p><p>Em janela anônima o armazenamento pode estar desligado. Abra em uma janela comum.</p></div>`; });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const tinha = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Sem uso offline:', e.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinha) return;
    // Chegou logo ao abrir, antes de você mexer em algo: troca sozinho. Depois disso, pergunta.
    if (performance.now() < 9000 && scrollY < 40 && !document.querySelector('dialog[open]') && ['painel', 'posicoes', 'rentabilidade', 'proventos'].includes(rota().nome)) return location.reload();
    aviso('Há uma versão nova do Prumo.', { rotulo: 'Recarregar', acao: () => location.reload() });
  });
}
