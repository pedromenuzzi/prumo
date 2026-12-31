// Junta estado e motor em uma visão pronta para as telas. O resultado é reaproveitado até algo mudar.
import { estado, mapa, lista, preferencias, demo } from './estado.js';
import { hoje, pregao, emSaoPaulo, diaUtilAntes, diasEntre, diaDaSemana, fimDoAnoAnterior, fimDoMes, fimDoMesAnterior, meses, somarDias, somarMeses } from './datas.js';
import { calcular } from './motor/posicoes.js';
import { distribuir, grupoDe } from './motor/alocacao.js';
import { Precos } from './motor/precos.js';
import { data as dataBR } from './formato.js';
import { lancamentosDeCaixa, saldoPorMoeda, saldosInformados } from './motor/caixa.js';
import { perimetroDeTitulos, perimetroComCaixa, periodo, comPrecoProximo, acumulada } from './motor/rentabilidade.js';

export const filtro = { periodo: 'a1', mercado: '', classe: '', conta: '' };
export const PERIODOS = { mes: 'Este mês', m3: '3 meses', ano: 'Este ano', a1: '12 meses', inicio: 'Desde o início' };
export const inicioDoPeriodo = (p, dia) => ({ mes: fimDoMesAnterior(dia), m3: somarMeses(dia, -3), ano: fimDoAnoAnterior(dia), a1: somarMeses(dia, -12), inicio: null })[p];

const memo = new Map();
export function visao(f = filtro) {
  const dia = hoje(), chave = `${estado.revisao}|${dia}|${f.mercado}|${f.classe}|${f.conta}`;
  if (memo.has(chave)) return memo.get(chave);
  const operacoes = lista('operacao'), eventos = lista('evento'), proventos = lista('provento'), ativos = mapa('ativo');
  const precos = new Precos({ series: estado.series, cotacoes: estado.cotacoes, operacoes, eventos });
  const calc = calcular({ ativos, operacoes, eventos, proventos, ate: dia, cambioEm: (m, d) => precos.cambio(m, d), aceita: f.conta ? r => (r.conta ?? '') === f.conta : undefined });
  const estados = [...calc.values()].filter(e => (!f.mercado || e.ativo.mercado === f.mercado) && (!f.classe || grupoDe(e.ativo.classe) === f.classe));
  const filtrado = Boolean(f.mercado || f.classe || f.conta);

  const posicoes = estados.filter(e => Math.abs(e.q) > 1e-8).map(e => posicao(e, precos, dia));
  const caixa = calcularCaixa({ f, precos, dia, operacoes, proventos, ativos });
  const comValor = posicoes.filter(p => p.valorBRL != null), semCotacao = posicoes.filter(p => p.valorBRL == null);
  const investido = soma(comValor, 'valorBRL'), patrimonio = investido + caixa.totalBRL;
  for (const p of posicoes) p.parte = p.valorBRL != null && investido ? p.valorBRL / investido : null;
  posicoes.sort((a, b) => (b.valorBRL ?? -1) - (a.valorBRL ?? -1));

  const controlado = caixa.modo === 'controlado' && !filtrado;
  const perimetro = controlado ? perimetroComCaixa(estados, precos, dia, caixa.lancamentos) : perimetroDeTitulos(estados, precos, dia);
  const v = {
    dia, filtrado, precos, calc, estados, trocas: eventos.filter(e => e.tipo === 'troca').map(e => [e.ativoId, e.destinoId]), posicoes, semCotacao, caixa, controlado, perimetro, patrimonio, investido,
    custo: soma(posicoes, 'custoBRL'), naoRealizado: semCotacao.length && !comValor.length ? null : soma(comValor, 'ganhoBRL'), custoComValor: soma(comValor, 'custoBRL'),
    realizado: soma(estados, 'realizadoBRL'), proventos: soma(estados, 'proventosBRL'), taxas: soma(estados, 'taxasBRL'),
    alertas: estados.flatMap(e => e.alertas.map(a => ({ ...a, ativo: e.ativo }))), vazio: !operacoes.length && !proventos.length && !lista('caixa').length
  };
  if (memo.size > 5) memo.clear();
  memo.set(chave, v);
  return v;
}
const soma = (l, c) => l.reduce((s, x) => s + (x[c] ?? 0), 0);

