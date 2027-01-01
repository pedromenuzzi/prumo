import { FOLGA } from '../motor/rentabilidade.js';
import { html, acoes, cls, nota, icone, folha } from '../ui.js';
import { estado, lista, demo, preferencias } from '../estado.js';
import { filtro, PERIODOS, contas, nomeDe, corDe } from '../visao.js';
import { CLASSES, MERCADOS, grupoDe } from '../motor/alocacao.js';
import { FONTES } from '../motor/precos.js';
import * as f from '../formato.js';
import { sabeTocar, sistemaReduz, escolhaDeMovimento, escolherMovimento } from '../animacao.js';

/** Uma linha de filtros que vale para tudo o que está abaixo dela, em todas as telas. */
export function filtros({ periodo = true } = {}) {
  const usados = t => [...new Set(lista('ativo').map(a => a[t]))];
  const sel = (nome, rotulo, opcoes, padrao = '') => html`<label><span class="so-leitor">${rotulo}</span><select data-acao="filtrar" name="${nome}" class="${filtro[nome] !== padrao ? 'ativo' : ''}">${opcoes.map(([v, t]) => html`<option value="${v}" ${v === filtro[nome] ? html`selected` : ''}>${t}</option>`)}</select></label>`;
  return html`<div class="filtros da-tela ${filtro.mercado || filtro.classe || filtro.conta ? 'ligados' : ''}" role="group" aria-label="Filtros">
    ${periodo ? sel('periodo', 'Período', Object.entries(PERIODOS), 'a1') : ''}
    ${sel('mercado', 'Mercado', [['', 'Todos os mercados'], ...usados('mercado').map(m => [m, MERCADOS[m]])])}
    ${sel('classe', 'Classe', [['', 'Todas as classes'], ...[...new Set(usados('classe').map(grupoDe))].map(c => [c, CLASSES[c]])])}
    ${sel('conta', 'Corretora', [['', 'Todas as corretoras'], ...contas().map(c => [c, c])])}
    ${filtro.mercado || filtro.classe || filtro.conta ? html`<button class="botao pequeno" data-acao="limparFiltros">Limpar</button>` : ''}</div>`;
}
acoes.filtrar = (_, el) => { filtro[el.name] = el.value; acoes.redesenhar(); };
/** No celular, os filtros abrem em uma folha; a linha só fica na tela quando algum está ligado. */
acoes.abrirFiltros = () => {
  const usados = t => [...new Set(lista('ativo').map(a => a[t]))], sel = (nome, rotulo, opcoes) => html`<label class="campo"><span>${rotulo}</span><select name="${nome}">${opcoes.map(([v, t]) => html`<option value="${v}" ${v === filtro[nome] ? html`selected` : ''}>${t}</option>`)}</select></label>`;
  folha({ titulo: 'Filtrar', salvar: 'Aplicar', perguntar: false, excluir: filtro.mercado || filtro.classe || filtro.conta ? 'Limpar' : null, aoExcluir: () => acoes.limparFiltros(), aoSalvar: d => { Object.assign(filtro, d); acoes.redesenhar(); },
    corpo: html`${sel('mercado', 'Mercado', [['', 'Todos'], ...usados('mercado').map(m => [m, MERCADOS[m]])])}${sel('classe', 'Classe', [['', 'Todas'], ...[...new Set(usados('classe').map(grupoDe))].map(c => [c, CLASSES[c]])])}${sel('conta', 'Corretora', [['', 'Todas'], ...contas().map(c => [c, c])])}` });
};
acoes.limparFiltros = () => { Object.assign(filtro, { mercado: '', classe: '', conta: '' }); acoes.redesenhar(); };

export const variacao = (v, texto) => html`<span class="${cls(v)}">${texto ?? f.pct(v, { sinal: true })}</span>`;
export const bloco = (rotulo, valor, { sub, cor, subCor } = {}) => html`<div class="bloco"><dt>${rotulo}</dt><dd class="${cor == null ? '' : cls(cor)}">${valor}${sub ? html`<small class="${subCor == null ? '' : cls(subCor)}">${sub}</small>` : ''}</dd></div>`;

