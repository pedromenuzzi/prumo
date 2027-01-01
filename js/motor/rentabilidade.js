// Rentabilidade de um conjunto de ativos (e do caixa, quando controlado).
//
// Perímetro "títulos": compra é dinheiro que entra na carteira; venda e provento recebido são dinheiro que sai.
// Perímetro "com caixa": só aportes e retiradas entram ou saem; compras, vendas e proventos são movimentos internos.
//
// TWR (ponderada pelo tempo)     encadeia o retorno entre fluxos; não depende de quando nem quanto você aportou.
// MWR (ponderada pelo dinheiro)  taxa interna de retorno do período; reflete o resultado do seu dinheiro.
import { diasEntre, somarDias } from '../datas.js';
import { situacaoEm } from './posicoes.js';
import { saldoPorMoeda } from './caixa.js';

const ZERO = 1e-8;

/** A quantos dias um preço real ainda serve quando não há fechamento do dia. Só entra em contas marcadas como aproximadas. */
export const FOLGA = 45;

/** `aprox`: ids dos ativos sem fechamento diário, avaliados pelo preço real mais próximo. */
export function perimetroDeTitulos(estados, precos, hoje, aprox) {
  const ids = new Set(estados.map(e => e.id));
  const fluxos = [];
  for (const e of estados) for (const x of e.fluxos) fluxos.push(x);
  return {
    // Uma troca de código dentro do próprio conjunto entra e sai pelo mesmo valor e se anula na soma do dia.
    fluxos: fluxos.map(x => ({ data: x.data, valor: x.brl })), estados, ids,
    valorEm: data => avaliar(estados, precos, data, false, aprox),
    valorAtual: () => avaliar(estados, precos, hoje, true)
  };
}

export function perimetroComCaixa(estados, precos, hoje, lancamentos) {
  const base = perimetroDeTitulos(estados, precos, hoje);
  const comCaixa = (v, data, atual) => {
    const faltando = [...v.faltando];
    let valor = v.valor;
    for (const [moeda, saldo] of Object.entries(saldoPorMoeda(lancamentos, data))) {
      if (Math.abs(saldo) < 0.005) continue;
      const fx = atual ? precos.cambioAtual(moeda, data) : precos.cambio(moeda, data);
      if (fx) valor += saldo * fx.valor; else faltando.push({ id: `FX:${moeda}`, data });
    }
    return { valor, faltando };
  };
  return {
    ...base,
    fluxos: lancamentos.filter(l => l.externo).map(l => ({ data: l.data, valor: l.valor * (precos.cambio(l.moeda, l.data)?.valor ?? NaN) })),
    valorEm: d => comCaixa(base.valorEm(d), d, false),
    valorAtual: () => comCaixa(base.valorAtual(), hoje, true)
  };
}

function avaliar(estados, precos, data, atual = false, aprox) {
  let valor = 0; const faltando = [];
  for (const e of estados) {
    const { q } = situacaoEm(e, data);
    if (Math.abs(q) < ZERO) continue;
    const p = atual ? precos.atual(e.id, data) : aprox?.has(e.id) ? precos.maisProximo(e.id, data, FOLGA) : precos.em(e.id, data);
    const fx = atual ? precos.cambioAtual(e.ativo.moeda, data) : precos.cambio(e.ativo.moeda, data);
    if (!p) faltando.push({ id: e.id, data });
    else if (!fx) faltando.push({ id: `FX:${e.ativo.moeda}`, data });
    else valor += q * p.valor * fx.valor;
  }
  return { valor, faltando };
}

