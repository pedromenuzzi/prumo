import { html, acoes, cls, nota } from '../ui.js';
import * as f from '../formato.js';
import { visao, filtro, PERIODOS, calcularPeriodo, entreDatas, curva, inicioDoPeriodo, doGrupo } from '../visao.js';
import { periodo, ultimaSessao, decompor, perimetroDeTitulos } from '../motor/rentabilidade.js';
import { INDICES, variacaoDoIndice } from '../motor/indices.js';
import { diasEntre, fimDoMes, meses, somarDias } from '../datas.js';
import { grafico, tabelaDoGrafico } from '../graficos.js';
import { filtros, boasVindas, nadaNoFiltro, alertasDaCarteira, explicarFalta, ressalva, explicarRessalva, listar, bloco, variacao, quadro, segmentos, tabelaAnual } from './comum.js';
import { explicacaoDosMetodos } from './metodos.js';

export const titulo = 'Rentabilidade';
const ligados = new Set(['cdi']); let detalhes = false;
acoes.periodoRent = ({ v }) => { filtro.periodo = v; acoes.redesenhar(); };
acoes.compararCom = ({ v }) => { if (!ligados.delete(v)) ligados.add(v); acoes.redesenhar(); };
acoes.verDetalhes = () => { detalhes = !detalhes; acoes.redesenhar(); };
const pct = x => f.pct(x, { sinal: true }), CDI = INDICES[0];

