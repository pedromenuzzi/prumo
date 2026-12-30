// Motor de posições: percorre tudo em ordem cronológica, com custo médio ponderado (regra usada no Brasil).
//   compra        custo += quantidade × preço + taxas
//   venda         resultado = quantidade × preço − taxas − quantidade × preço médio; o preço médio não muda
//   desdobramento / grupamento   muda a quantidade; o custo total não muda
//   bonificação   entram ações novas pelo custo unitário atribuído pela empresa
//   amortização   devolve capital: reduz o custo; o que passar do custo vira resultado realizado
//   troca         o custo inteiro migra para o novo código
import * as f from '../formato.js';

const ORDEM = { desdobramento: 0, grupamento: 0, bonificacao: 0, troca: 0, compra: 1, venda: 2, provento: 3 };
const ZERO = 1e-8;

export const fatorDoEvento = ev =>
  ev.tipo === 'desdobramento' || ev.tipo === 'grupamento' ? ev.para / ev.de
    : ev.tipo === 'bonificacao' ? 1 + ev.percentual / 100
      : 1;

export const liquidoDoProvento = p => p.valorBruto - (p.imposto || 0);

/**
 * @param cambioEm (moeda, data) => {valor} | null, usado quando a operação não informa o câmbio
 * @param aceita   (registro) => boolean, filtra operações e proventos (por exemplo, por corretora)
 */
