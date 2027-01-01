// Estado em memória + gravação. Todo registro tem id, criadoEm e atualizadoEm; exclusões deixam uma marca
// para que a sincronização entre aparelhos não ressuscite o que foi apagado.
import * as cofre from './cofre.js';
import { dataValida } from './datas.js';
import { paresRepetidos, semRepetir, HaRepetidos } from './juntar.js';

/** `plano` guarda, por ativo, a prioridade no aporte, o preço teto e a anotação. O id é o do ativo: assim os aparelhos falam sempre do mesmo registro. */
export const TIPOS = ['ativo', 'operacao', 'evento', 'provento', 'caixa', 'preferencia', 'plano'];
const PADRAO = { id: 'geral', modoCaixa: 'informado' };

export const estado = { modo: 'real', registros: {}, excluidos: new Map(), series: new Map(), cotacoes: new Map(), meta: {}, revisao: 0 };
const ouvintes = new Set();
export const assinar = fn => (ouvintes.add(fn), () => ouvintes.delete(fn));
const avisar = () => { estado.revisao++; for (const fn of ouvintes) fn(); };

export const mapa = tipo => estado.registros[tipo];
export const lista = tipo => [...estado.registros[tipo].values()];
export const preferencias = () => ({ ...PADRAO, ...mapa('preferencia').get('geral') });
export const demo = () => estado.modo === 'demo';