export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  if (!v.estados.length) return html`<div class="pilha">${filtros({ periodo: false })}${nadaNoFiltro()}</div>`;
  const p = calcularPeriodo(v, filtro.periodo);
  return html`<div class="pilha">${filtros({ periodo: false })}${alertasDaCarteira(v)}
    <section class="quadros tres" aria-label="Rentabilidade por período">${[['inicio', 'Desde o início'], ['a1', '12 meses'], ['mes', 'Este mês']].map(([k, t]) => contraCDI(v, k, t))}</section>
    ${comparada(v)}${porMes(v)}
    <details class="cartao" ${detalhes ? html`open` : ''}><summary data-acao="verDetalhes">Resultado em reais, por período e por ativo</summary><div class="pilha" style="margin-top:12px">${detalhes ? html`${porPeriodo(v)}${decomposicao(v, p)}${porAtivo(v)}` : ''}</div></details>
    <details class="cartao"><summary>Como calculamos</summary>${explicacaoDosMetodos()}</details></div>`;
}
function contraCDI(v, k, nome) {
  const c = curva(v, k), x = c?.valor ?? null, dinheiro = x == null ? c?.r.mwr.valor ?? null : null, cdi = c ? variacaoDoIndice(CDI, c.r.inicio, v.dia, v.precos) : null, dif = x != null && cdi != null ? x - cdi : null;
  return quadro(nome, (x ?? dinheiro) != null ? pct(x ?? dinheiro) : 'Indisponível', { cor: x ?? dinheiro, itens: [[html`CDI<span class="so-mesa"> no período</span>`, cdi == null ? '—' : pct(cdi)], ...(dif != null ? [[html`${dif < 0 ? 'Abaixo' : 'Acima'}<span class="so-mesa"> do CDI</span>`, html`${f.numero(Math.abs(dif) * 100, 2, 2)}<span class="so-mesa"> pontos</span>`, dif]] : [])], obs: x != null && c.parcial ? ressalva(c.parcial) : dinheiro != null ? 'pelo dinheiro' : null });
}
function comparada(v) {
  const c = curva(v, filtro.periodo), cab = html`<header><h2>Comparada com índices</h2>${segmentos('periodoRent', filtro.periodo, [['mes', 'Mês'], ['m3', '3 meses'], ['ano', 'Ano'], ['a1', '12 meses'], ['inicio', 'Início']], 'Período do gráfico')}</header>`;
  if (!c || c.valor == null) return html`<section class="cartao">${cab}<p class="suave">O gráfico precisa dos preços antigos dos seus ativos. <a href="#/ajustes/precos">Buscar ou importar histórico</a></p></section>`;
  const linhas = INDICES.filter(x => ligados.has(x.id)).map(x => ({ ...x, valores: c.datas.map(d => variacaoDoIndice(x, c.datas[0], d, v.precos)) })), com = linhas.filter(x => x.valores.at(-1) != null || x.valores.filter(y => y != null).length > 1), sem = linhas.filter(x => !com.includes(x)), longo = diasEntre(c.datas[0], v.dia) > 100;
  const series = [{ nome: 'Sua carteira', cor: 'var(--s1)', area: true, valores: c.valores }, ...com], proxy = com.filter(x => x.ticker);
  return html`<section class="cartao">${cab}${grafico({ tipo: 'linhas', chave: 'rentabilidade', legendaFixa: true, zero: true, altura: 300, rotulo: `Rentabilidade acumulada da carteira e de índices desde ${f.data(c.datas[0])}`, eixo: c.datas.map(d => (longo ? f.mesAno(d).replace('/20', '/') : f.data(d).slice(0, 5))), eixoCompleto: c.datas.map(f.data), series, formato: pct, formatoEixo: x => f.pct(x, { casas: Math.abs(x) < 0.05 && x ? 1 : 0 }) })}
    <div class="comparar" role="group" aria-label="Comparar com">${INDICES.map(x => html`<button data-acao="compararCom" data-v="${x.id}" aria-pressed="${String(ligados.has(x.id))}" style="--cor:${x.cor}"><i></i>${x.nome}</button>`)}</div>
    ${sem.length ? html`<p class="mini suave" style="margin-top:10px">Sem dados de ${sem.map(x => x.nome).join(', ')} para todo o período. ${sem.some(x => x.ticker) ? html`O passado dos índices de bolsa vem do arquivo da B3. <a href="#/ajustes/precos">Importar histórico</a>` : 'Toque em atualizar, no topo.'}</p>` : ''}
    ${proxy.length ? html`<p class="mini suave" style="margin-top:10px">${proxy.map(x => `${x.nome}: preço do ETF ${x.ticker}`).join('. ')}.</p>` : ''}${c.parcial ? html`<p class="mini suave" style="margin-top:10px">${explicarRessalva(c.parcial)}</p>` : ''}
    ${tabelaDoGrafico(['Data', ...series.map(x => x.nome)], c.datas.map((d, i) => [f.data(d), ...series.map(x => pct(x.valores[i]))]).reverse())}</section>`;
}
function porMes(v) {
  const primeira = v.perimetro.fluxos.map(x => x.data).sort()[0]; if (!primeira) return '';
  const val = r => r?.twr.valor ?? r?.parcial?.twr.valor ?? null, fora = new Map(), antigos = new Set(), ate = d => (d < v.dia ? d : v.dia), anos = [...new Set(meses(primeira, v.dia).map(m => m.slice(0, 4)))].reverse();
  const linhas = anos.map(a => ({ ano: a, meses: f.NOMES_MES.map((_, i) => { const m = `${a}-${String(i + 1).padStart(2, '0')}`, ini = somarDias(`${m}-01`, -1); if (m > v.dia.slice(0, 7) || m < primeira.slice(0, 7)) return null; const r = entreDatas(v, ini, ate(fimDoMes(`${m}-01`))); if (r?.twr.valor == null && r?.parcial) { r.parcial.antigos.forEach(x => antigos.add(x)); if (r.parcial.fora.length) { const t = ressalva(r.parcial); fora.set(t, [...(fora.get(t) ?? []), m]); } } return val(r); }), noAno: val(entreDatas(v, `${+a - 1}-12-31`, ate(`${a}-12-31`))), total: val(entreDatas(v, null, ate(`${a}-12-31`))) }));
  if (!linhas.some(l => l.meses.some(x => x != null))) return '';
  return html`<section class="cartao"><header><h2>Mês a mês</h2><p class="mini suave">por cotas</p></header>${tabelaAnual('rent', linhas, x => f.pct(x), [['No ano', l => l.noAno], ['Desde o início', l => l.total, 'Total']], Object.assign(x => Math.min(1, Math.abs(x) / 0.1) * 30 + 7, { sinal: true }))}
    ${fora.size ? html`<p class="mini suave" style="margin-top:10px">${[...fora].map(([t, ms]) => `Conta ${t} em ${ms.map(m => f.mesAno(m).replace('/20', '/')).join(', ')}`).join('. ')}, por falta de preços antigos.</p>` : ''}${antigos.size ? html`<p class="mini suave" style="margin-top:10px">Nos meses sem preço do dia de ${listar([...antigos])}, vale o preço real mais próximo.</p>` : ''}</section>`;
}
function porPeriodo(v) {
  const s = ultimaSessao(v.estados, v.precos, v.dia), linhas = ['mes', 'm3', 'ano', 'a1', 'inicio'].map(k => [k, calcularPeriodo(v, k)]);
  const falta = new Map(linhas.flatMap(([, r]) => [...(r?.twr.faltando ?? []), ...(r?.mwr.faltando ?? [])]).map(x => [`${x.id}|${x.data}`, x]));
  const numero = (m, sub = '') => html`${variacao(m.valor)}${m.anual != null ? html`<small>${f.pct(m.anual, { sinal: true })} a.a.</small>` : ''}${sub}`, sem = r => html`<small>${ressalva(r.parcial)}</small>`;
  const celula = (r, k) => (r?.[k].valor != null ? numero(r[k]) : r?.parcial?.[k].valor != null ? numero(r.parcial[k], sem(r)) : html`<span class="suave">indisponível</span>`);
  const resultado = r => { const x = r?.resultado ?? r?.parcial?.resultado; return html`<td class="d"><span class="${cls(x)}">${f.moeda(x, 'BRL', { sinal: true })}</span>${r && r.resultado == null && x != null ? sem(r) : ''}</td>`; };
  const parciais = linhas.map(([, r]) => r?.parcial).filter(Boolean), maior = parciais.sort((a, b) => b.parte - a.parte || b.antigos.length - a.antigos.length)[0];
  return html`<section><header class="linha entre"><h2>Por período</h2><p class="mini suave">em reais, ${v.controlado ? 'com o caixa' : 'sem o caixa'}</p></header>
      <div class="rolagem"><table><thead><tr><th scope="col">Período</th><th scope="col" class="d">Por cotas</th><th scope="col" class="d">Pelo dinheiro</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>
        <tr><td>Última sessão<small>${s.sessao ? f.data(s.sessao) : ''}${s.faltando.length ? ' (parcial)' : ''}</small></td><td class="d">${s.valor == null ? html`<span class="suave">indisponível</span>` : variacao(s.valor)}</td><td class="d suave">igual</td><td class="d ${cls(s.resultado)}">${f.moeda(s.resultado, 'BRL', { sinal: true })}</td></tr>
        ${linhas.map(([k, r]) => html`<tr><td>${PERIODOS[k]}<small>${r ? `desde ${f.data(somarDias(r.inicio, 1))}` : 'sem posições'}</small></td><td class="d">${celula(r, 'twr')}</td><td class="d">${celula(r, 'mwr')}</td>${resultado(r)}</tr>`)}</tbody></table></div>
      <ul class="mini suave texto" style="margin-top:12px;padding-left:18px"><li><b>Por cotas</b> (ponderada pelo tempo ou TWR): o desempenho dos ativos, sem efeito do tamanho ou da data dos aportes. É o número certo para comparar com um índice.</li><li><b>Ponderada pelo dinheiro</b> (MWR ou TIR): o retorno do seu dinheiro, com o peso e a data de cada aporte.</li><li><b>a.a.</b>: a mesma taxa convertida para um ano.</li></ul></section>
    ${falta.size && maior && !maior.fora.length ? html`<p class="mini suave">${explicarRessalva(maior)}</p>` : falta.size ? nota(html`<p><b>Faltam fechamentos para completar o cálculo.</b> ${explicarFalta([...falta.values()])}.</p>${maior ? html`<p>${explicarRessalva(maior)}</p>` : ''}<p><a href="#/ajustes/precos">Buscar ou importar histórico de preços</a></p>`, 'alerta') : ''}`;
}
function decomposicao(v, p) {
  if (!p) return '';
  const q = p.resultado == null && p.parcial?.resultado != null ? p.parcial : null;
  const d = q ? decompor(q.estados, q) : decompor(v.estados, v.controlado ? periodo(perimetroDeTitulos(v.estados, v.precos, v.dia), inicioDoPeriodo(filtro.periodo, v.dia), v.dia, v.dia) ?? p : p), cambio = v.posicoes.reduce((s, x) => s + (x.efeitoCambio ?? 0), 0), temFora = v.posicoes.some(x => x.ativo.moeda !== 'BRL'), desde = p.desdeOInicio;
  const total = d.naoRealizado == null ? null : d.naoRealizado + d.realizado + d.proventos + d.bonificacoes, b = (r, x, sub) => bloco(r, f.moeda(x, 'BRL', { sinal: true }), { cor: x, sub });
  return html`<section><header class="linha entre" style="margin-bottom:12px"><h2>De onde veio o resultado · ${PERIODOS[filtro.periodo].toLowerCase()}</h2>${q ? html`<p class="mini suave">${ressalva(q)}</p>` : ''}</header>
    <dl class="blocos colado">${b('Valorização não realizada', d.naoRealizado, desde ? 'posições ainda abertas' : 'variação no período')}${b('Resultado realizado', d.realizado, 'em vendas')}${b('Proventos recebidos', d.proventos, 'líquidos')}${d.bonificacoes ? b('Bonificações', d.bonificacoes, 'custo atribuído às ações recebidas') : ''}${b('Total dos ativos', total, 'soma dos anteriores')}</dl>
    ${temFora ? html`<p class="mini suave" style="padding:12px 0">Da valorização atual, ${f.moeda(cambio, 'BRL', { sinal: true })} vêm da variação do câmbio.</p>` : ''}</section>`;
}
function porAtivo(v) {
  const l = v.estados.map(e => ({ e, r: doGrupo(v, [e], inicioDoPeriodo(filtro.periodo, v.dia)) })).filter(x => x.r && (x.r.valorInicial !== 0 || x.r.entradas || x.r.saidas)).sort((a, b) => (b.r.resultado ?? -Infinity) - (a.r.resultado ?? -Infinity));
  if (!l.length) return '';
  return html`<section><header class="linha entre"><h2>Por ativo · ${PERIODOS[filtro.periodo].toLowerCase()}</h2></header><div class="rolagem"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Por cotas</th><th scope="col" class="d">Pelo dinheiro</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>${l.map(({ e, r }) => html`<tr><td><a class="papel" href="#/ativo/${e.id}">${e.ativo.ticker}</a></td><td class="d ${cls(r.twr.valor)}">${f.pct(r.twr.valor, { sinal: true })}</td><td class="d ${cls(r.mwr.valor)}">${f.pct(r.mwr.valor, { sinal: true })}</td><td class="d ${cls(r.resultado)}">${f.moeda(r.resultado, 'BRL', { sinal: true })}</td></tr>`)}</tbody></table></div></section>`;
}
