// brapi.dev: ativos da B3. A lista pública não exige token e traz todos os papéis de uma vez,
// então a consulta não revela quais você tem.
import { buscarJson } from './rede.js';
import { emSaoPaulo } from '../datas.js';

const API = 'https://brapi.dev/api/v2', nome = 'brapi.dev';
/** Papéis que a brapi libera sem token para teste. */
export const LIVRES = ['PETR4', 'VALE3', 'MGLU3', 'ITUB4'];
const cab = (token, ticker) => (token && !LIVRES.includes(ticker) ? { Authorization: `Bearer ${token}` } : undefined);
const dia = x => (x ? emSaoPaulo(typeof x === 'number' ? x * 1000 : x).data : null);

const CLASSE = { stock: 'acao', unit: 'unit', fii: 'fii', etf: 'etf', bdr: 'bdr', 'fi-agro': 'fiagro', 'fi-infra': 'fiinfra' };
export function doCatalogo(x) {
  const classe = CLASSE[x.subType] ?? 'outro';
  const setor = x.b3Classification?.sector ?? x.bdrClassification?.sector ?? (classe === 'fii' && x.subsector ? `FII · ${x.subsector}` : null);
  const exterior = classe === 'bdr' ? 'Exterior (via BDR)' : /investimento no exterior/i.test(x.longName ?? '') ? 'Exterior (via fundo)' : null;
  return {
    ticker: x.symbol, nome: x.name && x.name !== x.symbol ? x.name : x.longName ?? x.symbol, classe, setor, isin: x.isin ?? null,
    pais: exterior ?? (['acao', 'unit', 'fii', 'fiagro', 'fiinfra'].includes(classe) ? 'Brasil' : null),
    preco: x.quote?.lastPrice ?? null, variacao: x.quote?.changePercent ?? null
  };
}
export async function baixarLista() {
  const itens = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const j = await buscarJson(`${API}/tickers?limit=2000&page=${pagina}`, { nome, espera: 45000 });
    for (const x of j.results) if (!/^[A-Z][A-Z0-9]{3}\d{1,2}F$/.test(x.symbol)) itens.push(doCatalogo(x));
    if (!j.pagination?.hasNextPage) break;
  }
  return { itens, consultadoEm: new Date().toISOString() };
}
export async function calendario() {
  const j = await buscarJson(`${API}/market/calendar`, { nome });
  const l = j.holidays ?? Object.values(j).find(Array.isArray) ?? [];
  return l.filter(h => !h.sessionStart).map(h => h.date);
}
export async function cotar(ticker, token) {
  const j = await buscarJson(`${API}/stocks/quote?symbols=${encodeURIComponent(ticker)}`, { nome, headers: cab(token, ticker) });
  const d = j.results?.[0]?.data;
  if (!(d?.regularMarketPrice > 0)) return null;
  return { preco: d.regularMarketPrice, anterior: d.regularMarketPreviousClose ?? null, data: dia(d.regularMarketTime), dataHora: d.regularMarketTime ?? null, consultadoEm: new Date().toISOString(), fonte: 'brapi', moeda: 'BRL' };
}
/** Fechamentos diários. A brapi já ajusta por desdobramentos: por isso a base 1. */
export async function historico(ticker, token, de) {
  const livre = LIVRES.includes(ticker);
  const janela = livre && de ? `startDate=${de}` : 'range=3mo';
  const j = await buscarJson(`${API}/stocks/historical?symbols=${encodeURIComponent(ticker)}&${janela}&interval=1d&sortOrder=asc`, { nome, headers: cab(token, ticker), espera: 40000 });
  const hoje = emSaoPaulo(new Date()).data, pontos = {};
  for (const p of j.results?.[0]?.data?.historicalDataPrice ?? []) { const d = dia(p.date); if (p.close > 0 && d < hoje) pontos[d] = [p.close, 'brapi', 1, hoje]; }
  return pontos;
}
export async function proventos(ticker, token, classe, de) {
  if (classe === 'fii' && !LIVRES.includes(ticker)) {
    const j = await buscarJson(`${API}/fii/dividends?symbols=${encodeURIComponent(ticker)}&startDate=${de}`, { nome, headers: cab(token, ticker) });
    return { dinheiro: (j.dividends ?? []).map(emDinheiro), acoes: [] };
  }
  const j = await buscarJson(`${API}/stocks/dividends?symbols=${encodeURIComponent(ticker)}&startDate=${de}`, { nome, headers: cab(token, ticker) });
  const d = j.results?.[0]?.data ?? {};
  return {
    dinheiro: (d.cashDividends ?? []).map(emDinheiro),
    acoes: (d.stockDividends ?? []).map(x => ({ tipo: { DESDOBRAMENTO: 'desdobramento', GRUPAMENTO: 'grupamento', BONIFICACAO: 'bonificacao', 'BONIFICAÇÃO': 'bonificacao' }[x.label] ?? null, fator: x.factor, dataCom: dia(x.lastDatePrior), dataEx: dia(x.exDate) }))
  };
}
const emDinheiro = x => ({
  tipo: /jcp|juros/i.test(x.label) ? 'jcp' : /amortiza/i.test(x.label) ? 'amortizacao' : /rendimento/i.test(x.label) ? 'rendimento' : /dividendo/i.test(x.label) ? 'dividendo' : 'outro',
  valor: x.rate, bruto: x.rawRate ?? null, dataCom: dia(x.lastDatePrior), dataPagamento: dia(x.paymentDate), prazoMaximo: Boolean(x.paymentDateIsDeadline)
});
/** Diz se um código mudou de nome (por exemplo, por incorporação). */
export async function resolver(ticker) {
  const r = (await buscarJson(`${API}/tickers/resolve?symbols=${encodeURIComponent(ticker)}`, { nome })).results?.[0];
  return r?.changed ? { ticker: r.symbol, data: r.effectiveDate ?? null, proporcao: r.conversionRatio ?? null } : null;
}
