// Estado em memória + gravação. Todo registro tem id, criadoEm e atualizadoEm; exclusões deixam uma marca
// para que a sincronização entre aparelhos não ressuscite o que foi apagado.
import * as cofre from './cofre.js';

export const TIPOS = ['ativo', 'operacao', 'evento', 'provento', 'caixa', 'preferencia'];
const PADRAO = { id: 'geral', modoCaixa: 'informado' };

export const estado = { modo: 'real', registros: {}, excluidos: new Map(), series: new Map(), cotacoes: new Map(), meta: {}, revisao: 0 };
const ouvintes = new Set();
export const assinar = fn => (ouvintes.add(fn), () => ouvintes.delete(fn));
const avisar = () => { estado.revisao++; for (const fn of ouvintes) fn(); };

export const mapa = tipo => estado.registros[tipo];
export const lista = tipo => [...estado.registros[tipo].values()];
export const preferencias = () => ({ ...PADRAO, ...mapa('preferencia').get('geral') });
export const demo = () => estado.modo === 'demo';

export async function iniciar(modo = localStorage.getItem('prumo-modo') ?? 'real') {
  await cofre.abrir(modo === 'demo' ? 'prumo-demo' : 'prumo');
  Object.assign(estado, { modo, registros: Object.fromEntries(TIPOS.map(t => [t, new Map()])), excluidos: new Map(), series: new Map(), cotacoes: new Map(), meta: {} });
  for (const [chave, valor] of await cofre.lerTudo()) {
    const i = chave.indexOf('/'), tipo = chave.slice(0, i), id = chave.slice(i + 1);
    if (tipo === 'serie') estado.series.set(id, valor);
    else if (tipo === 'cotacao') estado.cotacoes.set(id, valor);
    else if (tipo === 'meta') estado.meta[id] = valor;
    else if (tipo === 'excluido') estado.excluidos.set(id, valor);
    else estado.registros[tipo]?.set(id, valor);
  }
  localStorage.setItem('prumo-modo', modo);
  avisar();
}

const novoId = () => crypto.randomUUID();
/** mudancas: [[tipo, registro] ...] para salvar e [[tipo, id] ...] para excluir. Grava em uma única transação. */
export async function aplicar({ salvar = [], excluir = [] }) {
  const agora = new Date().toISOString(), pares = [], prontos = [];
  for (const [tipo, r] of salvar) {
    const antigo = r.id ? mapa(tipo).get(r.id) : null;
    const novo = { ...r, id: r.id ?? novoId(), criadoEm: antigo?.criadoEm ?? r.criadoEm ?? agora, atualizadoEm: agora };
    for (const k of Object.keys(novo)) if (novo[k] === undefined) delete novo[k];
    pares.push([`${tipo}/${novo.id}`, novo], [`excluido/${tipo}/${novo.id}`, undefined]); prontos.push([tipo, novo]);
  }
  for (const [tipo, id] of excluir) pares.push([`${tipo}/${id}`, undefined], [`excluido/${tipo}/${id}`, agora]);
  await cofre.gravar(pares);
  for (const [tipo, r] of prontos) { mapa(tipo).set(r.id, r); estado.excluidos.delete(`${tipo}/${r.id}`); }
  for (const [tipo, id] of excluir) { mapa(tipo).delete(id); estado.excluidos.set(`${tipo}/${id}`, agora); }
  avisar();
  return prontos.map(([, r]) => r);
}
export const salvar = (tipo, r) => aplicar({ salvar: [[tipo, r]] }).then(x => x[0]);
export const excluir = (tipo, id) => aplicar({ excluir: [[tipo, id]] });

/** Peso da fonte quando duas informam o mesmo dia: o arquivo oficial da B3 vence; o que você digitou vence tudo. */
const PESO = { manual: 9, b3: 8, bcb: 8, csv: 7, td: 6, brapi: 6, lista: 3, demo: 1 };
function juntarSerie(id, pontos) {
  const atual = estado.series.get(id)?.pontos ?? {}, novos = { ...atual };
  let mudou = false;
  for (const [d, p] of Object.entries(pontos)) {
    const a = atual[d];
    if (a && ((PESO[a[1]] ?? 0) > (PESO[p[1]] ?? 0) || (a[0] === p[0] && a[1] === p[1] && a[3] === p[3]))) continue;
    novos[d] = p; mudou = true;
  }
  return mudou ? { pontos: novos } : null;
}
export async function gravarMercado({ series = {}, cotacoes = {}, meta = {} }) {
  const pares = [], s2 = [];
  for (const [id, pontos] of Object.entries(series)) { const s = juntarSerie(id, pontos); if (s) { s2.push([id, s]); pares.push([`serie/${id}`, s]); } }
  for (const [id, c] of Object.entries(cotacoes)) pares.push([`cotacao/${id}`, c]);
  for (const [id, v] of Object.entries(meta)) pares.push([`meta/${id}`, v]);
  if (!pares.length) return;
  await cofre.gravar(pares);
  for (const [id, s] of s2) estado.series.set(id, s);
  for (const [id, c] of Object.entries(cotacoes)) estado.cotacoes.set(id, c);
  for (const [id, v] of Object.entries(meta)) { if (v === undefined) delete estado.meta[id]; else estado.meta[id] = v; }
  avisar();
}
export async function apagarPonto(id, data) {
  const { [data]: _, ...pontos } = estado.series.get(id)?.pontos ?? {};
  await cofre.gravar([[`serie/${id}`, { pontos }]]);
  estado.series.set(id, { pontos }); avisar();
}

