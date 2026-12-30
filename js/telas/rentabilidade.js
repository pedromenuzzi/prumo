import { html, cls, nota } from '../ui.js';
import * as f from '../formato.js';
import { visao, filtro, PERIODOS, calcularPeriodo, inicioDoPeriodo } from '../visao.js';
import { periodo, ultimaSessao, decompor, perimetroDeTitulos } from '../motor/rentabilidade.js';
import { fimDoMes, meses, somarDias, somarMeses, inicioDoMes } from '../datas.js';
import { grafico, tabelaDoGrafico } from '../graficos.js';
import { filtros, boasVindas, nadaNoFiltro, alertasDaCarteira, explicarFalta, bloco, variacao } from './comum.js';
import { explicacaoDosMetodos } from './metodos.js';

export const titulo = 'Rentabilidade';
export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  if (!v.estados.length) return html`<div class="pilha">${filtros()}${nadaNoFiltro()}</div>`;
  const s = ultimaSessao(v.estados, v.precos, v.dia), linhas = ['mes', 'm3', 'ano', 'a1', 'inicio'].map(k => [k, calcularPeriodo(v, k)]), p = linhas.find(([k]) => k === filtro.periodo)[1];
  const falta = new Map(linhas.flatMap(([, r]) => [...(r?.twr.faltando ?? []), ...(r?.mwr.faltando ?? [])]).map(x => [`${x.id}|${x.data}`, x]));
  const celula = m => (m?.valor == null ? html`<span class="suave">indisponível</span>` : html`${variacao(m.valor)}${m.anual != null ? html`<small>${f.pct(m.anual, { sinal: true })} a.a.</small>` : ''}`);
  return html`<div class="pilha">${filtros()}${alertasDaCarteira(v)}
    <section class="cartao"><header><h2>Por período</h2><p class="mini suave">em reais, ${v.controlado ? 'com o caixa' : 'sem o caixa'}</p></header>
      <div class="rolagem"><table><thead><tr><th scope="col">Período</th><th scope="col" class="d">Pelo tempo</th><th scope="col" class="d">Pelo dinheiro</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>
        <tr><td>Última sessão<small>${s.sessao ? f.data(s.sessao) : ''}${s.faltando.length ? ' (parcial)' : ''}</small></td><td class="d">${s.valor == null ? html`<span class="suave">indisponível</span>` : variacao(s.valor)}</td><td class="d suave">igual</td><td class="d ${cls(s.resultado)}">${f.moeda(s.resultado, 'BRL', { sinal: true })}</td></tr>
        ${linhas.map(([k, r]) => html`<tr><td>${PERIODOS[k]}<small>${r ? `desde ${f.data(somarDias(r.inicio, 1))}` : 'sem posições'}</small></td><td class="d">${celula(r?.twr)}</td><td class="d">${celula(r?.mwr)}</td><td class="d ${cls(r?.resultado)}">${f.moeda(r?.resultado, 'BRL', { sinal: true })}</td></tr>`)}</tbody></table></div>
      <ul class="mini suave texto" style="margin-top:12px;padding-left:18px"><li><b>Ponderada pelo tempo</b> (TWR): o desempenho dos ativos, sem efeito do tamanho ou da data dos aportes. É o número certo para comparar com um índice.</li><li><b>Ponderada pelo dinheiro</b> (MWR ou TIR): o retorno do seu dinheiro, com o peso e a data de cada aporte.</li><li><b>a.a.</b>: a mesma taxa convertida para um ano.</li></ul></section>
    ${falta.size ? nota(html`<p><b>Faltam fechamentos para completar o cálculo.</b> ${explicarFalta([...falta.values()])}.</p><p><a href="#/ajustes/precos">Buscar ou importar histórico de preços</a></p>`, 'alerta') : ''}
    ${decomposicao(v, p)}${mensal(v)}${porAtivo(v)}
    <section class="cartao"><header><h2>Como calculamos</h2></header>${explicacaoDosMetodos()}</section></div>`;
}
function decomposicao(v, p) {
  if (!p) return '';
  const d = decompor(v.estados, v.controlado ? periodo(perimetroDeTitulos(v.estados, v.precos, v.dia), inicioDoPeriodo(filtro.periodo, v.dia), v.dia, v.dia) ?? p : p), cambio = v.posicoes.reduce((s, x) => s + (x.efeitoCambio ?? 0), 0), temFora = v.posicoes.some(x => x.ativo.moeda !== 'BRL'), desde = p.desdeOInicio;
  const total = d.naoRealizado == null ? null : d.naoRealizado + d.realizado + d.proventos + d.bonificacoes, b = (r, x, sub) => bloco(r, f.moeda(x, 'BRL', { sinal: true }), { cor: x, sub });
  return html`<section class="cartao" style="padding-bottom:0;overflow:hidden"><header><h2>De onde veio o resultado · ${PERIODOS[filtro.periodo].toLowerCase()}</h2></header>
    <dl class="blocos colado">${b('Valorização não realizada', d.naoRealizado, desde ? 'posições ainda abertas' : 'variação no período')}${b('Resultado realizado', d.realizado, 'em vendas')}${b('Proventos recebidos', d.proventos, 'líquidos')}${d.bonificacoes ? b('Bonificações', d.bonificacoes, 'custo atribuído às ações recebidas') : ''}${b('Total dos ativos', total, 'soma dos anteriores')}</dl>
    ${temFora ? html`<p class="mini suave" style="padding:12px 0">Da valorização atual, ${f.moeda(cambio, 'BRL', { sinal: true })} vêm da variação do câmbio.</p>` : ''}</section>`;
}
function mensal(v) {
  const datas = v.perimetro.fluxos.map(x => x.data).sort(); if (!datas.length) return '';
  const de = [inicioDoMes(datas[0]), somarMeses(inicioDoMes(v.dia), -23)].sort()[1];
  const ms = meses(de, v.dia).map(m => { const ini = somarDias(`${m}-01`, -1), fim = fimDoMes(`${m}-01`); return { m, r: periodo(v.perimetro, ini, fim < v.dia ? fim : v.dia, v.dia) }; });
  if (!ms.some(x => x.r?.twr.valor != null)) return '';
  return html`<section class="cartao"><header><h2>Mês a mês, ponderada pelo tempo</h2></header>${grafico({ tipo: 'colunas', rotulo: 'Rentabilidade mensal ponderada pelo tempo', eixo: ms.map(x => f.mesAno(x.m).replace('/20', '/')), eixoCompleto: ms.map(x => f.mesAno(x.m)), series: [{ nome: 'no mês', cor: 'var(--s1)', corNegativa: 'var(--s2)', valores: ms.map(x => x.r?.twr.valor ?? null) }], formato: x => f.pct(x, { sinal: true }), formatoEixo: x => f.pct(x, { casas: Math.abs(x) < 0.02 && x ? 1 : 0 }), vazio: 'Faltam fechamentos' })}
    ${tabelaDoGrafico(['Mês', 'Pelo tempo', 'Pelo dinheiro', 'Resultado'], ms.map(x => [f.mesAno(x.m), f.pct(x.r?.twr.valor, { sinal: true }), f.pct(x.r?.mwr.valor, { sinal: true }), f.moeda(x.r?.resultado, 'BRL', { sinal: true })]).reverse())}</section>`;
}
function porAtivo(v) {
  const l = v.estados.map(e => ({ e, r: periodo(perimetroDeTitulos([e], v.precos, v.dia), inicioDoPeriodo(filtro.periodo, v.dia), v.dia, v.dia) })).filter(x => x.r && (x.r.valorInicial !== 0 || x.r.entradas || x.r.saidas)).sort((a, b) => (b.r.resultado ?? -Infinity) - (a.r.resultado ?? -Infinity));
  if (!l.length) return '';
  return html`<section class="cartao"><header><h2>Por ativo · ${PERIODOS[filtro.periodo].toLowerCase()}</h2></header><div class="rolagem"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Pelo tempo</th><th scope="col" class="d">Pelo dinheiro</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>${l.map(({ e, r }) => html`<tr><td><a class="papel" href="#/ativo/${e.id}">${e.ativo.ticker}</a></td><td class="d ${cls(r.twr.valor)}">${f.pct(r.twr.valor, { sinal: true })}</td><td class="d ${cls(r.mwr.valor)}">${f.pct(r.mwr.valor, { sinal: true })}</td><td class="d ${cls(r.resultado)}">${f.moeda(r.resultado, 'BRL', { sinal: true })}</td></tr>`)}</tbody></table></div></section>`;
}
