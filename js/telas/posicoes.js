import { html, acoes, cls } from '../ui.js';
import * as f from '../formato.js';
import { demo, preferencias, salvar } from '../estado.js';
import { visao, porCotas } from '../visao.js';
import { ultimaSessao } from '../motor/rentabilidade.js';
import { CLASSES, grupoDe } from '../motor/alocacao.js';
import { completarLogos } from '../atualizar.js';
import { diferencaDasRentabilidades } from './metodos.js';
import { filtros, boasVindas, nadaNoFiltro, alertasDaCarteira, seloFrescor, textoAtualizacao, pilula, segmentos, quadro, botaoAjuda, marcaDe, itemDica, origemDaCotacao } from './comum.js';

export const titulo = 'Posições';
let ordem = { campo: 'valorBRL', dir: -1 }, em = 'pct'; const fechados = new Set();
acoes.ordenar = ({ campo }) => { ordem = { campo, dir: ordem.campo === campo ? -ordem.dir : campo === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };
acoes.ordenarLista = (_, el) => { ordem = { campo: el.value, dir: el.value === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };
acoes.verEm = ({ v }) => { em = v; acoes.redesenhar(); };
acoes.alternarGrupo = ({ v }) => { if (!fechados.delete(v)) fechados.add(v); acoes.redesenhar(); };
acoes.logos = async ({ v }) => { await salvar('preferencia', { ...preferencias(), logos: v === 'sim' }); await completarLogos(); };

const COLUNAS = [['ticker', 'Ativo'], ['q', 'Quantidade'], ['pm', 'Preço médio'], ['preco', 'Preço atual'], ['difPMPct', 'Variação'], ['retornoPct', 'Rentabilidade'], ['cotas', 'Por cotas'], ['valorBRL', 'Saldo'], ['parte', 'Peso']];
const pct = x => f.pct(x, { sinal: true }), reais = x => f.moeda(x, 'BRL', { sinal: true });
export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  for (const p of v.posicoes) if (!('cotas' in p)) { const c = porCotas(v, [p.estado]); p.cotas = c.valor; p.cotasAprox = c.aprox; }
  const chave = p => (ordem.campo === 'ticker' ? p.ativo.ticker : p[ordem.campo] ?? -Infinity), zeradas = v.estados.filter(e => Math.abs(e.q) < 1e-8);
  const ps = [...v.posicoes].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0) * ordem.dir), grupos = new Map();
  for (const p of v.posicoes) { const g = grupoDe(p.ativo.classe); if (!grupos.has(g)) grupos.set(g, []); }
  for (const p of ps) grupos.get(grupoDe(p.ativo.classe)).push(p);
  const total = l => l.reduce((s, p) => s + (p.valorBRL ?? 0), 0), maior = Math.max(...ps.map(p => p.parte ?? 0));
  return html`<div class="pilha">${filtros({ periodo: false })}${alertasDaCarteira(v)}
    ${!ps.length ? (v.filtrado ? nadaNoFiltro() : html`<div class="cartao vazio"><p>Você não tem posições abertas.</p></div>`) : html`${resumo(v)}${conviteLogos(ps)}
      <div class="linha entre"><h2 class="cresce so-mesa titulo-lista">Meus ativos <small>${ps.length}</small></h2>
      <label class="filtros so-celular" style="margin:0;padding:0"><span class="so-leitor">Ordenar por</span><select data-acao="ordenarLista">${COLUNAS.map(([k, t]) => html`<option value="${k}" ${k === ordem.campo ? html`selected` : ''}>${t}</option>`)}</select></label>${segmentos('verEm', em, [['pct', '%'], ['valor', 'R$']], 'Mostrar variação e rentabilidade em')}</div>
      ${[...grupos].sort((a, b) => total(b[1]) - total(a[1])).map(([g, l]) => grupo(g, l, v, maior))}`}
    ${zeradas.length ? html`<details class="cartao"><summary>Posições encerradas <small>${zeradas.length}</small></summary><div class="rolagem"><table class="posicoes"><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Resultado das vendas</th><th scope="col" class="d">Proventos recebidos</th></tr></thead><tbody>${zeradas.map(e => html`<tr data-ir="#/ativo/${e.id}"><td><div class="linha">${marcaDe(e.ativo)}<a class="papel" href="#/ativo/${e.id}">${e.ativo.ticker}</a></div></td><td class="d ${cls(e.realizadoBRL)}">${reais(e.realizadoBRL)}</td><td class="d">${f.moeda(e.proventosBRL)}</td></tr>`)}</tbody></table></div></details>` : ''}
    <details class="cartao"><summary>O que cada número diz</summary>${diferencaDasRentabilidades()}<p class="mini suave" style="margin-top:10px"><a href="#/metodos">Como calculamos tudo</a></p></details>
    <p class="mini suave">${textoAtualizacao()}</p></div>`;
}

