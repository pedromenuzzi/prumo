import { html, acoes, aviso, folha, campo, nota, icone, entregar, confirmar, ErroDeCampo } from '../ui.js';
import * as f from '../formato.js';
import { estado, mapa, lista, aplicar, salvar, demo, preferencias, gravarMercado, reler } from '../estado.js';
import { visao } from '../visao.js';
import { lerArquivo } from '../importar/planilha.js';
import { cobertura, novidades, compararPosicoes, contaProvavel } from '../importar/banco.js';
import { identificar, propor, proporPluggy, CAMPOS, codigoNoMercado, TIPOS_RENDA } from '../importar/reconhecer.js';
import { lerExtrato, proporGlobal } from '../importar/global.js';
import { situacaoEm } from '../motor/posicoes.js';
import { conferir, idDoAtivo } from '../importar/conferir.js';
import { MERCADOS } from '../motor/alocacao.js';
import { noCatalogo, novoAtivo, TIPOS_EVENTO, TIPOS_PROVENTO } from '../formularios.js';
import { atualizar, aReceber } from '../atualizar.js';

export const titulo = () => (s?.propostas ? 'Conferir importação' : 'Importar');
export const voltar = '#/operacoes';
let s = null, fila = [], mostrar = 'todas', limite = 60;

/** Usado também pela busca de proventos: qualquer lista de propostas passa pela mesma conferência. */
export function abrirConferencia(propostas, { nome, arquivo, falhas = [], banco = false, precos = null }) {
  s = { nome, arquivo, propostas, falhas, banco, precos }; limite = 60; rever(); mostrar = banco ? 'todas' : primeiroGrupo(); location.hash = '#/importar'; acoes.redesenhar();
}
const contexto = () => ({ ativos: mapa('ativo'), operacoes: lista('operacao'), eventos: lista('evento'), proventos: lista('provento'), previstos: aReceber(estado.meta.anunciados?.propostas, lista('provento'), ''), conhecido: noCatalogo, cobertoAte: cobertura([...lista('operacao'), ...lista('provento')]), cambioEm: (m, d) => visao({}).precos.cambio(m, d), fechamentos: id => Object.entries(estado.series.get(id)?.pontos ?? {}).filter(([, x]) => !x[2]).map(([d, x]) => [d, x[0]]).sort((a, b) => (a[0] < b[0] ? -1 : 1)) });
function rever() { conferir(s.propostas, contexto()); }
const porIsin = isin => (isin && estado.meta.catalogo?.itens.find(x => x.isin === isin)?.ticker) || null;

