import { html, acoes, cls } from '../ui.js';
import * as f from '../formato.js';
import { visao, filtro, PERIODOS, calcularPeriodo, inicioDoPeriodo } from '../visao.js';
import { distribuir, diversificacao, SEM_DADO } from '../motor/alocacao.js';
import { perimetroDeTitulos, ultimaSessao } from '../motor/rentabilidade.js';
import { situacaoEm } from '../motor/posicoes.js';
import { somarDias, diasEntre, diaDaSemana, fimDoMes, meses } from '../datas.js';
import { grafico, tabelaDoGrafico } from '../graficos.js';
import { filtros, bloco, barras, boasVindas, nadaNoFiltro, alertasDaCarteira, semQuem, textoAtualizacao, variacao } from './comum.js';

export const titulo = 'Painel';
const DIM = [['classe', 'Classe'], ['ativo', 'Ativo'], ['setor', 'Setor'], ['pais', 'País'], ['moeda', 'Moeda']];
let dimensao = 'classe';
acoes.dimensao = ({ v }) => { dimensao = v; acoes.redesenhar(); };

export function montar() {
  const v = visao();
  if (v.vazio) return boasVindas();
  if (!v.estados.length && !v.caixa.itens.length) return html`<div class="pilha">${filtros()}${nadaNoFiltro()}</div>`;
  const s = ultimaSessao(v.estados, v.precos, v.dia), p = calcularPeriodo(v, filtro.periodo), semHistorico = p?.twr?.valor == null && p?.mwr?.valor == null && !p?.parcial && filtro.periodo !== 'inicio' ? calcularPeriodo(v, 'inicio') : null;
  const metodo = (nome, k) => { const m = p?.[k], q = p?.parcial; return m?.valor != null ? html`<span>${nome}: ${variacao(m.valor)}</span>` : q?.[k].valor != null ? html`<span>${nome}: ${variacao(q[k].valor)} <span class="mini suave">${semQuem(q)}</span></span>` : html`<span class="suave">${nome}: indisponível</span>`; };
  return html`<div class="pilha">${filtros()}${alertasDaCarteira(v)}
    <section class="cartao heroi" aria-label="Patrimônio">
      <p class="suave">Patrimônio atual${v.filtrado ? ' (com filtros)' : ''}</p><p class="valor">${f.moeda(v.patrimonio)}</p>
      <p class="linha" style="gap:4px 14px">${s.valor != null ? html`<span class="${cls(s.resultado)}">${f.moeda(s.resultado, 'BRL', { sinal: true })} (${f.pct(s.valor, { sinal: true })}) na última sessão${s.sessao ? `, ${f.data(s.sessao)}` : ''}${s.faltando.length ? ', parcial' : ''}</span>` : html`<span class="suave">Variação da última sessão indisponível</span>`}</p>
      <p class="mini suave" style="margin-top:4px">${textoAtualizacao()}</p>
    </section>
    <dl class="blocos">
      ${bloco('Total investido', f.moeda(v.custo), { sub: 'custo das posições atuais' })}
      ${bloco('Valorização não realizada', f.moeda(v.naoRealizado, 'BRL', { sinal: true }), { cor: v.naoRealizado, sub: v.custoComValor ? f.pct(v.naoRealizado / v.custoComValor, { sinal: true }) + ' sobre o custo' : null })}
      ${bloco('Resultado realizado', f.moeda(v.realizado, 'BRL', { sinal: true }), { cor: v.realizado, sub: 'em vendas, desde o início' })}
      ${bloco('Proventos recebidos', f.moeda(v.proventos), { sub: 'líquidos, desde o início' })}
      ${bloco('Caixa', v.caixa.itens.length ? f.moeda(v.caixa.totalBRL) : '—', { sub: v.filtrado && !v.caixa.itens.length ? 'fora deste filtro' : v.caixa.itens.length ? (v.caixa.modo === 'controlado' ? 'calculado pelos lançamentos' : 'saldo informado') : 'não informado' })}
    </dl>
    <section class="cartao"><header><h2>Rentabilidade · ${PERIODOS[filtro.periodo].toLowerCase()}</h2><a href="#/rentabilidade" class="mini">Ver detalhes</a></header>
      <p class="linha" style="gap:4px 22px;font-size:17px">${metodo('Ponderada pelo tempo', 'twr')}${metodo('Ponderada pelo dinheiro', 'mwr')}</p>
      ${semHistorico?.mwr.valor != null ? html`<p style="margin-top:6px">Desde o início, ponderada pelo dinheiro: ${variacao(semHistorico.mwr.valor)} <span class="suave">(não depende de fechamentos antigos)</span></p>` : ''}
      ${evolucao(v, p)}</section>
    <div class="duas">
      <section class="cartao"><header><h2>Alocação</h2></header><div class="segmentos" role="group" aria-label="Agrupar por" style="margin-bottom:15px">${DIM.map(([k, t]) => html`<button data-acao="dimensao" data-v="${k}" aria-pressed="${String(k === dimensao)}">${t}</button>`)}</div>${alocacao(v)}</section>
      ${concentracao(v)}
    </div></div>`;
}

