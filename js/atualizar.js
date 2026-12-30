// Busca cotações, câmbio, histórico e proventos. Cada falha vira um aviso legível; o que deu certo é gravado.
import { estado, mapa, lista, gravarMercado, aplicar, demo } from './estado.js';
import { hoje, pregao, somarDias, diasEntre } from './datas.js';
import { calcular, situacaoEm } from './motor/posicoes.js';
import { Precos } from './motor/precos.js';
import * as brapi from './fontes/brapi.js';
import * as td from './fontes/twelvedata.js';
import { ptax } from './fontes/bcb.js';

export const chaves = () => estado.meta.chaves ?? {};
const recente = (iso, minutos) => iso && Date.now() - new Date(iso) < minutos * 60000;
const pausa = ms => new Promise(r => setTimeout(r, ms));

const posicoesAtuais = () => [...calcular({ ativos: mapa('ativo'), operacoes: lista('operacao'), eventos: lista('evento'), proventos: lista('provento') }).values()];
const primeiraData = id => [...lista('operacao'), ...lista('evento').filter(e => e.destinoId === id).map(e => ({ ...e, ativoId: id }))].filter(o => o.ativoId === id).map(o => o.data).sort()[0];

let emCurso = null;
/** `manual` ignora o intervalo mínimo entre consultas. Chamadas simultâneas aproveitam a mesma busca. */
export function atualizar(opcoes = {}) { return (emCurso ??= executar(opcoes).finally(() => { emCurso = null; })); }

async function executar({ manual = false } = {}) {
  if (demo()) return { falhas: [], demo: true };
  if (!manual && recente(estado.meta.atualizacao?.em, 30)) return null;
  const falhas = [], cotacoes = {}, series = {}, meta = {};
  const falhou = (id, e) => falhas.push({ id, texto: e.message });
  const naCarteira = posicoesAtuais().filter(e => e.q > 0).map(e => e.ativo), daB3 = naCarteira.filter(a => a.mercado === 'B3'), deFora = naCarteira.filter(a => a.mercado !== 'B3');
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
        for (const a of daB3) {
          const x = porTicker.get(a.ticker);
          if (!(x?.preco > 0)) { if (!token) falhou(a.id, new Error(`${a.ticker} não está na lista da brapi. Pode ter mudado de código ou saído da bolsa.`)); continue; }
          cotacoes[a.id] = { preco: x.preco, anterior: x.variacao == null ? null : x.preco / (1 + x.variacao / 100), data: null, sessao: p.data, dataHora: null, consultadoEm: cat.consultadoEm, fonte: 'lista', moeda: 'BRL' };
          if (p.encerrado) series[a.id] = { [p.data]: [x.preco, 'lista', 0] };
        }
      } catch (e) { falhou(null, e); }
    }
    // Com token, a cotação de cada ativo vem com a hora do negócio. O plano gratuito permite 1.000 consultas por mês.
    if (token) for (const a of daB3) {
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
    for (const a of fila.slice(0, td.POR_MINUTO)) {
      try {
        const c = await td.cotar(a, chaveTd);
        if (c) { cotacoes[a.id] = c; if (c.data && !c.aberta) series[a.id] = { [c.data]: [c.preco, 'td', 0] }; }
      } catch (e) { falhou(a.id, e); if ([401, 429, 'rede'].includes(e.codigo)) break; }
    }
    if (fila.length > td.POR_MINUTO) falhou(null, new Error(`A Twelve Data permite ${td.POR_MINUTO} consultas por minuto. Toque em atualizar de novo em 1 minuto para cotar os outros ${fila.length - td.POR_MINUTO}.`));
  })());
  tarefas.push(atualizarCambio(series, falhou));
  await Promise.all(tarefas);
  meta.atualizacao = { em: new Date().toISOString(), falhas };
  await gravarMercado({ series, cotacoes, meta });
  await completarCadastros();
  return { falhas };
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
  await Promise.all(Object.entries(primeira).map(async ([m, d]) => {
    const datas = Object.keys(estado.series.get(`FX:${m}`)?.pontos ?? {}).sort(), precisa = somarDias(d, -10);
    const de = datas.length && diasEntre(precisa, datas[0]) <= 7 ? somarDias(datas.at(-1), -5) : precisa;
    try { series[`FX:${m}`] = await ptax(m, de, hoje()); } catch (e) { falhou(`FX:${m}`, e); }
  }));
  return series;
}
/** PTAX de uma data específica, para preencher o formulário. */
export async function cambioDoDia(moeda, data) {
  const achar = () => new Precos({ series: estado.series, cotacoes: new Map() }).cambio(moeda, data);
  if (!achar() && !demo()) await gravarMercado({ series: { [`FX:${moeda}`]: await ptax(moeda, somarDias(data, -10), data) } });
  return achar();
}

