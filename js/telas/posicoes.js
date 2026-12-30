import { html, acoes, cls } from '../ui.js';
import * as f from '../formato.js';
import { visao } from '../visao.js';
import { CLASSES } from '../motor/alocacao.js';
import { filtros, boasVindas, nadaNoFiltro, alertasDaCarteira, seloFrescor, textoAtualizacao } from './comum.js';

export const titulo = 'Posições';
let ordem = { campo: 'valorBRL', dir: -1 }, original = false;
acoes.ordenar = ({ campo }) => { ordem = { campo, dir: ordem.campo === campo ? -ordem.dir : campo === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };
acoes.moedaOriginal = ({ v }) => { original = v === '1'; acoes.redesenhar(); };
acoes.ordenarLista = (_, el) => { ordem = { campo: el.value, dir: el.value === 'ticker' ? 1 : -1 }; acoes.redesenhar(); };

const COLUNAS = [['ticker', 'Ativo'], ['q', 'Quantidade'], ['pmBRL', 'Preço médio'], ['preco', 'Cotação'], ['difPMPct', 'Cotação × médio'], ['custoBRL', 'Custo'], ['valorBRL', 'Valor de mercado'], ['ganhoBRL', 'Ganho ou perda'], ['parte', 'Peso']];
export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  const temFora = v.posicoes.some(p => p.ativo.moeda !== 'BRL'), usarOriginal = original && temFora;
  const chave = p => (ordem.campo === 'ticker' ? p.ativo.ticker : p[ordem.campo] ?? -Infinity);
  const ps = [...v.posicoes].sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0) * ordem.dir), zeradas = v.estados.filter(e => e.q === 0);
  const totalGanho = v.naoRealizado;
  return html`<div class="pilha">${filtros({ periodo: false })}${alertasDaCarteira(v)}
    ${!ps.length ? (v.filtrado ? nadaNoFiltro() : html`<div class="cartao vazio"><p>Você não tem posições abertas.</p></div>`) : html`<section class="cartao">
      <header><div class="linha">${temFora ? html`<div class="segmentos" role="group" aria-label="Moeda dos valores"><button data-acao="moedaOriginal" data-v="0" aria-pressed="${String(!usarOriginal)}">Em reais</button><button data-acao="moedaOriginal" data-v="1" aria-pressed="${String(usarOriginal)}">Moeda original</button></div>` : ''}
        <label class="filtros so-celular" style="margin:0;padding:0"><span class="so-leitor">Ordenar por</span><select data-acao="ordenarLista">${COLUNAS.map(([k, t]) => html`<option value="${k}" ${k === ordem.campo ? html`selected` : ''}>Ordem: ${t.toLowerCase()}</option>`)}</select></label></div><p class="mini suave">${textoAtualizacao()}</p></header>
      <div class="rolagem"><table class="fichas"><thead><tr>${COLUNAS.map(([k, t], i) => html`<th scope="col" class="${i ? 'd' : ''}" ${ordem.campo === k ? html`aria-sort="${ordem.dir > 0 ? 'ascending' : 'descending'}"` : ''}><button data-acao="ordenar" data-campo="${k}">${t}${ordem.campo === k ? (ordem.dir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`)}</tr></thead>
      <tbody>${ps.map(p => linha(p, usarOriginal))}</tbody>
      ${usarOriginal ? '' : html`<tfoot><tr><td class="todo sem-r">Total${v.semCotacao.length ? ' dos ativos com cotação' : ''}</td><td class="so-mesa"></td><td class="so-mesa"></td><td class="so-mesa"></td><td class="so-mesa"></td><td class="d" data-r="Custo">${f.moeda(v.custoComValor)}</td><td class="d" data-r="Valor">${f.moeda(v.investido)}</td><td class="d ${cls(totalGanho)}" data-r="Ganho ou perda">${f.moeda(totalGanho, 'BRL', { sinal: true })}<small class="${cls(totalGanho)}">${v.custoComValor ? f.pct(totalGanho / v.custoComValor, { sinal: true }) : ''}</small></td><td class="so-mesa"></td></tr></tfoot>`}</table></div></section>`}
    ${zeradas.length ? html`<details class="cartao"><summary>Posições encerradas (${zeradas.length})</summary><div class="rolagem"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Resultado realizado</th><th scope="col" class="d">Proventos recebidos</th></tr></thead><tbody>${zeradas.map(e => html`<tr><td><a class="papel" href="#/ativo/${e.id}">${e.ativo.ticker}</a></td><td class="d ${cls(e.realizadoBRL)}">${f.moeda(e.realizadoBRL, 'BRL', { sinal: true })}</td><td class="d">${f.moeda(e.proventosBRL)}</td></tr>`)}</tbody></table></div></details>` : ''}
    <p class="mini suave">Ganho ou perda é a valorização não realizada: valor de mercado menos custo. Vendas e proventos aparecem separados. <a href="#/metodos">Como calculamos</a></p></div>`;
}
function linha(p, usarOriginal) {
  const cod = usarOriginal ? p.ativo.moeda : 'BRL', fora = p.ativo.moeda !== 'BRL', emBRL = !usarOriginal && fora;
  const pm = emBRL ? p.pmBRL : p.pm, preco = emBRL ? (p.fx && p.preco != null ? p.preco * p.fx.valor : null) : p.preco, custo = emBRL ? p.custoBRL : p.custo, valor = emBRL ? p.valorBRL : p.valor, ganho = emBRL ? p.ganhoBRL : p.ganho, gp = emBRL ? p.ganhoBRLPct : p.ganhoPct;
  const dif = preco != null && pm != null ? preco - pm : null;
  return html`<tr>
    <td class="todo sem-r"><div class="linha entre" style="flex-wrap:nowrap"><span class="cresce"><a class="papel" href="#/ativo/${p.id}">${p.ativo.ticker}</a> ${seloFrescor(p)}<small>${p.ativo.nome && p.ativo.nome !== p.ativo.ticker ? p.ativo.nome : CLASSES[p.ativo.classe]}</small></span></div></td>
    <td class="d" data-r="Quantidade">${f.quantidade(p.q)}</td><td class="d" data-r="Preço médio">${f.preco(pm, cod)}</td>
    <td class="d" data-r="Cotação">${f.preco(preco, cod)}<small>${p.cot ? f.data(p.cot.referencia) : ''}</small></td>
    <td class="d ${cls(dif)}" data-r="Cotação × médio">${dif == null ? '—' : html`${f.pct(dif / pm, { sinal: true })}<small class="${cls(dif)}">${f.moeda(dif, cod, { sinal: true })}</small>`}</td>
    <td class="d" data-r="Custo">${f.moeda(custo, cod)}</td><td class="d" data-r="Valor de mercado">${f.moeda(valor, cod)}</td>
    <td class="d largo ${cls(ganho)}" data-r="Ganho ou perda">${ganho == null ? '—' : html`${f.moeda(ganho, cod, { sinal: true })}<small class="${cls(ganho)}">${f.pct(gp, { sinal: true })}</small>`}</td>
    <td class="d" data-r="Peso">${f.pct(p.parte, { casas: 1 })}</td></tr>`;
}
