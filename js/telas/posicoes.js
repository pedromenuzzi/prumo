import { html, acoes, cls } from '../ui.js';
import * as f from '../formato.js';
import { visao, corDe, porCotas } from '../visao.js';
import { CLASSES, grupoDe } from '../motor/alocacao.js';
import { diferencaDasRentabilidades } from './metodos.js';
import { filtros, boasVindas, nadaNoFiltro, alertasDaCarteira, seloFrescor, textoAtualizacao, pilula, segmentos } from './comum.js';

export const titulo = 'Posições';
let ordem = { campo: 'valorBRL', dir: -1 }, em = 'pct'; const fechados = new Set();
acoes.ordenar = ({ campo }) => { ordem = { campo, dir: ordem.campo === campo ? -ordem.dir : campo === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };
acoes.ordenarLista = (_, el) => { ordem = { campo: el.value, dir: el.value === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };
acoes.verEm = ({ v }) => { em = v; acoes.redesenhar(); };
acoes.alternarGrupo = ({ v }) => { if (!fechados.delete(v)) fechados.add(v); acoes.redesenhar(); };

const COLUNAS = [['ticker', 'Ativo'], ['q', 'Quantidade'], ['pm', 'Preço médio'], ['preco', 'Preço atual'], ['difPMPct', 'Variação'], ['retornoPct', 'Rentabilidade'], ['cotas', 'Por cotas'], ['valorBRL', 'Saldo'], ['parte', 'Peso']];
const dois = (x, cod) => f.moeda(x, cod);
export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  for (const p of v.posicoes) if (!('cotas' in p)) { const c = porCotas(v, [p.estado]); p.cotas = c.valor; p.cotasAprox = c.aprox; }
  const chave = p => (ordem.campo === 'ticker' ? p.ativo.ticker : p[ordem.campo] ?? -Infinity), zeradas = v.estados.filter(e => Math.abs(e.q) < 1e-8);
  const ps = [...v.posicoes].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0) * ordem.dir), grupos = new Map();
  for (const p of v.posicoes) { const g = grupoDe(p.ativo.classe); if (!grupos.has(g)) grupos.set(g, []); }
  for (const p of ps) grupos.get(grupoDe(p.ativo.classe)).push(p);
  const total = l => l.reduce((s, p) => s + (p.valorBRL ?? 0), 0);
  return html`<div class="pilha">${filtros({ periodo: false })}${alertasDaCarteira(v)}
    ${!ps.length ? (v.filtrado ? nadaNoFiltro() : html`<div class="cartao vazio"><p>Você não tem posições abertas.</p></div>`) : html`<div class="linha entre"><p class="mini suave cresce so-mesa">${textoAtualizacao()}</p>
      <label class="filtros so-celular" style="margin:0;padding:0"><span class="so-leitor">Ordenar por</span><select data-acao="ordenarLista">${COLUNAS.map(([k, t]) => html`<option value="${k}" ${k === ordem.campo ? html`selected` : ''}>${t}</option>`)}</select></label>${segmentos('verEm', em, [['pct', '%'], ['valor', 'R$']], 'Mostrar variação e rentabilidade em')}</div>
      ${[...grupos].sort((a, b) => total(b[1]) - total(a[1])).map(([g, l]) => grupo(g, l, v))}`}
    ${zeradas.length ? html`<details class="cartao"><summary>Posições encerradas (${zeradas.length})</summary><div class="rolagem"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Resultado das vendas</th><th scope="col" class="d">Proventos recebidos</th></tr></thead><tbody>${zeradas.map(e => html`<tr><td><a class="papel" href="#/ativo/${e.id}">${e.ativo.ticker}</a></td><td class="d ${cls(e.realizadoBRL)}">${f.moeda(e.realizadoBRL, 'BRL', { sinal: true })}</td><td class="d">${f.moeda(e.proventosBRL)}</td></tr>`)}</tbody></table></div></details>` : ''}
    <section class="cartao"><header><h2>O que cada número diz</h2></header>${diferencaDasRentabilidades()}<p class="mini suave" style="margin-top:10px"><a href="#/metodos">Como calculamos tudo</a></p></section></div>`;
}
/** Variação do preço na moeda do ativo, ou o quanto ela vale em dinheiro. */
const variacaoDe = p => pilula(p.difPMPct ?? null, em === 'valor' && p.ganho != null ? { texto: f.moeda(p.ganho, p.ativo.moeda, { sinal: true }) } : {});
const retornoDe = p => pilula(p.retornoPct ?? null, { cheia: true, texto: em === 'valor' && p.retornoBRL != null ? f.moeda(p.retornoBRL, 'BRL', { sinal: true }) : undefined });
/** Por cotas é sempre um percentual: não existe um valor em reais que corresponda a ela. */
const cotasDe = (valor, aprox) => html`${pilula(valor ?? null, { texto: valor == null ? undefined : f.pct(valor, { sinal: true }) })}${aprox && valor != null ? html`<small>aproximado</small>` : ''}`;
const marca = p => html`<span class="marca-ativo" style="--cor:${corDe('ativo', p.ativo.ticker)}" aria-hidden="true">${p.ativo.mercado === 'TD' ? 'TD' : p.ativo.ticker.slice(0, 2)}</span>`;