/** Histórico de fechamentos para os ativos que já estiveram na carteira. */
export async function buscarHistorico(progresso = () => {}) {
  const { brapi: token, td: chaveTd } = chaves(), falhas = [], feitos = []; let naTd = 0;
  const alvos = posicoesAtuais().map(e => e.ativo);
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
        if (naTd && naTd % td.POR_MINUTO === 0) { progresso(i, alvos.length, `${a.ticker} (aguardando 1 minuto pelo limite da Twelve Data)`); await pausa(61000); }
        naTd++; pontos = await td.historico(a, chaveTd, de, hoje());
      }
      await gravarMercado({ series: { [a.id]: pontos } });
      feitos.push(`${a.ticker}: ${Object.keys(pontos).length} fechamentos`);
    } catch (e) { falhas.push({ id: a.id, texto: `${a.ticker}: ${e.message}` }); }
  }
  return { feitos, falhas };
}

/** IR na fonte sobre JCP: 15% até 2025; 17,5% desde 1º/01/2026 (Lei Complementar 224/2025). */
export const aliquotaJcp = dataPagamento => (dataPagamento >= '2026-01-01' ? 0.175 : 0.15);

/** Proventos e eventos publicados pela brapi, como propostas a conferir. Nada é gravado aqui. */
export async function buscarProventos(progresso = () => {}) {
  const { brapi: token } = chaves(), propostas = [], falhas = [];
  const ativos = mapa('ativo'), eventos = lista('evento'), calc = calcular({ ativos, operacoes: lista('operacao'), eventos, proventos: lista('provento') });
  const precos = new Precos({ series: estado.series, cotacoes: new Map(), eventos }), alvos = [...calc.values()].filter(e => e.ativo.mercado === 'B3');
  let n = 0;
  for (const [i, e] of alvos.entries()) {
    const a = e.ativo; progresso(i, alvos.length, a.ticker);
    if (!token && !brapi.LIVRES.includes(a.ticker)) { falhas.push({ id: a.id, texto: `${a.ticker}: precisa de token da brapi com plano que inclua proventos.` }); continue; }
    let r; try { r = await brapi.proventos(a.ticker, token, a.classe, primeiraData(a.id) ?? hoje()); } catch (x) { falhas.push({ id: a.id, texto: `${a.ticker}: ${x.message}` }); if ([401, 429, 'rede'].includes(x.codigo)) break; continue; }
    for (const p of r.dinheiro) {
      const q = p.dataCom ? situacaoEm(e, p.dataCom).q : 0;
      if (!(q > 0) || !(p.valor > 0)) continue;
      // O valor vem na escala de ações de hoje; volta para a escala da data-com, que é a da sua quantidade.
      const unit = p.bruto ?? p.valor * precos.fator(a.id, p.dataCom, hoje()), bruto = Math.round(q * unit * 100) / 100;
      const imposto = p.tipo === 'jcp' ? Math.round(bruto * aliquotaJcp(p.dataPagamento ?? hoje()) * 100) / 100 : 0;
      propostas.push({ n: ++n, destino: 'provento', erros: p.dataPagamento ? [] : ['A empresa ainda não informou a data de pagamento.'], avisos: [`${p.prazoMaximo ? 'A empresa informou só o prazo máximo do pagamento. ' : ''}${p.dataPagamento <= hoje() ? 'Entra como anunciado: confirme o recebimento depois de conferir o extrato.' : ''}`.trim()].filter(Boolean),
        original: `brapi.dev · data-com ${p.dataCom} · R$ ${unit} por ação`, dados: { ticker: a.ticker, mercado: 'B3', tipo: p.tipo, status: 'anunciado', dataCom: p.dataCom, dataPagamento: p.dataPagamento, quantidade: q, valorUnitario: unit, valorBruto: bruto, imposto, conta: contaDe(a.id) } });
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