/* ---------- Resumo ---------- */
function resumo(v) {
  const com = v.posicoes.filter(p => p.retornoPct != null).sort((a, b) => b.retornoPct - a.retornoPct), ganham = com.filter(p => p.retornoBRL > 0).length, perdem = com.filter(p => p.retornoBRL < 0).length;
  const sobe = v.naoRealizado != null && v.custoComValor > 0 ? v.naoRealizado / v.custoComValor : null, s = ultimaSessao(v.estados, v.precos, v.dia);
  const doDia = v.posicoes.filter(p => p.cot?.anterior > 0 && p.cot.referencia === s.sessao).map(p => ({ p, x: p.cot.valor / p.cot.anterior - 1 })).sort((a, b) => b.x - a.x);
  const lado = (rotulo, p, x, dica) => html`<a href="#/ativo/${p.id}"><small>${rotulo}</small><span class="linha">${marcaDe(p.ativo, 'pequena')}<b>${p.ativo.ticker}</b></span>${pilula(x, { cheia: true, texto: pct(x), dica })}</a>`;
  const conta = p => `${p.ativo.ticker}|${itemDica('Valorização', p.ganhoBRL)}|${itemDica('Proventos', p.proventosBRL)}|${itemDica('Resultado', p.retornoBRL)}`, efeito = ({ p, x }) => `${p.ativo.ticker} no dia|${itemDica('Na sua carteira', p.valorBRL - p.valorBRL / (1 + x))}`;
  return html`<section class="quadros" aria-label="Resumo das posições">
    ${quadro('Patrimônio', f.moeda(v.investido), { ajuda: 'Quanto seus ativos valem hoje, sem o caixa.|Valorização compara esse valor com o que você pagou por eles, sem contar os proventos.', itens: [['Investido', f.moeda(v.custo)], ...(sobe == null ? [] : [['Valorização', `${reais(v.naoRealizado)} (${pct(sobe)})`, sobe]])] })}
    ${com.length > 1 ? html`<article class="quadro"><h2>Destaques</h2>${botaoAjuda('Destaques', 'A melhor e a pior posição pela rentabilidade: valorização mais proventos, sobre o que você pagou.')}<div class="par-ativos">${lado('Melhor', com[0], com[0].retornoPct, conta(com[0]))}${lado('Pior', com.at(-1), com.at(-1).retornoPct, conta(com.at(-1)))}</div></article>` : ''}
    <article class="quadro"><h2>No lucro</h2>${botaoAjuda('No lucro', 'Quantas posições estão no positivo, somando a valorização e os proventos recebidos.')}<p class="grande">${ganham} <small>de ${com.length}</small></p>
      <div class="partes" data-entra="partes" role="img" aria-label="${ganham} no lucro e ${perdem} no prejuízo">${ganham ? html`<i class="ganho" style="flex:${ganham}"></i>` : ''}${perdem ? html`<i class="perda" style="flex:${perdem}"></i>` : ''}</div>
      <dl><div><dt class="ganho">${ganham} no lucro</dt><dd class="perda">${perdem} no prejuízo</dd></div></dl></article>
    ${doDia.length > 1 ? html`<article class="quadro"><h2>${s.sessao === v.dia ? 'Hoje' : `Em ${f.data(s.sessao).slice(0, 5)}`}</h2>${botaoAjuda('Último pregão', 'A maior alta e a maior queda do dia entre os seus ativos, contra o fechamento anterior.')}<div class="par-ativos">${lado('Maior alta', doDia[0].p, doDia[0].x, efeito(doDia[0]))}${lado('Maior queda', doDia.at(-1).p, doDia.at(-1).x, efeito(doDia.at(-1)))}</div></article>` : ''}</section>`;
}
/** Os logos vêm da brapi, que passa a saber os códigos. Por isso o app pergunta antes. */
const conviteLogos = ps => (demo() || preferencias().logos != null || !ps.some(p => p.ativo.mercado === 'B3') ? '' : html`<div class="cartao convite"><p><b>Mostrar os logos das empresas?</b> Eles vêm da brapi.dev, que recebe os códigos dos seus ativos da B3. Quantidades e valores não saem daqui.</p><div class="linha"><button class="botao pequeno primario" data-acao="logos" data-v="sim">Mostrar logos</button><button class="botao pequeno" data-acao="logos" data-v="nao">Agora não</button></div></div>`);