/** Período entre o fechamento de S (exclusive) e o fim em E (inclusive). S null = desde o primeiro fluxo. */
export function periodo(per, S, E, hoje) {
  const datas = per.fluxos.map(x => x.data).sort();
  if (!datas.length) return null;
  const antesDeTudo = somarDias(datas[0], -1);
  const inicio = !S || S < antesDeTudo ? antesDeTudo : S;
  if (inicio >= E) return null;
  const noFim = () => (E === hoje ? per.valorAtual() : per.valorEm(E));

  const dias = new Map();
  let entradas = 0, saidas = 0;
  for (const x of per.fluxos) {
    if (x.data <= inicio || x.data > E) continue;
    const d = dias.get(x.data) ?? dias.set(x.data, { liquido: 0, entrou: 0, saiu: 0 }).get(x.data);
    d.liquido += x.valor;
    if (x.valor > 0) { d.entrou += x.valor; entradas += x.valor; } else { d.saiu -= x.valor; saidas -= x.valor; }
  }
  const vIni = inicio === antesDeTudo ? { valor: 0, faltando: [] } : per.valorEm(inicio);
  const vFim = noFim();
  // Nada em carteira e nenhum dinheiro movimentado: não há retorno a mostrar.
  if (!entradas && !saidas && !vIni.faltando.length && !vFim.faltando.length && Math.abs(vIni.valor) < ZERO && Math.abs(vFim.valor) < ZERO) return null;
  const semCambio = Number.isNaN(entradas) || Number.isNaN(saidas);
  const completo = !vIni.faltando.length && !vFim.faltando.length && !semCambio;
  const faltandoNasPontas = [...vIni.faltando, ...vFim.faltando];

  const saida = {
    inicio, fim: E, desdeOInicio: inicio === antesDeTudo,
    valorInicial: vIni.faltando.length ? null : vIni.valor, valorFinal: vFim.faltando.length ? null : vFim.valor,
    entradas, saidas, resultado: completo ? vFim.valor - vIni.valor - entradas + saidas : null,
    twr: { valor: null, faltando: [] }, mwr: { valor: null, faltando: faltandoNasPontas }, semCambio
  };
  if (!semCambio) {
    saida.twr = ponderadaPeloTempo(per, inicio, E, dias, vIni, vFim);
    if (completo) saida.mwr = { valor: ponderadaPeloDinheiro(vIni.valor, vFim.valor, per.fluxos, inicio, E), faltando: [] };
  }
  const n = diasEntre(inicio, E);
  for (const m of [saida.twr, saida.mwr]) m.anual = m.valor != null && n >= 365 ? (1 + m.valor) ** (365 / n) - 1 : null;
  return saida;
}

/**
 * O mesmo período sem os ativos que não têm fechamentos. Nada é estimado: muda o conjunto, e a tela diz quem ficou de fora.
 * Devolve null se falta câmbio ou se quem falta chegou a mais de `limite` do custo da carteira: aí o resto não a representa.
 */
export function semOsQueFaltam({ estados, precos, hoje, trocas = [], aprox }, S, E, faltando, limite = 0.5) {
  const fora = new Set(faltando.map(x => x.id));
  if (!fora.size || [...fora].some(id => id.startsWith('FX:'))) return null;
  // A troca de código liga dois ativos: tirar só um deles criaria um aporte que não existiu.
  for (let mudou = true; mudou;) { mudou = false; for (const [a, b] of trocas) if (fora.has(a) !== fora.has(b)) { fora.add(a).add(b); mudou = true; } }
  const dentro = estados.filter(e => !fora.has(e.id)), r = dentro.length ? periodo(perimetroDeTitulos(dentro, precos, hoje, aprox), S, E, hoje) : null;
  if (r?.twr.valor == null) return null;
  const parte = pesoNoCusto(estados, fora, S ?? r.inicio, E);
  return parte > limite ? null : { ...r, fora: estados.filter(e => fora.has(e.id)).map(e => e.id), parte, estados: dentro };
}

/** A maior fatia do custo da carteira que estes ativos chegaram a ter no período. */
function pesoNoCusto(estados, fora, inicio, E) {
  let parte = 0;
  for (const d of new Set([inicio, E, ...estados.flatMap(e => e.fluxos.map(x => x.data)).filter(d => d > inicio && d <= E)])) {
    let total = 0, deFora = 0;
    for (const e of estados) { const c = Math.abs(situacaoEm(e, d).custoBRL); total += c; if (fora.has(e.id)) deFora += c; }
    if (total > ZERO) parte = Math.max(parte, deFora / total);
  }
  return parte;
}

/**
 * O preço mais próximo serve para abrir o período? Não, se está a mais de um quarto dele: o ganho de antes, ou de depois, entraria na conta.
 * Nem se é o mesmo que fecha o período: preço de hoje menos preço de hoje dá zero, e esse zero não mede nada.
 */
function abreOPeriodo(e, precos, S, E, hoje) {
  const tem = d => Math.abs(situacaoEm(e, d).q) >= ZERO;
  if (!S || !tem(S)) return true;
  const noDia = precos.em(e.id, S), comeco = noDia ?? precos.maisProximo(e.id, S, Math.min(FOLGA, diasEntre(S, E) / 4));
  if (noDia && (!tem(E) || E === hoje || precos.em(e.id, E))) return true; // fechamento de verdade nas duas pontas: a falta é no meio
  const fim = !tem(E) ? e.linha.filter(x => x.data <= E).at(-1).data : E === hoje ? precos.atual(e.id, hoje)?.referencia : precos.maisProximo(e.id, E, FOLGA)?.data;
  return Boolean(comeco && fim && comeco.data < fim);
}

/**
 * O mesmo período quando faltam fechamentos. Primeiro usa o preço real mais próximo, a até FOLGA dias e com o limite de `abreOPeriodo` no começo (`antigos` diz de quem);
 * o mais próximo, e não o último, porque o ganho acumulado em semanas sem preço seria dividido com o dinheiro da compra seguinte;
 * quem nem isso tem fica de fora. Se os aproximados pesariam mais que `limite`, valem só os ativos com fechamento.
 */