function alocacao(v) {
  const g = distribuir(v.posicoes, dimensao, v.caixa.itens);
  if (!g.length) return html`<p class="suave">Sem valores de mercado para distribuir.</p>`;
  const semDado = g.find(x => x.nome === SEM_DADO);
  return html`${barras(g, { neutras: [SEM_DADO, 'Caixa'], formato: x => `${f.moeda(x.valor)} · ${f.pct(x.parte, { casas: 1 })}` })}${semDado && ['setor', 'pais'].includes(dimensao) ? html`<p class="mini suave" style="margin-top:12px">A fonte não informa ${dimensao === 'setor' ? 'o setor' : 'o país'} de alguns ativos. Complete em “Editar cadastro”, na página do ativo.</p>` : ''}`;
}
function concentracao(v) {
  const d = diversificacao(v.posicoes); if (!d) return '';
  const p1 = x => f.pct(x, { casas: 1 });
  return html`<section class="cartao"><header><h2>Concentração</h2><span class="mini suave">sem contar o caixa</span></header>
    ${barras([{ nome: `Maior posição: ${d.maior.nome}`, parte: d.maior.parte }, { nome: '3 maiores', parte: d.tres }, { nome: '5 maiores', parte: d.cinco }, ...(d.maiorSetor ? [{ nome: `Maior setor: ${d.maiorSetor.nome}`, parte: d.maiorSetor.parte }] : []), { nome: 'Exposição fora do Brasil', parte: d.exterior }], { max: 1 })}
    <p style="margin-top:15px" class="mini">São ${d.ativos} ${d.ativos === 1 ? 'ativo' : 'ativos'}, em ${d.classes} ${d.classes === 1 ? 'classe' : 'classes'}. Pelo peso de cada um, a carteira se comporta como se tivesse <b>${f.numero(d.efetivos, 1)} ativos de mesmo tamanho</b>.</p>
    <p class="mini suave" style="margin-top:6px">Quanto mais perto do total de ativos, mais equilibrados os pesos (índice de Herfindahl invertido). É uma descrição, não uma recomendação.${d.semPais > 0.001 ? ` ${p1(d.semPais)} da carteira está sem país informado.` : ''}</p></section>`;
}

/** Datas do gráfico: diárias em períodos curtos, semanais em médios e mensais nos longos. */
export function datasDoGrafico(de, ate) {
  const n = diasEntre(de, ate); let ds = [];
  if (n <= 100) { for (let d = de; d < ate; d = somarDias(d, 1)) if (diaDaSemana(d) % 6) ds.push(d); }
  else if (n <= 800) { for (let d = ate; d > de; d = somarDias(d, -7)) ds.unshift(d); ds.unshift(de); ds.pop(); }
  else ds = meses(de, ate).map(m => fimDoMes(`${m}-01`)).filter(d => d >= de && d < ate);
  return [...ds, ate];
}
function evolucao(v, p) {
  if (!p) return '';
  const de = p.desdeOInicio ? somarDias(p.inicio, 1) : inicioDoPeriodo(filtro.periodo, v.dia) ?? somarDias(p.inicio, 1), ds = datasDoGrafico(de, v.dia);
  const q = p.parcial, estados = q?.estados ?? v.estados, per = q ? perimetroDeTitulos(estados, v.precos, v.dia) : v.perimetro, sem = q ? `, ${semQuem(q)}` : '';
  const valores = ds.map(d => { const x = d === v.dia ? per.valorAtual() : per.valorEm(d); return x.faltando.length ? null : x.valor; });
  const custo = ds.map(d => { const c = estados.reduce((s, e) => s + situacaoEm(e, d).custoBRL, 0); return Number.isFinite(c) ? c : null; });
  const tem = valores.filter(x => x != null).length;
  if (tem < 2 || ds.length < 2) return html`<p class="mini suave" style="margin-top:12px">O gráfico de evolução precisa do histórico de fechamentos. <a href="#/ajustes/precos">Buscar ou importar histórico</a></p>`;
  return html`<div style="margin-top:16px">${grafico({ tipo: 'linhas', rotulo: `Evolução do valor de mercado e do custo, de ${f.data(ds[0])} a ${f.data(v.dia)}`, eixo: ds.map(d => (diasEntre(ds[0], v.dia) > 100 ? f.mesAno(d).replace('/20', '/') : f.data(d).slice(0, 5))), eixoCompleto: ds.map(f.data), series: [{ nome: (v.controlado ? 'Patrimônio com caixa' : 'Valor de mercado') + sem, cor: 'var(--s1)', valores }, { nome: 'Custo das posições' + sem, cor: 'var(--s2)', valores: custo }], formato: x => f.moeda(x), formatoEixo: f.compacto })}
    ${q ? html`<p class="mini suave">O gráfico está ${semQuem(q)}: não há fechamentos para todas as datas. <a href="#/ajustes/precos">Importar histórico</a></p>` : ''}
    ${valores.includes(null) ? html`<p class="mini suave">Os trechos sem linha azul são datas sem fechamento de algum ativo.</p>` : ''}
    ${tabelaDoGrafico(['Data', 'Valor de mercado' + sem, 'Custo' + sem], ds.map((d, i) => [f.data(d), f.moeda(valores[i]), f.moeda(custo[i])]).reverse())}</div>`;
}