export function posicao(e, precos, dia) {
  const { ativo, q, pm, pmBRL, custo, custoBRL } = e, cot = precos.atual(ativo.id, dia), fx = precos.cambioAtual(ativo.moeda, dia);
  const p = { id: ativo.id, ativo, estado: e, q, pm, pmBRL: fin(pmBRL), custo, custoBRL: fin(custoBRL), cot, fx, valor: null, valorBRL: null, ganho: null, ganhoBRL: null };
  if (cot) {
    p.preco = cot.valor; p.valor = q * cot.valor; p.ganho = p.valor - custo; p.ganhoPct = custo ? p.ganho / Math.abs(custo) : null;
    p.difPM = cot.valor - pm; p.difPMPct = pm > 0 ? p.difPM / pm : null;
    if (fx) {
      p.valorBRL = p.valor * fx.valor;
      if (p.custoBRL != null) {
        p.ganhoBRL = p.valorBRL - custoBRL; p.ganhoBRLPct = custoBRL ? p.ganhoBRL / Math.abs(custoBRL) : null;
        // Parte do preço: o que o ativo andou na moeda dele. Parte do câmbio: o que a moeda andou sobre o seu custo.
        p.efeitoPreco = p.ganho * fx.valor; p.efeitoCambio = custo * fx.valor - custoBRL;
      }
    }
  }
  p.frescor = frescor(cot, ativo, dia);
  // Rentabilidade da posição: o que ela valorizou mais os proventos recebidos desde que foi aberta, sobre o custo.
  const zerou = e.linha.findLastIndex(x => Math.abs(x.q) < 1e-8), aberta = e.linha[zerou + 1]?.data ?? '';
  p.proventosBRL = e.rendas.reduce((s, x) => s + (x.data >= aberta ? x.brl : 0), 0);
  p.retornoBRL = p.ganhoBRL == null ? null : p.ganhoBRL + p.proventosBRL; p.retornoPct = p.retornoBRL == null || !(custoBRL > 0) ? null : p.retornoBRL / custoBRL;
  return p;
}
const fin = v => (Number.isFinite(v) ? v : null);

/** Diz se a cotação está em dia, atrasada ou faltando. */
export function frescor(cot, ativo, dia, agora = new Date()) {
  if (!cot) return { nivel: 'sem', texto: 'Sem cotação' };
  if (demo()) return { nivel: 'ok', texto: 'Cotação fictícia' };
  if (ativo.mercado === 'TD') { // o preço de um dia sai na manhã do dia útil seguinte
    const fer = estado.meta.feriados ?? [], n = diasEntre(cot.referencia, diaUtilAntes(diaUtilAntes(emSaoPaulo(agora).data, fer), fer));
    return n > 0 ? { nivel: 'atrasada', texto: `Atrasada: último preço do Tesouro é de ${dataBR(cot.referencia)}` } : { nivel: 'ok', texto: 'Último preço publicado pelo Tesouro' };
  }
  const esperado = pregao(agora, ativo.mercado === 'B3' ? estado.meta.feriados ?? [] : []).data;
  const folga = ativo.mercado === 'B3' ? 0 : 1; // feriados do exterior não são conhecidos aqui
  const n = diasEntre(cot.referencia, esperado);
  if (n > folga) return { nivel: 'atrasada', texto: `Atrasada: preço de ${n} ${n === 1 ? 'dia' : 'dias'} antes do último pregão` };
  return { nivel: 'ok', texto: 'Em dia com o último pregão' };
}

function calcularCaixa({ f, precos, dia, operacoes, proventos, ativos }) {
  const modo = preferencias().modoCaixa, movimentos = lista('caixa').filter(m => !f.conta || (m.conta ?? '') === f.conta);
  const vazio = { modo, itens: [], totalBRL: 0, lancamentos: [], semCambio: [] };
  if (f.mercado || f.classe) return vazio;
  let itens, lancamentos = [];
  if (modo === 'controlado') {
    lancamentos = lancamentosDeCaixa({ movimentos, operacoes: f.conta ? operacoes.filter(o => (o.conta ?? '') === f.conta) : operacoes, proventos: f.conta ? proventos.filter(o => (o.conta ?? '') === f.conta) : proventos, ativos });
    itens = Object.entries(saldoPorMoeda(lancamentos, dia)).filter(([, v]) => Math.abs(v) >= 0.005).map(([moeda, valor]) => ({ moeda, valor }));
  } else itens = saldosInformados(movimentos, dia).map(m => ({ moeda: m.moeda, valor: m.valor, conta: m.conta, data: m.data }));
  for (const i of itens) { const fx = precos.cambioAtual(i.moeda, dia); i.brl = fx ? i.valor * fx.valor : null; }
  return { modo, itens, lancamentos, totalBRL: soma(itens, 'brl'), semCambio: itens.filter(i => i.brl == null) };
}