/* ---------- Lista ---------- */
/** Variação do preço na moeda do ativo, ou o quanto ela vale em dinheiro. A dica mostra o outro lado. */
const variacaoDe = p => pilula(p.difPMPct ?? null, { ...(em === 'valor' && p.ganho != null ? { texto: f.moeda(p.ganho, p.ativo.moeda, { sinal: true }) } : {}), dica: p.ganho == null ? null : `Quanto ${f.pct(p.difPMPct)} representa?|${itemDica(p.ativo.moeda === 'BRL' ? 'Em reais' : 'No preço', p.ganho, p.ativo.moeda)}${p.ativo.moeda !== 'BRL' && p.ganhoBRL != null ? `|${itemDica('Em reais, com o câmbio', p.ganhoBRL)}` : ''}` });
const contaDoRetorno = (nome, g, pv, r, x) => `De onde vêm ${pct(x)}${nome}|${itemDica('Valorização', g)}|${itemDica('Proventos', pv)}|${itemDica('Resultado', r)}`;
const retornoDe = p => pilula(p.retornoPct ?? null, { cheia: true, texto: em === 'valor' && p.retornoBRL != null ? reais(p.retornoBRL) : undefined, dica: p.retornoBRL == null ? null : contaDoRetorno('?', p.ganhoBRL, p.proventosBRL, p.retornoBRL, p.retornoPct) });
/** Por cotas é sempre um percentual: não existe um valor em reais que corresponda a ela. */
const cotasDe = (valor, aprox, desde) => html`${pilula(valor ?? null, { texto: valor == null ? undefined : pct(valor), dica: `Quanto o ativo rendeu|${desde ? `Desde ${f.data(desde)}, com` : 'Com'} os proventos reinvestidos, sem importar quanto você tinha nele.${aprox ? '|Aproximado: faltam preços de alguns dias.' : ''}` })}${aprox && valor != null ? html`<small>aproximado</small>` : ''}`;
const peso = (p, maior) => html`<span class="peso">${f.pct(p.parte, { casas: 1 })}<i style="--p:${maior ? ((p.parte ?? 0) / maior * 100).toFixed(1) : 0}%"></i></span>`;

