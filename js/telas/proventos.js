import { html, acoes, aviso } from '../ui.js';
import * as f from '../formato.js';
import { lista, mapa, demo } from '../estado.js';
import { visao, filtro } from '../visao.js';
import { liquidoDoProvento } from '../motor/posicoes.js';
import { somarMeses, inicioDoMes } from '../datas.js';
import { grafico, tabelaDoGrafico } from '../graficos.js';
import { filtros, bloco, barras, boasVindas } from './comum.js';
import { TIPOS_PROVENTO } from '../formularios.js';
import { buscarProventos } from '../atualizar.js';
import { abrirConferencia } from './importar.js';

export const titulo = 'Proventos';
let ano = null, limite = 60;
acoes.anoProventos = ({ v }) => { ano = v; acoes.redesenhar(); };
acoes.maisProventos = () => { limite += 200; acoes.redesenhar(); };
acoes.buscarAnunciados = async (_, el) => {
  if (demo()) return aviso('Na demonstração não há consulta à internet.');
  el.disabled = true; el.textContent = 'Consultando…';
  try {
    const { propostas, falhas } = await buscarProventos();
    if (propostas.length) return abrirConferencia(propostas, { nome: 'Proventos e eventos da brapi.dev', arquivo: 'brapi.dev', falhas });
    aviso(falhas.length ? falhas.slice(0, 2).map(x => x.texto).join(' ') : 'Nenhum provento ou evento novo para os seus ativos.', { erro: Boolean(falhas.length) });
  } finally { el.disabled = false; el.textContent = 'Buscar anunciados'; }
};
const CORES = { dividendo: 'var(--s1)', jcp: 'var(--s2)', rendimento: 'var(--s3)', outro: 'var(--s4)' };

