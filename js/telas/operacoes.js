import { html, acoes, confirmar, aviso, icone } from '../ui.js';
import * as f from '../formato.js';
import { mapa, lista, aplicar, preferencias } from '../estado.js';
import { filtro, visao } from '../visao.js';
import { grupoDe } from '../motor/alocacao.js';
import { filtros, boasVindas, marcaDe, itemDeLista } from './comum.js';
import { TIPOS_EVENTO, TIPOS_CAIXA } from '../formularios.js';

export const titulo = 'Operações';
let aba = 'negocios', limite = 100, busca = '';
acoes.abaOperacoes = ({ v }) => { aba = v; limite = 100; acoes.redesenhar(); };
acoes.maisOperacoes = () => { limite += 200; acoes.redesenhar(); };
acoes.buscarOperacao = (_, el) => { busca = el.value.trim().toUpperCase(); limite = 100; acoes.redesenhar(); };

const origem = o => (o?.tipo === 'importacao' ? `Importada de ${o.arquivo}, em ${f.dataHora(o.em)}` : o?.tipo === 'demo' ? 'Demonstração' : 'Registrada à mão');
const passa = r => { const a = mapa('ativo').get(r.ativoId); return a && (!filtro.mercado || a.mercado === filtro.mercado) && (!filtro.classe || grupoDe(a.classe) === filtro.classe) && (!filtro.conta || (r.conta ?? '') === filtro.conta) && (!busca || a.ticker.includes(busca)); };
const recentes = (a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm);

