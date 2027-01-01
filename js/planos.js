// O plano de cada ativo (prioridade no aporte, preço teto e anotação), ligado aos dados e às cotações.
import { estado, lista, mapa, aplicar, gravarMercado } from './estado.js';
import { visao } from './visao.js';
import { novoAtivo } from './formularios.js';
import { margemDoTeto, vigiarTetos } from './motor/aporte.js';
import { cotarDoCatalogo, completarLogos, atualizar } from './atualizar.js';

/** O ativo de um plano. Se o cadastro não está aqui, monta um com o que o código permite saber. */
export const ativoDo = id => mapa('ativo').get(id) ?? (() => { const i = id.indexOf(':'); return novoAtivo(id.slice(0, i), id.slice(i + 1)); })();
/** Cada plano com o ativo, a cotação, o preço em reais, a margem até o teto e quanto já há na carteira. */
export function planos() {
  const v = visao({});
  return lista('plano').map(p => {
    const a = ativoDo(p.id), cot = v.precos.atual(p.id, v.dia), fx = v.precos.cambioAtual(a.moeda, v.dia);
    return { ...p, a, cot, preco: cot?.valor ?? null, precoBRL: cot && fx ? cot.valor * fx.valor : null, t: margemDoTeto(cot?.valor, p.teto), posicao: v.posicoes.find(x => x.id === p.id) ?? null };
  }).sort((x, y) => (x.criadoEm ?? '').localeCompare(y.criadoEm ?? '') || (x.id < y.id ? -1 : 1));
}
/** Menor quantidade que se compra: uma ação na B3, um centésimo de título no Tesouro e frações no exterior. */
export const passoDe = a => (a.mercado === 'B3' ? 1 : a.mercado === 'TD' ? 0.01 : 0.0001);

/** Grava planos e cadastra os ativos que ainda não existem. Ativo novo já ganha preço e logo. */
export async function salvarPlanos(registros, ativos = []) {
  const novos = ativos.filter(a => !mapa('ativo').has(a.id)), limpo = r => ({ ...r, nota: r.nota?.trim() || undefined });
  const r = await aplicar({ salvar: [...novos.map(a => ['ativo', a]), ...registros.map(x => ['plano', limpo(x)])] });
  await cotarDoCatalogo(registros.map(x => x.id).filter(id => !estado.cotacoes.has(id)));
  if (novos.length) { atualizar().catch(() => {}); completarLogos().catch(() => {}); }
  return r;
}
/** Anota os preços que cruzaram o teto desde a última cotação. Fica só neste aparelho, como as cotações. */
export async function vigiar() {
  const com = lista('plano').filter(p => p.teto > 0); if (!com.length && !estado.meta.tetos) return;
  const v = visao({}), { novo, mudou } = vigiarTetos(com, id => v.precos.atual(id, v.dia), estado.meta.tetos);
  if (mudou) await gravarMercado({ meta: { tetos: novo } });
}
/** Cruzamentos que a pessoa ainda não viu. */
export const cruzaram = () => Object.entries(estado.meta.tetos ?? {}).filter(([id, t]) => !t.visto && mapa('plano').get(id)?.teto === t.teto).map(([id, t]) => ({ id, ...t, a: ativoDo(id) }));
export const marcarVistos = () => gravarMercado({ meta: { tetos: Object.fromEntries(Object.entries(estado.meta.tetos ?? {}).map(([id, t]) => [id, { ...t, visto: true }])) } });
