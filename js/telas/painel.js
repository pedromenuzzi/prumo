import { html, acoes, cls } from '../ui.js';
import * as f from '../formato.js';
import { visao, curva, corDe, nomeDe } from '../visao.js';
import { distribuir, diversificacao, SEM_DADO } from '../motor/alocacao.js';
import { composicaoEm, ultimaSessao } from '../motor/rentabilidade.js';
import { somarDias, somarMeses, inicioDoMes, diasEntre, diaDaSemana, fimDoMes, meses } from '../datas.js';
import { grafico, tabelaDoGrafico, pizza, faisca, colunasMiudas } from '../graficos.js';
import { avisoDoBanco } from './importar.js';
import { avisoDeRepetidos } from './repetidos.js';
import { avisoDeTeto } from './aportes.js';
import { filtros, barras, boasVindas, nadaNoFiltro, alertasDaCarteira, ressalva, listar, textoAtualizacao, quadro, botaoAjuda, avisoDeMovimento, pilula, segmentos } from './comum.js';

export const titulo = 'Painel';
const DIM = [['classe', 'Classe'], ['ativo', 'Ativo'], ['setor', 'Setor'], ['pais', 'País'], ['moeda', 'Moeda']], FATIAS = 7;
let dimensao = null, janela = 'a1';
acoes.dimensao = ({ v }) => { dimensao = v; acoes.redesenhar(); };
acoes.janela = ({ v }) => { janela = v; acoes.redesenhar(); };

/** Uma pizza com uma fatia só não diz nada: se quase tudo é da mesma classe, começa por ativo. */
const dimensaoInicial = v => (distribuir(v.posicoes, 'classe', v.caixa.itens)[0]?.parte > 0.9 ? 'ativo' : 'classe');
export function montar() {
  const v = visao(); dimensao ??= v.posicoes.length ? dimensaoInicial(v) : null;
  const dims = DIM.filter(([k]) => k !== 'moeda' || new Set([...v.posicoes.map(p => p.ativo.moeda), ...v.caixa.itens.map(i => i.moeda)]).size > 1);
  if (v.vazio) return boasVindas();
  if (!v.estados.length && !v.caixa.itens.length) return html`<div class="pilha">${filtros({ periodo: false })}${nadaNoFiltro()}</div>`;
  return html`<div class="pilha">${filtros({ periodo: false })}${avisoDeMovimento()}${avisoDoBanco()}${avisoDeRepetidos()}${avisoDeTeto()}${alertasDaCarteira(v)}${resumo(v)}
    <div class="duas dois-tercos">
      <section class="cartao"><header><h2>Evolução do patrimônio</h2>${segmentos('janela', janela, [['a1', '12 meses'], ['inicio', 'Desde o início']], 'Período do gráfico')}</header>${evolucao(v)}</section>
      <section class="cartao"><header><h2>Ativos na carteira</h2></header><div style="margin-bottom:18px">${segmentos('dimensao', dimensao, dims, 'Agrupar por')}</div>${alocacao(v)}</section>
    </div>
    <p class="mini suave">${textoAtualizacao()}. <a href="#/metodos">Como calculamos</a></p></div>`;
}

