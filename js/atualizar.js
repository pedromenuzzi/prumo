// Busca cotações, câmbio, histórico e proventos. Cada falha vira um aviso legível; o que deu certo é gravado.
import { aliquotaJcp } from './motor/impostos.js';
import { estado, mapa, lista, gravarMercado, aplicar, demo, preferencias } from './estado.js';
import { hoje, pregao, somarDias, diasEntre } from './datas.js';
import { calcular, situacaoEm } from './motor/posicoes.js';
import { Precos } from './motor/precos.js';
import * as brapi from './fontes/brapi.js';
import * as td from './fontes/twelvedata.js';
import { ptax, serieDoBC } from './fontes/bcb.js';
import { REFERENCIAS } from './motor/indices.js';
import { precosDoAno } from './fontes/tesouro.js';
import { anunciadosNaB3 } from './fontes/proventos.js';
import { anosQueFaltam } from './motor/tesouro.js';
import { baixarLogo, baixarFoto } from './fontes/logos.js';

export const chaves = () => estado.meta.chaves ?? {};
const recente = (iso, minutos) => iso && Date.now() - new Date(iso) < minutos * 60000;

const posicoesAtuais = () => [...calcular({ ativos: mapa('ativo'), operacoes: lista('operacao'), eventos: lista('evento'), proventos: lista('provento') }).values()];
const primeiraData = id => [...lista('operacao'), ...lista('evento').filter(e => e.destinoId === id).map(e => ({ ...e, ativoId: id }))].filter(o => o.ativoId === id).map(o => o.data).sort()[0];

let emCurso = null;
/** `manual` ignora o intervalo mínimo entre consultas. Chamadas simultâneas aproveitam a mesma busca. */
export function atualizar(opcoes = {}) {
  // Uma busca já em curso pode ter começado antes de um backup chegar: nesse caso, busca de novo para os ativos novos.
  if (emCurso) return emCurso.then(r => (opcoes.manual && semPreco() ? atualizar(opcoes) : r));
  return (emCurso = executar(opcoes).finally(() => { emCurso = null; }));
}
export const semPreco = () => [...posicoesAtuais().filter(e => Math.abs(e.q) > 1e-8).map(e => e.ativo), ...acompanhados()].some(a => a.mercado === 'B3' && !estado.cotacoes.has(a.id));
/** Ativos com prioridade ou preço teto em Aportes: precisam de preço mesmo fora da carteira. */
const acompanhados = () => lista('plano').map(p => mapa('ativo').get(p.id)).filter(Boolean);
const daLista = (x, consultadoEm, sessao) => ({ preco: x.preco, anterior: x.variacao == null ? null : x.preco / (1 + x.variacao / 100), data: null, sessao, dataHora: null, consultadoEm, fonte: 'lista', moeda: 'BRL' });
/** Preço de um ativo que acabou de ser escolhido, pela última lista da B3 que já está no aparelho. */
export async function cotarDoCatalogo(ids) {
  const c = estado.meta.catalogo; if (!ids.length || !c || demo()) return;
  const sessao = pregao(new Date(c.consultadoEm), estado.meta.feriados ?? []).data, achados = ids.map(id => [id, c.itens.find(x => `B3:${x.ticker}` === id)]).filter(([, x]) => x?.preco > 0);
  if (achados.length) await gravarMercado({ cotacoes: Object.fromEntries(achados.map(([id, x]) => [id, daLista(x, c.consultadoEm, sessao)])) });
}

