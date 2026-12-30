// Índices para comparar com a carteira. CDI e IPCA vêm do Banco Central; os de bolsa usam o preço de um ETF
// que segue o índice, porque esse preço está no mesmo arquivo da B3 e o nível do índice não.
import { diasEntre, fimDoMes, somarDias } from '../datas.js';

export const INDICES = [
  { id: 'cdi', nome: 'CDI', cor: 'var(--s4)', serie: 'IX:CDI' },
  { id: 'ipca', nome: 'IPCA', cor: 'var(--tinta2)', serie: 'IX:IPCA' },
  { id: 'ibov', nome: 'Ibovespa', ticker: 'BOVA11', cor: 'var(--s3)' },
  { id: 'smll', nome: 'Small caps', ticker: 'SMAL11', cor: 'var(--s7)' },
  { id: 'idiv', nome: 'Dividendos', ticker: 'DIVO11', cor: 'var(--s2)' },
  { id: 'sp500', nome: 'S&P 500 em reais', ticker: 'IVVB11', cor: 'var(--s5)' }
];
export const REFERENCIAS = INDICES.filter(x => x.ticker).map(x => x.ticker);
const FOLGA_CDI = 6; // dias corridos sem taxa publicada: cobre feriado prolongado, não uma série desatualizada

/** Variação de um índice entre o fechamento de S e o de E. null quando a série não cobre o período. */
export function variacaoDoIndice(indice, S, E, precos) {
  if (S >= E) return 0;
  if (indice.ticker) { const a = precos.em(`B3:${indice.ticker}`, S), b = precos.atual(`B3:${indice.ticker}`, E), c = b && b.referencia <= E && diasEntre(b.referencia, E) <= 7 ? b : precos.em(`B3:${indice.ticker}`, E); return a && c ? c.valor / a.valor - 1 : null; }
  const taxas = precos.observacoes(indice.serie); if (!taxas.length) return null;
  let k = 1;
  if (indice.id === 'ipca') {
    // O IPCA é mensal: só entram meses inteiros dentro do período.
    if (taxas[0].data > somarDias(S, 31)) return null;
    for (const t of taxas) if (t.data > S && fimDoMes(t.data) <= E) k *= 1 + t.valor / 100;
    return k - 1;
  }
  if (diasEntre(S, taxas[0].data) > FOLGA_CDI || diasEntre(taxas.at(-1).data, E) > FOLGA_CDI) return null;
  // A taxa de um dia rende até o dia útil seguinte: conta de S (inclusive) até a véspera de E.
  for (const t of taxas) if (t.data >= S && t.data < E) k *= 1 + t.valor / 100;
  return k - 1;
}
