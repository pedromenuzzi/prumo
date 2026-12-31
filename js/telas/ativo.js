import { html, acoes, cls, nota } from '../ui.js';
import * as f from '../formato.js';
import { visao, posicao, inicioDoPeriodo, doGrupo, PERIODOS } from '../visao.js';
import { mapa, lista, apagarPonto, estado } from '../estado.js';
import { ultimaSessao } from '../motor/rentabilidade.js';
import { CLASSES, MERCADOS, SEM_DADO } from '../motor/alocacao.js';
import { FONTES } from '../motor/precos.js';
import { grafico, tabelaDoGrafico } from '../graficos.js';
import { bloco, origemDaCotacao, seloFrescor, variacao } from './comum.js';
import { datasDoGrafico } from './painel.js';
import { TIPOS_PROVENTO } from '../formularios.js';
import { liquidoDoProvento } from '../motor/posicoes.js';
import { diasEntre } from '../datas.js';

const id = p => decodeURIComponent(p.join('/'));
export const titulo = p => mapa('ativo').get(id(p))?.ticker ?? 'Ativo';
export const voltar = '#/posicoes';

export function montar(params) {
  const a = mapa('ativo').get(id(params));
  if (!a) return html`<div class="cartao vazio"><p>Este ativo não está na sua carteira.</p><a class="botao" href="#/posicoes">Ver posições</a></div>`;
  const v = visao({}), e = v.calc.get(a.id), cod = a.moeda, fora = cod !== 'BRL';
  if (!e) return html`<div class="cartao vazio"><p>${a.ticker} está cadastrado, mas ainda não tem operações.</p><button class="botao primario" data-acao="operacao" data-ativo="${a.id}">Registrar compra</button></div>`;
  const p = posicao(e, v.precos, v.dia), s = ultimaSessao([e], v.precos, v.dia);
  const rent = [['Última sessão', { twr: { valor: s.valor }, mwr: { valor: null }, resultado: s.resultado }], ...['mes', 'ano', 'a1', 'inicio'].map(k => [PERIODOS[k], doGrupo(v, [e], inicioDoPeriodo(k, v.dia))])], aprox = rent.some(([, r]) => r?.antigos?.length);
  const provs = lista('provento').filter(x => x.ativoId === a.id).sort((x, y) => y.dataPagamento.localeCompare(x.dataPagamento)), manuais = Object.entries(estado.series.get(a.id)?.pontos ?? {}).filter(([, x]) => x[1] === 'manual').reverse();
  return html`<div class="pilha">
    <div class="linha entre"><p class="suave cresce">${a.nome}<br><span class="mini">${[...new Set([CLASSES[a.classe], MERCADOS[a.mercado]])].join(' · ')} · ${a.setor || `Setor ${SEM_DADO.toLowerCase()}`} · ${a.pais || `País ${SEM_DADO.toLowerCase()}`}</span></p>
      <div class="linha"><button class="botao pequeno" data-acao="operacao" data-ativo="${a.id}" data-tipo="compra">Comprar</button><button class="botao pequeno" data-acao="operacao" data-ativo="${a.id}" data-tipo="venda">Vender</button><button class="botao pequeno" data-acao="evento" data-ativo="${a.id}">Evento</button><button class="botao pequeno" data-acao="provento" data-ativo="${a.id}">Provento</button><button class="botao pequeno" data-acao="editarAtivo" data-id="${a.id}">Editar cadastro</button></div></div>
    ${a.incompleto ? nota(html`<p>Nome e classe deste ativo ainda são um palpite, porque a fonte não o reconheceu. <button class="link" data-acao="editarAtivo" data-id="${a.id}">Conferir cadastro</button></p>`, 'alerta') : ''}
    ${e.alertas.length ? nota(e.alertas.map(x => html`<p>${x.texto}</p>`), 'alerta') : ''}
    <dl class="blocos">
      ${bloco('Quantidade', f.quantidade(p.q))}
      ${bloco('Preço médio', f.preco(p.pm, cod), { sub: fora ? `${f.preco(p.pmBRL)} em reais` : null })}
      ${bloco('Cotação atual', html`${f.preco(p.preco ?? null, cod)} ${seloFrescor(p)}`, { sub: fora && p.fx && p.preco != null ? `${f.preco(p.preco * p.fx.valor)} em reais` : null })}
      ${bloco('Cotação × preço médio', p.difPM == null ? '—' : f.pct(p.difPMPct, { sinal: true }), { cor: p.difPM, sub: p.difPM == null ? null : `${f.moeda(p.difPM, cod, { sinal: true })} por unidade`, subCor: p.difPM })}
      ${bloco('Custo da posição', f.moeda(p.custo, cod), { sub: fora ? `${f.moeda(p.custoBRL)} em reais` : null })}
      ${bloco('Valor de mercado', f.moeda(p.valor, cod), { sub: fora ? `${f.moeda(p.valorBRL)} em reais` : null })}
      ${bloco('Valorização não realizada', f.moeda(p.ganhoBRL, 'BRL', { sinal: true }), { cor: p.ganhoBRL, sub: p.ganhoBRLPct == null ? null : f.pct(p.ganhoBRLPct, { sinal: true }), subCor: p.ganhoBRL })}
      ${bloco('Realizado em vendas', f.moeda(e.realizadoBRL, 'BRL', { sinal: true }), { cor: e.realizadoBRL })}
      ${bloco('Proventos recebidos', f.moeda(e.proventosBRL), { sub: e.custoBRL > 0 && e.proventosBRL ? `${f.pct(e.proventosBRL / e.custoBRL)} do custo atual` : null })}
    </dl>
    <p class="mini suave">Cotação: ${origemDaCotacao(p)}${fora ? ` Câmbio ${cod}/BRL: ${p.fx ? `${f.numero(p.fx.valor, 4, 4)}, ${FONTES[p.fx.fonte] ?? p.fx.fonte}, de ${f.data(p.fx.data)}.` : 'indisponível.'}` : ''} <button class="link" data-acao="informarPreco" data-id="${a.id}">Informar preço</button></p>
    ${a.mercado === 'TD' ? html`<p class="mini suave">Valor bruto, pelo preço de resgate que o Tesouro publica na manhã do dia útil seguinte. O imposto de renda e a taxa de custódia não estão descontados.</p>` : ''}
    ${fora && p.efeitoCambio != null ? html`<section class="cartao"><header><h2>Preço ou câmbio?</h2></header><p>Dos ${f.moeda(p.ganhoBRL, 'BRL', { sinal: true })} de valorização, ${variacao(p.efeitoPreco, f.moeda(p.efeitoPreco, 'BRL', { sinal: true }))} vêm do preço em ${cod} e ${variacao(p.efeitoCambio, f.moeda(p.efeitoCambio, 'BRL', { sinal: true }))} da variação do câmbio sobre o que você pagou.</p></section>` : ''}
    <section class="cartao"><header><h2>Rentabilidade individual, em reais</h2></header><div class="rolagem"><table><thead><tr><th scope="col">Período</th><th scope="col" class="d">Por cotas</th><th scope="col" class="d">Pelo dinheiro</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>${rent.map(([n, r]) => html`<tr><td>${n}</td><td class="d ${cls(r?.twr.valor)}">${f.pct(r?.twr.valor, { sinal: true })}</td><td class="d ${cls(r?.mwr.valor)}">${f.pct(r?.mwr.valor, { sinal: true })}</td><td class="d ${cls(r?.resultado)}">${f.moeda(r?.resultado, 'BRL', { sinal: true })}</td></tr>`)}</tbody></table></div><p class="mini suave" style="margin-top:9px">Inclui vendas, proventos recebidos, taxas e câmbio. ${aprox ? 'Este ativo não tem preço de todos os dias: quando falta, vale o preço real mais próximo, e o resultado é aproximado.' : 'Um traço indica que falta fechamento para calcular.'} <a href="#/metodos">Entenda a diferença</a></p></section>
    ${historicoDePreco(a, e, p, v)}
    <section class="cartao"><header><h2>Como chegamos ao preço médio</h2></header><div class="rolagem"><table class="fichas"><thead><tr><th scope="col">Data</th><th scope="col">O que aconteceu</th><th scope="col" class="d">Quantidade</th><th scope="col" class="d">Preço médio</th><th scope="col" class="d">Resultado</th></tr></thead><tbody>${[...e.passos].reverse().map(x => html`<tr><td data-r="Data" class="nowrap">${f.data(x.data)}</td><td class="largo sem-r">${x.texto} ${x.id ? html`<button class="link mini" data-acao="${mapa('operacao').has(x.id) ? 'operacao' : mapa('evento').has(x.id) ? 'evento' : 'provento'}" data-id="${x.id}">Editar</button>` : ''}</td><td class="d" data-r="Quantidade">${f.quantidade(x.q)}</td><td class="d" data-r="Preço médio">${f.preco(x.pm, cod)}</td><td class="d ${cls(x.resultado)}" data-r="Resultado">${x.resultado == null ? '' : f.moeda(x.resultado, cod, { sinal: true })}</td></tr>`)}</tbody></table></div></section>
    ${provs.length ? html`<section class="cartao"><header><h2>Proventos</h2></header><div class="rolagem"><table><thead><tr><th scope="col">Pagamento</th><th scope="col">Tipo</th><th scope="col" class="d">Líquido</th><th scope="col"><span class="so-leitor">Ações</span></th></tr></thead><tbody>${provs.map(x => html`<tr><td class="nowrap">${f.data(x.dataPagamento)}</td><td>${TIPOS_PROVENTO[x.tipo]}${x.status !== 'recebido' ? html` <span class="selo info">${x.status}</span>` : ''}</td><td class="d">${f.moeda(liquidoDoProvento(x), cod)}</td><td class="d"><button class="link mini" data-acao="provento" data-id="${x.id}">Editar</button></td></tr>`)}</tbody></table></div></section>` : ''}
    ${manuais.length ? html`<details class="cartao"><summary>Preços informados por você (${manuais.length})</summary><table><tbody>${manuais.map(([d, x]) => html`<tr><td>${f.data(d)}</td><td class="d">${f.preco(x[0], cod)}</td><td class="d"><button class="link mini" data-acao="apagarPreco" data-id="${a.id}" data-data="${d}">Apagar</button></td></tr>`)}</tbody></table></details>` : ''}</div>`;
}
acoes.apagarPreco = ({ id: i, data }) => apagarPonto(i, data);