/** No toque não há mouse: ensina uma vez que as porcentagens abrem o valor em reais. */
export const conviteToque = () => (sabeTocar() ? '' : html`<p class="mini suave convite-toque">Toque em uma porcentagem para ver quanto ela dá em reais.</p>`);
/** O iPhone pode pedir menos movimento em todos os apps. Sem avisar, pareceria que as animações quebraram. */
export const avisoDeMovimento = () => (!sistemaReduz() || escolhaDeMovimento() ? '' : html`<div class="cartao convite"><p><b>As animações estão desligadas.</b> Este aparelho está com “Reduzir movimento” ligado, e o Prumo respeita esse ajuste.</p><div class="linha"><button class="botao pequeno primario" data-acao="movimento" data-v="sim">Animar no Prumo</button><button class="botao pequeno" data-acao="movimento" data-v="nao">Deixar assim</button></div></div>`);
acoes.movimento = ({ v }) => { escolherMovimento(v === 'auto' ? null : v); acoes.redesenhar(); };

/** Botão de informação: explica um número com uma dica, no mouse, no toque e no teclado. */
export const botaoAjuda = (titulo, texto) => html`<button type="button" class="ajuda" aria-label="O que é ${titulo.toLowerCase()}" data-dica="${titulo}|${texto}">${icone('info')}</button>`;
/** Logo da empresa, se ele existe e você não os desligou; senão, as iniciais na cor do ativo. */
export function marcaDe(a, tamanho = '') {
  const img = preferencias().logos !== false && !demo() ? estado.meta.logos?.[a.ticker]?.img : null;
  return img ? html`<img class="marca-ativo logo ${tamanho}" src="${img}" alt="" width="34" height="34" loading="lazy">` : html`<span class="marca-ativo ${tamanho}" style="--cor:${corDe('ativo', a.ticker)}" aria-hidden="true">${a.mercado === 'TD' ? 'TD' : a.ticker.slice(0, 2)}</span>`;
}
/** Linha compacta para o celular: título e detalhe à esquerda, valor e conta à direita. Com `acao`, a linha inteira é um botão. */
export function itemDeLista({ a, titulo, sub, valor, conta, acao, id, rotulo }) {
  const miolo = html`${a ? marcaDe(a) : ''}<span class="texto"><b>${titulo}</b><small>${sub}</small></span><span class="numeros"><b>${valor}</b>${conta ? html`<small>${conta}</small>` : ''}</span>`;
  return id ? html`<button type="button" class="item" data-acao="${acao}" data-id="${id}" aria-label="${rotulo}">${miolo}</button>` : html`<div class="item">${miolo}</div>`;
}
/** Uma linha de dica: rótulo, valor e cor conforme o sinal. */
export const itemDica = (rotulo, valor, moeda = 'BRL') => `${rotulo}::${f.moeda(valor, moeda, { sinal: true })}::${cls(valor)}`;

