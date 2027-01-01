// Aportes: dividir um valor pelas prioridades da pessoa e acompanhar o preço teto que ela definiu, com uma anotação por ativo.
import { html, acoes, cls, icone, nota, folha, campo, aviso, ErroDeCampo } from '../ui.js';
import * as f from '../formato.js';
import { estado, mapa, demo, preferencias, salvar, excluir, gravarMercado } from '../estado.js';
import { visao, frescor } from '../visao.js';
import { planos, ativoDo, passoDe, salvarPlanos, cruzaram, marcarVistos } from '../planos.js';
import { dividirAporte, ajustarPara100, dividirIgual, margemDoTeto, tetoPorDividendos } from '../motor/aporte.js';
import { procurarAtivos, procurarFora } from '../formularios.js';
import { CLASSES } from '../motor/alocacao.js';
import { marcaDe, pilula, quadro, seloFrescor, textoAtualizacao, origemDaCotacao } from './comum.js';
import { hoje } from '../datas.js';

export const titulo = 'Aportes';
const pt = v => (v == null || !Number.isFinite(v) ? '' : String(+v.toPrecision(15)).replace('.', ','));
const dinheiro = v => (v > 0 ? f.numero(v, 2, 2) : ''), porcento = v => `${f.numero(v, 2)}%`;
const CORES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];

// O que a pessoa está digitando ou arrastando. Uma cotação que chega redesenha a tela e não pode apagar isso.
let digitado = null, procura = '', ordem = [], pesos = new Map();
addEventListener('hashchange', () => { ordem = []; procura = ''; digitado = null; pesos.clear(); });

const valorDoAporte = () => (digitado != null ? f.lerNumero(digitado) ?? 0 : estado.meta.aporte?.valor ?? 0);
const opcoes = () => ({ pularAcima: preferencias().aportePularTeto === true, aproveitar: preferencias().aporteTroco !== false });
/** Quem tem prioridade, da maior para a menor. A ordem só é refeita ao entrar na tela: arrastar não troca as linhas de lugar. */
function comPrioridade() {
  const ps = planos().filter(p => p.prioridade != null).map((p, i) => ({ ...p, cor: CORES[i] ?? 'var(--neutro)', peso: pesos.get(p.id) ?? p.prioridade }));
  if (!ordem.length) ordem = [...ps].sort((a, b) => b.prioridade - a.prioridade).map(p => p.id);
  for (const p of ps) if (!ordem.includes(p.id)) ordem.push(p.id);
  return ps.sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
}
function calcular(ps) {
  const valor = valorDoAporte(), r = dividirAporte({ valor, itens: ps.map(p => ({ id: p.id, peso: p.peso, preco: p.precoBRL, passo: passoDe(p.a), acima: p.t?.lado === 'acima' })), ...opcoes() });
  return { ...r, valor, porId: new Map(r.itens.map(x => [x.id, x])) };
}

export function montar([aba] = []) {
  const teto = aba === 'teto';
  return html`<div class="pilha aportes">
    <div class="linha entre cabeca-aportes">${busca()}<nav class="segmentos" aria-label="Aportes">${[['', 'Dividir aporte'], ['teto', 'Preço teto']].map(([k, t]) => html`<a href="#/aportes${k ? `/${k}` : ''}" ${(k === 'teto') === teto ? html`aria-current="page"` : ''}>${t}</a>`)}</nav></div>
    ${avisoDeTeto()}${teto ? telaDoTeto() : telaDoAporte()}
    <p class="mini suave">As prioridades, os preços teto e as anotações são seus: o Prumo só faz a conta e não recomenda compra nem venda. Os valores não incluem taxas. ${textoAtualizacao()}.</p></div>`;
}