const vazio = modo => ({ modo, registros: Object.fromEntries(TIPOS.map(t => [t, new Map()])), excluidos: new Map(), series: new Map(), cotacoes: new Map(), meta: {} });
function preencher(alvo, tudo) {
  for (const [chave, valor] of tudo) {
    const i = chave.indexOf('/'), tipo = chave.slice(0, i), id = chave.slice(i + 1);
    if (tipo === 'serie') alvo.series.set(id, valor);
    else if (tipo === 'cotacao') alvo.cotacoes.set(id, valor);
    else if (tipo === 'meta') alvo.meta[id] = valor;
    else if (tipo === 'excluido') alvo.excluidos.set(id, valor);
    else alvo.registros[tipo]?.set(id, valor);
  }
  return alvo;
}
export async function iniciar(modo = localStorage.getItem('prumo-modo') ?? 'real') {
  await cofre.abrir(modo === 'demo' ? 'prumo-demo' : 'prumo');
  Object.assign(estado, vazio(modo)); preencher(estado, await cofre.lerTudo());
  localStorage.setItem('prumo-modo', modo);
  avisar();
}
const mesmosLancamentos = (a, b) => a.excluidos.size === b.excluidos.size && TIPOS.every(t => a.registros[t].size === b.registros[t].size && [...a.registros[t]].every(([id, r]) => b.registros[t].get(id)?.atualizadoEm === r.atualizadoEm));
/** Lê de novo o que está gravado, porque outra aba pode ter mudado. Com `soLancamentos`, só troca se eles forem outros. Devolve se trocou. */
export async function reler({ soLancamentos = false } = {}) {
  const { modo } = estado;
  for (;;) {
    const antes = estado.revisao, tudo = await cofre.lerTudo();
    if (estado.modo !== modo) return false;
    if (estado.revisao !== antes) continue; // esta aba gravou algo durante a leitura
    const novo = preencher(vazio(modo), tudo); if (soLancamentos && mesmosLancamentos(novo, estado)) return false;
    Object.assign(estado, novo); avisar(); return true;
  }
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

const ROTULO = { ativo: 'Ativo', operacao: 'Operação', evento: 'Evento', provento: 'Provento', caixa: 'Caixa', preferencia: 'Preferências', plano: 'Plano' };
const numero = (v, min = -Infinity) => Number.isFinite(v) && v >= min, moedaValida = m => /^[A-Z]{3}$/.test(m);
/** O que impede um registro de entrar: só o que quebraria as telas ou as contas. Devolve o motivo ou null. */
function defeito(tipo, r, temAtivo) {
  if (!r?.id || !r.atualizadoEm) return 'sem identificação ou data de alteração';
  if (tipo === 'ativo') return !r.ticker ? 'sem código' : r.moeda != null && !moedaValida(r.moeda) ? `moeda “${r.moeda}” desconhecida` : null;
  if (tipo === 'preferencia') return null;
  // Não exige o ativo cadastrado: dá para acompanhar o que ainda não se tem.
  if (tipo === 'plano') return !/^[A-Z0-9]+:.+/.test(r.id) ? 'ativo desconhecido' : r.prioridade != null && !(numero(r.prioridade, 0) && r.prioridade <= 100) ? 'prioridade inválida' : r.teto != null && !(numero(r.teto) && r.teto > 0) ? 'preço teto inválido' : r.nota != null && typeof r.nota !== 'string' ? 'anotação inválida' : null;
  if (tipo === 'caixa') return !dataValida(r.data) ? 'data inválida' : !numero(r.valor) ? 'valor inválido' : [r.moeda, r.moedaDestino].some(m => m != null && !moedaValida(m)) ? 'moeda desconhecida' : null;
  if (!temAtivo(r.ativoId)) return `o ativo ${r.ativoId ?? ''} não está no backup`;
  if (tipo === 'provento') return !dataValida(r.dataPagamento) && (r.dataPagamento != null || r.status === 'recebido') ? 'data de pagamento inválida' : !numero(r.valorBruto) ? 'valor inválido' : null;
  if (!dataValida(r.data)) return 'data inválida';
  if (tipo === 'operacao') return !['compra', 'venda'].includes(r.tipo) ? 'não diz se é compra ou venda' : !numero(r.quantidade, 0) ? 'quantidade inválida' : !numero(r.preco, 0) ? 'preço inválido' : ['taxas', 'cambio'].some(k => r[k] != null && !numero(r[k])) ? 'taxa ou câmbio inválido' : null;
  if (r.tipo === 'troca' && !temAtivo(r.destinoId)) return `o ativo ${r.destinoId ?? ''} não está no backup`;
  return ['desdobramento', 'grupamento', 'troca'].includes(r.tipo) && !(r.de > 0 && r.para > 0 && numero(r.para / r.de)) ? 'proporção inválida' : r.tipo === 'bonificacao' && !numero(r.percentual) ? 'percentual inválido' : null;
}
/** Recusa, com o motivo, um arquivo que estragaria a carteira. `daqui` são os ativos deste aparelho, quando o backup vai se juntar a eles. */
export function validarRetrato(j, daqui) {
  if (j?.formato !== 'prumo-backup' || !j.registros || typeof j.registros !== 'object') throw new Error('Este arquivo não é um backup do Prumo.');
  if (j.demonstracao) throw new Error('Este backup é da demonstração e não pode entrar na sua carteira.');
  if (j.versao > 1) throw new Error('Este backup foi feito por uma versão mais nova do Prumo. Atualize o app antes de restaurar.');
  const incompleto = () => new Error('O backup está incompleto ou foi alterado. Nada foi gravado.');
  if (TIPOS.some(t => j.registros[t] != null && !Array.isArray(j.registros[t])) || Object.values(j.series ?? {}).some(s => !s || typeof s !== 'object' || Object.values(s).some(x => !Array.isArray(x)))) throw incompleto();
  const ids = new Set((j.registros.ativo ?? []).map(a => a?.id)), temAtivo = id => ids.has(id) || Boolean(daqui?.has(id)), ruins = [];
  for (const t of TIPOS) for (const r of j.registros[t] ?? []) { const m = defeito(t, r, temAtivo); if (m) ruins.push(`${[ROTULO[t], r?.ticker ?? r?.ativoId?.split?.(':')[1]].filter(Boolean).join(' ')}: ${m}`); }
  if (ruins.length) throw new Error(`O backup tem ${ruins.length === 1 ? '1 registro' : `${ruins.length} registros`} com defeito, e nada foi gravado. ${ruins.slice(0, 3).join('; ')}${ruins.length > 3 ? `; e mais ${ruins.length - 3}` : ''}.`);
  return j;
}

/**
 * Junta o que veio de outro aparelho. Com lançamentos iguais sem resposta, não grava nada e lança HaRepetidos.
 * @param decisoes chave do par => true (é o mesmo negócio, fica um) | false (são dois, ficam os dois)
 */
export async function juntar(j, decisoes = new Map()) {
  validarRetrato(j, mapa('ativo'));
  const pares = paresRepetidos(estado, j, mesclar(estado, j));
  if (pares.some(p => !decisoes.has(p.chave))) throw new HaRepetidos(pares);
  return incorporar(j, 'juntar', pares.filter(p => decisoes.get(p.chave)));
}
/** modo 'juntar' preserva o que há aqui; 'substituir' apaga tudo antes. As datas originais são mantidas. `mesmos` são os pares que ficam uma vez só. */
export async function incorporar(j, modo = 'juntar', mesmos = []) {
  validarRetrato(j, modo === 'substituir' ? null : mapa('ativo'));
  const pares = [];
  if (modo === 'substituir') {
    // Um backup de antes dos planos não diz nada sobre eles: os daqui ficam.
    const fica = c => c.startsWith('meta/') || (!j.registros.plano && /^(excluido\/)?plano\//.test(c));
    for (const [c] of await cofre.lerTudo()) if (!fica(c)) pares.push([c, undefined]);
    for (const t of TIPOS) for (const r of j.registros[t] ?? []) pares.push([`${t}/${r.id}`, r]);
    for (const [k, q] of Object.entries(j.excluidos ?? {})) pares.push([`excluido/${k}`, q]);
    for (const [id, pontos] of Object.entries(j.series ?? {})) pares.push([`serie/${id}`, { pontos }]);
  } else {
    const { salvar, excluir } = semRepetir(mesclar(estado, j), mesmos);
    for (const [t, r] of salvar) pares.push([`${t}/${r.id}`, r], [`excluido/${t}/${r.id}`, undefined]);
    for (const [k, q] of excluir) pares.push([k, undefined], [`excluido/${k}`, q]);
    for (const [id, pontos] of Object.entries(j.series ?? {})) { const s = juntarSerie(id, pontos); if (s) pares.push([`serie/${id}`, s]); }
  }
  if (pares.length) { await cofre.gravar(pares); await iniciar(estado.modo); }
  return pares.length;
}
export async function apagarTudo() { await cofre.limpar(); await iniciar(estado.modo); }