export function montar() {
  const v = visao(); if (v.vazio) return boasVindas();
  const emReais = p => { const a = mapa('ativo').get(p.ativoId), l = liquidoDoProvento(p); return a.moeda === 'BRL' ? l : l * (p.cambio || (v.precos.cambio(a.moeda, p.dataPagamento) ?? (p.status !== 'recebido' ? v.precos.cambioAtual(a.moeda, v.dia) : null))?.valor); };
  const todos = lista('provento').filter(p => { const a = mapa('ativo').get(p.ativoId); return a && (!filtro.mercado || a.mercado === filtro.mercado) && (!filtro.classe || a.classe === filtro.classe) && (!filtro.conta || (p.conta ?? '') === filtro.conta); }).map(p => ({ ...p, a: mapa('ativo').get(p.ativoId), brl: emReais(p) }));
  const cabeca = html`${filtros({ periodo: false })}<div class="linha"><button class="botao pequeno" data-acao="provento">Novo provento</button><button class="botao pequeno" data-acao="buscarAnunciados">Buscar anunciados</button><a class="botao pequeno" href="#/importar">Importar</a></div>`;
  if (!todos.length) return html`<div class="pilha">${cabeca}<div class="cartao vazio"><p>Nenhum provento registrado${v.filtrado ? ' com estes filtros' : ''}. A planilha de Movimentação da B3 traz dividendos, JCP e rendimentos já pagos.</p></div></div>`;
  const soma = l => l.reduce((s, p) => s + (Number.isFinite(p.brl) ? p.brl : 0), 0), renda = todos.filter(p => p.status === 'recebido' && p.tipo !== 'amortizacao'), amort = todos.filter(p => p.status === 'recebido' && p.tipo === 'amortizacao'), anunciados = todos.filter(p => p.status === 'anunciado'), estimados = todos.filter(p => p.status === 'estimado');
  const anos = [...new Set(renda.map(p => p.dataPagamento.slice(0, 4)))].sort().reverse(), a = ano && (ano === 'todos' || anos.includes(ano)) ? ano : anos.includes(v.dia.slice(0, 4)) ? v.dia.slice(0, 4) : anos[0] ?? 'todos';
  const doAno = a === 'todos' ? renda : renda.filter(p => p.dataPagamento.startsWith(a)), de12 = somarMeses(inicioDoMes(v.dia), -11), doze = renda.filter(p => p.dataPagamento >= de12);
  const porChave = (l, k) => { const m = new Map(); for (const p of l) m.set(k(p), (m.get(k(p)) ?? 0) + (p.brl || 0)); const t = soma(l); return [...m].map(([nome, valor]) => ({ nome, valor, parte: t ? valor / t : 0 })).sort((x, y) => y.valor - x.valor); };
  const eixo = a === 'todos' ? [...anos].reverse() : Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}`), chaveTipo = p => (CORES[p.tipo] ? p.tipo : 'outro');
  const series = Object.keys(CORES).map(t => ({ nome: { dividendo: 'Dividendos', jcp: 'JCP', rendimento: 'Rendimentos', outro: 'Outros' }[t], cor: CORES[t], valores: eixo.map(e => soma(doAno.filter(p => chaveTipo(p) === t && p.dataPagamento.startsWith(e)))) })).filter(s => s.valores.some(Boolean)), totais = eixo.map((_, i) => series.reduce((s, x) => s + x.valores[i], 0)), nomeEixo = e => (e.length === 4 ? e : f.mesAno(e)), mesesPassados = a === v.dia.slice(0, 4) ? +v.dia.slice(5, 7) : 12;
  return html`<div class="pilha">${cabeca}
    <dl class="blocos">${bloco('Total recebido', f.moeda(soma(renda)), { sub: 'líquido, desde o início' })}${bloco('Últimos 12 meses', f.moeda(soma(doze)), { sub: `${f.moeda(soma(doze) / 12)} por mês, em média` })}${bloco('Anunciado, a receber', f.moeda(soma(anunciados)), { sub: 'pode mudar até o pagamento' })}${estimados.length ? bloco('Estimativas suas', f.moeda(soma(estimados)), { sub: 'não garantidas' }) : ''}${amort.length ? bloco('Capital devolvido', f.moeda(soma(amort)), { sub: 'amortizações, fora da renda' }) : ''}</dl>
    ${renda.length ? html`<section class="cartao"><header><h2>Recebidos ${a === 'todos' ? 'por ano' : `em ${a}`}: ${f.moeda(soma(doAno))}</h2>${a !== 'todos' ? html`<p class="mini suave">${f.moeda(soma(doAno) / mesesPassados)} por mês</p>` : ''}</header>
      <div class="segmentos" role="group" aria-label="Ano" style="margin-bottom:14px">${[...anos.slice(0, 6), ...(anos.length > 1 ? ['todos'] : [])].map(x => html`<button data-acao="anoProventos" data-v="${x}" aria-pressed="${String(x === a)}">${x === 'todos' ? 'Todos' : x}</button>`)}</div>
      ${grafico({ tipo: 'colunas', rotulo: `Proventos recebidos ${a === 'todos' ? 'por ano' : `por mês em ${a}`}, por tipo`, eixo: eixo.map(e => (e.length === 4 ? e : f.NOMES_MES[+e.slice(5) - 1])), eixoCompleto: eixo.map((e, i) => `${nomeEixo(e)}: ${f.moeda(totais[i])}`), larguraRotulo: 34, series, formato: x => f.moeda(x), formatoEixo: f.compacto, vazio: 'Nada recebido' })}
      ${tabelaDoGrafico([a === 'todos' ? 'Ano' : 'Mês', ...series.map(s => s.nome), 'Total'], eixo.map((e, i) => [nomeEixo(e), ...series.map(s => f.moeda(s.valores[i])), f.moeda(totais[i])]))}</section>
    <div class="duas"><section class="cartao"><header><h2>Por ativo</h2><p class="mini suave">${a === 'todos' ? 'desde o início' : a}</p></header>${barras(porChave(doAno, p => p.a.ticker), { formato: x => f.moeda(x.valor) })}</section><section class="cartao"><header><h2>Por tipo</h2><p class="mini suave">${a === 'todos' ? 'desde o início' : a}</p></header>${barras(porChave(doAno, p => TIPOS_PROVENTO[p.tipo]), { formato: x => `${f.moeda(x.valor)} · ${f.pct(x.parte, { casas: 0 })}` })}</section></div>` : ''}
    ${anunciados.length ? tabela('Anunciados pelas empresas', anunciados.sort((x, y) => x.dataPagamento.localeCompare(y.dataPagamento)), v, 'Ainda não recebidos: não entram na rentabilidade nem nos totais.') : ''}
    ${estimados.length ? tabela('Estimativas', estimados.sort((x, y) => x.dataPagamento.localeCompare(y.dataPagamento)), v, 'Valores que você projetou. Não são garantidos.') : ''}
    ${tabela(`Recebidos (${renda.length + amort.length})`, [...renda, ...amort].filter(p => a === 'todos' || p.dataPagamento.startsWith(a)).sort((x, y) => y.dataPagamento.localeCompare(x.dataPagamento)), v)}</div>`;
}
const tabela = (tit, l, v, obs) => html`<section class="cartao"><header><h2>${tit}</h2>${obs ? html`<p class="mini suave">${obs}</p>` : ''}</header><div class="rolagem"><table class="fichas"><thead><tr><th scope="col">Ativo</th><th scope="col">Pagamento</th><th scope="col">Data-com</th><th scope="col" class="d">Bruto</th><th scope="col" class="d">Imposto</th><th scope="col" class="d">Líquido</th><th scope="col"><span class="so-leitor">Ações</span></th></tr></thead><tbody>${l.slice(0, limite).map(p => html`<tr><td class="largo sem-r"><a class="papel" href="#/ativo/${p.a.id}">${p.a.ticker}</a> ${p.status === 'estimado' ? html`<span class="selo atencao">estimativa</span>` : ''}<small>${TIPOS_PROVENTO[p.tipo]}${p.fonte ? ` · ${p.fonte}` : p.origem?.arquivo ? ` · ${p.origem.arquivo}` : ''}</small></td><td data-r="Pagamento" class="nowrap">${f.data(p.dataPagamento)}${p.status === 'anunciado' && p.dataPagamento <= v.dia ? html`<small>já passou</small>` : ''}</td><td data-r="Data-com" class="nowrap">${f.data(p.dataCom)}</td><td class="d" data-r="Bruto">${f.moeda(p.valorBruto, p.a.moeda)}</td><td class="d" data-r="Imposto">${f.moeda(p.imposto || 0, p.a.moeda)}</td><td class="d" data-r="Líquido">${f.moeda(liquidoDoProvento(p), p.a.moeda)}${p.a.moeda !== 'BRL' ? html`<small>${f.moeda(p.brl)}</small>` : ''}</td><td class="d todo">${p.status === 'anunciado' && p.dataPagamento <= v.dia ? html`<button class="botao pequeno" data-acao="confirmarProvento" data-id="${p.id}">Confirmar recebimento</button> ` : ''}<button class="link mini" data-acao="provento" data-id="${p.id}">Editar</button></td></tr>`)}</tbody></table></div>${l.length > limite ? html`<button class="botao" data-acao="maisProventos">Mostrar mais</button>` : ''}</section>`;
