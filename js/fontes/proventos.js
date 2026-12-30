// Proventos anunciados na B3: arquivo publicado junto com o app, copiado da página pública da B3 por uma rotina diária.
import { buscarJson } from './rede.js';

const TIPOS = { d: 'dividendo', j: 'jcp', r: 'rendimento', a: 'amortizacao', o: 'outro' };
const emissor = ticker => ticker.slice(0, 4);

/** { em, empresas: Set, de(ticker) }, ou null quando o arquivo ainda não existe. Pede sempre o arquivo inteiro: não mostra o que você tem. */
export async function anunciadosNaB3() {
  let j; try { j = await buscarJson('./dados/proventos/anunciados.json', { nome: 'A lista de proventos da B3' }); } catch (e) { if (e.codigo === 404) return null; throw e; }
  return preparar(j);
}
export function preparar(j) {
  const empresas = new Set(j.empresas.split(' '));
  return {
    em: j.em, desde: j.desde, cobre: ticker => /^[A-Z][A-Z0-9]{3}\d{1,2}$/.test(ticker) && empresas.has(emissor(ticker)),
    de: ticker => (j.proventos[ticker] ?? []).map(([t, dataCom, dataPagamento, valor]) => ({ tipo: TIPOS[t] ?? 'outro', dataCom, dataPagamento, valor, bruto: valor, prazoMaximo: false }))
  };
}