async function executar({ manual = false } = {}) {
  if (demo()) return { falhas: [], demo: true };
  const falhas = [], cotacoes = {}, series = {}, meta = {};
  const falhou = (id, e) => falhas.push({ id, texto: e.message });
  const naCarteira = posicoesAtuais().filter(e => Math.abs(e.q) > 1e-8).map(e => e.ativo), todos = [...naCarteira, ...acompanhados().filter(a => !naCarteira.some(x => x.id === a.id))], daB3 = todos.filter(a => a.mercado === 'B3'), deFora = todos.filter(a => a.mercado !== 'B3' && a.mercado !== 'TD');
  // Ativo que acabou de chegar, por backup ou sincronia, não espera a meia hora: ele ainda não tem preço nenhum.
  if (!manual && recente(estado.meta.atualizacao?.em, semPreco() ? 1 : 30)) return null;
  const { brapi: token, td: chaveTd } = chaves(), instante = new Date();

  const tarefas = [];
  tarefas.push((async () => {
    if (!(estado.meta.feriadosEm ?? '').startsWith(hoje().slice(0, 7))) {
      try { meta.feriados = await brapi.calendario(); meta.feriadosEm = hoje(); } catch { /* sem o calendário, só fins de semana contam como dia sem pregão */ }
    }
    const p = pregao(instante, meta.feriados ?? estado.meta.feriados ?? []);
    if (daB3.length || !estado.meta.catalogo || !recente(estado.meta.catalogo.consultadoEm, 1440)) {
      try {
        const cat = await brapi.baixarLista(); meta.catalogo = cat;
        const porTicker = new Map(cat.itens.map(x => [x.ticker, x]));
        // Referências de índice: vêm na mesma lista e não dependem do que há na carteira.
        for (const t of REFERENCIAS) { const x = porTicker.get(t), id = `B3:${t}`; if (x?.preco > 0 && !daB3.some(a => a.id === id)) { cotacoes[id] = { preco: x.preco, anterior: null, data: null, sessao: p.data, dataHora: null, consultadoEm: cat.consultadoEm, fonte: 'lista', moeda: 'BRL' }; if (p.encerrado) series[id] = { [p.data]: [x.preco, 'lista', 0] }; } }
        for (const a of daB3) {
          const x = porTicker.get(a.ticker);
          if (!(x?.preco > 0)) { if (!token) falhou(a.id, new Error(`${a.ticker} não está na lista da brapi. Pode ter mudado de código ou saído da bolsa.`)); continue; }
          cotacoes[a.id] = daLista(x, cat.consultadoEm, p.data);
          if (p.encerrado) series[a.id] = { [p.data]: [x.preco, 'lista', 0] };
        }
      } catch (e) { falhou(null, e); }
    }
    // Com token, a cotação de cada ativo vem com a hora do negócio. O plano gratuito permite 1.000 consultas por mês.
    if (token) for (const a of naCarteira.filter(x => x.mercado === 'B3')) {
      const antiga = estado.cotacoes.get(a.id);
      if (antiga?.fonte === 'brapi' && recente(antiga.consultadoEm, manual ? 30 : 240)) { cotacoes[a.id] = antiga; continue; }
      try {
        const c = await brapi.cotar(a.ticker, token);
        if (c) { cotacoes[a.id] = c; if (c.data && (c.data < p.data || p.encerrado)) series[a.id] = { ...series[a.id], [c.data]: [c.preco, 'brapi', 0] }; }
      } catch (e) { falhou(a.id, e); if ([401, 429, 'rede'].includes(e.codigo)) break; }
    }
  })());
  tarefas.push((async () => {
    if (!deFora.length) return;
    if (!chaveTd) { for (const a of deFora) falhou(a.id, new Error(`${a.ticker}: para cotar ativos do exterior, cadastre a chave gratuita da Twelve Data em Ajustes ou informe o preço à mão.`)); return; }
    const fila = [...deFora].sort((a, b) => (estado.cotacoes.get(a.id)?.consultadoEm ?? '').localeCompare(estado.cotacoes.get(b.id)?.consultadoEm ?? ''));
    let faltou = 0;
    for (const a of fila) {
      if (recente(estado.cotacoes.get(a.id)?.consultadoEm, 2)) continue;
      if (!td.vagas()) { faltou++; continue; }
      try {
        const c = await td.cotar(a, chaveTd);
        if (c) { cotacoes[a.id] = c; if (c.data && !c.aberta) series[a.id] = { [c.data]: [c.preco, 'td', 0] }; }
      } catch (e) { falhou(a.id, e); if ([401, 429, 'rede'].includes(e.codigo)) break; }
    }
    if (faltou) falhou(null, new Error(`A Twelve Data permite ${td.POR_MINUTO} consultas por minuto. Toque em atualizar de novo em 1 minuto para cotar ${faltou === 1 ? 'o que faltou' : `os outros ${faltou}`}.`));
  })());
  tarefas.push(atualizarCambio(series, falhou), atualizarIndices(series, falhou), atualizarTesouro(series, meta, falhou));
  await Promise.all(tarefas);
  meta.atualizacao = { em: new Date().toISOString(), falhas };
  await gravarMercado({ series, cotacoes, meta });
  await completarCadastros();
  completarExterior().catch(e => console.warn('Histórico do exterior:', e.message)); // segue em segundo plano, no ritmo permitido
  completarLogos().catch(e => console.warn('Logos:', e.message));
  return { falhas };
}
/** Baixa os logos que faltam, a não ser que você os tenha desligado. Quem não tem logo volta a ser procurado depois de um mês. */
let buscandoLogos = null;
export function completarLogos() { return (buscandoLogos ??= executarLogos().finally(() => { buscandoLogos = null; })); }
async function executarLogos() {
  const ligados = () => !demo() && preferencias().logos !== false && navigator.onLine; if (!ligados()) return;
  const falta = a => { const t = estado.meta.logos?.[a.ticker]; return !t?.img && !(t?.em > somarDias(hoje(), -30)); }, guardar = novos => gravarMercado({ meta: { logos: { ...estado.meta.logos, ...novos } } });
  const daB3 = lista('ativo').filter(a => a.mercado === 'B3' && falta(a)).map(a => a.ticker), novos = {};
  for (let i = 0; i < daB3.length; i += 6) await Promise.all(daB3.slice(i, i + 6).map(async t => { try { novos[t] = { img: await baixarLogo(t), em: hoje() }; } catch (e) { console.warn(e.message); } }));
  if (Object.keys(novos).length) await guardar(novos);
  // Exterior: usa a mesma chave das cotações, no ritmo permitido e só depois delas.
  await completando; const { td: chaveTd } = chaves(); if (!chaveTd) return;
  for (const a of posicoesAtuais().filter(e => Math.abs(e.q) > 1e-8).map(e => e.ativo).filter(a => !['B3', 'TD'].includes(a.mercado) && falta(a))) {
    await td.esperarVaga(); if (!ligados() || chaves().td !== chaveTd) return;
    try { const url = await td.logo(a, chaveTd); await guardar({ [a.ticker]: { img: url ? await baixarFoto(url) : null, em: hoje() } }); }
    catch (e) { console.warn(`Logo de ${a.ticker}:`, e.message); if (![403, 404].includes(e.codigo)) return; await guardar({ [a.ticker]: { img: null, em: hoje() } }); }
  }
}
/** Completa sozinho o histórico dos ativos do exterior, inclusive os já vendidos. Cada um é tentado uma vez por dia. */
let completando = null;
export function completarExterior() { return (completando ??= executarExterior().finally(() => { completando = null; })); }
async function executarExterior() {
  const { td: chaveTd } = chaves(); if (!chaveTd || demo()) return;
  const alvos = posicoesAtuais().filter(e => !['B3', 'TD'].includes(e.ativo.mercado)).map(e => ({ a: e.ativo, primeira: primeiraData(e.ativo.id), fim: Math.abs(e.q) > 1e-8 ? hoje() : e.linha.at(-1)?.data })).filter(x => x.primeira && x.fim);
  for (const { a, primeira, fim } of alvos) {
    const de = td.faltaDesde(estado.series.get(a.id)?.pontos, primeira, fim); if (!de || estado.meta.historicoTd?.[a.id] === hoje()) continue;
    await td.esperarVaga(); if (chaves().td !== chaveTd) return;
    try {
      const pontos = await td.historico(a, chaveTd, somarDias(de, -7), hoje());
      await gravarMercado({ series: { [a.id]: pontos }, meta: { historicoTd: { ...estado.meta.historicoTd, [a.id]: hoje() } } });
    } catch (e) {
      console.warn(`Histórico de ${a.ticker}:`, e.message); if ([401, 429, 'rede'].includes(e.codigo)) return; // tenta de novo na próxima atualização
      await gravarMercado({ meta: { historicoTd: { ...estado.meta.historicoTd, [a.id]: hoje() } } });
    }
  }
}
/** Ativos importados sem internet ganham nome, classe e setor quando o catálogo chega. */
async function completarCadastros() {
  const cat = new Map((estado.meta.catalogo?.itens ?? []).map(x => [x.ticker, x])), salvar = [];
  for (const a of lista('ativo')) { const c = a.incompleto && cat.get(a.ticker); if (c) salvar.push(['ativo', { ...a, nome: c.nome, classe: c.classe, setor: a.setor ?? c.setor ?? undefined, pais: a.pais ?? c.pais ?? undefined, isin: c.isin ?? undefined, incompleto: undefined }]); }
  // Exterior: a consulta leva o código do ativo à Twelve Data, então só acontece se a chave foi informada.
  if (chaves().td) for (const a of lista('ativo').filter(x => x.incompleto && x.mercado === 'EUA').slice(0, 4)) {
    try { const c = (await td.buscarAtivos(a.ticker)).find(x => x.ticker === a.ticker && x.mercado === 'EUA'); if (c) salvar.push(['ativo', { ...a, nome: c.nome, classe: c.classe, mic: c.mic, moeda: a.moeda, incompleto: undefined }]); } catch { /* tenta de novo na próxima atualização */ }
  }
  if (salvar.length) await aplicar({ salvar });
}