/* ---------- Busca ---------- */
const busca = () => html`<div class="campo busca busca-ativo">${icone('lupa')}<input id="busca-aporte" name="procura" type="text" value="${procura}" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="Buscar ação, FII ou BDR" aria-label="Buscar um ativo pelo código ou nome" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="achados"><div class="sugestoes" id="achados" role="listbox" hidden></div></div>`;
function ligarBusca(raiz) {
  const entrada = raiz.querySelector('#busca-aporte'), caixa = raiz.querySelector('#achados'); let lista = [], marcado = -1;
  const abrir = sim => { caixa.hidden = !sim; entrada.setAttribute('aria-expanded', String(sim)); entrada.removeAttribute('aria-activedescendant'); marcado = -1; };
  const naCarteira = new Set(visao({}).posicoes.map(p => p.id));
  const escolher = x => { entrada.value = procura = ''; abrir(false); entrada.blur(); abrirPlano(x, location.hash.endsWith('/teto') ? 'teto' : 'prioridade'); };
  const mostrar = (l, recado, fora) => {
    lista = l;
    caixa.innerHTML = html`${l.map((a, i) => html`<button type="button" role="option" id="achado-${i}" tabindex="-1" data-i="${i}">${marcaDe(a, 'pequena')}<span><b>${a.ticker}</b> <span class="mini suave">${a.bolsa ?? CLASSES[a.classe]}</span><small>${a.nome}</small></span>${mapa('plano').has(a.id) ? html`<span class="selo info">em Aportes</span>` : naCarteira.has(a.id) ? html`<span class="selo">na carteira</span>` : ''}</button>`)}${recado ? html`<p>${recado}</p>` : ''}${fora ? html`<button type="button" class="fora" data-fora tabindex="-1">${icone('mundo')}<span>Procurar “${fora}” no exterior</span></button>` : ''}`;
    abrir(Boolean(l.length || recado || fora));
  };
  const procurar = () => {
    procura = entrada.value; const q = procura.trim(); if (!q) return abrir(false);
    const { achados, recado } = procurarAtivos(q); mostrar(achados, recado, !demo() && navigator.onLine && q.length > 1 ? q.toUpperCase() : null);
  };
  entrada.addEventListener('input', procurar); entrada.addEventListener('focus', () => { if (entrada.value && caixa.hidden) procurar(); });
  entrada.addEventListener('blur', () => setTimeout(() => { if (!caixa.contains(document.activeElement)) abrir(false); }, 160));
  entrada.addEventListener('keydown', e => {
    if (caixa.hidden) return; const n = lista.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; caixa.querySelectorAll('[data-i]').forEach((x, i) => x.setAttribute('aria-selected', String(i === marcado))); entrada.setAttribute('aria-activedescendant', `achado-${marcado}`); caixa.querySelector(`#achado-${marcado}`).scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && n) { e.preventDefault(); escolher(lista[Math.max(0, marcado)]); }
    else if (e.key === 'Escape') { e.preventDefault(); abrir(false); }
  });
  caixa.addEventListener('pointerdown', e => e.preventDefault());
  caixa.addEventListener('click', async e => {
    const b = e.target.closest('[data-i]'); if (b) return escolher(lista[+b.dataset.i]);
    if (!e.target.closest('[data-fora]')) return;
    const q = entrada.value.trim(); mostrar([], 'Procurando…');
    try { const l = await procurarFora(q); if (entrada.value.trim() === q) mostrar(l, l.length ? '' : 'Nada encontrado no exterior com este código.'); } catch (x) { if (entrada.value.trim() === q) mostrar([], x.message); }
  });
  if (procura && document.activeElement === entrada) procurar();
}

