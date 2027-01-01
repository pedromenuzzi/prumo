import { html, acoes, aviso } from '../ui.js';
import * as f from '../formato.js';
import { estado, lista, mapa, demo, gravarMercado } from '../estado.js';
import { visao, filtro } from '../visao.js';
import { liquidoDoProvento } from '../motor/posicoes.js';
import { hoje, somarMeses, inicioDoMes, meses } from '../datas.js';
import { grupoDe } from '../motor/alocacao.js';
import { grafico, pizza } from '../graficos.js';
import { filtros, boasVindas, quadro, segmentos, tabelaAnual, marcaDe, itemDeLista } from './comum.js';
import { icone } from '../ui.js';
import { TIPOS_PROVENTO } from '../formularios.js';
import { buscarProventos, aReceber } from '../atualizar.js';
import { abrirConferencia } from './importar.js';

export const titulo = 'Proventos';
let limite = 15;
acoes.maisProventos = () => { limite += 200; acoes.redesenhar(); };
const VERSAO = 2; // muda quando a consulta passa a trazer mais: o que estava guardado é refeito
/** Consulta as empresas e guarda a previsão. Pagamento futuro só aparece em “A receber”; o resto passa pela conferência. */
async function consultar() {
  const r = await buscarProventos();
  await gravarMercado({ meta: { anunciados: { versao: VERSAO, em: new Date().toISOString(), propostas: r.propostas, semFonte: r.falhas.filter(x => x.semFonte).map(x => x.id) } } });
  return r;
}
acoes.buscarAnunciados = async (_, el) => {
  if (demo()) return aviso('Na demonstração não há consulta à internet.');
  el.disabled = true; el.textContent = 'Consultando…';
  try {
    const { propostas, falhas } = await consultar(), conferir = propostas.filter(p => !p.erros.length && !(p.destino === 'provento' && p.dados.dataPagamento >= hoje())), erros = falhas.filter(x => !x.semFonte), n = previstos().length;
    if (conferir.length) return abrirConferencia(conferir, { nome: 'Proventos e eventos anunciados', arquivo: 'B3 e brapi.dev', falhas });
    aviso(erros.length ? erros.slice(0, 2).map(x => x.texto).join(' ') : n ? `Atualizado: ${n} ${n === 1 ? 'pagamento' : 'pagamentos'} a receber.` : 'Nenhum pagamento novo nas empresas consultadas.', { erro: Boolean(erros.length) });
  } finally { el.disabled = false; el.textContent = 'Buscar anunciados'; }
};
/** Ao abrir a tela, consulta no máximo duas vezes por dia. */
let procurando = false;
export async function aposMontar() {
  const a = estado.meta.anunciados; if (procurando || demo() || !navigator.onLine || !lista('operacao').length || (a?.versao === VERSAO && Date.now() - new Date(a.em) < 12 * 3600e3)) return;
  procurando = true;
  try { await consultar(); } catch (e) { console.warn('Anunciados:', e.message); } finally { procurando = false; }
}
const previstos = () => (demo() ? [] : aReceber(estado.meta.anunciados?.propostas, lista('provento')));
let modo = 'doze', escolhido = null;
acoes.modoProventos = ({ v }) => { modo = v; escolhido = null; acoes.redesenhar(); };
const FATIAS = 6;