const sinal = x => f.moeda(x, 'BRL', { sinal: true }), semCifrao = x => (x > 0 ? '+' : '') + f.numero(x, 2, 2);
function resumo(v) {
  const s = ultimaSessao(v.estados, v.precos, v.dia), bonus = v.estados.reduce((t, e) => t + e.bonificacoes.reduce((a, x) => a + x.brl, 0), 0);
  const lucro = v.naoRealizado == null ? null : v.naoRealizado + v.realizado + v.proventos + bonus;
  const de12 = somarMeses(inicioDoMes(v.dia), -11), doze = v.estados.reduce((t, e) => t + e.rendas.reduce((a, x) => a + (x.data >= de12 ? x.brl : 0), 0), 0);
  const ms = meses(de12, v.dia), porMes = ms.map(m => v.estados.reduce((t, e) => t + e.rendas.reduce((a, x) => a + (x.data.slice(0, 7) === m ? x.brl : 0), 0), 0));
  const pontos = fimDeCadaMes(v, 13).map(d => composicaoEm(v.estados, v.precos, d, d === v.dia)).filter(x => x.valido).map(x => x.custo + x.ganho);
  return html`<section class="quadros" aria-label="Resumo da carteira">
    ${quadro(`Patrimônio total${v.filtrado ? ' (com filtros)' : ''}`, f.moeda(v.patrimonio), { ajuda: 'Quanto seus ativos valem hoje, mais o caixa, se você o registra.|Investido é o que você pagou pelo que ainda tem.', extra: faisca(pontos, 'var(--s1)', 'faísca patrimônio'), itens: [['Investido', f.moeda(v.custo)], ...(v.caixa.itens.length ? [['Caixa', f.moeda(v.caixa.totalBRL)]] : []), ...(s.valor != null ? [[`${s.sessao === v.dia ? 'Hoje' : `Em ${f.data(s.sessao).slice(0, 5)}`}${s.faltando.length ? ', parcial' : ''}`, `${semCifrao(s.resultado)} (${f.pct(s.valor, { sinal: true })})`, s.resultado]] : [])] })}
    ${quadro('Lucro total', lucro == null ? '—' : f.moeda(lucro), { cor: lucro, ajuda: 'Tudo o que a carteira rendeu desde o início: valorização do que você tem, resultado das vendas, proventos e bonificações.', itens: [['Valorização', semCifrao(v.naoRealizado), v.naoRealizado], ['Vendas', semCifrao(v.realizado), v.realizado], ['Proventos', semCifrao(v.proventos), v.proventos], ...(bonus ? [['Bonificações', semCifrao(bonus), bonus]] : [])] })}
    ${quadro('Proventos', f.moeda(doze), { obs: '12 meses', extra: colunasMiudas(porMes, 'var(--s1)', 'faísca proventos'), itens: [['Por mês', f.moeda(doze / 12)], ['Total', f.moeda(v.proventos)]] })}
    ${rentabilidade(v)}</section>`;
}
function rentabilidade(v) {
  const coluna = (nome, p) => {
    const c = curva(v, p), m = c?.valor ?? null, dinheiro = m == null ? c?.r.mwr.valor ?? null : null, x = m ?? dinheiro;
    return html`<div class="coluna"><p>${nome}</p>${x == null ? html`<p>indisponível</p>` : pilula(x, { cheia: true })}${m == null ? '' : faisca(c.valores, m < 0 ? 'var(--perda)' : 'var(--ganho)', `faísca ${p}`)}</div>`;
  };
  const cs = ['a1', 'inicio'].map(p => curva(v, p)).filter(Boolean), q = cs.map(c => c.parcial).filter(Boolean).at(-1), obs = q ? `por cotas, ${ressalva(q)}` : cs.some(c => c.valor == null && c.r.mwr.valor != null) ? 'pelo dinheiro' : 'por cotas';
  return html`<article class="quadro"><h2><a href="#/rentabilidade" style="color:inherit;text-decoration:none">Rentabilidade</a></h2>${botaoAjuda('Rentabilidade', 'Quanto a carteira rendeu por cotas, a conta certa para comparar com o CDI e o Ibovespa.|Para saber quanto você ganhou em reais, olhe o Lucro total.')}<div class="lado">${coluna('12 meses', 'a1')}${coluna('Total', 'inicio')}</div>${obs ? html`<p class="mini suave" style="margin-top:auto">${obs}</p>` : ''}</article>`;
}

function alocacao(v) {
  const g = distribuir(v.posicoes, dimensao, v.caixa.itens);
  if (!g.length) return html`<p class="suave">Sem valores de mercado para distribuir.</p>`;
  const cor = x => ([SEM_DADO, 'Caixa'].includes(x.nome) ? 'var(--neutro)' : corDe(dimensao, x.nome)), resto = g.length > FATIAS ? g.slice(FATIAS - 1) : [];
  const itens = [...g.slice(0, resto.length ? FATIAS - 1 : FATIAS).map(x => ({ ...x, cor: cor(x) })), ...(resto.length ? [{ nome: `Outros ${resto.length}`, valor: resto.reduce((s, x) => s + x.valor, 0), parte: resto.reduce((s, x) => s + x.parte, 0), cor: 'var(--neutro)' }] : [])];
  return html`${pizza(itens, { centro: f.moeda(g.reduce((s, x) => s + x.valor, 0)), sub: g.length === 1 ? '1 grupo' : `${g.length} ${dimensao === 'ativo' ? 'ativos' : 'grupos'}`, chave: `pizza ${dimensao}`, valor: x => f.moeda(x.valor), rotulo: `Divisão da carteira por ${DIM.find(([k]) => k === dimensao)[1].toLowerCase()}`, formato: x => f.pct(x.parte, { casas: 1 }) })}
    ${tabelaDoGrafico(['Grupo', 'Valor', 'Parte'], g.map(x => [x.nome, f.moeda(x.valor), f.pct(x.parte)]))}${concentracao(v)}`;
}
function concentracao(v) {
  const d = diversificacao(v.posicoes); if (!d) return '';
  return html`<details><summary>Concentração</summary>${barras([{ nome: `Maior posição: ${d.maior.nome}`, parte: d.maior.parte }, { nome: '3 maiores', parte: d.tres }, { nome: '5 maiores', parte: d.cinco }, ...(d.maiorSetor ? [{ nome: `Maior setor: ${d.maiorSetor.nome}`, parte: d.maiorSetor.parte }] : []), { nome: 'Fora do Brasil', parte: d.exterior }], { max: 1 })}
    <p style="margin-top:14px" class="mini suave">Pelo peso de cada ativo, a carteira se comporta como se tivesse ${f.numero(d.efetivos, 1)} ativos de mesmo tamanho. É uma descrição, não uma recomendação.</p></details>`;
}