export async function atualizarCambio(series = {}, falhou = () => {}) {
  const ativos = mapa('ativo'), primeira = {};
  const usar = (m, d) => { if (m && m !== 'BRL' && d && (!primeira[m] || d < primeira[m])) primeira[m] = d; };
  for (const o of lista('operacao')) usar(ativos.get(o.ativoId)?.moeda, o.data);
  for (const p of lista('provento')) usar(ativos.get(p.ativoId)?.moeda, p.dataPagamento);
  for (const c of lista('caixa')) { usar(c.moeda, c.data); usar(c.moedaDestino, c.data); }
  for (const a of acompanhados()) usar(a.moeda, hoje());
  await Promise.all(Object.entries(primeira).map(async ([m, d]) => {
    const datas = Object.keys(estado.series.get(`FX:${m}`)?.pontos ?? {}).sort(), precisa = somarDias(d, -10);
    const de = datas.length && diasEntre(precisa, datas[0]) <= 7 ? somarDias(datas.at(-1), -5) : precisa;
    try { series[`FX:${m}`] = await ptax(m, de, hoje()); } catch (e) { falhou(`FX:${m}`, e); }
  }));
  return series;
}
/** CDI e IPCA desde a primeira operação. Só busca o que falta. */
async function atualizarIndices(series, falhou) {
  const inicio = lista('operacao').map(o => o.data).sort()[0]; if (!inicio) return;
  await Promise.all([['IX:CDI', 12, 10], ['IX:IPCA', 433, 40]].map(async ([id, codigo, antes]) => {
    const datas = Object.keys(estado.series.get(id)?.pontos ?? {}).sort(), precisa = somarDias(inicio, -antes), tem = datas.length && diasEntre(precisa, datas[0]) <= antes;
    try { series[id] = await serieDoBC(codigo, tem ? somarDias(datas.at(-1), -antes) : precisa, hoje()); } catch (e) { if (e.codigo !== 304 || !tem) falhou(id, e); } // 304 é "não mudou": com a série já guardada, não há o que avisar
  }));
}
/** Preços do Tesouro desde a primeira compra. O arquivo traz todos os títulos: o pedido só mostra os anos, não o que você tem. */
async function atualizarTesouro(series, meta, falhou) {
  const alvos = lista('ativo').filter(a => a.mercado === 'TD').map(a => ({ a, de: primeiraData(a.id) })).filter(x => x.de); if (!alvos.length) return;
  const anos = new Set(alvos.flatMap(({ a, de }) => anosQueFaltam(somarDias(de, -10), Object.keys(estado.series.get(a.id)?.pontos ?? {}), hoje())));
  try {
    const arquivos = (await Promise.all([...anos].sort().map(precosDoAno))).filter(Boolean);
    for (const { a } of alvos) for (const j of arquivos) j.titulos[a.ticker]?.forEach((v, i) => { if (v > 0) (series[a.id] ??= {})[j.datas[i]] = [v, 'tesouro', 0]; });
    if (arquivos.length) meta.tesouro = titulosDe(arquivos.at(-1));
    for (const { a } of alvos) if (!series[a.id] && !estado.series.get(a.id)) falhou(a.id, new Error(`${a.nome} não está na lista de preços do Tesouro. Confira o nome e o ano.`));
  } catch (e) { falhou(alvos[0].a.id, e); }
}
/** Títulos com preço no último dia publicado: é o que dá para comprar ou resgatar hoje. */
const titulosDe = j => ({ em: j.datas.at(-1), titulos: Object.keys(j.titulos).filter(t => j.titulos[t].at(-1) > 0) });
export async function listaDoTesouro() {
  if (!recente(estado.meta.tesouro?.em, 10 * 1440) && !demo()) { const ano = +hoje().slice(0, 4), j = await precosDoAno(ano) ?? await precosDoAno(ano - 1); if (j) await gravarMercado({ meta: { tesouro: titulosDe(j) } }); }
  return estado.meta.tesouro?.titulos ?? [];
}
/** PTAX de uma data específica, para preencher o formulário. */
export async function cambioDoDia(moeda, data) {
  const achar = () => new Precos({ series: estado.series, cotacoes: new Map() }).cambio(moeda, data);
  if (!achar() && !demo()) await gravarMercado({ series: { [`FX:${moeda}`]: await ptax(moeda, somarDias(data, -10), data) } });
  return achar();
}