/** Quadro de resumo: um número grande e, embaixo, de onde ele vem. */
export const quadro = (titulo, valor, { cor, itens = [], extra = '', obs, ajuda } = {}) => html`<article class="quadro"><h2>${titulo}${obs ? html` <small>${obs}</small>` : ''}</h2>${ajuda ? botaoAjuda(titulo, ajuda) : ''}${valor == null ? '' : html`<p class="grande ${cor == null ? '' : cls(cor)}" style="--n:${String(valor).length}">${valor}</p>`}${extra}${itens.length ? html`<dl>${itens.map(([r, x, c]) => html`<div><dt>${r}</dt><dd class="${c == null ? '' : cls(c)}">${x}</dd></div>`)}</dl>` : ''}</article>`;
/** Variação em destaque. `cheia` é a versão colorida, usada para a rentabilidade. */
export const pilula = (v, { cheia = false, texto, dica } = {}) => (v == null ? html`<span class="suave">—</span>` : html`<span class="pilula ${cheia ? 'cheia' : ''} ${cls(v)}" ${dica ? html`data-dica="${dica}"` : ''}>${texto ?? f.pct(v, { sinal: true })}</span>`);
/** Anos nas linhas e meses nas colunas. `extras` são as colunas finais: [título, valor da linha]. `calor` diz a força do fundo de cada mês, de 0 a 100. */
const anoAberto = {};
acoes.anoDaTabela = ({ v }) => { const [id, ano] = v.split('|'); anoAberto[id] = ano; acoes.redesenhar(); };
/** O mesmo que a tabela anual, para o celular: um ano por vez, com os doze meses à vista. */
function calendario(id, linhas, formato, extras, calor) {
  const l = linhas.find(x => x.ano === anoAberto[id]) ?? linhas[0];
  return html`<div class="so-celular">${linhas.length > 1 ? segmentos('anoDaTabela', `${id}|${l.ano}`, linhas.map(x => [`${id}|${x.ano}`, x.ano]), 'Ano') : ''}
    <div class="calendario" data-entra="calendario ${id} ${l.ano}">${l.meses.map((x, i) => html`<div class="${x == null || x === 0 ? 'vazio-mes' : cls(x)}" style="--k:${x ? calor(x) : 0}%;--i:${i}"><small>${f.NOMES_MES[i]}</small><b>${x == null ? '–' : formato(x)}</b></div>`)}</div>
    <dl class="resumo-ano">${extras.map(([t, g]) => html`<div><dt>${t}</dt><dd class="${calor.sinal ? cls(g(l)) : ''}">${g(l) == null ? '—' : formato(g(l))}</dd></div>`)}</dl></div>`;
}
export const tabelaAnual = (id, linhas, formato, extras, calor) => html`${calendario(id, linhas, formato, extras, calor)}<div class="rolagem so-mesa"><table class="anual"><thead><tr><th scope="col">Ano</th>${f.NOMES_MES.map(m => html`<th scope="col" class="d">${m}</th>`)}${extras.map(([t, , curto]) => html`<th scope="col" class="d">${curto ?? t}</th>`)}</tr></thead><tbody>${linhas.map(l => html`<tr><td>${l.ano}</td>${l.meses.map(x => html`<td class="d">${x == null || (calor && x === 0) ? html`<span class="suave">–</span>` : calor ? html`<span class="calor ${cls(x)}" style="--k:${calor(x)}%">${formato(x)}</span>` : formato(x)}</td>`)}${extras.map(([, de]) => html`<td class="d soma">${de(l) == null ? '–' : formato(de(l))}</td>`)}</tr>`)}</tbody></table></div>`;
export const segmentos = (acao, atual, opcoes, rotulo) => html`<div class="segmentos" role="group" aria-label="${rotulo}">${opcoes.map(([k, t]) => html`<button data-acao="${acao}" data-v="${k}" aria-pressed="${String(k === atual)}">${t}</button>`)}</div>`;

export const barras = (itens, { formato = x => f.pct(x.parte, { casas: 1 }), max = Math.max(...itens.map(i => i.parte)), neutras = [] } = {}) => html`<div class="barras" data-entra="barras|${itens[0]?.nome}">${itens.map(i => html`<div class="barra ${neutras.includes(i.nome) ? 'neutra' : ''}"><div class="rot"><span>${i.nome}</span><span class="num nowrap">${formato(i)}</span></div><div class="trilho"><div class="cheio" style="width:${(max > 0 ? Math.max(0, i.parte / max) * 100 : 0).toFixed(2)}%"></div></div></div>`)}</div>`;

/** Data e fonte de uma cotação, sempre por extenso. */
export function origemDaCotacao(p) {
  const { cot, frescor } = p;
  if (!cot) return 'Sem cotação. Atualize ou informe o preço.';
  const fonte = FONTES[cot.fonte] ?? cot.fonte;
  if (cot.fonte === 'lista') return `${fonte}, consultada em ${f.dataHora(cot.consultadoEm)}. A fonte não informa a hora do negócio; pregão de ${f.data(cot.referencia)}.${frescor.nivel === 'atrasada' ? ` ${frescor.texto}.` : ''}`;
  return `${fonte}, ${cot.dataHora ? `negócio de ${f.dataHora(cot.dataHora)}` : `preço de ${f.data(cot.referencia)}`}.${frescor.nivel === 'atrasada' ? ` ${frescor.texto}.` : ''}`;
}
export const seloFrescor = p => (p.frescor.nivel === 'ok' ? '' : html`<span class="selo ${p.frescor.nivel === 'sem' ? 'erro' : 'atencao'}">${p.frescor.nivel === 'sem' ? 'sem cotação' : 'atrasada'}</span>`);