function grupo(g, l, v) {
  const c = l.filter(p => p.ganhoBRL != null), s = k => c.reduce((t, p) => t + (p[k] ?? 0), 0), custo = s('custoBRL'), ganho = s('ganhoBRL'), ret = s('retornoBRL'), aberto = !fechados.has(g), reais = x => f.moeda(x, 'BRL', { sinal: true }), cotas = porCotas(v, v.estados.filter(e => grupoDe(e.ativo.classe) === g));
  const med = (r, x, so = '') => html`<span class="m ${so}"><small>${r}</small>${x}</span>`;
  return html`<details class="cartao grupo" ${aberto ? html`open` : ''}><summary data-acao="alternarGrupo" data-v="${g}"><h2>${CLASSES[g]}<small>${l.length} ${l.length === 1 ? 'ativo' : 'ativos'}<span class="so-celular">, ${f.pct(s('parte'), { casas: 1 })} da carteira</span></small></h2>
      <div class="medidas">${med('Saldo', f.moeda(s('valorBRL')))}${med('Variação', pilula(custo > 0 ? ganho / custo : null, em === 'valor' ? { texto: reais(ganho) } : {}))}${med('Rentabilidade', pilula(custo > 0 ? ret / custo : null, { cheia: true, texto: em === 'valor' ? reais(ret) : undefined }))}${med('Por cotas', cotasDe(cotas.valor))}${med('Da carteira', f.pct(s('parte'), { casas: 1 }), 'so-mesa')}</div></summary>
    <div class="rolagem so-mesa"><table class="posicoes"><thead><tr>${COLUNAS.map(([k, t], i) => html`<th scope="col" class="${i ? 'd' : ''} ${['cotas', 'parte'].includes(k) ? 'larga' : ''}" ${ordem.campo === k ? html`aria-sort="${ordem.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-acao="ordenar" data-campo="${k}">${t}${ordem.campo === k ? (ordem.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`)}</tr></thead>
      <tbody>${l.map(p => html`<tr><td><div class="linha">${marca(p)}<span><a class="papel" href="#/ativo/${p.id}">${p.ativo.ticker}</a> ${seloFrescor(p)}<small class="nome" title="${p.ativo.nome}">${p.ativo.nome !== p.ativo.ticker ? p.ativo.nome : ''}</small></span></div></td><td class="d">${f.quantidade(p.q)}</td><td class="d">${dois(p.pm, p.ativo.moeda)}</td><td class="d">${dois(p.preco, p.ativo.moeda)}</td><td class="d">${variacaoDe(p)}</td><td class="d">${retornoDe(p)}${p.cotas == null ? '' : html`<small class="so-estreita">cotas ${f.pct(p.cotas, { sinal: true })}</small>`}</td><td class="d larga">${cotasDe(p.cotas, p.cotasAprox)}</td><td class="d"><b>${dois(p.valor, p.ativo.moeda)}</b>${p.ativo.moeda !== 'BRL' ? html`<small>${f.moeda(p.valorBRL)}</small>` : ''}</td><td class="d larga">${f.pct(p.parte, { casas: 1 })}</td></tr>`)}</tbody></table></div>
    <div class="linhas-pos so-celular">${l.map(p => html`<a href="#/ativo/${p.id}">${marca(p)}<span><b>${p.ativo.ticker}</b> ${seloFrescor(p)}</span><b class="fim">${f.moeda(p.valorBRL)}</b><small>${f.quantidade(p.q)} × ${dois(p.preco, p.ativo.moeda)}<br>médio ${dois(p.pm, p.ativo.moeda)}</small><span class="pilulas"><span>${variacaoDe(p)}${retornoDe(p)}</span>${p.cotas == null ? '' : html`<small>por cotas ${f.pct(p.cotas, { sinal: true })}</small>`}</span></a>`)}</div></details>`;
}