/** Histórico de fechamentos para os ativos que já estiveram na carteira. */
export async function buscarHistorico(progresso = () => {}) {
  const { brapi: token, td: chaveTd } = chaves(), falhas = [], feitos = [];
  const alvos = posicoesAtuais().map(e => e.ativo).filter(a => a.mercado !== 'TD'); // o Tesouro já vem completo em cada atualização
  for (const [i, a] of alvos.entries()) {
    progresso(i, alvos.length, a.ticker);
    const de = somarDias(primeiraData(a.id) ?? hoje(), -7);
    try {
      let pontos;
      if (a.mercado === 'B3') {
        if (!token && !brapi.LIVRES.includes(a.ticker)) { falhas.push({ id: a.id, texto: `${a.ticker}: precisa de token da brapi ou do arquivo COTAHIST da B3.` }); continue; }
        pontos = await brapi.historico(a.ticker, token, de);
      } else {
        if (!chaveTd) { falhas.push({ id: a.id, texto: `${a.ticker}: precisa da chave gratuita da Twelve Data.` }); continue; }
        await td.esperarVaga(s => progresso(i, alvos.length, `${a.ticker} (a Twelve Data libera mais consultas em ${s} segundos)`));
        pontos = await td.historico(a, chaveTd, de, hoje());
      }
      await gravarMercado({ series: { [a.id]: pontos } });
      feitos.push(`${a.ticker}: ${Object.keys(pontos).length} fechamentos`);
    } catch (e) { falhas.push({ id: a.id, texto: `${a.ticker}: ${e.message}` }); }
  }
  return { feitos, falhas };
}