/* ---------- Dividir o aporte ---------- */
function telaDoAporte() {
  const ps = comPrioridade(), v = visao({}), fora = v.posicoes.filter(p => p.q > 0 && mapa('plano').get(p.id)?.prioridade == null);
  if (!ps.length) return html`<div class="cartao vazio">${icone('aportes')}<h2>Divida o seu aporte do seu jeito</h2><p>Escolha os ativos, dê uma porcentagem de prioridade a cada um e diga quanto vai investir. O Prumo calcula quanto vai para cada empresa e quantas ações dá para comprar.</p>${fora.length ? html`<button class="botao primario" data-acao="comecarPelaCarteira">Começar com a minha carteira</button>` : ''}<p class="mini">${fora.length ? 'Ou busque um ativo no campo acima.' : 'Busque o primeiro ativo no campo acima.'}</p></div>`;
  const c = calcular(ps), caixa = v.caixa.totalBRL, o = opcoes(), algumTeto = ps.some(p => p.t);
  return html`<div class="duas aporte-e-lista"><div class="lado-aporte">
    <section class="cartao painel-aporte" aria-label="Valor do aporte">
      <label class="valor-aporte"><span>Quanto você vai investir?</span><span class="caixa-valor"><i>R$</i><input name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${digitado ?? dinheiro(c.valor)}" data-acao="valorDoAporte"></span></label>
      ${caixa > 0.005 && Math.abs(caixa - c.valor) > 0.005 ? html`<button class="botao pequeno" data-acao="usarCaixa">Usar o meu caixa: ${f.moeda(caixa)}</button>` : ''}
      <div data-vivo="barra">${barra(ps, c)}</div>
      <div data-vivo="resumo">${resumo(c)}</div>
    </section>
    <section class="cartao opcoes-aporte" aria-label="Opções da divisão">
        <label class="marcar"><input type="checkbox" data-acao="opcaoDoAporte" name="aporteTroco" ${o.aproveitar ? html`checked` : ''}><span>Usar o troco<br><small class="suave">Compra mais uma de quem ficou mais longe da parte dela.</small></span></label>
        <label class="marcar"><input type="checkbox" data-acao="opcaoDoAporte" name="aportePularTeto" ${o.pularAcima ? html`checked` : ''}><span>Não comprar acima do preço teto<br><small class="suave">${algumTeto ? 'A parte de quem passou do teto vai para os outros.' : 'Vale quando você definir um preço teto.'}</small></span></label>
      <button class="botao" data-acao="copiarAporte">${icone('copiar')}Copiar a lista</button>
    </section></div>
    <section class="cartao" aria-label="Prioridades"><header><h2>Prioridades <small class="suave">${ps.length}</small></h2></header>
      <div class="alvos">${ps.map(p => alvo(p, c.porId.get(p.id), c))}</div>
      ${fora.length ? html`<div class="da-carteira"><p class="mini suave">Da sua carteira, ainda sem prioridade:</p><div class="linha">${fora.slice(0, 12).map(p => html`<button class="ficha" data-acao="plano" data-id="${p.id}" data-foco="prioridade">${icone('soma')}${p.ativo.ticker}</button>`)}${fora.length > 12 ? html`<span class="mini suave">e mais ${fora.length - 12}</span>` : ''}</div></div>` : ''}</section></div>`;
}
/** A barra é o aporte inteiro: cada parte tem a cor do controle do ativo, e o vazio é o que fica no caixa. */
function barra(ps, c) {
  const total = Math.max(100, c.soma), igual = ps.length > 1 ? html`<button class="link" data-acao="dividirIgual">Dividir igual</button>` : '', certo = Math.abs(c.soma - 100) < 0.005;
  return html`<div class="barra-partes" role="img" aria-label="Prioridades: ${ps.map(p => `${p.a.ticker} ${porcento(p.peso)}`).join(', ')}">${ps.filter(p => p.peso > 0).map(p => html`<i style="flex-grow:${(p.peso / total * 100).toFixed(3)};--cor:${p.cor}" data-dica="${p.a.ticker}|${porcento(p.peso)} de prioridade: ${f.moeda(c.porId.get(p.id).alvo)}"></i>`)}${c.soma < 99.995 ? html`<i class="livre" style="flex-grow:${(100 - c.soma).toFixed(3)}" data-dica="Sem prioridade|${porcento(100 - c.soma)} do aporte fica no caixa"></i>` : ''}</div>
    <p class="soma-aporte"><b>${porcento(c.soma)}</b> ${certo ? 'do aporte tem destino.' : c.soma < 100 ? `do aporte tem destino. Os outros ${porcento(100 - c.soma)} ficam no caixa.` : 'somados: passou de 100%, então o valor é dividido na proporção.'}</p>
    <div class="linha">${certo ? '' : html`<button class="link" data-acao="fecharEm100">${c.soma > 100 ? 'Ajustar para 100%' : 'Completar 100%'}</button>`}${igual}</div>`;
}
function resumo(c) {
  if (!(c.valor > 0)) return html`<p class="mini suave">Digite o valor para ver quanto vai para cada um.</p>`;
  const troco = c.sobra - c.livre;
  return html`<dl class="contas"><div><dt>Em compras</dt><dd>${f.moeda(c.comprado)}</dd></div>${c.semPreco ? html`<div><dt>Reservado, sem cotação</dt><dd>${f.moeda(c.semPreco)}</dd></div>` : ''}<div><dt>Fica no caixa${c.livre > 0.005 && troco > 0.005 ? html`<small>${f.moeda(c.livre)} sem prioridade e ${f.moeda(troco)} de troco</small>` : troco > 0.005 ? html`<small>troco das ações inteiras</small>` : ''}</dt><dd>${f.moeda(c.sobra)}</dd></div></dl>`;
}
const unidade = (a, q) => (a.mercado === 'TD' ? 'título' : ['fii', 'fiagro', 'fiinfra', 'etf', 'etf_ext'].includes(a.classe) ? (q === 1 ? 'cota' : 'cotas') : q === 1 ? 'ação' : 'ações');
function parte(p, x, c) {
  const pulou = x.pulado && p.peso > 0;
  return html`<b>${c.valor > 0 ? f.moeda(x.alvo) : '—'}</b><small>${pulou ? 'acima do teto, não recebe' : !(c.valor > 0) ? f.moeda(p.preco, p.a.moeda) : x.quantidade == null ? 'sem cotação' : x.quantidade > 0 ? html`<b>${f.quantidade(x.quantidade)} ${unidade(p.a, x.quantidade)}</b> por ${f.moeda(x.gasto)}` : p.peso > 0 ? `não chega a 1 (${f.moeda(p.precoBRL)})` : 'sem prioridade'}</small>`;
}
function alvo(p, x, c) {
  const a = p.a;
  return html`<article class="alvo" data-alvo="${p.id}" data-chave="alvo ${p.id}" style="--cor:${p.cor};--p:${p.peso}%">
    <div class="topo">${marcaDe(a)}<div class="nome-alvo"><p><a class="papel" href="#/ativo/${p.id}">${a.ticker}</a> ${selosDe(p)}</p><small class="suave">${a.nome !== a.ticker ? a.nome : CLASSES[a.classe]}</small></div><div class="valor-alvo" data-vivo="parte">${parte(p, x, c)}</div></div>
    <div class="dosar"><input type="range" min="0" max="100" step="1" value="${p.peso}" name="barra ${p.id}" data-acao="prioridade" data-id="${p.id}" aria-label="Prioridade de ${a.ticker}" aria-valuetext="${porcento(p.peso)}"><label class="peso-alvo"><input name="peso ${p.id}" inputmode="decimal" autocomplete="off" value="${pt(p.peso)}" data-acao="prioridade" data-id="${p.id}" aria-label="Prioridade de ${a.ticker}, em porcentagem"><span>%</span></label></div>
    ${anotacao(p)}
    <div class="pe-alvo"><button class="link" data-acao="plano" data-id="${p.id}">${p.teto > 0 ? 'Editar' : 'Definir preço teto'}</button>${p.nota ? '' : html`<button class="link" data-acao="plano" data-id="${p.id}" data-foco="nota">Escrever anotação</button>`}<button class="link" data-acao="compreiDoAporte" data-id="${p.id}">Registrar compra</button></div></article>`;
}
const selosDe = p => html`${p.cot || !p.a ? seloFrescor({ frescor: frescor(p.cot, p.a, hoje()) }) : html`<span class="selo erro">sem cotação</span>`}${p.t ? html` <span class="selo ${p.t.lado === 'acima' ? 'erro' : 'ok'}" data-dica="Preço teto de ${p.a.ticker}|${fraseDoTeto(p)}">${p.t.lado === 'teto' ? 'no teto' : `margem ${f.pct(p.t.margem, { sinal: true, casas: 1 })}`}</span>` : ''}`;
const anotacao = p => (p.nota ? html`<button class="anotacao" data-acao="plano" data-id="${p.id}" data-foco="nota" aria-label="Editar a anotação de ${p.a.ticker}: ${p.nota}">${p.nota}</button>` : '');

