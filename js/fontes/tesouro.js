// Preços do Tesouro Direto: arquivos anuais publicados junto com o app, copiados da lista oficial por uma rotina diária.
import { buscarJson } from './rede.js';

/** { datas, titulos: { 'Selic 2031': [preço de resgate ou null, ...] } }, ou null quando o ano ainda não tem preço publicado. */
export async function precosDoAno(ano) {
  try { return await buscarJson(`./dados/tesouro/${ano}.json`, { nome: 'A lista de preços do Tesouro' }); }
  catch (e) { if (e.codigo === 404) return null; throw e; }
}