export { aliquotaJcp };

/** O provento publicado já está na carteira? No passado basta mesmo tipo e data próxima; no futuro, também o valor. */
export function jaRegistrado(d, ativoId, proventos, dia = hoje()) {
  return proventos.some(r => r.ativoId === ativoId && r.tipo === d.tipo && d.dataPagamento && Math.abs(diasEntre(r.dataPagamento, d.dataPagamento)) <= 6 && ((r.status === 'recebido' && d.dataPagamento <= dia) || Math.abs(r.valorBruto - d.valorBruto) <= 0.02 + d.valorBruto * 0.03));
}

/** Pagamentos anunciados pelas empresas que ainda não estão na carteira. São previsão: aparecem em “A receber”, mas não viram lançamento. */
export const aReceber = (propostas, proventos, dia = hoje()) => (propostas ?? []).filter(p => p.destino === 'provento' && p.dados.dataPagamento && p.dados.dataPagamento >= dia && !jaRegistrado(p.dados, `B3:${p.dados.ticker}`, proventos, dia))
  .map(p => ({ ...p.dados, id: null, ativoId: `B3:${p.dados.ticker}`, status: 'anunciado', fonte: p.fonte ?? 'brapi.dev' }));

/** Proventos anunciados na B3 e, onde ela não cobre, na brapi, que também traz desdobramentos. São propostas a conferir: nada é gravado aqui. */
export async function buscarProventos(progresso = () => {}) {
  const { brapi: token } = chaves(), propostas = [], falhas = [];
  const ativos = mapa('ativo'), eventos = lista('evento'), calc = calcular({ ativos, operacoes: lista('operacao'), eventos, proventos: lista('provento') });
  const precos = new Precos({ series: estado.series, cotacoes: new Map(), eventos }), limite = somarDias(hoje(), -180);
  // Quem saiu da carteira há mais de seis meses não tem mais o que receber.
  const alvos = [...calc.values()].filter(e => e.ativo.mercado === 'B3' && (e.q > 1e-8 || (e.linha.at(-1)?.data ?? '') > limite));
  // Sem token, só estes códigos respondem. Pede sempre todos: assim a consulta não revela quais você tem.
  if (!token) await Promise.allSettled(brapi.LIVRES.filter(t => !alvos.some(e => e.ativo.ticker === t)).map(t => brapi.proventos(t, token, 'acao', hoje())));
  let b3 = null; try { b3 = await anunciadosNaB3(); } catch (e) { falhas.push({ id: null, texto: e.message }); }
  let n = 0;
  for (const [i, e] of alvos.entries()) {
    const a = e.ativo; progresso(i, alvos.length, a.ticker);
    const naB3 = b3?.cobre(a.ticker) ? b3.de(a.ticker) : null, naBrapi = token || brapi.LIVRES.includes(a.ticker); let r = { dinheiro: [], acoes: [] };
    if (!naB3 && !naBrapi) { falhas.push({ id: a.id, semFonte: true, texto: `${a.ticker}: a B3 não lista proventos deste tipo de ativo na página de empresas. Precisa de token da brapi.` }); continue; }
    if (naBrapi) try { r = await brapi.proventos(a.ticker, token, a.classe, primeiraData(a.id) ?? hoje()); } catch (x) { if (!naB3) { falhas.push({ id: a.id, texto: `${a.ticker}: ${x.message}` }); if ([401, 429, 'rede'].includes(x.codigo)) break; continue; } }
    // Onde a B3 cobre, vale ela; a brapi só completa o que é mais antigo.
    if (naB3) r = { ...r, dinheiro: [...naB3, ...r.dinheiro.filter(p => p.dataPagamento && p.dataPagamento < b3.desde)] };
    for (const p of r.dinheiro) {
      const q = p.dataCom ? situacaoEm(e, p.dataCom).q : 0;
      if (!(q > 0) || !(p.valor > 0)) continue;
      // O valor vem na escala de ações de hoje; volta para a escala da data-com, que é a da sua quantidade.
      const unit = p.bruto ?? p.valor * precos.fator(a.id, p.dataCom, hoje()), bruto = Math.round(q * unit * 100) / 100;
      const imposto = p.tipo === 'jcp' ? Math.round(bruto * aliquotaJcp(p.dataPagamento ?? hoje()) * 100) / 100 : 0;
      if (jaRegistrado({ tipo: p.tipo, dataPagamento: p.dataPagamento, valorBruto: bruto }, a.id, lista('provento'))) continue;
      propostas.push({ n: ++n, destino: 'provento', erros: p.dataPagamento ? [] : ['A empresa ainda não informou a data de pagamento.'], avisos: [`${p.prazoMaximo ? 'A empresa informou só o prazo máximo do pagamento. ' : ''}${p.dataPagamento <= hoje() ? 'Entra como anunciado: confirme o recebimento depois de conferir o extrato.' : ''}`.trim()].filter(Boolean),
        fonte: naB3 ? 'B3' : 'brapi.dev', original: `${naB3 ? 'B3' : 'brapi.dev'} · data-com ${p.dataCom} · R$ ${unit} por ação`, dados: { ticker: a.ticker, mercado: 'B3', tipo: p.tipo, status: 'anunciado', dataCom: p.dataCom, dataPagamento: p.dataPagamento, quantidade: q, valorUnitario: unit, valorBruto: bruto, imposto, conta: contaDe(a.id) } });
    }
    for (const x of r.acoes) {
      const dataEx = x.dataEx ?? (x.dataCom && somarDias(x.dataCom, 1));
      if (!x.tipo || !dataEx || !(x.fator > 0) || !(situacaoEm(e, somarDias(dataEx, -1)).q > 0)) continue;
      if (eventos.some(v => v.ativoId === a.id && Math.abs(diasEntre(v.data, dataEx)) <= 5)) continue;
      const bonus = x.tipo === 'bonificacao', [de, para] = x.fator >= 1 ? [1, x.fator] : [Math.round(1 / x.fator * 1e6) / 1e6, 1];
      propostas.push({ n: ++n, destino: 'evento', erros: [], avisos: bonus ? ['Informe o custo atribuído por ação, divulgado pela empresa. Sem ele, as ações novas entram com custo zero.'] : [], original: `brapi.dev · data ex ${dataEx} · fator ${x.fator}`,
        dados: { ticker: a.ticker, mercado: 'B3', tipo: x.tipo, data: dataEx, ...(bonus ? { percentual: (x.fator - 1) * 100, custoUnitario: 0 } : { de, para }) } });
    }
  }
  return { propostas, falhas };
}
const contaDe = id => { const c = new Set(lista('operacao').filter(o => o.ativoId === id).map(o => o.conta ?? '')); return c.size === 1 ? [...c][0] : ''; };