function historicoDePreco(a, e, p, v) {
  const de = e.linha[0]?.data; if (!de || de === v.dia) return '';
  const ds = datasDoGrafico(de, v.dia), valores = ds.map(d => { const x = d === v.dia ? p.cot : v.precos.em(a.id, d); return x ? x.valor / v.precos.fator(a.id, d, v.dia) : null; });
  if (valores.filter(x => x != null).length < 3) return html`<p class="mini suave">Sem histórico de preços suficiente para o gráfico. <a href="#/ajustes/precos">Buscar ou importar histórico</a></p>`;
  return html`<section class="cartao"><header><h2>Preço desde a primeira compra</h2></header>${grafico({ tipo: 'linhas', rotulo: `Preço de ${a.ticker} desde ${f.data(de)}`, eixo: ds.map(d => (diasEntre(ds[0], v.dia) > 100 ? f.mesAno(d).replace('/20', '/') : f.data(d).slice(0, 5))), eixoCompleto: ds.map(f.data), series: [{ nome: a.ticker, cor: 'var(--s1)', valores }], ref: p.pm ? { valor: p.pm, nome: `Preço médio ${f.preco(p.pm, a.moeda)}` } : null, formato: x => f.preco(x, a.moeda), formatoEixo: x => f.numero(x, 2) })}<p class="mini suave">Preços na escala atual, ajustados pelos eventos que você registrou.</p>${tabelaDoGrafico(['Data', 'Preço'], ds.map((d, i) => [f.data(d), f.preco(valores[i], a.moeda)]).reverse())}</section>`;
}