/** Enquanto a pessoa digita ou arrasta, só os números mudam: a tela inteira é refeita quando ela solta. */
function aoVivo(raiz) {
  const ps = comPrioridade(), c = calcular(ps), por = (onde, t) => { const el = onde.querySelector(`[data-vivo=${t[0]}]`); if (el) el.innerHTML = t[1]; };
  por(raiz, ['barra', barra(ps, c)]); por(raiz, ['resumo', resumo(c)]);
  for (const p of ps) {
    const el = raiz.querySelector(`[data-alvo="${CSS.escape(p.id)}"]`); if (!el) continue;
    el.style.setProperty('--p', `${p.peso}%`); por(el, ['parte', parte(p, c.porId.get(p.id), c)]);
    for (const i of el.querySelectorAll('[data-acao=prioridade]')) if (i !== document.activeElement) i.value = i.type === 'range' ? p.peso : pt(p.peso);
  }
}
const lerPeso = el => { const v = el.type === 'range' ? +el.value : f.lerNumero(el.value) ?? 0; return Math.min(100, Math.max(0, Math.round(v * 100) / 100)); };
export function aposMontar(raiz) {
  ligarBusca(raiz);
  raiz.querySelector('.aportes').addEventListener('input', e => {
    const el = e.target; if (el.name === 'valor') digitado = el.value; else if (el.dataset.acao === 'prioridade') pesos.set(el.dataset.id, lerPeso(el)); else return;
    aoVivo(raiz);
  });
  // Enter no teclado do celular confirma o número e fecha o teclado.
  raiz.querySelector('.aportes').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[name=valor], .peso-alvo input')) e.target.blur(); });
  raiz.querySelector('.aportes').addEventListener('focusin', e => { if (e.target.matches('.peso-alvo input')) e.target.select(); });
}
acoes.valorDoAporte = async (_, el) => { const v = Math.max(0, f.lerNumero(el.value) ?? 0); if (el.value.trim() && f.lerNumero(el.value) == null) throw new Error('Digite o valor como 1.234,56.'); await gravarMercado({ meta: { aporte: { valor: v } } }); digitado = null; acoes.redesenhar(); };
acoes.usarCaixa = async () => { digitado = null; await gravarMercado({ meta: { aporte: { valor: Math.round(visao({}).caixa.totalBRL * 100) / 100 } } }); };
acoes.prioridade = async ({ id }, el) => { const p = mapa('plano').get(id), v = lerPeso(el); pesos.set(id, v); if (p && p.prioridade !== v) await salvarPlanos([{ ...p, prioridade: v }]); pesos.delete(id); acoes.redesenhar(); };
acoes.opcaoDoAporte = (_, el) => salvar('preferencia', { ...preferencias(), [el.name]: el.checked });
const gravarPesos = async novos => { const ps = comPrioridade(); pesos.clear(); await salvarPlanos(ps.map((p, i) => ({ ...mapa('plano').get(p.id), prioridade: novos(ps)[i] }))); };
acoes.fecharEm100 = () => gravarPesos(ps => ajustarPara100(ps.map(p => p.peso)));
acoes.dividirIgual = () => gravarPesos(ps => dividirIgual(ps.length));
acoes.comecarPelaCarteira = async () => { const ps = visao({}).posicoes.filter(p => p.q > 0), partes = dividirIgual(ps.length); await salvarPlanos(ps.map((p, i) => ({ ...mapa('plano').get(p.id), id: p.id, prioridade: partes[i] }))); aviso('Dividido por igual. Agora ajuste a prioridade de cada um.'); };
acoes.compreiDoAporte = ({ id }) => { const x = calcular(comPrioridade()).porId.get(id); acoes.operacao({ ativo: id, tipo: 'compra', quantidade: x?.quantidade || undefined }); };
acoes.copiarAporte = async () => {
  const ps = comPrioridade(), c = calcular(ps), compras = ps.filter(p => c.porId.get(p.id).quantidade > 0); if (!compras.length) throw new Error('Ainda não há compras para copiar. Digite o valor do aporte e as prioridades.');
  const texto = [`Aporte de ${f.moeda(c.valor)}, em ${f.data(hoje())}`, ...compras.map(p => { const x = c.porId.get(p.id); return `${p.a.ticker}: ${f.quantidade(x.quantidade)} × ${f.moeda(p.preco, p.a.moeda)} = ${f.moeda(x.gasto)}`; }), `Fica no caixa: ${f.moeda(c.sobra)}`].join('\n');
  try { await navigator.clipboard.writeText(texto); } catch { throw new Error('O navegador não deixou copiar. Selecione os valores na tela.'); } aviso('Lista copiada.');
};

