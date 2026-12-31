import { html, acoes, icone, aviso } from './ui.js';
import { estado, assinar, iniciar, demo, lista, retrato, incorporar, gravarMercado } from './estado.js';
import { ligarGraficos } from './graficos.js';
import { novaVisita, contar, entrar, parar, fotografar, fluir, esconderDica } from './animacao.js';
import { atualizar } from './atualizar.js';
import { sincronizar, receberDoBanco } from './sincronia.js';
import './formularios.js';
import * as painel from './telas/painel.js';
import * as posicoes from './telas/posicoes.js';
import * as ativo from './telas/ativo.js';
import * as operacoes from './telas/operacoes.js';
import * as rentabilidade from './telas/rentabilidade.js';
import * as proventos from './telas/proventos.js';
import * as importar from './telas/importar.js';
import * as ajustes from './telas/ajustes.js';
import * as metodos from './telas/metodos.js';

const TELAS = { painel, posicoes, ativo, operacoes, rentabilidade, proventos, importar, ajustes, metodos };
const NAV = [['painel', 'Painel'], ['posicoes', 'Posições', 'carteira'], ['rentabilidade', 'Rentabilidade'], ['proventos', 'Proventos'], ['operacoes', 'Operações'], ['importar', 'Importar'], ['ajustes', 'Ajustes']];
const DONA = { ativo: 'posicoes', metodos: 'ajustes' };
const $ = id => document.getElementById(id);
const rota = () => { const [nome, ...params] = location.hash.replace(/^#\/?/, '').split('/'); return { nome: TELAS[nome] ? nome : 'painel', params }; };
const valor = (x, p) => (typeof x === 'function' ? x(p) : x);
let anterior = null, ocupado = false, recolhido = localStorage.getItem('prumo-menu') === 'recolhido';
// Escolha de cada aparelho: não entra no backup nem na sincronia.
acoes.recolherMenu = () => { recolhido = !recolhido; localStorage.setItem('prumo-menu', recolhido ? 'recolhido' : 'aberto'); desenhar(); $('lateral').querySelector('.recolher').focus({ preventScroll: true }); };

function desenhar() {
  const { nome, params } = rota(), tela = TELAS[nome], mudou = anterior !== location.hash, conteudo = $('conteudo');
  const foco = document.activeElement?.closest?.('#conteudo') && document.activeElement, marca = foco && ['name', 'data-acao', 'data-v', 'data-n', 'data-campo'].map(a => foco.hasAttribute(a) && `[${a}="${CSS.escape(foco.getAttribute(a))}"]`).filter(Boolean).join('');
  const rolos = mudou ? [] : [...conteudo.querySelectorAll('.filtros, .segmentos, .rolagem')].map(x => x.scrollLeft), y = scrollY, antes = mudou ? null : fotografar(conteudo);
  esconderDica(); if (mudou) novaVisita(); else parar(conteudo);
  const titulo = valor(tela.titulo, params), voltar = valor(tela.voltar, params), dona = DONA[nome] ?? nome;
  document.title = nome === 'painel' ? 'Prumo' : `${titulo} · Prumo`;
  $('topo').innerHTML = html`${voltar ? html`<a class="redondo" href="${voltar}" aria-label="Voltar">${icone('voltar')}</a>` : ''}<h1 tabindex="-1">${titulo}</h1><button class="redondo" data-acao="atualizar" aria-label="Atualizar cotações" title="Atualizar cotações" aria-busy="${String(ocupado)}">${icone('girar')}</button><button class="redondo primario" data-acao="novo" aria-label="Registrar" title="Registrar">${icone('soma')}</button>`;
  const acaoMenu = recolhido ? 'Abrir menu' : 'Recolher menu', rede = navigator.onLine ? '' : 'Sem internet. Seus dados continuam aqui.';
  $('app').classList.toggle('recolhido', recolhido);
  $('lateral').innerHTML = html`<div class="marca"><img src="icones/icone-192.png" alt=""><span class="rot">Prumo</span><button class="recolher" data-acao="recolherMenu" aria-expanded="${String(!recolhido)}" aria-controls="lateral" aria-label="${acaoMenu}" title="${acaoMenu}">${icone('menu')}</button></div>${NAV.map(([r, t, i]) => html`<a class="nav" href="#/${r}" ${recolhido ? html`title="${t}"` : ''} ${r === dona ? html`aria-current="page"` : ''}>${icone(i ?? r)}<span class="rot">${t}</span></a>`)}<p class="rodape" title="${rede}">${rede && recolhido ? icone('alerta') : ''}<span class="rot">${rede || 'Dados salvos neste aparelho'}</span></p>`;
  const naAba = ['operacoes', 'importar'].includes(dona) ? 'ajustes' : dona;
  $('abas').innerHTML = html`${[...NAV.slice(0, 4), ['ajustes', 'Mais', 'mais']].map(([r, t, i]) => html`<a href="#/${r}" ${r === naAba ? html`aria-current="page"` : ''}>${icone(i ?? r)}${t}</a>`)}`;
  try { conteudo.innerHTML = html`${demo() ? html`<div class="demo" style="margin-bottom:14px"><span>Demonstração: ativos, preços e valores fictícios</span><button data-acao="sairDemo">Usar meus dados</button></div>` : ''}${tela.montar(params)}`; }
  catch (e) { console.error(e); conteudo.innerHTML = html`<div class="cartao vazio"><h2>Não foi possível montar esta tela</h2><p>${e.message}</p><p>Seus dados continuam salvos. Você pode fazer um backup em Ajustes.</p><a class="botao" href="#/ajustes/backup">Ir para backup</a></div>`; }
  ligarGraficos(conteudo, mudou); contar(conteudo, nome + params.join('/')); tela.aposMontar?.(conteudo);
  if (mudou) { entrar(conteudo); scrollTo(0, 0); if (anterior != null) $('topo').querySelector('h1').focus({ preventScroll: true }); }
  else { conteudo.querySelectorAll('.filtros, .segmentos, .rolagem').forEach((x, i) => { x.scrollLeft = rolos[i] ?? 0; }); scrollTo(0, y); if (marca) conteudo.querySelector(marca)?.focus({ preventScroll: true }); fluir(conteudo, antes); }
  anterior = location.hash;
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
    if (r?.falhas.length) aviso(r.falhas.slice(0, 2).map(x => x.texto).join(' ') + (r.falhas.length > 2 ? ` E mais ${r.falhas.length - 2} avisos em Ajustes › Fontes.` : ''), { erro: true });
    else aviso('Cotações atualizadas.');
  } finally { ocupado = false; acoes.redesenhar(); }
};

let sincronizando = null, relogio;
acoes.sincronizarAgora = async () => { const r = await rodarSincronia(); if (r) aviso(r.recebidas ? 'Sincronizado: chegaram mudanças do outro aparelho.' : 'Sincronizado.'); };
function rodarSincronia() {
  const c = estado.meta.sincronia; if (!c || demo()) return null;
  return (sincronizando ??= (async () => {
    try { const r = await sincronizar(c, { retrato, incorporar }); await buscarDoBanco(c); await gravarMercado({ meta: { sincronia: { ...estado.meta.sincronia, em: new Date().toISOString(), erro: undefined } } }); return r; }
    catch (e) { await gravarMercado({ meta: { sincronia: { ...estado.meta.sincronia, erro: e.message } } }); throw e; }
  })().finally(() => { sincronizando = null; assinaturaSalva = resumoDosDados(); }));
}
/** O Mac deixa os dados do banco, cifrados, no mesmo repositório. Aqui só se lê: o que for novo aparece no Painel para conferir. */
async function buscarDoBanco(c) {
  const b = await receberDoBanco(c, estado.meta.banco?.sha); if (!b) return;
  const { erro, geradoEm, ...resto } = b.pacote;
  await gravarMercado({ meta: { banco: erro ? { ...estado.meta.banco, sha: b.sha, erro, erroEm: geradoEm } : { ...resto, geradoEm, sha: b.sha } } });
}
const sincronizarSe = () => { if (estado.meta.sincronia && navigator.onLine) rodarSincronia()?.catch(e => console.warn(e.message)); };
/** Muda só quando os lançamentos mudam; preços e chaves não disparam envio. */
const resumoDosDados = () => ['operacao', 'provento', 'evento', 'caixa', 'ativo', 'preferencia'].map(t => { let m = ''; for (const r of lista(t)) if (r.atualizadoEm > m) m = r.atualizadoEm; return `${lista(t).length}${m}`; }).join('|') + estado.excluidos.size;
let assinaturaSalva = '';

async function comecar() {
  await iniciar(); assinaturaSalva = resumoDosDados();
  assinar(() => {
    acoes.redesenhar(); const agora = resumoDosDados();
    if (agora !== assinaturaSalva && !demo() && !sincronizando) { assinaturaSalva = agora; navigator.storage?.persist?.(); clearTimeout(relogio); relogio = setTimeout(sincronizarSe, 6000); }
  });
  addEventListener('hashchange', desenhar); addEventListener('online', () => { acoes.redesenhar(); renovar(); }); addEventListener('offline', acoes.redesenhar);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renovar(); });
  desenhar(); renovar();
}
const renovar = () => { if (demo() || !navigator.onLine) return; atualizar().catch(e => console.warn(e)); sincronizarSe(); };

comecar().catch(e => { console.error(e); $('conteudo').innerHTML = html`<div class="cartao vazio"><h2>Não foi possível abrir seus dados</h2><p>${e.message || 'O navegador bloqueou o armazenamento.'}</p><p>Em janela anônima o armazenamento pode estar desligado. Abra em uma janela comum.</p></div>`; });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const tinha = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Sem uso offline:', e.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha) aviso('Há uma versão nova do Prumo.', { rotulo: 'Recarregar', acao: () => location.reload() }); });
}