export function comPrecoProximo(dados, S, E, faltando, limite = 0.5) {
  const { estados, precos, hoje } = dados, faltam = new Set(faltando.map(x => x.id));
  const ids = new Set(estados.filter(e => faltam.has(e.id) && abreOPeriodo(e, precos, S, E, hoje)).map(e => e.id));
  if (ids.size && ![...faltam].some(id => id.startsWith('FX:'))) {
    const r = periodo(perimetroDeTitulos(estados, precos, hoje, ids), S, E, hoje);
    const q = !r ? null : r.twr.valor != null && r.resultado != null ? { ...r, fora: [], parte: 0, estados } : semOsQueFaltam({ ...dados, aprox: ids }, S, E, [...r.twr.faltando, ...r.mwr.faltando], limite);
    const antigos = q ? [...ids].filter(id => !q.fora.includes(id)) : [], peso = antigos.length ? pesoNoCusto(estados, new Set(antigos), S ?? q.inicio, E) : 0;
    if (antigos.length && peso <= limite) return { ...q, antigos, peso, aprox: ids };
  }
  const q = semOsQueFaltam(dados, S, E, faltando, limite);
  return q && { ...q, antigos: [] };
}

/** Retorno acumulado, ponderado pelo tempo, em cada data da lista (a primeira é a base, 0%). Encadeia trecho a trecho. */
export function acumulada(per, datas, hoje) {
  let k = 1; const saida = [0];
  for (let i = 1; i < datas.length; i++) {
    const r = periodo(per, datas[i - 1], datas[i], hoje);
    if (k != null && r) k = r.twr.valor == null ? (r.twr.faltando.length ? null : k) : k * (1 + r.twr.valor);
    saida.push(k == null ? null : k - 1);
  }
  return saida;
}

/**
 * Quanto foi aplicado e quanto isso vale a mais ou a menos numa data. Sem fechamento do dia, vale o preço real mais próximo, a até FOLGA dias;
 * sem nem isso, o ativo entra pelo custo, sem ganho. Os dois casos são nomeados.
 */
export function composicaoEm(estados, precos, data, atual = false) {
  let custo = 0, ganho = 0, custoSemPreco = 0; const semPreco = [], antigos = [];
  for (const e of estados) {
    const x = situacaoEm(e, data); if (Math.abs(x.q) < ZERO) continue;
    const doDia = atual ? precos.atual(e.id, data) : precos.em(e.id, data), p = doDia ?? (atual ? null : precos.maisProximo(e.id, data, FOLGA)), fx = atual ? precos.cambioAtual(e.ativo.moeda, data) : precos.cambio(e.ativo.moeda, data);
    if (!Number.isFinite(x.custoBRL)) { semPreco.push(e.id); continue; }
    custo += x.custoBRL;
    if (p && fx) { ganho += x.q * p.valor * fx.valor - x.custoBRL; if (!doDia) antigos.push(e.id); } else { semPreco.push(e.id); custoSemPreco += Math.abs(x.custoBRL); }
  }
  return { custo, ganho, semPreco, antigos, valido: !semPreco.length || custoSemPreco <= custo / 2 };
}

function ponderadaPeloTempo(per, S, E, dias, vIni, vFim) {
  const faltando = new Map();
  const anotar = v => { for (const x of v.faltando) faltando.set(`${x.id}|${x.data}`, x); return v.valor; };
  let base = anotar(vIni), acumulado = 1, ultimo = S, negativo = base < -ZERO;
  for (const d of [...dias.keys()].sort()) {
    const { liquido, entrou, saiu } = dias.get(d);
    if (!entrou && !saiu) continue;
    const vDia = d === E ? anotar(vFim) : anotar(per.valorEm(d));
    if (vDia < -ZERO) negativo = true;
    if (liquido > ZERO) {
      // Dinheiro novo entra no começo do dia: antes dele, fecha-se o retorno acumulado até a véspera.
      const vespera = somarDias(d, -1);
      const vAntes = vespera <= ultimo ? base : anotar(per.valorEm(vespera));
      if (base > ZERO) acumulado *= vAntes / base;
      acumulado *= vDia / (vAntes + liquido);
    } else {
      // Dinheiro que sai deixa a carteira no fim do dia.
      const partida = base > ZERO ? base : entrou;
      if (partida > ZERO) acumulado *= (vDia + (base > ZERO ? -liquido : saiu)) / partida;
    }
    base = vDia; ultimo = d;
  }
  if (E > ultimo) { const v = anotar(vFim); if (base > ZERO) acumulado *= v / base; }
  // Com valor negativo (só venda a descoberto) não existe base para um percentual.
  if (negativo) return { valor: null, faltando: [...faltando.values()] };
  return faltando.size || !Number.isFinite(acumulado) ? { valor: null, faltando: [...faltando.values()] } : { valor: acumulado - 1, faltando: [] };
}