/** Retrato completo da carteira para backup e sincronização. Chaves de acesso nunca entram. */
export function retrato() {
  return {
    formato: 'prumo-backup', versao: 1, geradoEm: new Date().toISOString(), demonstracao: demo() || undefined,
    registros: Object.fromEntries(TIPOS.map(t => [t, lista(t)])), excluidos: Object.fromEntries(estado.excluidos),
    series: Object.fromEntries([...estado.series].map(([id, s]) => [id, s.pontos]))
  };
}

/** Junta um retrato ao que há aqui: em cada registro vence a alteração mais recente, inclusive exclusões. */
export function mesclar(local, vindo) {
  const salvar = [], excluir = [];
  for (const tipo of TIPOS) {
    for (const r of vindo.registros?.[tipo] ?? []) {
      const k = `${tipo}/${r.id}`, aqui = local.registros[tipo].get(r.id), morto = local.excluidos.get(k);
      if ((aqui && aqui.atualizadoEm >= r.atualizadoEm) || (morto && morto >= r.atualizadoEm)) continue;
      salvar.push([tipo, r]);
    }
  }
  for (const [k, quando] of Object.entries(vindo.excluidos ?? {})) {
    const i = k.indexOf('/'), tipo = k.slice(0, i), id = k.slice(i + 1);
    if (!local.registros[tipo]) continue;
    const aqui = local.registros[tipo].get(id), morto = local.excluidos.get(k);
    if ((aqui && aqui.atualizadoEm > quando) || (morto && morto >= quando)) continue;
    excluir.push([k, quando, Boolean(aqui)]);
  }
  return { salvar, excluir };
}

export function validarRetrato(j) {
  if (j?.formato !== 'prumo-backup' || typeof j.registros !== 'object') throw new Error('Este arquivo não é um backup do Prumo.');
  if (j.demonstracao) throw new Error('Este backup é da demonstração e não pode entrar na sua carteira.');
  if (j.versao > 1) throw new Error('Este backup foi feito por uma versão mais nova do Prumo. Atualize o app antes de restaurar.');
  for (const t of TIPOS) for (const r of j.registros[t] ?? []) if (!r?.id || !r.atualizadoEm) throw new Error('O backup está incompleto ou foi alterado.');
  return j;
}

/** modo 'juntar' preserva o que há aqui; 'substituir' apaga tudo antes. As datas originais são mantidas. */
export async function incorporar(j, modo = 'juntar') {
  validarRetrato(j);
  const pares = [];
  if (modo === 'substituir') {
    for (const [c] of await cofre.lerTudo()) if (!c.startsWith('meta/')) pares.push([c, undefined]);
    for (const t of TIPOS) for (const r of j.registros[t] ?? []) pares.push([`${t}/${r.id}`, r]);
    for (const [k, q] of Object.entries(j.excluidos ?? {})) pares.push([`excluido/${k}`, q]);
    for (const [id, pontos] of Object.entries(j.series ?? {})) pares.push([`serie/${id}`, { pontos }]);
  } else {
    const { salvar, excluir } = mesclar(estado, j);
    for (const [t, r] of salvar) pares.push([`${t}/${r.id}`, r], [`excluido/${t}/${r.id}`, undefined]);
    for (const [k, q] of excluir) pares.push([k, undefined], [`excluido/${k}`, q]);
    for (const [id, pontos] of Object.entries(j.series ?? {})) { const s = juntarSerie(id, pontos); if (s) pares.push([`serie/${id}`, s]); }
  }
  if (pares.length) { await cofre.gravar(pares); await iniciar(estado.modo); }
  return pares.length;
}
export async function apagarTudo() { await cofre.limpar(); await iniciar(estado.modo); }