export function montar() {
  const v = visao(); if (v.vazio) return boasVindas();
  const emReais = p => { const a = mapa('ativo').get(p.ativoId), l = liquidoDoProvento(p); return a.moeda === 'BRL' ? l : l * (p.cambio || (v.precos.cambio(a.moeda, p.dataPagamento) ?? (p.status !== 'recebido' ? v.precos.cambioAtual(a.moeda, v.dia) : null))?.valor); };
  const todos = [...lista('provento'), ...previstos()].filter(p => { const a = mapa('ativo').get(p.ativoId); return a && (!filtro.mercado || a.mercado === filtro.mercado) && (!filtro.classe || grupoDe(a.classe) === filtro.classe) && (!filtro.conta || (p.conta ?? '') === filtro.conta); }).map(p => ({ ...p, a: mapa('ativo').get(p.ativoId), brl: emReais(p) }));
  const semFonte = demo() ? [] : (estado.meta.anunciados?.semFonte ?? []).filter(id => v.calc.get(id)?.q > 1e-8).map(id => mapa('ativo').get(id)?.ticker).filter(Boolean);
  // Dividendos do exterior só chegam pelo extrato: a tela diz até quando eles foram registrados.
  const fora = todos.filter(p => p.a.moeda !== 'BRL' && p.status === 'recebido').map(p => p.dataPagamento).sort().at(-1), esperaExterior = !demo() && fora && fora < inicioDoMes(v.dia) && v.posicoes.some(p => p.ativo.moeda !== 'BRL');
  const cabeca = html`${filtros({ periodo: false })}<div class="linha ${todos.length ? 'so-mesa' : ''}"><button class="botao pequeno" data-acao="provento">Novo</button><button class="botao pequeno" data-acao="buscarAnunciados">Buscar anunciados</button><a class="botao pequeno" href="#/importar">Importar</a></div>`;
  if (!todos.length) return html`<div class="pilha">${cabeca}<div class="cartao vazio"><p>Nenhum provento registrado${v.filtrado ? ' com estes filtros' : ''}. A planilha de Movimentação da B3 traz dividendos, JCP e rendimentos já pagos.</p></div></div>`;
  const soma = l => l.reduce((s, p) => s + (Number.isFinite(p.brl) ? p.brl : 0), 0), renda = todos.filter(p => p.status === 'recebido' && p.tipo !== 'amortizacao'), amort = todos.filter(p => p.status === 'recebido' && p.tipo === 'amortizacao'), anunciados = todos.filter(p => p.status === 'anunciado'), estimados = todos.filter(p => p.status === 'estimado');
  const de12 = somarMeses(inicioDoMes(v.dia), -11), doze = renda.filter(p => p.dataPagamento >= de12), mes = p => p.dataPagamento.slice(0, 7), ano = p => p.dataPagamento.slice(0, 4);
  const anos = [...new Set(renda.map(ano))].sort(), futuros = meses(v.dia, somarMeses(inicioDoMes(v.dia), 12)), chave = modo === 'anos' ? ano : mes;
  const eixo = modo === 'anos' ? [...new Set([...anos, ...anunciados.map(ano)])].sort() : modo === 'futuros' ? futuros : meses(de12, v.dia), noEixo = (l, e) => l.filter(p => chave(p) === e);
  const recebido = eixo.map(e => soma(noEixo(renda, e))), aReceber = eixo.map(e => soma(noEixo(anunciados, e))), nome = e => (e.length === 4 ? e : f.mesAno(e));
  const porAtivo = [...doze.reduce((m, p) => m.set(p.a.ticker, (m.get(p.a.ticker) ?? 0) + (p.brl || 0)), new Map())].map(([t, valor]) => ({ nome: t, valor })).sort((a, b) => b.valor - a.valor), total12 = soma(doze), maiores = porAtivo.slice(0, porAtivo.length > FATIAS ? FATIAS - 1 : FATIAS), resto = porAtivo.slice(maiores.length);
  const CORES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'], fatias = [...maiores.map((x, i) => ({ ...x, cor: CORES[i] })), ...(resto.length ? [{ nome: `Outros ${resto.length}`, valor: soma(resto.map(x => ({ brl: x.valor }))), cor: 'var(--neutro)' }] : [])];
  const e = eixo.includes(escolhido) ? escolhido : null, doMes = e ? [...noEixo(anunciados, e), ...noEixo(renda, e)] : [];
  const passados = a => (a === v.dia.slice(0, 4) ? +v.dia.slice(5, 7) : 12), linhas = [...anos].reverse().map(a => { const ms = f.NOMES_MES.map((_, i) => { const m = `${a}-${String(i + 1).padStart(2, '0')}`; return m > v.dia.slice(0, 7) ? null : soma(renda.filter(p => mes(p) === m)); }), t = soma(renda.filter(p => ano(p) === a)); return { ano: a, meses: ms, total: t, media: t / passados(a) }; });
  return html`<div class="pilha">${cabeca}
    <section class="quadros" aria-label="Resumo dos proventos">
      ${quadro('Média por mês', f.moeda(total12 / 12), { ajuda: 'O total dos últimos 12 meses dividido por 12.', itens: [['Últimos', '12 meses']] })}
      ${quadro('Total', f.moeda(total12), { obs: '12 meses', ajuda: 'O que já caiu na conta neste e nos 11 meses anteriores, sem o imposto.|Do investido conta só os proventos das ações que você ainda tem, sobre o que pagou por elas.', itens: [['Do investido', v.custo > 0 ? f.pct(soma(v.posicoes.flatMap(p => p.estado.mantidas.filter(x => x.data >= de12))) / v.custo) : '—']] })}
      ${quadro('Total da carteira', f.moeda(soma(renda)), { itens: [['Desde', renda.length ? f.data(renda.map(p => p.dataPagamento).sort()[0]) : '—'], ...(amort.length ? [['Capital devolvido', f.moeda(soma(amort))]] : [])] })}
      ${quadro('A receber', f.moeda(soma(anunciados)), { ajuda: 'Pagamentos que as empresas já anunciaram, com o imposto do JCP descontado. Só entram nos totais depois de recebidos.', itens: anunciados.length ? [['Pagamentos', anunciados.length], ['Próximo', f.data(anunciados.map(p => p.dataPagamento).sort()[0])]] : [['Anunciados', semFonte.length ? 'nenhum encontrado' : 'nenhum']] })}</section>
    <div class="duas dois-tercos"><section class="cartao"><header><h2>Evolução dos proventos</h2>${segmentos('modoProventos', modo, [['doze', '12 meses'], ['futuros', 'Próximos'], ['anos', 'Por ano']], 'Período do gráfico')}</header>
      ${modo === 'futuros' && !anunciados.length ? html`<div class="vazio"><p>Nenhum pagamento anunciado encontrado. Toque em “Buscar anunciados” para consultar de novo, ou importe a planilha de proventos provisionados da Área do Investidor.</p></div>` : html`${grafico({ tipo: 'colunas', chave: 'proventos', altura: matchMedia('(min-width: 960px)').matches ? 330 : 260, larguraRotulo: 48, rotulo: `Proventos ${modo === 'anos' ? 'por ano' : 'por mês'}, recebidos e a receber`, eixo: eixo.map(x => nome(x).replace('/20', '/')), eixoCompleto: eixo.map(nome), series: [{ nome: 'Recebidos', cor: 'var(--s1)', valores: recebido }, { nome: 'A receber', cor: 'var(--s1-claro)', valores: aReceber }], formato: x => f.moeda(x), formatoEixo: f.compacto, vazio: 'Nada neste período', escolhido: e ? eixo.indexOf(e) : null, aoEscolher: i => { escolhido = eixo[i] === escolhido ? null : eixo[i]; acoes.redesenhar(); } })}
      ${e ? html`<div style="margin-top:14px"><h3>${nome(e)}: ${f.moeda(soma(doMes))}</h3>${doMes.length ? html`<table style="margin-top:6px"><tbody>${doMes.sort((a, b) => b.brl - a.brl).map(p => html`<tr><td><a class="papel" href="#/ativo/${p.a.id}">${p.a.ticker}</a><small>${TIPOS_PROVENTO[p.tipo]}${p.status === 'anunciado' ? ', a receber' : ''}</small></td><td class="nowrap">${f.data(p.dataPagamento)}</td><td class="d">${f.moeda(p.brl)}</td></tr>`)}</tbody></table>` : html`<p class="mini suave">Nada neste período.</p>`}</div>` : html`<p class="mini suave" style="margin-top:8px">Toque em uma barra para ver quem pagou.</p>`}`}${esperaExterior ? html`<p class="mini suave" style="margin-top:8px">Exterior: o último pagamento registrado é de ${f.data(fora)}. Os seguintes entram quando você <a href="#/importar">importar o extrato</a> do mês.</p>` : ''}</section>
      <section class="cartao"><header><h2>Quem pagou em 12 meses</h2></header>${fatias.length ? pizza(fatias, { centro: f.moeda(total12), sub: `${porAtivo.length} ${porAtivo.length === 1 ? 'ativo' : 'ativos'}`, rotulo: 'Proventos dos últimos 12 meses por ativo', chave: 'pizza proventos', valor: x => f.moeda(x.valor), formato: x => f.pct(x.valor / total12, { casas: 1 }) }) : html`<p class="suave">Nada recebido nos últimos 12 meses.</p>`}</section></div>
    ${linhas.length ? html`<section class="cartao"><header><h2>Histórico mensal</h2><p class="mini suave">recebidos, em reais</p></header>${tabelaAnual('prov', linhas, x => f.numero(x, 2, 2), [['Média', l => l.media], ['Total', l => l.total]], x => 5 + 33 * Math.sqrt(x / Math.max(...linhas.flatMap(l => l.meses.filter(Boolean)), 1)))}</section>` : ''}
    ${anunciados.length || semFonte.length ? tabela('A receber', anunciados.sort((x, y) => x.dataPagamento.localeCompare(y.dataPagamento)), v, 'Anunciados pelas empresas. Só entram nos totais depois de recebidos.', semFonte.length ? `Ainda sem consulta: ${semFonte.sort().join(', ')}. Pode haver pagamentos anunciados destes ativos que não aparecem aqui.` : '') : ''}
    <div class="linha so-celular"><button class="botao cresce" data-acao="buscarAnunciados">Buscar anunciados</button><button class="botao cresce" data-acao="provento">Novo provento</button></div>
    ${estimados.length ? tabela('Estimativas', estimados.sort((x, y) => x.dataPagamento.localeCompare(y.dataPagamento)), v, 'Valores que você projetou. Não são garantidos.') : ''}
    ${tabela(`Recebidos (${renda.length + amort.length})`, [...renda, ...amort].sort((x, y) => y.dataPagamento.localeCompare(x.dataPagamento)), v)}</div>`;
}
function tabela(tit, l, v, obs, pe) {
  const comData = l.some(p => p.dataCom), origem = p => p.fonte ? `Anunciado na ${p.fonte}` : p.origem?.arquivo ? `Importado de ${p.origem.arquivo}` : 'Registrado à mão';
  const vencido = p => p.status === 'anunciado' && p.dataPagamento <= v.dia, confirmar = p => (vencido(p) ? html`<button class="botao pequeno" data-acao="confirmarProvento" data-id="${p.id}">Confirmar recebimento</button> ` : ''), temAcao = l.slice(0, limite).some(p => p.id);
  const item = p => html`${itemDeLista({ a: p.a, titulo: p.a.ticker, sub: `${TIPOS_PROVENTO[p.tipo]}${p.status === 'estimado' ? ' (estimativa)' : ''} em ${f.data(p.dataPagamento)}`, valor: f.moeda(p.a.moeda === 'BRL' ? liquidoDoProvento(p) : p.brl), conta: p.imposto ? `${f.moeda(p.valorBruto, p.a.moeda)} − ${f.moeda(p.imposto, p.a.moeda)}` : p.a.moeda === 'BRL' ? '' : f.moeda(liquidoDoProvento(p), p.a.moeda), acao: 'provento', id: p.id, rotulo: `Editar ${p.a.ticker} de ${f.data(p.dataPagamento)}` })}${vencido(p) ? html`<p class="apos-item">${confirmar(p)}</p>` : ''}`;
  const linha = p => html`<tr><td><div class="linha">${marcaDe(p.a)}<span><a class="papel" href="#/ativo/${p.a.id}">${p.a.ticker}</a> ${p.status === 'estimado' ? html`<span class="selo atencao">estimativa</span>` : ''}<small data-dica="${TIPOS_PROVENTO[p.tipo]}|${origem(p)}">${TIPOS_PROVENTO[p.tipo]}</small></span></div></td>
    <td class="nowrap">${f.data(p.dataPagamento)}${vencido(p) ? html`<small>já passou</small>` : ''}</td>${comData ? html`<td class="nowrap">${f.data(p.dataCom)}</td>` : ''}<td class="d">${f.moeda(p.valorBruto, p.a.moeda)}</td><td class="d">${p.imposto ? f.moeda(p.imposto, p.a.moeda) : html`<span class="suave">—</span>`}</td><td class="d"><b>${f.moeda(liquidoDoProvento(p), p.a.moeda)}</b>${p.a.moeda !== 'BRL' ? html`<small>${f.moeda(p.brl)}</small>` : ''}</td>
    ${temAcao ? html`<td class="d">${confirmar(p)}${p.id ? html`<button class="editar" data-acao="provento" data-id="${p.id}" aria-label="Editar ${p.a.ticker} de ${f.data(p.dataPagamento)}">${icone('editar')}</button>` : ''}</td>` : ''}</tr>`;
  return html`<section class="cartao"><header><h2>${tit}</h2>${obs ? html`<p class="mini suave">${obs}</p>` : ''}</header>${l.length ? html`<div class="itens so-celular">${l.slice(0, limite).map(item)}</div><div class="rolagem so-mesa"><table class="densa"><thead><tr><th scope="col">Ativo</th><th scope="col">Pagamento</th>${comData ? html`<th scope="col">Data-com</th>` : ''}<th scope="col" class="d">Bruto</th><th scope="col" class="d">Imposto</th><th scope="col" class="d">Líquido</th>${temAcao ? html`<th scope="col"><span class="so-leitor">Ações</span></th>` : ''}</tr></thead><tbody>${l.slice(0, limite).map(linha)}</tbody></table></div>` : ''}${pe ? html`<p class="mini suave" style="margin-top:10px">${pe}</p>` : ''}${l.length > limite ? html`<button class="botao" data-acao="maisProventos" style="margin-top:14px">Mostrar mais</button>` : ''}</section>`;
}