export function calcular({ ativos, operacoes = [], eventos = [], proventos = [], cambioEm = () => null, ate = '9999-12-31', aceita = () => true }) {
  const porAtivo = new Map();
  const doAtivo = id => {
    if (!porAtivo.has(id)) {
      porAtivo.set(id, {
        id, ativo: ativos.get(id), q: 0, custo: 0, custoBRL: 0, realizado: 0, realizadoBRL: 0, taxasBRL: 0,
        proventosBRL: 0, proventos: 0, bonificadoBRL: 0, vendas: [], rendas: [], bonificacoes: [], linha: [], passos: [], alertas: [], fluxos: []
      });
    }
    return porAtivo.get(id);
  };

  const tudo = [
    ...operacoes.filter(aceita).map(r => ({ r, data: r.data, tipo: r.tipo })),
    ...eventos.map(r => ({ r, data: r.data, tipo: r.tipo })),
    ...proventos.filter(p => p.status === 'recebido' && aceita(p)).map(r => ({ r, data: r.dataPagamento, tipo: 'provento' }))
  ].filter(x => x.data && x.data <= ate && ativos.has(x.r.ativoId))
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : ORDEM[a.tipo] - ORDEM[b.tipo] || (a.r.criadoEm ?? '').localeCompare(b.r.criadoEm ?? '')));

  for (const { r, data, tipo } of tudo) {
    const e = doAtivo(r.ativoId);
    const cod = e.ativo.moeda;
    const passo = (texto, extra = {}) => {
      e.passos.push({ id: r.id, data, tipo: tipo === 'provento' ? r.tipo : tipo, texto, q: e.q, custo: e.custo, pm: e.q > ZERO ? e.custo / e.q : null, ...extra });
    };
    const cambio = () => {
      if (cod === 'BRL') return 1;
      const v = r.cambio || cambioEm(cod, data)?.valor;
      if (!v) e.alertas.push({ tipo: 'cambio', id: r.id, texto: `Falta o câmbio ${cod}/BRL de ${f.data(data)}. Os valores em reais deste ativo ficam indisponíveis.` });
      return v || NaN;
    };

    if (tipo === 'compra') {
      const fx = cambio(), taxas = r.taxas || 0, total = r.quantidade * r.preco + taxas;
      e.q += r.quantidade; e.custo += total; e.custoBRL += total * fx; e.taxasBRL += taxas * fx;
      e.fluxos.push({ data, tipo, orig: total, brl: total * fx });
      passo(`Compra de ${f.quantidade(r.quantidade)} a ${f.preco(r.preco, cod)}${taxas ? ` + ${f.moeda(taxas, cod)} de taxas` : ''}: soma ${f.moeda(total, cod)} ao custo.`);
    } else if (tipo === 'venda') {
      const fx = cambio();
      let qtd = r.quantidade, taxas = r.taxas || 0;
      if (qtd > e.q + ZERO) {
        e.alertas.push({ tipo: 'venda', id: r.id, texto: `Venda de ${f.quantidade(qtd)} em ${f.data(data)}, mas havia só ${f.quantidade(e.q)} em carteira. Falta registrar uma compra ou um evento anterior; o excedente ficou fora do cálculo.` });
        qtd = e.q;
      }
      if (qtd > ZERO) {
        const parte = Math.min(1, qtd / e.q), custoSaida = e.custo * parte, custoSaidaBRL = e.custoBRL * parte;
        const recebido = qtd * r.preco - taxas, resultado = recebido - custoSaida, resultadoBRL = recebido * fx - custoSaidaBRL;
        e.q -= qtd; e.custo -= custoSaida; e.custoBRL -= custoSaidaBRL;
        if (Math.abs(e.q) < ZERO) { e.q = 0; e.custo = 0; e.custoBRL = 0; }
        e.realizado += resultado; e.realizadoBRL += resultadoBRL; e.taxasBRL += taxas * fx;
        e.vendas.push({ data, id: r.id, resultado, resultadoBRL });
        e.fluxos.push({ data, tipo, orig: -recebido, brl: -recebido * fx });
        passo(`Venda de ${f.quantidade(qtd)} a ${f.preco(r.preco, cod)}${taxas ? ` − ${f.moeda(taxas, cod)} de taxas` : ''}. O preço médio não muda.`, { resultado });
      } else passo('Venda sem posição em carteira: ignorada no cálculo.');
    } else if (tipo === 'desdobramento' || tipo === 'grupamento') {
      e.q *= fatorDoEvento(r);
      passo(`${tipo === 'grupamento' ? 'Grupamento' : 'Desdobramento'} de ${f.quantidade(r.de)} para ${f.quantidade(r.para)}: muda a quantidade, o custo total continua o mesmo.`);
    } else if (tipo === 'bonificacao') {
      const novas = e.q * r.percentual / 100, custo = novas * (r.custoUnitario || 0), fx = cambio();
      e.q += novas; e.custo += custo; e.custoBRL += custo * fx; e.bonificadoBRL += custo * fx;
      if (custo) e.bonificacoes.push({ data, brl: custo * fx });
      passo(`Bonificação de ${f.numero(r.percentual, 6)}%: entram ${f.quantidade(novas)} ao custo atribuído de ${f.preco(r.custoUnitario || 0, cod)}.`);
    } else if (tipo === 'troca') {
      const destino = doAtivo(r.destinoId);
      const { q, custo, custoBRL } = e;
      if (q > ZERO && destino.ativo) {
        destino.q += q * r.para / r.de; destino.custo += custo; destino.custoBRL += custoBRL;
        e.q = 0; e.custo = 0; e.custoBRL = 0;
        e.fluxos.push({ data, tipo, orig: -custo, brl: -custoBRL });
        destino.fluxos.push({ data, tipo, orig: custo, brl: custoBRL });
        passo(`Troca por ${destino.ativo.ticker} (${f.quantidade(r.de)} para ${f.quantidade(r.para)}): o custo inteiro migra.`);
        destino.passos.push({ id: r.id, data, tipo, texto: `Recebido na troca de ${e.ativo.ticker}: ${f.quantidade(q * r.para / r.de)} com custo de ${f.moeda(custo, cod)}.`, q: destino.q, custo: destino.custo, pm: destino.custo / destino.q });
        marcar(destino, data);
      }
    } else {
      const fx = cambio(), valor = liquidoDoProvento(r);
      e.fluxos.push({ data, tipo: 'provento', orig: -valor, brl: -valor * fx });
      if (r.tipo === 'amortizacao') {
        const abate = Math.min(valor, e.custo), sobra = valor - abate, abateBRL = e.custo > 0 ? e.custoBRL * abate / e.custo : 0;
        e.custo -= abate; e.custoBRL -= abateBRL;
        const ganhoBRL = valor * fx - abateBRL;
        // Em reais, a diferença de câmbio sobre o capital devolvido também é resultado realizado.
        if (sobra > 0 || Math.abs(ganhoBRL) > 1e-9 || Number.isNaN(ganhoBRL)) {
          e.realizado += sobra; e.realizadoBRL += ganhoBRL;
          e.vendas.push({ data, id: r.id, resultado: sobra, resultadoBRL: ganhoBRL });
        }
        passo(`Amortização de ${f.moeda(valor, cod)}: devolve capital e reduz o custo.`);
      } else {
        e.proventos += valor; e.proventosBRL += valor * fx;
        e.rendas.push({ data, id: r.id, brl: valor * fx });
      }
    }
    marcar(e, data);
  }

  for (const e of porAtivo.values()) {
    e.pm = e.q > ZERO ? e.custo / e.q : null;
    e.pmBRL = e.q > ZERO ? e.custoBRL / e.q : null;
  }
  return porAtivo;
}

function marcar(e, data) {
  const ultimo = e.linha.at(-1), ponto = { data, q: e.q, custo: e.custo, custoBRL: e.custoBRL };
  if (ultimo?.data === data) e.linha[e.linha.length - 1] = ponto; else e.linha.push(ponto);
}

const NADA = { q: 0, custo: 0, custoBRL: 0 };
/** Quantidade e custo no fechamento de uma data. */
export function situacaoEm(estado, data) {
  const l = estado.linha;
  let a = 0, b = l.length;
  while (a < b) { const m = (a + b) >> 1; if (l[m].data <= data) a = m + 1; else b = m; }
  return a ? l[a - 1] : NADA;
}