const CORES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];
/** Cor fixa de cada grupo ou ativo, definida pela carteira inteira: filtrar não muda a cor de ninguém. */
export function corDe(dimensao, nome) {
  const v = visao({}), i = (v.ordemDeCores ??= {})[dimensao] ??= distribuir(v.posicoes, dimensao).map(x => x.nome);
  return CORES[i.indexOf(nome)] ?? 'var(--neutro)';
}

/** Rentabilidade entre duas datas. Se faltam fechamentos, `parcial` traz a conta com o preço mais próximo ou sem quem falta. */
export function entreDatas(v, S, E) {
  const r = periodo(v.perimetro, S, E, v.dia);
  if (r && r.twr.valor == null && !v.controlado) r.parcial = comPrecoProximo({ estados: v.estados, precos: v.precos, hoje: v.dia, trocas: v.trocas }, S, E, [...r.twr.faltando, ...r.mwr.faltando]);
  return r;
}
/** Rentabilidade de um ativo ou de uma classe, de S (null = primeira compra) até hoje. `antigos` avisa que faltou fechamento e valeu o preço real mais próximo. */
export function doGrupo(v, estados, S = null) {
  const r = periodo(perimetroDeTitulos(estados, v.precos, v.dia), S, v.dia, v.dia);
  if (!r || r.twr.valor != null) return r;
  const q = comPrecoProximo({ estados, precos: v.precos, hoje: v.dia, trocas: v.trocas }, S, v.dia, [...r.twr.faltando, ...r.mwr.faltando], 1);
  return q && !q.fora.length ? q : r;
}
/** Quanto o ativo ou a classe rendeu por cotas desde a primeira compra. Fica guardado enquanto a carteira não muda. */
export function porCotas(v, estados) {
  const m = v.cotas ??= new Map(), chave = estados.map(e => e.id).join('|');
  if (!m.has(chave)) { const r = doGrupo(v, estados); m.set(chave, { valor: r?.twr.valor ?? null, aprox: Boolean(r?.antigos?.length) }); }
  return m.get(chave);
}
export const calcularPeriodo = (v, p) => entreDatas(v, inicioDoPeriodo(p, v.dia), v.dia);
/** Datas de uma curva: dias úteis em períodos curtos, fins de mês nos longos. Começa na base e termina em `ate`. */
export function datasDaCurva(de, ate) {
  const ds = [];
  if (diasEntre(de, ate) <= 100) { for (let d = somarDias(de, 1); d < ate; d = somarDias(d, 1)) if (diaDaSemana(d) % 6) ds.push(d); }
  else for (const m of meses(de, ate)) { const d = fimDoMes(`${m}-01`); if (diasEntre(de, d) >= 10 && diasEntre(d, ate) >= 5) ds.push(d); }
  return [de, ...ds, ate];
}
/** Rentabilidade acumulada ao longo de um período, ponderada pelo tempo. `parcial` diz quem ficou de fora ou entrou aproximado. */
export function curva(v, p) {
  const c = v.curvas ??= {}; if (p in c) return c[p];
  const r = calcularPeriodo(v, p); if (!r) return c[p] = null;
  const parcial = r.twr.valor == null ? r.parcial ?? null : null, datas = datasDaCurva(r.inicio, v.dia);
  return c[p] = { r, parcial, datas, valor: r.twr.valor ?? parcial?.twr.valor ?? null, valores: acumulada(parcial ? perimetroDeTitulos(parcial.estados, v.precos, v.dia, parcial.aprox) : v.perimetro, datas, v.dia) };
}
export const contas = () => [...new Set([...lista('operacao'), ...lista('provento'), ...lista('caixa')].map(o => o.conta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
export const nomeDe = id => (id.startsWith('FX:') ? `câmbio ${id.slice(3)}/BRL` : mapa('ativo').get(id)?.ticker ?? id);
