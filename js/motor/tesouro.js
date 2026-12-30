// Nomes dos títulos do Tesouro Direto. O mesmo título aparece escrito de jeitos diferentes no extrato, na lista oficial e na digitação.
import { semAcento } from '../formato.js';

const FAMILIAS = {
  selic: ['Selic', 'Tesouro Selic'], prefixado: ['Prefixado', 'Tesouro Prefixado'], ipca: ['IPCA+', 'Tesouro IPCA+'],
  igpm: ['IGP-M+', 'Tesouro IGPM+'], renda: ['Renda+', 'Tesouro Renda+ Aposentadoria Extra'], educa: ['Educa+', 'Tesouro Educa+']
};

/** "Tesouro IPCA+ com Juros Semestrais 2040" → { ticker: 'IPCA+ Juros 2040', nome, ano }. Devolve null se não for um título conhecido. */
export function lerTitulo(texto) {
  const s = semAcento(String(texto ?? '')).toLowerCase().replace(/[^a-z0-9]/g, '');
  const m = s.match(/^(?:tesouro)?(selic|prefixado|ipca|igpm|renda|educa)(aposentadoriaextra|comjurossemestrais|comjuros|juros)?(20\d\d)$/);
  if (!m) return null;
  const [curto, longo] = FAMILIAS[m[1]], juros = /juros/.test(m[2] ?? '');
  return { ticker: `${curto}${juros ? ' Juros' : ''} ${m[3]}`, nome: `${longo}${juros ? ' com Juros Semestrais' : ''} ${m[3]}`, ano: +m[3] };
}

/** Cadastro de um título, pronto para gravar. */
export const ativoDoTesouro = t => ({ id: `TD:${t.ticker}`, ticker: t.ticker, nome: t.nome, mercado: 'TD', classe: 'tesouro', moeda: 'BRL', setor: 'Títulos públicos', pais: 'Brasil' });

/**
 * Anos de preço a buscar para um título. O ano atual e o anterior sempre, porque ganham dias novos; os outros, só se faltarem.
 * @param de primeira operação @param datas dias que já têm preço
 */
export function anosQueFaltam(de, datas, hoje) {
  const atual = +hoje.slice(0, 4), tem = new Set(datas.map(d => +d.slice(0, 4))), anos = [];
  for (let a = +de.slice(0, 4); a <= atual; a++) if (a >= atual - 1 || !tem.has(a)) anos.push(a);
  return anos;
}
