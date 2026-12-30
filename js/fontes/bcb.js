// Banco Central: PTAX de venda, boletim de fechamento. Fonte oficial, sem chave.
import { buscarJson } from './rede.js';

export const MOEDAS = { BRL: 'Real', USD: 'Dólar americano', EUR: 'Euro', GBP: 'Libra esterlina', CAD: 'Dólar canadense', AUD: 'Dólar australiano', CHF: 'Franco suíço', JPY: 'Iene', DKK: 'Coroa dinamarquesa', NOK: 'Coroa norueguesa', SEK: 'Coroa sueca' };
const us = d => `${d.slice(5, 7)}-${d.slice(8, 10)}-${d.slice(0, 4)}`;
export async function ptax(moeda, de, ate) {
  const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@m,dataInicial=@i,dataFinalCotacao=@f)?@m='${moeda}'&@i='${us(de)}'&@f='${us(ate)}'&$filter=contains(tipoBoletim,'Fechamento')&$select=cotacaoVenda,dataHoraCotacao&$format=json`;
  const j = await buscarJson(url, { nome: 'o Banco Central', espera: 40000 }), pontos = {};
  for (const x of j.value ?? []) if (x.cotacaoVenda > 0) pontos[x.dataHoraCotacao.slice(0, 10)] = [x.cotacaoVenda, 'bcb', 0];
  return pontos;
}