/* ---------- Preço teto ---------- */
const fraseDoTeto = p => { const d = Math.abs(p.teto - p.preco), m = f.pct(Math.abs(p.t.margem), { casas: 1 }); return p.t.lado === 'teto' ? `O preço está exatamente no seu teto, ${f.moeda(p.teto, p.a.moeda)}.` : `Está ${f.moeda(d, p.a.moeda)} (${m}) ${p.t.lado === 'acima' ? 'acima' : 'abaixo'} do seu teto, ${f.moeda(p.teto, p.a.moeda)}.`; };
function telaDoTeto() {
  const todos = planos(), com = todos.filter(p => p.teto > 0).sort((a, b) => (b.t?.margem ?? -9) - (a.t?.margem ?? -9)), ids = new Set(com.map(p => p.id));
  const sem = [...visao({}).posicoes.filter(p => p.q > 0 && p.ativo.mercado !== 'TD' && !ids.has(p.id)).map(p => ({ id: p.id, a: p.ativo, preco: p.preco ?? null })), ...todos.filter(p => !ids.has(p.id) && !p.posicao && p.a.mercado !== 'TD')];
  const semTeto = sem.length ? html`<details class="cartao" ${com.length ? '' : html`open`}><summary>Sem preço teto <small>${sem.length}</small></summary><div class="itens">${sem.map(p => html`<div class="item">${marcaDe(p.a)}<span class="texto"><b>${p.a.ticker}</b><small>${p.a.nome}</small></span><span class="linha"><span class="num suave so-mesa">${f.moeda(p.preco, p.a.moeda)}</span><button class="botao pequeno" data-acao="plano" data-id="${p.id}" data-foco="teto" aria-label="Definir o preço teto de ${p.a.ticker}">Definir</button></span></div>`)}</div></details>` : '';
  if (!com.length) return html`<div class="cartao vazio">${icone('aportes')}<h2>Até quanto você pagaria?</h2><p>Defina um preço teto para os ativos que você tem ou quer ter. O Prumo mostra a margem de segurança de cada um e avisa quando o preço chega ao teto ou passa dele.</p></div>${semTeto}`;
  const abaixo = com.filter(p => p.t && p.t.lado !== 'acima'), acima = com.filter(p => p.t?.lado === 'acima'), item = p => [p.a.ticker, f.pct(p.t.margem, { sinal: true, casas: 1 }), p.t.margem];
  return html`<section class="quadros dois" aria-label="Resumo dos preços teto">
      ${quadro('Abaixo do teto', String(abaixo.length), { ajuda: 'Ativos com preço até o teto que você definiu.|Margem de segurança é quanto o preço está abaixo do teto, em relação ao teto.', itens: abaixo.slice(0, 2).map(item) })}
      ${quadro('Acima do teto', String(acima.length), { ajuda: 'Ativos que custam mais do que o máximo que você definiu. A margem fica negativa.', itens: acima.slice(-2).reverse().map(item) })}</section>
    <div class="tetos">${com.map(cartaoDoTeto)}</div>${semTeto}`;
}
function cartaoDoTeto(p) {
  const { a, t } = p, onde = t ? Math.min(100, Math.max(0, 50 - t.margem * 125)) : 50; // a régua vai de 40% abaixo a 40% acima, com o teto no meio
  return html`<article class="cartao teto ${t ? (t.lado === 'acima' ? 'passou' : 'cabe') : ''}" data-chave="teto ${p.id}">
    <div class="topo">${marcaDe(a)}<div class="nome-alvo"><p><a class="papel" href="#/ativo/${p.id}">${a.ticker}</a> ${seloFrescor({ frescor: frescor(p.cot, a, hoje()) })}</p><small class="suave">${p.posicao ? `${f.quantidade(p.posicao.q)} na carteira` : 'fora da carteira'}</small></div>
      <div class="valor-alvo"><small>Margem de segurança</small>${t ? pilula(t.margem, { cheia: true, texto: f.pct(t.margem, { sinal: true, casas: 1 }) }) : html`<span class="suave">—</span>`}</div></div>
    ${t ? html`<div class="regua" aria-hidden="true" style="--de:${Math.min(50, onde).toFixed(2)}%;--ate:${Math.max(50, onde).toFixed(2)}%;--onde:${onde.toFixed(2)}%"><i class="faixa"></i><i class="meio"></i><i class="ponto"></i></div>` : ''}
    <dl class="precos"><div><dt>Preço</dt><dd data-dica="Preço de ${a.ticker}|${origemDaCotacao({ cot: p.cot, frescor: frescor(p.cot, a, hoje()) })}">${f.moeda(p.preco, a.moeda)}</dd></div><div><dt>Seu teto</dt><dd>${f.moeda(p.teto, a.moeda)}</dd></div></dl>
    <p class="mini suave">${t ? fraseDoTeto(p) : html`Sem cotação para comparar. <button class="link mini" data-acao="informarPreco" data-id="${p.id}">Informar preço</button>`}</p>
    ${anotacao(p)}<div class="pe-alvo"><button class="link" data-acao="plano" data-id="${p.id}">Editar</button>${p.nota ? '' : html`<button class="link" data-acao="plano" data-id="${p.id}" data-foco="nota">Escrever anotação</button>`}</div></article>`;
}
/** Aviso de que um preço cruzou o teto. Fica no Painel e em Aportes até a pessoa dizer que viu. */
export function avisoDeTeto() {
  const l = cruzaram(), v = visao({}); if (!l.length) return '';
  return nota(html`${l.map(x => { const agora = v.precos.atual(x.id, v.dia)?.valor ?? x.preco, t = margemDoTeto(agora, x.teto); return html`<p><b>${x.a.ticker} ${x.lado === 'acima' ? 'passou do seu preço teto' : 'chegou ao seu preço teto'}.</b> Está a ${f.moeda(agora, x.a.moeda)}, para um teto de ${f.moeda(x.teto, x.a.moeda)}: margem de ${f.pct(t.margem, { sinal: true, casas: 1 })}.</p>`; })}<p>${location.hash.endsWith('/teto') ? '' : html`<a href="#/aportes/teto">Ver preços teto</a> · `}<button class="link" data-acao="tetosVistos">Ok, vi</button></p>`, l.some(x => x.lado === 'acima') ? 'alerta' : '');
}
acoes.tetosVistos = () => marcarVistos();