/** Datas do gráfico de preço: diárias em períodos curtos, semanais em médios e mensais nos longos. */
export function datasDoGrafico(de, ate) {
  const n = diasEntre(de, ate); let ds = [];
  if (n <= 100) { for (let d = de; d < ate; d = somarDias(d, 1)) if (diaDaSemana(d) % 6) ds.push(d); }
  else if (n <= 800) { for (let d = ate; d > de; d = somarDias(d, -7)) ds.unshift(d); ds.unshift(de); ds.pop(); }
  else ds = meses(de, ate).map(m => fimDoMes(`${m}-01`)).filter(d => d >= de && d < ate);
  return [...ds, ate];
}
/** O último dia de cada mês desde a primeira operação, terminando hoje. */
function fimDeCadaMes(v, ultimos = Infinity) {
  const primeira = v.estados.map(e => e.linha[0]?.data).filter(Boolean).sort()[0]; if (!primeira) return [];
  return meses(primeira, v.dia).slice(-ultimos).map((m, i, l) => (i === l.length - 1 ? v.dia : fimDoMes(`${m}-01`)));
}
function evolucao(v) {
  const ds = fimDeCadaMes(v, janela === 'a1' ? 13 : Infinity), ms = ds.map(d => d.slice(0, 7)); if (!ds.length) return html`<p class="suave">Sem operações neste filtro.</p>`;
  const c = ds.map(d => composicaoEm(v.estados, v.precos, d, d === v.dia)), ok = c.map(x => x.valido);
  if (ok.filter(Boolean).length < Math.min(2, ds.length)) return html`<p class="mini suave">O gráfico precisa dos preços antigos. <a href="#/ajustes/precos">Buscar ou importar histórico</a></p>`;
  const de = fn => c.map((x, i) => (ok[i] ? fn(x) : null)), rot = ms.map(m => f.mesAno(m).replace('/20', '/')), semPreco = [...new Set(c.flatMap((x, i) => (ok[i] ? x.semPreco : [])))], mesesSem = ms.filter((_, i) => ok[i] && c[i].semPreco.length), antigos = [...new Set(c.flatMap((x, i) => (ok[i] ? x.antigos : [])))];
  const temPerda = c.some((x, i) => ok[i] && x.ganho < 0);
  return html`${grafico({ tipo: 'colunas', chave: 'patrimônio', altura: matchMedia('(min-width: 960px)').matches ? 420 : 290, larguraRotulo: 48, rotulo: `Valor aplicado e ganho por mês, de ${f.mesAno(ms[0])} a ${f.mesAno(ms.at(-1))}`, eixo: rot, eixoCompleto: ds.map(f.data), series: [{ nome: 'Valor aplicado', cor: 'var(--s1)', valores: de(x => Math.max(0, Math.min(x.custo, x.custo + x.ganho))) }, { nome: 'Ganho', cor: 'var(--lucro)', valores: de(x => Math.max(0, x.ganho)) }, ...(temPerda ? [{ nome: 'Perda', cor: 'var(--perda)', vazado: true, valores: de(x => Math.max(0, -x.ganho)) }] : [])],
      detalhe: i => (ok[i] ? [['transparent', 'patrimônio', c[i].custo + c[i].ganho], ['var(--s1)', 'aplicado', c[i].custo], [c[i].ganho < 0 ? 'var(--perda)' : 'var(--lucro)', c[i].ganho < 0 ? 'perda' : 'ganho', c[i].ganho]] : []), formato: x => f.moeda(x), formatoEixo: f.compacto, vazio: 'Faltam preços desta data' })}
    ${semPreco.length ? html`<p class="mini suave" style="margin-top:8px">${semPreco.map(nomeDe).join(', ')} não ${semPreco.length > 1 ? 'têm' : 'tem'} preço antigo e ${semPreco.length > 1 ? 'entram' : 'entra'} pelo custo, sem ganho, em ${mesesSem.map(m => f.mesAno(m).replace('/20', '/')).join(', ')}.</p>` : ''}${antigos.length ? html`<p class="mini suave" style="margin-top:8px">Sem o preço de ${listar(antigos)} no fim do mês, vale o preço real mais próximo.</p>` : ''}${v.caixa.itens.length ? html`<p class="mini suave" style="margin-top:8px">O caixa não entra neste gráfico.</p>` : ''}
    ${tabelaDoGrafico(['Mês', 'Patrimônio', 'Aplicado', 'Ganho ou perda'], ds.map((d, i) => [f.data(d), ...(ok[i] ? [f.moeda(c[i].custo + c[i].ganho), f.moeda(c[i].custo), sinal(c[i].ganho)] : ['—', f.moeda(c[i].custo), '—'])]).reverse())}`;
}