export function montar() {
  if (visao({}).vazio) return boasVindas();
  const lotes = lotesDeImportacao(), abas = [['negocios', 'Compras e vendas'], ['eventos', 'Eventos'], ['caixa', 'Caixa'], ...(lotes.length ? [['lotes', 'Importações']] : [])];
  if (!abas.some(([k]) => k === aba)) aba = 'negocios';
  return html`<div class="pilha">${aba === 'negocios' ? filtros({ periodo: false }) : ''}
    <div class="linha entre"><div class="segmentos" role="group" aria-label="Lista">${abas.map(([k, t]) => html`<button data-acao="abaOperacoes" data-v="${k}" aria-pressed="${String(k === aba)}">${t}</button>`)}</div><a class="botao pequeno so-mesa" href="#/importar">Importar</a></div>
    ${{ negocios, eventos, caixa, lotes: () => telaLotes(lotes) }[aba]()}</div>`;
}
function negocios() {
  const l = lista('operacao').filter(passa).sort(recentes), visiveis = l.slice(0, limite), temTaxa = l.some(o => o.taxas), { precos } = visao({});
  const valor = (o, a) => o.quantidade * o.preco + (o.tipo === 'compra' ? 1 : -1) * (o.taxas || 0), emReais = (o, a) => valor(o, a) * (a.moeda === 'BRL' ? 1 : o.cambio || precos.cambio(a.moeda, o.data)?.valor || NaN);
  const porMes = new Map(); for (const o of l) { const m = o.data.slice(0, 7), t = porMes.get(m) ?? porMes.set(m, { compra: 0, venda: 0 }).get(m); t[o.tipo] += emReais(o, mapa('ativo').get(o.ativoId)) || 0; }
  let mes = '', mesDoItem = '';
  const resumoDoMes = m => { const t = porMes.get(m); return [t.compra ? `compras ${f.moeda(t.compra)}` : '', t.venda ? `vendas ${f.moeda(t.venda)}` : ''].filter(Boolean).join(' · '); };
  const item = o => {
    const a = mapa('ativo').get(o.ativoId), compra = o.tipo === 'compra', m = o.data.slice(0, 7), cab = m !== mesDoItem; mesDoItem = m;
    return html`${cab ? html`<p class="mes"><b>${f.mesPorExtenso(m)}</b><small>${resumoDoMes(m)}</small></p>` : ''}${itemDeLista({ a, titulo: a.ticker, sub: html`<span class="${compra ? 'da-compra' : 'da-venda'}">${compra ? 'Compra' : 'Venda'}</span> ${f.data(o.data).slice(0, 5)}${o.conta ? ` · ${o.conta}` : ''}`, valor: f.moeda(valor(o, a), a.moeda), conta: `${f.numero(o.quantidade, 4)} × ${f.moeda(o.preco, a.moeda)}`, acao: 'operacao', id: o.id, rotulo: `Editar ${compra ? 'compra' : 'venda'} de ${a.ticker} em ${f.data(o.data)}` })}`;
  };
  const linha = o => {
    const a = mapa('ativo').get(o.ativoId), compra = o.tipo === 'compra', m = o.data.slice(0, 7), cab = m !== mes; mes = m;
    return html`${cab ? html`<tr class="mes"><td colspan="${temTaxa ? 8 : 7}"><b>${f.mesPorExtenso(m)}</b><span>${resumoDoMes(m)}</span></td></tr>` : ''}
      <tr><td><div class="linha">${marcaDe(a)}<span><a class="papel" href="#/ativo/${a.id}">${a.ticker}</a>${o.nota ? html`<small style="white-space:normal">${o.nota}</small>` : ''}</span></div></td><td><span class="selo ${compra ? 'info' : 'atencao'}">${compra ? 'Compra' : 'Venda'}</span></td><td class="nowrap">${f.data(o.data)}</td><td class="d">${f.quantidade(o.quantidade)}</td><td class="d">${f.preco(o.preco, a.moeda)}</td>${temTaxa ? html`<td class="d">${o.taxas ? f.moeda(o.taxas, a.moeda) : html`<span class="suave">—</span>`}</td>` : ''}<td class="d"><b>${f.moeda(valor(o, a), a.moeda)}</b></td><td class="d fim"><span class="linha direita"><small data-dica="${o.conta || 'Sem corretora'}|${origem(o.origem)}">${o.conta || '—'}</small><button class="editar" data-acao="operacao" data-id="${o.id}" aria-label="Editar ${compra ? 'compra' : 'venda'} de ${a.ticker} em ${f.data(o.data)}">${icone('editar')}</button></span></td></tr>`;
  };
  return html`<section class="cartao"><header><p class="suave mini">${l.length} ${l.length === 1 ? 'operação' : 'operações'}</p><label class="campo" style="width:170px"><span class="so-leitor">Buscar por ativo</span><input data-acao="buscarOperacao" type="search" value="${busca}" placeholder="Buscar ativo" style="min-height:38px;padding:6px 12px"></label></header>
    ${!l.length ? html`<p class="suave">Nada encontrado.</p>` : html`<div class="itens so-celular">${visiveis.map(item)}</div><div class="rolagem so-mesa"><table class="densa"><thead><tr><th scope="col">Ativo</th><th scope="col">Operação</th><th scope="col">Data</th><th scope="col" class="d">Quantidade</th><th scope="col" class="d">Preço</th>${temTaxa ? html`<th scope="col" class="d">Taxas</th>` : ''}<th scope="col" class="d">Total</th><th scope="col" class="d">Corretora</th></tr></thead><tbody>${visiveis.map(linha)}</tbody></table></div>${l.length > limite ? html`<button class="botao" data-acao="maisOperacoes" style="margin-top:14px">Mostrar mais</button>` : ''}`}</section>`;
}
function eventos() {
  const l = lista('evento').sort(recentes);
  const texto = e => (e.tipo === 'descoberto' ? 'posição negativa permitida até a recompra' : e.tipo === 'bonificacao' ? `${f.numero(e.percentual, 6)}% a ${f.preco(e.custoUnitario || 0)} por ação` : `de ${f.quantidade(e.de)} para ${f.quantidade(e.para)}${e.tipo === 'troca' ? ` ${mapa('ativo').get(e.destinoId)?.ticker ?? ''}` : ''}`);
  return html`<section class="cartao"><header><h2>Eventos corporativos</h2><button class="botao pequeno" data-acao="evento">Novo evento</button></header>${l.length ? html`<div class="rolagem"><table><tbody>${l.map(e => html`<tr><td class="nowrap">${f.data(e.data)}</td><td><a class="papel" href="#/ativo/${e.ativoId}">${mapa('ativo').get(e.ativoId)?.ticker}</a><small>${TIPOS_EVENTO[e.tipo]}, ${texto(e)}</small></td><td class="d"><button class="editar" data-acao="evento" data-id="${e.id}" aria-label="Editar evento de ${f.data(e.data)}">${icone('editar')}</button></td></tr>`)}</tbody></table></div>` : html`<p class="suave">Registre aqui desdobramentos, grupamentos, bonificações e trocas de código. Sem eles, a quantidade e o preço médio ficam errados.</p>`}</section>`;
}
function caixa() {
  const controlado = preferencias().modoCaixa === 'controlado', l = lista('caixa').sort(recentes), v = visao({});
  return html`<section class="cartao"><header><h2>Caixa</h2><button class="botao pequeno" data-acao="caixa">${controlado ? 'Novo movimento' : 'Informar saldo'}</button></header>
    ${v.caixa.itens.length ? html`<p style="margin-bottom:10px">Saldo atual: ${v.caixa.itens.map(i => `${f.moeda(i.valor, i.moeda)}${i.conta ? ` (${i.conta})` : ''}`).join(' · ')}</p>` : ''}
    <p class="mini suave" style="margin-bottom:10px">${controlado ? 'Modo controlado: compras, vendas e proventos movimentam o caixa sozinhos. Registre só aportes, retiradas, rendimentos, tarifas e conversões.' : 'Modo informado: vale o último saldo digitado de cada corretora. Ele entra no patrimônio, mas não na rentabilidade.'} <a href="#/ajustes/caixa">Trocar o modo</a></p>
    ${l.length ? html`<div class="rolagem"><table><tbody>${l.map(c => html`<tr><td class="nowrap">${f.data(c.data)}</td><td>${TIPOS_CAIXA[c.tipo]}<small>${c.conta || ''}${controlado === (c.tipo === 'saldo') ? ' · não usado no modo atual' : ''}</small></td><td class="d">${f.moeda(['retirada', 'tarifa', 'cambio'].includes(c.tipo) ? -c.valor : c.valor, c.moeda)}${c.tipo === 'cambio' ? html`<small>+${f.moeda(c.valorDestino, c.moedaDestino)}</small>` : ''}</td><td class="d"><button class="editar" data-acao="caixa" data-id="${c.id}" aria-label="Editar movimento de ${f.data(c.data)}">${icone('editar')}</button></td></tr>`)}</tbody></table></div>` : ''}</section>`;
}