// ——— O que chegou do banco pelo Open Finance ———
const contaDe = b => contaProvavel(b, lista('operacao'), porIsin);
let doBanco = null;
/** Situação dos dados do banco: { em, novas, fora, posicoes, erro, parado }, ou null se nada chegou. */
export function situacaoDoBanco() {
  const b = estado.meta.banco; if (demo() || !b) return null;
  if (doBanco?.revisao !== estado.revisao) {
    const v = visao({}), pos = (id, conta) => visao({ conta }).calc.get(id)?.q ?? 0;
    doBanco = { revisao: estado.revisao, em: b.geradoEm, erro: b.erro, erroEm: b.erroEm, conexoes: b.conexoes ?? [], parado: Boolean(b.sha) && Date.now() - new Date(b.erroEm ?? b.geradoEm) > 4 * 864e5, ...novidades(b, contexto(), porIsin, preferencias().bancoVistos), conta: contaDe(b), posicoes: compararPosicoes(b, v.calc, pos, porIsin, contaDe(b)) };
  }
  return doBanco;
}
acoes.verDoBanco = ({ v }) => {
  const b = situacaoDoBanco(); if (!b) return;
  // Vai tudo para a conferência, menos o outro grupo: é olhando o conjunto que ela sabe o que já está na carteira.
  const sai = new Set((v === 'novas' ? b.fora : b.novas).map(p => p.dados.externoId)), vistos = new Set(preferencias().bancoVistos), eh = new Set(b[v].map(p => p.dados.externoId));
  const ps = proporPluggy(estado.meta.banco, porIsin, contaDe(estado.meta.banco)).filter(p => !sai.has(p.dados.externoId)); for (const p of ps) if (vistos.has(p.dados.externoId)) p.manual = false;
  abrirConferencia(ps.sort((x, y) => eh.has(y.dados.externoId) - eh.has(x.dados.externoId)), { nome: v === 'novas' ? 'Novidades do banco' : 'O que ficou de fora', arquivo: `Open Finance, ${f.dataHora(b.em)}`, banco: true });
};
/** Uma diferença que você já conferiu só volta a aparecer se mudar. */
const marcaDasDiferencas = l => l.map(d => `${d.id}:${d.banco}:${d.carteira}`).sort().join('|');
acoes.ocultarDiferencas = () => salvar('preferencia', { ...preferencias(), bancoDiferencas: marcaDasDiferencas(situacaoDoBanco().posicoes.diferentes) });
/** Aviso do Painel: só aparece quando há algo para você fazer. */
export function avisoDoBanco() {
  const b = situacaoDoBanco(); if (!b) return '';
  const quem = [...new Set(b.novas.map(p => p.dados.conta))].join(' e ') || 'O banco', t = [...new Set(b.novas.map(p => p.dados.ticker).filter(Boolean))], p = b.posicoes;
  const itens = [];
  if (b.novas.length) itens.push(html`<p><b>${quem}: ${b.novas.length} ${b.novas.length === 1 ? 'lançamento novo' : 'lançamentos novos'}</b>${t.length ? `, de ${t.slice(0, 5).join(', ')}${t.length > 5 ? ' e outros' : ''}` : ''}. <button class="link" data-acao="verDoBanco" data-v="novas">Conferir e adicionar</button></p>`);
  if (b.erro) itens.push(html`<p><b>A busca automática no banco falhou</b> em ${f.dataHora(b.erroEm)}: ${b.erro}</p>`);
  else if (b.parado) itens.push(html`<p>O Mac não busca os dados do banco desde ${f.dataHora(b.em)}. <a href="#/ajustes/conexoes">Ver conexão</a></p>`);
  const difere = !b.novas.length && p.diferentes.length && marcaDasDiferencas(p.diferentes) !== preferencias().bancoDiferencas;
  if (difere) itens.push(html`<p><b>Quantidade diferente da do banco</b>: ${p.diferentes.slice(0, 4).map(d => `${d.ticker} (banco ${f.quantidade(d.banco)}, carteira ${f.quantidade(d.carteira)})`).join(', ')}. Pode faltar uma operação ou um evento, como um desdobramento. <button class="link" data-acao="ocultarDiferencas">Já conferi</button></p>`);
  return itens.length ? nota(itens, b.erro || difere ? 'alerta' : undefined) : '';
}
/** Vários arquivos de uma vez: a Negociação sempre primeiro, porque os eventos dependem das compras. */
async function receberVarios(arquivos) {
  const lidos = []; s = null; fila = [];
  // Vários PDFs formam um extrato só: um mês explica o outro.
  const pdfs = [...arquivos].filter(a => /\.pdf$/i.test(a.name)); if (pdfs.length > 1) { const r = []; for (const a of pdfs) r.push(...(await lerArquivo(a)).pdfs); receberPdfs(r, `${pdfs.length} arquivos`); lidos.push(s); s = null; arquivos = [...arquivos].filter(a => !pdfs.includes(a)); }
  for (const a of arquivos) try { await receber(a); if (s) lidos.push(s); s = null; } catch (e) { s = null; throw arquivos.length > 1 ? new Error(`${a.name}: ${e.message}`) : e; }
  if (!lidos.length) return;
  lidos.sort((a, b) => ordem(a) - ordem(b));
  [s, ...fila] = lidos; if (s.abas) prepararAba(); else { rever(); acoes.redesenhar(); }
}
const primeiroGrupo = () => (s.propostas.some(p => p.situacao === 'erro') ? 'erro' : s.propostas.some(p => p.situacao === 'atencao') ? 'atencao' : 'todas');
const ordem = x => ({ negociacao: 0, movimentacao: 2 })[x.abas?.[x.aba].ident.tipo] ?? 1;
async function receber(arquivo) {
  if (demo()) throw new Error('Saia da demonstração antes de importar os seus dados.');
  const r = await lerArquivo(arquivo);
  if (r.formato === 'PDF') return receberPdfs(r.pdfs, arquivo.name);
  if (r.formato === 'JSON') {
    if (r.json?.formato === 'prumo-backup') { location.hash = '#/ajustes/backup'; return aviso('Este arquivo é um backup: use “Restaurar backup”.'); }
    if (r.json?.formato !== 'prumo-pluggy' || !Array.isArray(r.json.transacoes)) throw new Error('Este JSON não é um arquivo conhecido pelo Prumo.');
    await gravarMercado({ meta: { banco: r.json } });
    return abrirConferencia(proporPluggy(r.json, porIsin, contaDe(r.json)), { nome: 'Open Finance (Pluggy)', arquivo: arquivo.name, banco: true });
  }
  const abas = r.abas.map(a => ({ ...a, ident: identificar(a.linhas) })).filter(a => a.linhas.length > a.ident.cabecalho + 1);
  if (!abas.length) throw new Error('Não encontrei linhas de dados no arquivo.');
  s = { arquivo: arquivo.name, formato: r.formato, abas, aba: Math.max(0, abas.findIndex(a => a.ident.tipo !== 'generico')), decimal: 'auto' };
}
function receberPdfs(pdfs, nome) {
  if (demo()) throw new Error('Saia da demonstração antes de importar os seus dados.');
  const lidos = pdfs.map(p => ({ nome: p.nome, extrato: lerExtrato(p.paginas) })), extratos = lidos.map(x => x.extrato).filter(Boolean), fora = lidos.filter(x => !x.extrato);
  if (!extratos.length) throw new Error('Não reconheci este PDF. Por enquanto, só os extratos mensais da conta global do Inter são aceitos nesse formato.');
  const { calc } = visao({}), r = proporGlobal(extratos, (ticker, data) => situacaoEm(calc.get(`EUA:${ticker}`) ?? { linha: [] }, data).q);
  abrirConferencia(r.propostas, { nome: `Inter, conta global: ${f.data(r.periodo[0])} a ${f.data(r.periodo[1])}`, arquivo: nome, precos: r.precos, falhas: fora.map(x => ({ texto: `${x.nome}: não é um extrato mensal da conta global.` })) });
}
function prepararAba() {
  const a = s.abas[s.aba]; s.mapa = { ...a.ident.mapa }; s.nome = a.ident.nome; s.propostas = null;
  if (a.ident.tipo !== 'generico') { s.propostas = propor(a.linhas, a.ident, { decimal: s.decimal }); limite = 60; rever(); mostrar = primeiroGrupo(); }
  acoes.redesenhar();
}
acoes.escolherArquivo = async (_, el) => { const l = [...el.files]; el.value = ''; if (l.length) await receberVarios(l); };
acoes.trocarAba = (_, el) => { s.aba = +el.value; prepararAba(); };
acoes.mapear = (_, el) => { if (el.value === '') delete s.mapa[el.name]; else s.mapa[el.name] = +el.value; acoes.redesenhar(); };
acoes.trocarDecimal = (_, el) => { s.decimal = el.value; acoes.redesenhar(); };
acoes.confirmarMapa = () => {
  const falta = Object.entries(CAMPOS).filter(([k, c]) => c.obrigatorio && s.mapa[k] == null && k !== 'tipo').map(([, c]) => c.nome);
  if (falta.length) throw new Error(`Falta ligar: ${falta.join(', ')}.`);
  const a = s.abas[s.aba]; s.propostas = propor(a.linhas, a.ident, { mapa: s.mapa, decimal: s.decimal }); limite = 60; rever(); mostrar = primeiroGrupo(); acoes.redesenhar();
};
acoes.recomecarImportacao = () => { s = null; fila = []; acoes.redesenhar(); };
acoes.voltarAoMapa = () => { s.propostas = null; acoes.redesenhar(); };
acoes.mostrarPropostas = ({ v }) => { mostrar = v; limite = 60; acoes.redesenhar(); };
acoes.maisPropostas = () => { limite += 200; acoes.redesenhar(); };
acoes.marcarProposta = ({ n }, el) => { const p = s.propostas.find(x => x.n === +n); p.manual = el.checked; rever(); acoes.redesenhar(); };
acoes.marcarTodas = (_, el) => { for (const p of visiveis()) if (['ok', 'atencao'].includes(p.situacao)) p.manual = el.checked; rever(); acoes.redesenhar(); };