/** Taxa interna de retorno do período inteiro (não anualizada). Entrada conta desde o começo do dia; saída, no fim. */
export function ponderadaPeloDinheiro(v0, v1, fluxos, S, E) {
  const T = diasEntre(S, E);
  const f = [];
  // Venda a descoberto isolada: o dinheiro sai antes de entrar, e uma taxa sobre isso não significa nada.
  if (Math.abs(v0) <= ZERO) { const primeiro = fluxos.filter(x => x.data > S && x.data <= E && x.valor).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : b.valor - a.valor))[0]; if (primeiro?.valor < 0) return null; } else if (v0 < 0) return null;
  if (v0 > ZERO) f.push([v0, 1]);
  for (const x of fluxos) if (x.data > S && x.data <= E && x.valor) f.push([x.valor, (diasEntre(x.data, E) + (x.valor > 0 ? 1 : 0)) / T]);
  if (!f.some(([v]) => v > 0)) return null;
  const g = r => f.reduce((s, [v, w]) => s + v * (1 + r) ** w, 0) - v1;
  // Procura a mudança de sinal mais próxima de zero e refina por bisseção.
  const grade = [0]; for (let k = 1; k <= 400; k++) { grade.push(Math.expm1(k * 0.02)); grade.unshift(Math.expm1(-k * 0.02)); }
  let melhor = null;
  for (let i = 1; i < grade.length; i++) {
    const a = g(grade[i - 1]), b = g(grade[i]);
    if (a === 0) { melhor = perto(melhor, [grade[i - 1], grade[i - 1]]); continue; }
    if (a * b < 0) melhor = perto(melhor, [grade[i - 1], grade[i]]);
  }
  if (!melhor) return Math.abs(g(-1 + 1e-12)) < 0.005 ? -1 : null;
  let [a, b] = melhor;
  if (a === b) return a;
  const sa = Math.sign(g(a));
  for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (Math.sign(g(m)) === sa) a = m; else b = m; }
  return (a + b) / 2;
}
const perto = (x, y) => (!x || Math.min(Math.abs(y[0]), Math.abs(y[1])) < Math.min(Math.abs(x[0]), Math.abs(x[1])) ? y : x);

/** Retorno da última sessão, com o fechamento anterior informado pela própria fonte da cotação. */
export function ultimaSessao(estados, precos, hoje) {
  let v0 = 0, v1 = 0, liquido = 0, entrou = 0, saiu = 0; const faltando = []; let sessao = null;
  for (const e of estados) {
    const c = precos.atual(e.id, hoje);
    const dia = c?.referencia ?? hoje, antes = situacaoEm(e, somarDias(dia, -1)), depois = situacaoEm(e, dia);
    if (Math.abs(antes.q) < ZERO && Math.abs(depois.q) < ZERO) continue;
    const fx1 = precos.cambioAtual(e.ativo.moeda, hoje), fx0 = precos.cambio(e.ativo.moeda, somarDias(dia, -1));
    if (!c || c.anterior == null || !fx1 || !fx0) { faltando.push({ id: e.id, data: dia }); continue; }
    if (!sessao || dia > sessao) sessao = dia;
    v0 += antes.q * precos.fator(e.id, somarDias(dia, -1), dia) * c.anterior * fx0.valor;
    v1 += depois.q * c.valor * fx1.valor;
    for (const x of e.fluxos) if (x.data === dia) { liquido += x.brl; if (x.brl > 0) entrou += x.brl; else saiu -= x.brl; }
  }
  const base = v0 > ZERO ? v0 + Math.max(liquido, 0) : entrou;
  const fim = v0 > ZERO ? v1 + Math.max(-liquido, 0) : v1 + saiu;
  return { sessao, faltando, valor: base > ZERO ? fim / base - 1 : null, resultado: base > ZERO ? fim - base : null };
}

/** De onde veio o resultado do período: valorização, vendas, proventos e bonificações. */
export function decompor(estados, p) {
  const dentro = d => d > p.inicio && d <= p.fim;
  const soma = campo => estados.reduce((s, e) => s + e[campo[0]].reduce((t, x) => t + (dentro(x.data) ? x[campo[1]] : 0), 0), 0);
  const realizado = soma(['vendas', 'resultadoBRL']), proventos = soma(['rendas', 'brl']), bonificacoes = soma(['bonificacoes', 'brl']);
  return { realizado, proventos, bonificacoes, naoRealizado: p.resultado == null ? null : p.resultado - realizado - proventos - bonificacoes };
}
