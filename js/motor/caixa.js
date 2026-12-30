// Caixa em dois modos:
//   informado   você digita o saldo; ele entra no patrimônio, mas fica fora da rentabilidade
//   controlado  o saldo é calculado a partir de aportes, retiradas, operações e proventos, e entra na rentabilidade
import { liquidoDoProvento } from './posicoes.js';

/** Saldos digitados: vale o mais recente de cada conta e moeda até a data. */
export function saldosInformados(movimentos, ate) {
  const ultimo = new Map();
  for (const m of movimentos) {
    if (m.tipo !== 'saldo' || m.data > ate) continue;
    const k = `${m.conta ?? ''}|${m.moeda}`, atual = ultimo.get(k);
    if (!atual || m.data > atual.data || (m.data === atual.data && (m.atualizadoEm ?? '') > (atual.atualizadoEm ?? ''))) ultimo.set(k, m);
  }
  return [...ultimo.values()];
}

/** Lançamentos que alteram o caixa controlado, em ordem de data. `externo` marca o que entra ou sai da carteira. */
export function lancamentosDeCaixa({ movimentos, operacoes, proventos, ativos }) {
  const l = [];
  for (const m of movimentos) {
    if (m.tipo === 'aporte') l.push({ data: m.data, moeda: m.moeda, valor: m.valor, externo: true });
    else if (m.tipo === 'retirada') l.push({ data: m.data, moeda: m.moeda, valor: -m.valor, externo: true });
    else if (m.tipo === 'rendimento') l.push({ data: m.data, moeda: m.moeda, valor: m.valor });
    else if (m.tipo === 'tarifa') l.push({ data: m.data, moeda: m.moeda, valor: -m.valor });
    else if (m.tipo === 'cambio') {
      l.push({ data: m.data, moeda: m.moeda, valor: -m.valor });
      l.push({ data: m.data, moeda: m.moedaDestino, valor: m.valorDestino });
    }
  }
  for (const o of operacoes) {
    const a = ativos.get(o.ativoId); if (!a) continue;
    const bruto = o.quantidade * o.preco, taxas = o.taxas || 0;
    l.push({ data: o.data, moeda: a.moeda, valor: o.tipo === 'compra' ? -(bruto + taxas) : bruto - taxas });
  }
  for (const p of proventos) {
    const a = ativos.get(p.ativoId);
    if (a && p.status === 'recebido') l.push({ data: p.dataPagamento, moeda: a.moeda, valor: liquidoDoProvento(p) });
  }
  return l.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

export function saldoPorMoeda(lancamentos, ate) {
  const s = {};
  for (const x of lancamentos) { if (x.data > ate) break; s[x.moeda] = (s[x.moeda] ?? 0) + x.valor; }
  return s;
}