/* ---------- Plano de um ativo ---------- */
acoes.plano = ({ id, foco }) => abrirPlano(ativoDo(id), foco);
/** Prioridade, preço teto e anotação de um ativo, que pode ainda não estar na carteira. */
export function abrirPlano(ativo, foco) {
  const { bolsa, tipo, desconhecido, ...a } = ativo, p = mapa('plano').get(a.id) ?? null, v = visao({}), cot = v.precos.atual(a.id, v.dia), doCatalogo = estado.meta.catalogo?.itens.find(x => `B3:${x.ticker}` === a.id)?.preco ?? null;
  const preco = cot?.valor ?? doCatalogo, soma = planos().reduce((s, x) => s + (x.id === a.id ? 0 : x.prioridade ?? 0), 0), resta = Math.max(0, 100 - soma), sugerida = p?.prioridade ?? (!p && foco === 'prioridade' && resta ? Math.round(resta * 100) / 100 : null), tesouro = a.mercado === 'TD';
  folha({
    titulo: p ? a.ticker : `Adicionar ${a.ticker}`, salvar: p ? 'Salvar' : 'Adicionar', excluir: p && 'Tirar',
    corpo: html`<div class="linha identidade">${marcaDe(a)}<p class="cresce">${a.nome}<br><span class="mini suave">${preco ? `${f.moeda(preco, a.moeda)} na última cotação` : 'Sem cotação ainda'}</span></p></div>
      ${campo('Prioridade no aporte (%)', 'prioridade', { tipo: 'decimal', valor: pt(sugerida), dica: `Quanto de cada aporte vai para ${a.ticker}. Em branco, fica fora da divisão.${resta < 100 ? ` As outras somam ${porcento(soma)}.` : ''}`, atributos: 'placeholder="0"' })}
      ${tesouro ? '' : html`${campo(`Preço teto (${a.moeda === 'BRL' ? 'R$' : a.moeda})`, 'teto', { tipo: 'decimal', valor: pt(p?.teto), dica: 'O máximo que você aceita pagar.', atributos: 'placeholder="0,00" aria-describedby="margem-do-teto"' })}
      <details><summary>Calcular o teto pelos dividendos</summary><div class="pilha"><div class="par">${campo('Dividendos por ação, em 12 meses', 'dividendos', { tipo: 'decimal', atributos: 'placeholder="0,00"' })}${campo('Rendimento que você quer (% ao ano)', 'rendimento', { tipo: 'decimal', valor: pt(preferencias().rendimentoDoTeto ?? 6) })}</div><div class="linha entre"><p class="mini suave cresce" data-conta>Dividendos ÷ rendimento = preço teto. Os dois números são seus.</p><button type="button" class="botao pequeno" data-usar hidden>Usar</button></div></div></details>`}
      <label class="campo"><span>Anotação</span><textarea name="nota" rows="4" maxlength="2000" placeholder="Por que este ativo? O que acompanhar?">${p?.nota ?? ''}</textarea></label>`,
    aoAbrir(form) {
      const e = form.elements, margem = e.teto?.closest('.campo').querySelector('small'), dica = margem?.textContent, usar = form.querySelector('[data-usar]');
      if (margem) { margem.id = 'margem-do-teto'; margem.setAttribute('aria-live', 'polite'); }
      const rever = () => {
        if (tesouro) return;
        const teto = f.lerNumero(e.teto.value), t = margemDoTeto(preco, teto);
        // Logo abaixo do campo, para não ficar atrás do teclado do celular.
        margem.innerHTML = t ? html`A ${f.moeda(preco, a.moeda)}, a margem é de <b class="${cls(t.margem)}">${f.pct(t.margem, { sinal: true, casas: 1 })}</b>.` : dica;
        const calc = tetoPorDividendos(f.lerNumero(e.dividendos.value), f.lerNumero(e.rendimento.value)); usar.hidden = !calc; if (calc) { usar.textContent = `Usar ${f.moeda(calc, a.moeda)}`; usar.onclick = () => { e.teto.value = pt(calc); rever(); e.teto.focus(); }; }
      };
      form.addEventListener('input', rever); rever();
      const alvo = e[foco] ?? (p ? null : e.prioridade); if (alvo) { alvo.focus(); if (alvo.select && alvo.tagName === 'INPUT') alvo.select(); } else form.querySelector('[data-fechar]').focus();
    },
    async aoSalvar(d) {
      const erros = {}, ler = (k, ok, texto) => { const t = (d[k] ?? '').trim(); if (!t) return undefined; const n = f.lerNumero(t); if (n == null || !ok(n)) erros[k] = texto; return n; };
      const prioridade = ler('prioridade', n => n >= 0 && n <= 100, 'Digite uma porcentagem de 0 a 100.'), teto = ler('teto', n => n > 0, 'Digite um preço maior que zero.');
      if (Object.keys(erros).length) throw new ErroDeCampo(erros);
      const nota = d.nota.trim(); if (prioridade == null && teto == null && !nota) throw new ErroDeCampo({ prioridade: p ? 'Preencha ao menos um campo ou toque em Tirar.' : 'Dê uma prioridade, um preço teto ou uma anotação.' });
      const r = f.lerNumero(d.rendimento ?? ''); if (r > 0 && d.dividendos?.trim() && r !== preferencias().rendimentoDoTeto) await salvar('preferencia', { ...preferencias(), rendimentoDoTeto: r });
      pesos.delete(a.id); await salvarPlanos([{ ...p, id: a.id, prioridade, teto, nota }], [a]);
      aviso(p ? `${a.ticker} atualizado.` : `${a.ticker} adicionado.`);
    },
    async aoExcluir() { await excluir('plano', a.id); aviso(`${a.ticker} saiu de Aportes. A carteira não muda.`, { rotulo: 'Desfazer', acao: () => salvarPlanos([p]) }); }
  });
}
/** Quadro da página do ativo. */
export function planoDoAtivo(a) {
  const p = planos().find(x => x.id === a.id);
  if (!p) return html`<section class="cartao convite"><p><b>Seu plano para ${a.ticker}.</b> Defina a prioridade no aporte, um preço teto e deixe uma anotação.</p><button class="botao pequeno" data-acao="plano" data-id="${a.id}">Criar plano</button></section>`;
  return html`<section class="cartao plano-ativo"><header><h2>Seu plano</h2><button class="link" data-acao="plano" data-id="${a.id}">Editar</button></header><dl class="contas">${p.prioridade != null ? html`<div><dt>Prioridade no aporte</dt><dd>${porcento(p.prioridade)}</dd></div>` : ''}${p.teto ? html`<div><dt>Preço teto</dt><dd>${f.moeda(p.teto, a.moeda)}</dd></div>` : ''}${p.t ? html`<div><dt>Margem de segurança</dt><dd>${pilula(p.t.margem, { cheia: true, texto: f.pct(p.t.margem, { sinal: true, casas: 1 }) })}</dd></div>` : ''}</dl>${p.nota ? html`<p class="anotacao solta">${p.nota}</p>` : ''}</section>`;
}
