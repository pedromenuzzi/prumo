// Banco Central: PTAX de venda, boletim de fechamento. Fonte oficial, sem chave.
import { buscarJson } from './rede.js';
import { somarDias, somarMeses } from '../datas.js';
// cache: 'no-store' para o aparelho nunca perguntar "mudou?": ver parteDoBC.

export const MOEDAS = { BRL: 'Real', USD: 'Dólar americano', EUR: 'Euro', GBP: 'Libra esterlina', CAD: 'Dólar canadense', AUD: 'Dólar australiano', CHF: 'Franco suíço', JPY: 'Iene', DKK: 'Coroa dinamarquesa', NOK: 'Coroa norueguesa', SEK: 'Coroa sueca' };
const us = d => `${d.slice(5, 7)}-${d.slice(8, 10)}-${d.slice(0, 4)}`;
const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
/**
 * Um pedaço da série. O servidor do Banco Central guarda por alguns minutos a resposta "não mudou" (304) dada a quem já tinha os dados
 * e a repete, vazia, a todos que pedem as mesmas datas, mesmo sem cache. Um dia a mais no começo é outro endereço, e a resposta vem inteira.
 */
async function parteDoBC(codigo, de, ate) {
  for (let recuo = 0; ; recuo++) {
    try { return await buscarJson(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${br(somarDias(de, -recuo))}&dataFinal=${br(ate)}`, { nome: 'o Banco Central', espera: 40000, cache: 'no-store' }); }
    catch (e) { if (e.codigo !== 304 || recuo === 3) throw e; }
  }
}
/** Séries do SGS: 12 é o CDI de cada dia útil (% ao dia); 433 é o IPCA do mês (%). Uma consulta diária aceita no máximo dez anos: períodos maiores vão em partes. */
export async function serieDoBC(codigo, de, ate) {
  const pontos = {};
  for (let i = de; i <= ate;) {
    const limite = somarDias(somarMeses(i, 120), -8), f = limite < ate ? limite : ate, j = await parteDoBC(codigo, i, f); // a semana de folga é dos recuos
    for (const x of Array.isArray(j) ? j : []) { const v = Number(x.valor), [d, m, a] = String(x.data).split('/'); if (Number.isFinite(v) && a?.length === 4) pontos[`${a}-${m}-${d}`] = [v, 'bcb', 0]; }
    i = somarDias(f, 1);
  }
  return pontos;
}
export async function ptax(moeda, de, ate) {
  const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@m,dataInicial=@i,dataFinalCotacao=@f)?@m='${moeda}'&@i='${us(de)}'&@f='${us(ate)}'&$filter=contains(tipoBoletim,'Fechamento')&$select=cotacaoVenda,dataHoraCotacao&$format=json`;
  const j = await buscarJson(url, { nome: 'o Banco Central', espera: 40000, cache: 'no-store' }), pontos = {};
  for (const x of j.value ?? []) if (x.cotacaoVenda > 0) pontos[x.dataHoraCotacao.slice(0, 10)] = [x.cotacaoVenda, 'bcb', 0];
  return pontos;
}