const COLUNAS_MODELO = ['tipo', 'mercado', 'ativo', 'data', 'quantidade', 'preco', 'taxas', 'moeda', 'cambio', 'conta', 'situacao', 'observacao'];
export const csv = linhas => '\ufeff' + [COLUNAS_MODELO, ...linhas].map(l => l.map(c => { let t = typeof c === 'number' ? String(+c.toPrecision(15)).replace('.', ',') : String(c ?? ''); if (typeof c !== 'number' && /^[=+\-@]/.test(t)) t = `'${t}`; return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(';')).join('\r\n') + '\r\n';
acoes.baixarModelo = () => entregar('prumo-modelo.csv', csv([['compra', 'B3', 'ABCD3', '15/01/2026', 100, 25.4, 3.2, 'BRL', '', 'Inter', '', 'exemplo: apague esta linha'], ['venda', 'B3', 'ABCD3', '20/03/2026', 40, 28.1, 1.5, 'BRL', '', 'Inter', '', 'exemplo: apague esta linha'], ['dividendo', 'B3', 'ABCD3', '10/04/2026', 60, 0.85, 0, 'BRL', '', 'Inter', 'recebido', 'exemplo: preco é o valor por ação e taxas é o imposto retido'], ['compra', 'EUA', 'ABCD', '05/05/2026', 2.5, 110.3, 0, 'USD', 5.41, 'Inter', '', 'exemplo: apague esta linha']]), 'text/csv');

export function montar() {
  if (!s) return inicio();
  if (!s.propostas) return mapeamento();
  return conferencia();
}
const inicio = () => html`<div class="pilha">
  <section class="cartao"><div class="soltar" data-soltar>${icone('importar')}<h2>Escolha os arquivos</h2><p class="suave">Excel (.xlsx), CSV ou o extrato da conta global do Inter em PDF, até 20 MB. Dá para abrir vários de uma vez. Nada é gravado antes de você conferir.</p><label class="botao primario">Escolher arquivos<input type="file" multiple class="so-leitor" data-acao="escolherArquivo" accept=".csv,.xlsx,.txt,.json,.pdf,.zip,application/pdf,application/zip,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div></section>
  <section class="cartao"><header><h2>Como baixar da B3</h2></header><div class="texto"><ol><li>Entre em <b>investidor.b3.com.br</b> pelo seu navegador. O Prumo nunca pede essa senha.</li><li>Em <b>Extratos</b>, abra <b>Negociação</b>, escolha o período inteiro e baixe em Excel. É a fonte das compras e vendas.</li><li>Abra também <b>Movimentação</b> e baixe em Excel. Dela saem proventos, desdobramentos, bonificações e trocas de código.</li><li>Abra os dois arquivos aqui. O Prumo começa pela Negociação.</li></ol><p class="mini suave">Um arquivo de cada basta, mesmo para vários anos. A Negociação não traz corretagem: acrescente as taxas depois, se houver.</p></div></section>
  <section class="cartao"><header><h2>Formatos aceitos</h2></header><div class="texto"><ul><li><b>B3 · Negociação</b>, <b>Movimentação</b> e <b>Proventos recebidos</b> ou <b>a receber</b> (.xlsx ou .csv): reconhecidos sozinhos.</li><li><b>Conta global do Inter</b> (.pdf ou .zip): extratos mensais. Traz compras, vendas, dividendos e o preço do fim de cada mês.</li><li><b>Modelo do Prumo</b> (.csv): serve para compras, vendas e proventos, inclusive do exterior. <button class="link" data-acao="baixarModelo">Baixar modelo</button></li><li><b>Planilha própria</b>: se tiver data, ativo, quantidade e preço, você diz qual coluna é qual.</li><li><b>Open Finance</b>: arquivo gerado no seu computador pela ferramenta da Pluggy. <a href="#/ajustes/conexoes">Como funciona</a></li></ul><p class="mini suave">Notas de corretagem, outros PDFs e .xls antigo não são aceitos.</p></div></section></div>`;

function mapeamento() {
  const a = s.abas[s.aba], cab = a.linhas[a.ident.cabecalho] ?? [], amostra = a.linhas.slice(a.ident.cabecalho + 1, a.ident.cabecalho + 5), n = Math.max(...a.linhas.slice(0, 30).map(l => l.length)), nome = i => String(cab[i] || `Coluna ${i + 1}`);
  return html`<div class="pilha">${nota(html`<p>Não reconheci o formato de <b>${s.arquivo}</b>. Diga qual coluna tem cada informação.</p>`)}
    <section class="cartao pilha">${seletorDeAba()}<div class="par">${Object.entries(CAMPOS).map(([k, c]) => html`<label class="campo"><span>${c.nome}${c.obrigatorio && k !== 'tipo' ? '' : ' (opcional)'}</span><select data-acao="mapear" name="${k}"><option value="">Não tem</option>${Array.from({ length: n }, (_, i) => html`<option value="${i}" ${s.mapa[k] === i ? html`selected` : ''}>${nome(i)}</option>`)}</select>${k === 'tipo' ? html`<small>Sem esta coluna, quantidade negativa é venda.</small>` : ''}</label>`)}
      <label class="campo"><span>Separador decimal</span><select data-acao="trocarDecimal">${[['auto', 'Detectar'], [',', 'Vírgula (1.234,56)'], ['.', 'Ponto (1,234.56)']].map(([v, t]) => html`<option value="${v}" ${v === s.decimal ? html`selected` : ''}>${t}</option>`)}</select></label></div>
      <div class="rolagem"><table><thead><tr>${Array.from({ length: n }, (_, i) => html`<th scope="col">${nome(i)}</th>`)}</tr></thead><tbody>${amostra.map(l => html`<tr>${Array.from({ length: n }, (_, i) => html`<td>${l[i] ?? ''}</td>`)}</tr>`)}</tbody></table></div>
      <div class="linha"><button class="botao primario" data-acao="confirmarMapa">Continuar para a conferência</button><button class="botao" data-acao="recomecarImportacao">Cancelar</button></div></section></div>`;
}
const seletorDeAba = () => (s.abas?.length > 1 ? html`<label class="campo"><span>Aba da planilha</span><select data-acao="trocarAba">${s.abas.map((a, i) => html`<option value="${i}" ${i === s.aba ? html`selected` : ''}>${a.nome} (${a.ident.nome})</option>`)}</select></label>` : '');

const GRUPOS = { todas: p => p.situacao !== 'ignorar', ok: p => p.situacao === 'ok', atencao: p => p.situacao === 'atencao', erro: p => p.situacao === 'erro', ignorar: p => p.situacao === 'ignorar' };
const visiveis = () => s.propostas.filter(GRUPOS[mostrar]);
function conferencia() {
  const conta = k => s.propostas.filter(GRUPOS[k]).length, marcadas = s.propostas.filter(p => p.incluir).length, dup = s.propostas.filter(p => p.duplicata && !p.incluir).length, liq = s.propostas.filter(p => p.liquidacao && p.situacao === 'atencao' && !p.incluir).length, subs = s.propostas.filter(p => p.subscricao && p.situacao === 'atencao' && !p.duplicata && !p.incluir).length, conferirAinda = s.propostas.filter(p => p.incluir && p.situacao === 'atencao').length;
  // Nada a fazer: o banco não trouxe novidade, ou todos os lançamentos do extrato já existem.
  const nada = s.banco ? !conta('todas') : Boolean(s.precos) && s.propostas.every(p => p.situacao === 'ignorar' || (p.duplicata && !p.incluir));
  if (!conta(mostrar)) mostrar = 'todas';
  const v = visiveis();
  const abas = [['todas', 'Todas'], ['ok', 'Prontas'], ['atencao', 'Conferir'], ['erro', 'Com erro'], ['ignorar', 'Ignoradas']].filter(([k]) => conta(k)), selecionaveis = v.filter(p => ['ok', 'atencao'].includes(p.situacao));
  return html`<div class="pilha">
    <section class="cartao"><p><b>${s.nome}</b><br><span class="mini suave">${s.arquivo} · ${s.propostas.length} linhas</span></p>${s.abas?.length > 1 ? html`<div style="margin-top:12px">${seletorDeAba()}</div>` : ''}
      <p style="margin-top:12px">${nada ? html`<b>Nada novo.</b> Tudo o que veio ${s.banco ? 'do banco' : 'no extrato'} já está na sua carteira.` : html`<b>${marcadas}</b> ${marcadas === 1 ? 'lançamento será gravado' : 'lançamentos serão gravados'}.`}${dup && !nada ? ` ${dup} ${dup === 1 ? 'possível duplicidade ficou desmarcada' : 'possíveis duplicidades ficaram desmarcadas'}.` : ''}${liq ? ` ${liq} ${liq === 1 ? 'liquidação ficou desmarcada' : 'liquidações ficaram desmarcadas'}: importe a Negociação ou marque-as se este for seu único arquivo.` : ''}${subs ? ` ${subs} ${subs === 1 ? 'subscrição exercida ficou desmarcada: confira o preço e marque-a' : 'subscrições exercidas ficaram desmarcadas: confira os preços e marque-as'} em Conferir.` : ''}${conferirAinda ? ` ${conferirAinda} ${conferirAinda === 1 ? 'marcado tem aviso: confira' : 'marcados têm avisos: confira'} antes de gravar.` : ''}${conta('erro') ? ` ${conta('erro')} com erro não ${conta('erro') === 1 ? 'entra' : 'entram'} até ${conta('erro') === 1 ? 'ser corrigida' : 'serem corrigidas'}.` : ''}</p>
      <div class="linha" style="margin-top:14px">${fila.length && !marcadas ? html`<button class="botao primario" data-acao="proximoArquivo">Ir para o próximo arquivo</button>` : nada ? '' : html`<button class="botao primario" data-acao="gravarImportacao" ${marcadas ? '' : html`disabled`}>Gravar ${marcadas}</button>`}${s.abas?.[s.aba].ident.tipo === 'generico' ? html`<button class="botao" data-acao="voltarAoMapa">Rever colunas</button>` : ''}${s.banco && s.propostas.some(p => p.situacao !== 'ignorar' && !p.duplicata && !p.antiga) ? html`<button class="botao" data-acao="dispensarDoBanco">Dispensar todos</button>` : ''}<button class="botao" data-acao="recomecarImportacao">${nada ? 'Fechar' : 'Cancelar'}</button></div></section>
    ${seguinte()}${saldosDaB3()}
    ${s.falhas?.length ? nota(html`<p>Alguns ativos não foram consultados:</p><ul>${s.falhas.slice(0, 8).map(x => html`<li>${x.texto}</li>`)}</ul>`, 'alerta') : ''}
    <section class="cartao"><header><div class="segmentos" role="group" aria-label="Mostrar">${abas.map(([k, t]) => html`<button data-acao="mostrarPropostas" data-v="${k}" aria-pressed="${String(k === mostrar)}">${t} (${conta(k)})</button>`)}</div>${selecionaveis.length ? html`<label class="marcar mini"><input type="checkbox" data-acao="marcarTodas" ${selecionaveis.every(p => p.incluir) ? html`checked` : ''}> Marcar todas as visíveis</label>` : ''}</header>
      <table><tbody>${v.slice(0, limite).map(linha)}</tbody></table>${v.length > limite ? html`<button class="botao" data-acao="maisPropostas">Mostrar mais ${Math.min(200, v.length - limite)}</button>` : ''}</section></div>`;
}
/** Avisos de venda sem saldo na Negociação costumam sumir com a Movimentação, que traz desdobramentos e trocas de código. */
function seguinte() {
  const semSaldo = s.propostas.some(p => p.incluir && p.checagens?.some(t => /havia só/.test(t)));
  if (fila.length && !s.propostas.some(p => p.incluir)) return nota(html`<p>Nada deste arquivo está marcado para gravar. O próximo é <b>${fila[0].arquivo}</b>.</p>`);
  if (fila.length) return nota(html`<p>Depois de gravar, você confere <b>${fila[0].arquivo}</b>.${semSaldo ? ' Os avisos de venda sem saldo podem se resolver nele, que traz desdobramentos e trocas de código.' : ''}</p>`);
  return semSaldo && s.abas?.[s.aba].ident.tipo === 'negociacao' ? nota(html`<p>Há vendas sem saldo. Importe também a <b>Movimentação</b>: desdobramentos, bonificações e trocas de código vêm nela.</p>`, 'alerta') : '';
}
function saldosDaB3() {
  const l = s.propostas.filter(p => p.saldoB3 && p.saldoCarteira != null); if (!l.length) return '';
  const vendido = t => [...lista('evento'), ...s.propostas.filter(p => p.destino === 'evento').map(p => ({ ...p.dados, ativoId: p.ativoId }))].some(e => e.tipo === 'descoberto' && e.ativoId === `B3:${t}`);
  const ruins = l.filter(p => Math.abs(p.saldoB3 - p.saldoCarteira) > 1e-6);
  return nota(html`<p><b>Conferência com ${l[0].deQuem ? 'o extrato' : 'a B3'}:</b> ${ruins.length ? `${l.length - ruins.length} de ${l.length} saldos batem` : `os ${l.length} saldos informados no extrato batem`} com a sua carteira.</p>${ruins.length ? html`<ul>${ruins.slice(0, 6).map(p => html`<li>${p.dados.destinoTicker ?? p.dados.ticker} em ${f.data(p.dados.data)}: ${p.deQuem ? 'o extrato' : 'a B3'} mostrava ${f.quantidade(p.saldoB3)}, a carteira tem ${f.quantidade(p.saldoCarteira)}.${vendido(p.dados.destinoTicker ?? p.dados.ticker) ? ' A diferença vem da venda a descoberto.' : ''}</li>`)}</ul>` : ''}`, ruins.length ? 'alerta' : undefined);
}
function resumo(p) {
  const d = p.dados, cod = mapa('ativo').get(p.ativoId)?.moeda ?? d.moeda ?? (d.mercado === 'EUA' ? 'USD' : 'BRL'), t = d.ticker || '?';
  if (p.destino === 'operacao') return [`${d.tipo === 'venda' ? 'Venda' : d.tipo === 'compra' ? 'Compra' : 'Operação'} · ${t}`, `${f.data(d.data)} · ${f.quantidade(d.quantidade)} × ${f.preco(d.preco, cod)}${d.taxas ? ` · taxas ${f.moeda(d.taxas, cod)}` : ''}`, f.moeda(d.quantidade * d.preco, cod)];
  if (p.destino === 'provento') return [`${TIPOS_PROVENTO[d.tipo] ?? 'Provento'} · ${t}`, `${f.data(d.dataPagamento)}${d.status !== 'recebido' ? ` · ${d.status}` : ''}${d.imposto ? ` · bruto ${f.moeda(d.valorBruto, cod)}, imposto ${f.moeda(d.imposto, cod)}` : ''}`, f.moeda(d.valorBruto - (d.imposto || 0), cod)];
  if (p.destino === 'evento' && d.tipo === 'descoberto') return [`${TIPOS_EVENTO.descoberto} · ${t}`, `a partir de ${f.data(d.data)}`, ''];
  if (p.destino === 'evento' && d.tipo === 'troca') return [`Troca de código · ${t} → ${d.destinoTicker}`, f.data(d.data), ''];
  if (p.destino === 'evento') return [`${TIPOS_EVENTO[d.tipo]} · ${t}`, `${f.data(d.data)}${d.percentual ? ` · ${f.numero(d.percentual, 4)}% a ${f.preco(d.custoUnitario || 0)}` : d.para ? ` · de ${f.quantidade(d.de)} para ${f.quantidade(d.para)}` : ''}`, ''];
  return ['Ignorada', p.original, ''];
}
function linha(p) {
  const [a, b, c] = resumo(p), msgs = [...p.erros, ...p.falhas ?? []], avisos = p.resolvida ? [p.resolvida] : [p.duplicata, ...p.avisos, ...p.checagens ?? [], p.motivo].filter(Boolean), pode = p.situacao === 'ok' || p.situacao === 'atencao';
  return html`<tr><td style="width:30px">${pode ? html`<input type="checkbox" data-acao="marcarProposta" data-n="${p.n}" aria-label="Incluir ${a}" ${p.incluir ? html`checked` : ''}>` : ''}</td>
    <td><div class="linha entre" style="flex-wrap:nowrap;align-items:flex-start"><span class="cresce"><b>${a}</b> ${p.duplicata ? html`<span class="selo atencao">possível duplicidade</span>` : p.situacao === 'erro' ? html`<span class="selo erro">com erro</span>` : p.situacao === 'atencao' ? html`<span class="selo atencao">conferir</span>` : ''}<small>${b}</small></span><span class="num nowrap">${c}</span></div>
      ${msgs.map(m => html`<small class="perda">${m}</small>`)}${avisos.map(m => html`<small>${m}</small>`)}${p.situacao === 'erro' ? html`<small>Linha ${p.n}: ${p.original}</small>` : ''}
      ${p.situacao !== 'ignorar' && !p.derivada ? html`<button class="link mini" data-acao="corrigirProposta" data-n="${p.n}">Corrigir</button>` : ''}</td></tr>`;
}
acoes.corrigirProposta = ({ n }) => {
  const p = s.propostas.find(x => x.n === +n), d = p.dados, pt = v => (v == null ? '' : String(+Number(v).toPrecision(15)).replace('.', ',')), op = p.destino === 'operacao', pr = p.destino === 'provento';
  const tipos = op ? [['compra', 'Compra'], ['venda', 'Venda']] : pr ? TIPOS_RENDA.map(t => [t, TIPOS_PROVENTO[t]]) : ['desdobramento', 'grupamento', 'bonificacao'].map(t => [t, TIPOS_EVENTO[t]]);
  folha({
    titulo: `Corrigir linha ${p.n}`, salvar: 'Aplicar',
    corpo: html`<p class="mini suave">Original: ${p.original}</p><div class="par">${campo('Mercado', 'mercado', { valor: d.mercado ?? 'B3', opcoes: Object.entries(MERCADOS) })}${campo('Código', 'ticker', { valor: d.ticker })}</div>
      <div class="par">${campo('Tipo', 'tipo', { valor: d.tipo ?? tipos[0][0], opcoes: tipos })}${campo(pr ? 'Pagamento' : op ? 'Data' : 'Data ex', 'data', { tipo: 'date', valor: d.data ?? d.dataPagamento ?? '', dica: op || pr ? undefined : 'Primeiro dia com o preço já mudado.' })}</div>
      ${op ? html`<div class="par">${campo('Quantidade', 'x', { tipo: 'decimal', valor: pt(d.quantidade) })}${campo('Preço', 'y', { tipo: 'decimal', valor: pt(d.preco) })}</div>${campo('Taxas', 'z', { tipo: 'decimal', valor: pt(d.taxas) })}` : pr ? html`<div class="par">${campo('Valor bruto', 'x', { tipo: 'decimal', valor: pt(d.valorBruto) })}${campo('Imposto', 'z', { tipo: 'decimal', valor: pt(d.imposto) })}</div>` : d.tipo === 'bonificacao' ? html`<div class="par">${campo('Percentual (%)', 'x', { tipo: 'decimal', valor: pt(d.percentual) })}${campo('Custo por ação', 'z', { tipo: 'decimal', valor: pt(d.custoUnitario) })}</div>` : html`<div class="par">${campo('De', 'x', { tipo: 'decimal', valor: pt(d.de) })}${campo('Para', 'y', { tipo: 'decimal', valor: pt(d.para) })}</div>`}
      ${p.destino === 'evento' ? '' : campo('Corretora', 'conta', { valor: d.conta ?? '' })}`,
    aoSalvar(v) {
      const e = {}, num = (k, zero) => { if (v[k] === undefined) return undefined; const x = f.lerNumero(v[k]) ?? (zero && !v[k].trim() ? 0 : null); if (x == null || (zero ? x < 0 : x <= 0)) e[k] = 'Digite um número válido.'; return x; };
      const x = num('x'), y = num('y', op && v.tipo === 'compra'), z = num('z', true), data = f.lerData(v.data); if (!data) e.data = 'Escolha uma data.'; if (!v.ticker.trim()) e.ticker = 'Informe o código.';
      if (Object.keys(e).length) throw new ErroDeCampo(e);
      const codigo = codigoNoMercado(v.mercado, v.ticker); if (!codigo) throw new ErroDeCampo({ ticker: 'Escreva o título com o ano, como Tesouro Selic 2031.' });
      const tipoAntes = d.tipo;
      Object.assign(d, { mercado: v.mercado, ticker: codigo, tipo: v.tipo, conta: v.conta?.trim(), ...(pr ? { dataPagamento: data, valorBruto: x, imposto: z } : { data }), ...(op ? { quantidade: x, preco: y, taxas: z } : {}) });
      // Só a data mudou: a proporção sai de novo da quantidade recebida, agora pela posição daquele dia.
      const soData = p.destino === 'evento' && d.quantidadeRecebida && v.tipo === tipoAntes && v.x === pt(d.percentual ?? d.de) && (v.y === undefined || v.y === pt(d.para)) && (v.z === undefined || z === (d.custoUnitario || 0));
      if (p.destino === 'evento') { p.dataInformada = true; d.exConferida = true; }
      if (p.destino === 'evento' && !soData) { delete d.quantidadeRecebida; delete d.de; delete d.para; delete d.percentual; Object.assign(d, y === undefined ? { tipo: 'bonificacao', percentual: x, custoUnitario: z } : { de: x, para: y }); }
      p.erros = []; p.avisos = []; if (p.situacao === 'erro') p.manual = null; rever(); acoes.redesenhar();
    }
  });
};
const dispensar = (quais = () => true) => {
  const ids = s.propostas.filter(p => !p.incluir && p.situacao !== 'ignorar' && !p.duplicata && !p.antiga && p.dados.externoId && quais(p)).map(p => p.dados.externoId);
  return ids.length ? [['preferencia', { ...preferencias(), bancoVistos: [...new Set([...preferencias().bancoVistos ?? [], ...ids])] }]] : [];
};
acoes.dispensarDoBanco = async () => {
  for (const p of s.propostas) p.incluir = false;
  await aplicar({ salvar: dispensar() }); s = null; location.hash = '#/painel'; aviso('Dispensados. Para rever, abra Ajustes › Conexão com B3 e bancos.');
};
/** A carteira mudou por fora desta tela: a conferência aberta é refeita. */
acoes.reverImportacao = () => { if (s?.propostas) { rever(); acoes.redesenhar(); } };
acoes.proximoArquivo = () => { [s, ...fila] = fila; scrollTo(0, 0); if (s.abas) prepararAba(); else { rever(); acoes.redesenhar(); } };
let gravando = false;
acoes.gravarImportacao = async (_, el) => {
  if (gravando) return; gravando = true;
  try { if (!(await mudouPorFora())) await gravarEscolhidas(el); } finally { gravando = false; }
};
/** Outra aba pode ter gravado o mesmo arquivo. Se algo que ia entrar passou a ser repetido, desmarca e pede para conferir de novo. */
async function mudouPorFora() {
  const iam = s.propostas.filter(p => p.incluir && !p.duplicata);
  if (!(await reler({ soLancamentos: true }))) return false;
  rever(); const agora = iam.filter(p => p.duplicata); for (const p of agora) p.manual = null;
  rever(); acoes.redesenhar();
  if (agora.length) aviso(`${agora.length === 1 ? '1 lançamento deste arquivo já foi gravado' : `${agora.length} lançamentos deste arquivo já foram gravados`} em outra aba. Nada foi gravado agora: confira a lista de novo.`, { erro: true });
  return agora.length > 0;
}
async function gravarEscolhidas(el) {
  const escolhidas = s.propostas.filter(p => p.incluir), dups = escolhidas.filter(p => p.duplicata).length;
  if (dups && !(await confirmar({ titulo: 'Gravar duplicidades?', texto: `${dups} ${dups === 1 ? 'lançamento marcado parece' : 'lançamentos marcados parecem'} repetir algo que já existe. Se foram negócios diferentes, continue.`, sim: 'Gravar mesmo assim', perigo: false }))) return;
  el.disabled = true;
  const origem = { tipo: 'importacao', arquivo: s.arquivo, formato: s.nome, em: new Date().toISOString(), lote: crypto.randomUUID() }, salvar = [], novos = new Set(), excluir = [];
  for (const p of escolhidas) {
    const { ticker, mercado, moeda, quantidadeRecebida, destinoTicker, ...dados } = p.dados, id = idDoAtivo(p.dados);
    for (const t of [ticker, destinoTicker]) if (t && !mapa('ativo').has(`${mercado}:${t}`) && !novos.has(`${mercado}:${t}`)) { novos.add(`${mercado}:${t}`); salvar.push(['ativo', { ...novoAtivo(mercado, t, moeda), ...p.cadastro }]); }
    if (p.substitui) excluir.push(['provento', p.substitui]);
    salvar.push([p.destino, { ...dados, ativoId: id, origem: { ...origem, linha: p.n } }]);
  }
  // O que você viu e não quis não volta a ser oferecido.
  if (s.banco) salvar.push(...dispensar(p => p.situacao !== 'erro'));
  try { await aplicar({ salvar, excluir }); } catch (e) { el.disabled = false; throw e; }
  // Preço de fim de mês do extrato: vale onde não há outro. Se ele falhar, os lançamentos já estão gravados e não podem ser oferecidos de novo.
  if (s.precos) await gravarMercado({ series: Object.fromEntries(Object.entries(s.precos).filter(([id]) => mapa('ativo').has(id)).map(([id, l]) => [id, Object.fromEntries(Object.entries(l).filter(([d]) => !estado.series.get(id)?.pontos[d]))])) }).catch(e => aviso(`Os lançamentos foram gravados, mas não os preços do extrato. ${e.message}`, { erro: true }));
  if (fila.length) { aviso(`${escolhidas.length} lançamentos gravados. Agora confira ${fila[0].arquivo}.`); return acoes.proximoArquivo(); }
  const so = escolhidas.every(p => p.destino === 'provento'); s = null;
  aviso(`${escolhidas.length} ${escolhidas.length === 1 ? 'lançamento gravado' : 'lançamentos gravados'}. Para voltar atrás, use Operações › Importações.`);
  location.hash = so ? '#/proventos' : '#/posicoes';
  atualizar({ manual: true }).catch(() => {});
}
export function aposMontar(raiz) {
  const z = raiz.querySelector('[data-soltar]'); if (!z) return;
  z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('sobre'); });
  z.addEventListener('dragleave', () => z.classList.remove('sobre'));
  z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('sobre'); const l = [...e.dataTransfer.files]; if (l.length) receberVarios(l).catch(x => aviso(x.message, { erro: true })); });
}
