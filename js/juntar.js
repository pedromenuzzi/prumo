// Juntar dois aparelhos. O mesmo negócio registrado em separado em cada um tem ids diferentes e entraria em dobro.
// Aqui só se aponta o que é igual e se aplica a resposta: quem decide é a pessoa.
import { assinatura } from './importar/conferir.js';
import { diasEntre } from './datas.js';

/** Há lançamentos iguais ainda sem resposta. Nada foi gravado nem enviado. */
export class HaRepetidos extends Error { constructor(pares) { super('Há lançamentos iguais nos dois aparelhos. Confira antes de juntar.'); this.pares = pares; } }

const igual = (t, x) => (t === 'caixa' ? `c|${x.tipo}|${x.data}|${x.moeda}|${Number(x.valor).toFixed(2)}|${x.conta ?? ''}` : assinatura(t, x, x.ativoId));
const porId = (a, b) => (a.id < b.id ? -1 : 1);
/** O extrato data o evento no dia do crédito; o formulário e a brapi, na data ex. São poucos dias para o mesmo evento. */
const mesmoEvento = (a, b) => a.ativoId === b.ativoId && a.tipo === b.tipo && Math.abs(diasEntre(a.data, b.data)) <= 5;

/**
 * Lançamentos que só existem aqui e têm um igual que só existe no outro aparelho. Um de cada lado forma um par.
 * Ficam de fora os que os dois já conhecem e os que a própria junção vai excluir.
 * @param local { registros: mapas } | @param vindo { registros: listas } | @param mudancas o que `mesclar(local, vindo)` faria
 * @returns [{ chave, tipo, aqui, vindo }]
 */
export function paresRepetidos(local, vindo, { salvar, excluir }) {
  const saem = new Set(excluir.map(([k]) => k)), pares = [];
  for (const tipo of ['operacao', 'provento', 'evento', 'caixa']) {
    const la = new Set((vindo.registros?.[tipo] ?? []).map(x => x.id));
    const aqui = [...local.registros[tipo].values()].filter(x => !la.has(x.id) && !saem.has(`${tipo}/${x.id}`)).sort(porId);
    const novos = salvar.filter(([t, x]) => t === tipo && !local.registros[t].has(x.id)).map(([, x]) => x).sort(porId);
    const formar = (a, v) => pares.push({ chave: `${tipo}|${a.id}|${v.id}`, tipo, aqui: a, vindo: v }), iguais = new Map();
    for (const a of aqui) { const k = igual(tipo, a); (iguais.get(k) ?? iguais.set(k, []).get(k)).push(a); }
    const sobram = novos.filter(v => { const a = iguais.get(igual(tipo, v))?.shift(); if (a) formar(a, v); return !a; });
    if (tipo !== 'evento') continue;
    const livres = [...iguais.values()].flat().sort(porId);
    for (const v of sobram) { const i = livres.findIndex(a => mesmoEvento(a, v)); if (i >= 0) formar(livres.splice(i, 1)[0], v); }
  }
  return pares;
}

/** Dos dois iguais, qual fica: o provento recebido, o evento na data ex (a mais antiga) ou a alteração mais recente. Dá o mesmo resultado nos dois aparelhos. */
export function qualFica({ tipo, aqui, vindo }) {
  const ordem = tipo === 'provento' && aqui.status !== vindo.status ? (aqui.status === 'recebido') - (vindo.status === 'recebido')
    : tipo === 'evento' && aqui.data !== vindo.data ? (aqui.data < vindo.data ? 1 : -1) : 0;
  const aquiFica = ordem ? ordem > 0 : aqui.atualizadoEm !== vindo.atualizadoEm ? aqui.atualizadoEm > vindo.atualizadoEm : aqui.id < vindo.id;
  return aquiFica ? { fica: aqui, sai: vindo } : { fica: vindo, sai: aqui };
}

/** As mudanças de `mesclar` com cada par de `mesmos` uma vez só. O que sai deixa a marca de exclusão, para sair também do outro aparelho. */
export function semRepetir({ salvar, excluir }, mesmos, agora = new Date().toISOString()) {
  const fora = new Map();
  // A marca nunca é mais velha que o lançamento: com o relógio do outro adiantado, ele voltaria.
  for (const p of mesmos) { const { sai } = qualFica(p); fora.set(`${p.tipo}/${sai.id}`, [sai.atualizadoEm > agora ? sai.atualizadoEm : agora, sai === p.aqui]); }
  return { salvar: salvar.filter(([t, x]) => !fora.has(`${t}/${x.id}`)), excluir: [...excluir, ...[...fora].map(([k, [quando, aqui]]) => [k, quando, aqui])] };
}