export function lotesDeImportacao() {
  const m = new Map();
  for (const t of ['operacao', 'provento', 'evento']) for (const r of lista(t)) if (r.origem?.lote) { const l = m.get(r.origem.lote) ?? m.set(r.origem.lote, { lote: r.origem.lote, arquivo: r.origem.arquivo, em: r.origem.em, itens: [] }).get(r.origem.lote); l.itens.push([t, r.id]); }
  return [...m.values()].sort((a, b) => b.em.localeCompare(a.em));
}
const telaLotes = lotes => html`<section class="cartao"><header><h2>Importações</h2></header><div class="rolagem"><table><tbody>${lotes.map(l => html`<tr><td>${l.arquivo}<small>${f.dataHora(l.em)} · ${l.itens.length} ${l.itens.length === 1 ? 'lançamento' : 'lançamentos'}</small></td><td class="d"><button class="link mini perda" data-acao="desfazerLote" data-lote="${l.lote}">Desfazer</button></td></tr>`)}</tbody></table></div></section>`;
acoes.desfazerLote = async ({ lote }) => {
  const l = lotesDeImportacao().find(x => x.lote === lote);
  if (!(await confirmar({ titulo: 'Desfazer importação?', texto: `Os ${l.itens.length} lançamentos de ${l.arquivo} serão excluídos, inclusive os que você editou depois.`, sim: 'Desfazer importação' }))) return;
  const registros = l.itens.map(([t, i]) => [t, mapa(t).get(i)]);
  await aplicar({ excluir: l.itens });
  aviso('Importação desfeita.', { rotulo: 'Restaurar', acao: () => aplicar({ salvar: registros }) });
};
