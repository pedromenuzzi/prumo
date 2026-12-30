export const CLASSES = {
  acao: 'Ações', unit: 'Units', fii: 'FIIs', etf: 'ETFs', tesouro: 'Tesouro Direto', bdr: 'BDRs', fiagro: 'Fiagros', fiinfra: 'FI-Infra',
  acao_ext: 'Ações no exterior', etf_ext: 'ETFs no exterior', reit: 'REITs', outro: 'Outros'
};
/** Units são pacotes de ações: nas telas e nos filtros, contam como ações. */
export const grupoDe = classe => (classe === 'unit' ? 'acao' : classe);
export const MERCADOS = { B3: 'Brasil (B3)', TD: 'Tesouro Direto', EUA: 'Estados Unidos', OUTRO: 'Outro mercado' };
export const SEM_DADO = 'Não informado';

const DIMENSOES = {
  classe: p => CLASSES[grupoDe(p.ativo.classe)] ?? 'Outros', ativo: p => p.ativo.ticker, setor: p => p.ativo.setor || SEM_DADO,
  pais: p => p.ativo.pais || SEM_DADO, moeda: p => p.ativo.moeda
};

/** Posições com valor em reais, agrupadas pela dimensão. Caixa entra como grupo próprio quando informado. */
export function distribuir(posicoes, dimensao, caixa = []) {
  const grupos = new Map();
  const somar = (nome, valor) => grupos.set(nome, (grupos.get(nome) ?? 0) + valor);
  for (const p of posicoes) if (p.valorBRL > 0) somar(DIMENSOES[dimensao](p), p.valorBRL);
  for (const c of caixa) if (c.brl > 0) somar(dimensao === 'moeda' ? c.moeda : dimensao === 'pais' ? (c.moeda === 'BRL' ? 'Brasil' : SEM_DADO) : 'Caixa', c.brl);
  const total = [...grupos.values()].reduce((a, b) => a + b, 0);
  return [...grupos].map(([nome, valor]) => ({ nome, valor, parte: total ? valor / total : 0 })).sort((a, b) => b.valor - a.valor);
}

/** Indicadores descritivos de concentração. Não são recomendação. */
export function diversificacao(posicoes) {
  const g = distribuir(posicoes, 'ativo');
  if (!g.length) return null;
  const hhi = g.reduce((s, x) => s + x.parte ** 2, 0);
  const grupo = d => distribuir(posicoes, d);
  const setores = grupo('setor').filter(x => x.nome !== SEM_DADO), paises = grupo('pais').filter(x => x.nome !== SEM_DADO);
  return {
    ativos: g.length, efetivos: 1 / hhi, maior: g[0], tres: soma(g, 3), cinco: soma(g, 5),
    classes: grupo('classe').length, setores: setores.length, maiorSetor: setores[0] ?? null,
    exterior: paises.filter(x => x.nome !== 'Brasil').reduce((s, x) => s + x.parte, 0), semPais: grupo('pais').find(x => x.nome === SEM_DADO)?.parte ?? 0
  };
}
const soma = (g, n) => g.slice(0, n).reduce((s, x) => s + x.parte, 0);