function grupo(g, l, v, maior) {
  const c = l.filter(p => p.ganhoBRL != null), s = k => c.reduce((t, p) => t + (p[k] ?? 0), 0), custo = s('custoBRL'), ganho = s('ganhoBRL'), ret = s('retornoBRL'), aberto = !fechados.has(g), cotas = porCotas(v, v.estados.filter(e => grupoDe(e.ativo.classe) === g));
  const med = (r, x, so = '') => html`<span class="m ${so}"><small>${r}</small>${x}</span>`, desde = p => p.estado.linha[0]?.data;
  return html`<details class="cartao grupo" data-chave="grupo ${g}" ${aberto ? html`open` : ''}><summary data-acao="alternarGrupo" data-v="${g}"><h2>${CLASSES[g]}<small>${l.length} ${l.length === 1 ? 'ativo' : 'ativos'}<span class="so-celular">, ${f.pct(s('parte'), { casas: 1 })} da carteira</span></small></h2>
      <div class="medidas">${med('Saldo', f.moeda(s('valorBRL')))}${med('Variação', pilula(custo > 0 ? ganho / custo : null, { ...(em === 'valor' ? { texto: reais(ganho) } : {}), dica: custo > 0 ? `Quanto ${f.pct(ganho / custo)} representa?|${itemDica('Em reais', ganho)}` : null }))}${med('Rentabilidade', pilula(custo > 0 ? ret / custo : null, { cheia: true, texto: em === 'valor' ? reais(ret) : undefined, dica: custo > 0 ? contaDoRetorno('?', ganho, s('proventosBRL'), ret, ret / custo) : null }))}${med('Por cotas', cotasDe(cotas.valor))}${med('Da carteira', f.pct(s('parte'), { casas: 1 }), 'so-mesa')}</div></summary>
    <div class="rolagem so-mesa"><table class="posicoes fixa"><thead><tr>${COLUNAS.map(([k, t], i) => html`<th scope="col" class="${i ? 'd' : ''} ${['cotas', 'parte'].includes(k) ? 'larga' : ''}" ${ordem.campo === k ? html`aria-sort="${ordem.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-acao="ordenar" data-campo="${k}">${t}${ordem.campo === k ? (ordem.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`)}</tr></thead>
      <tbody>${l.map(p => html`<tr data-ir="#/ativo/${p.id}" data-chave="${p.id}"><td><div class="linha">${marcaDe(p.ativo)}<span><a class="papel" href="#/ativo/${p.id}">${p.ativo.ticker}</a> ${seloFrescor(p)}<small class="nome">${p.ativo.nome !== p.ativo.ticker ? p.ativo.nome : ''}</small></span></div></td><td class="d">${f.quantidade(p.q)}</td><td class="d">${f.moeda(p.pm, p.ativo.moeda)}</td><td class="d"><span data-dica="Preço de ${p.ativo.ticker}|${origemDaCotacao(p)}">${f.moeda(p.preco, p.ativo.moeda)}</span></td><td class="d">${variacaoDe(p)}</td><td class="d">${retornoDe(p)}${p.cotas == null ? '' : html`<small class="so-estreita">cotas ${pct(p.cotas)}</small>`}</td><td class="d larga">${cotasDe(p.cotas, p.cotasAprox, desde(p))}</td><td class="d"><b>${f.moeda(p.valor, p.ativo.moeda)}</b>${p.ativo.moeda !== 'BRL' ? html`<small>${f.moeda(p.valorBRL)}</small>` : ''}</td><td class="d larga">${peso(p, maior)}</td></tr>`)}</tbody></table></div>
    <div class="linhas-pos so-celular">${l.map(p => html`<a href="#/ativo/${p.id}" data-chave="m ${p.id}">${marcaDe(p.ativo)}<span><b>${p.ativo.ticker}</b> ${seloFrescor(p)}</span><b class="fim">${f.moeda(p.valorBRL)}</b><small>${f.quantidade(p.q)} × ${f.moeda(p.preco, p.ativo.moeda)}<br>médio ${f.moeda(p.pm, p.ativo.moeda)}</small><span class="pilulas"><span>${variacaoDe(p)}${retornoDe(p)}</span>${p.cotas == null ? '' : html`<small>por cotas ${pct(p.cotas)}</small>`}</span></a>`)}</div></details>`;
}