export function explicarFalta(faltando) {
  const porId = new Map(); for (const x of faltando) (porId.get(x.id) ?? porId.set(x.id, []).get(x.id)).push(x.data);
  const itens = [...porId].map(([id, ds]) => `${nomeDe(id)} (${ds.slice(0, 3).map(f.data).join(', ')}${ds.length > 3 ? ` e mais ${ds.length - 3} ${ds.length === 4 ? 'data' : 'datas'}` : ''})`);
  return itens.length > 6 ? `${itens.slice(0, 6).join('; ')} e mais ${itens.length - 6} ativos` : itens.join('; ');
}
export const listar = ids => { const n = ids.map(nomeDe); return n.length > 3 ? `${n.slice(0, 2).join(', ')} e mais ${n.length - 2}` : n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0]; };
/** "sem AAAA3" ou "BBBB4 aproximado": acompanha todo número em que faltaram fechamentos. */
export const ressalva = p => (p.fora.length ? `sem ${listar(p.fora)}` : `${listar(p.antigos)} ${p.antigos.length > 1 ? 'aproximados' : 'aproximado'}`);
/** A mesma ressalva, por extenso. */
export const explicarRessalva = p => [p.antigos.length ? `${listar(p.antigos)} não ${p.antigos.length > 1 ? 'têm' : 'tem'} preço de todos os dias. Quando falta, vale o preço real mais próximo, a até ${FOLGA} dias; no começo do período, a até um quarto dele.` : '', p.fora.length ? `A conta não inclui ${listar(p.fora)}, por falta de preços antigos. O que ficou de fora chegou a ${f.pct(p.parte, { casas: 0 })} do custo.` : ''].filter(Boolean).join(' ');
export const textoAtualizacao = () => (demo() ? 'Cotações fictícias' : estado.meta.atualizacao ? `Atualizado em ${f.dataHora(estado.meta.atualizacao.em)}` : 'Cotações ainda não consultadas');

export const boasVindas = () => html`<div class="cartao vazio">${icone('carteira')}<h2>Sua carteira começa aqui</h2><p>Importe a planilha de Negociação da Área do Investidor da B3 ou registre a primeira compra. Os dados ficam gravados neste aparelho.</p>
  <div class="linha" style="justify-content:center"><a class="botao primario" href="#/importar">Importar planilha</a><button class="botao" data-acao="operacao">Registrar compra</button></div><button class="link" data-acao="entrarDemo">Ver com dados de demonstração</button></div>`;
export const nadaNoFiltro = () => html`<div class="cartao vazio"><p>Nenhum ativo corresponde a estes filtros.</p><button class="botao" data-acao="limparFiltros">Limpar filtros</button></div>`;

export function alertasDaCarteira(v) {
  const itens = [];
  if (v.semCotacao.length) itens.push(html`<p><b>${v.semCotacao.length === 1 ? '1 ativo sem cotação' : `${v.semCotacao.length} ativos sem cotação`}</b>: ${v.semCotacao.map(p => p.ativo.ticker).join(', ')}. ${v.semCotacao.length === 1 ? 'Ele fica' : 'Eles ficam'} fora do patrimônio e dos ganhos até haver preço (custo de ${f.moeda(v.semCotacao.reduce((s, p) => s + (p.custoBRL ?? 0), 0))}).</p>`);
  const velhas = v.posicoes.filter(p => p.frescor.nivel === 'atrasada');
  if (velhas.length) {
    // Muitos ativos parados no mesmo dia são um aviso só, não uma lista.
    const porDia = velhas.reduce((m, p) => m.set(p.cot.referencia, [...(m.get(p.cot.referencia) ?? []), p.ativo.ticker]), new Map());
    itens.push(html`<p><b>Cotação atrasada</b>: ${[...porDia].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, ts]) => `${ts.length > 3 ? `${ts.length} ativos` : ts.join(', ')} com preço de ${f.data(d)}`).join('; ')}.</p>`);
  }
  for (const a of v.alertas.slice(0, 4)) itens.push(html`<p><b>${a.ativo.ticker}</b>: ${a.texto}</p>`);
  if (v.alertas.length > 4) itens.push(html`<p>E mais ${v.alertas.length - 4} avisos nos ativos.</p>`);
  if (v.caixa.semCambio?.length) itens.push(html`<p>Falta o câmbio de ${v.caixa.semCambio.map(c => c.moeda).join(', ')} para converter o caixa.</p>`);
  const negativas = v.controlado ? [...new Set(v.caixa.itens.filter(i => i.valor < 0).map(i => i.moeda))] : [];
  if (negativas.length) itens.push(html`<p><b>Caixa negativo em ${negativas.join(', ')}</b>: ${negativas.includes('BRL') ? 'provavelmente faltam aportes registrados' : 'provavelmente falta registrar a conversão de reais para essa moeda'}. A rentabilidade fica incorreta até corrigir.</p>`);
  return itens.length ? nota(itens, 'alerta') : '';
}
