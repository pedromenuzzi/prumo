// Motor de posições: percorre tudo em ordem cronológica, com custo médio ponderado (regra usada no Brasil).
//   compra        custo += quantidade × preço + taxas
//   venda         resultado = quantidade × preço − taxas − quantidade × preço médio; o preço médio não muda
//   desdobramento / grupamento   muda a quantidade; o custo total não muda
//   bonificação   entram ações novas pelo custo unitário atribuído pela empresa
//   amortização   devolve capital: reduz o custo; o que passar do custo vira resultado realizado
//   troca         o custo inteiro migra para o novo código
//   provento      soma ao total recebido; `mantidas` guarda a parte das ações que ainda estão na carteira, e cai com as vendas como o custo
//   descoberto    autoriza vender mais do que se tem. A posição fica negativa, com o valor recebido como custo negativo,
//                 e a compra que a zera realiza a diferença. Sem este evento, venda sem saldo é tratada como erro.
import * as f from '../formato.js';

const ORDEM = { desdobramento: 0, grupamento: 0, bonificacao: 0, troca: 0, descoberto: 0, compra: 1, venda: 2, provento: 3 };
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
        proventosBRL: 0, proventos: 0, bonificadoBRL: 0, descoberto: false, vendas: [], rendas: [], mantidas: [], bonificacoes: [], linha: [], passos: [], alertas: [], fluxos: []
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
      e.passos.push({ id: r.id, data, tipo: tipo === 'provento' ? r.tipo : tipo, texto, q: e.q, custo: e.custo, pm: Math.abs(e.q) > ZERO ? e.custo / e.q : null, ...extra });
    };
    const cambio = () => {
      if (cod === 'BRL') return 1;
      const v = r.cambio || cambioEm(cod, data)?.valor;
      if (!v) e.alertas.push({ tipo: 'cambio', id: r.id, texto: `Falta o câmbio ${cod}/BRL de ${f.data(data)}. Os valores em reais deste ativo ficam indisponíveis.` });
      return v || NaN;
    };

    if (tipo === 'compra') {
      const fx = cambio(), cobre = Math.min(r.quantidade, Math.max(-e.q, 0)), novas = r.quantidade - cobre;
      if (cobre > ZERO) {
        const pago = cobre * r.preco + (r.taxas || 0) * cobre / r.quantidade, parte = Math.min(1, cobre / -e.q), entrou = -e.custo * parte, entrouBRL = -e.custoBRL * parte;
        e.q += cobre; e.custo += entrou; e.custoBRL += entrouBRL;
        if (Math.abs(e.q) < ZERO) { e.q = 0; e.custo = 0; e.custoBRL = 0; e.descoberto = false; }
        e.realizado += entrou - pago; e.realizadoBRL += entrouBRL - pago * fx; e.taxasBRL += (r.taxas || 0) * cobre / r.quantidade * fx;
        e.vendas.push({ data, id: r.id, resultado: entrou - pago, resultadoBRL: entrouBRL - pago * fx });
        e.fluxos.push({ data, tipo, orig: pago, brl: pago * fx });
        passo(`Compra de ${f.quantidade(cobre)} a ${f.preco(r.preco, cod)} para zerar a venda a descoberto.`, { resultado: entrou - pago });
      }
      if (novas > ZERO) {
        const taxas = (r.taxas || 0) * novas / r.quantidade, total = novas * r.preco + taxas;
        e.q += novas; e.custo += total; e.custoBRL += total * fx; e.taxasBRL += taxas * fx;
        e.fluxos.push({ data, tipo, orig: total, brl: total * fx });
        passo(r.preco ? `Compra de ${f.quantidade(novas)} a ${f.preco(r.preco, cod)}${taxas ? ` + ${f.moeda(taxas, cod)} de taxas` : ''}: soma ${f.moeda(total, cod)} ao custo.` : `Entrada de ${f.quantidade(novas)} sem custo.`);
      }
    } else if (tipo === 'venda') {
      const fx = cambio();
      let qtd = r.quantidade, taxas = r.taxas || 0, aberto = 0;
      if (qtd > e.q + ZERO && e.descoberto) { aberto = qtd - Math.max(e.q, 0); qtd -= aberto; taxas *= qtd / r.quantidade; }
      else if (qtd > e.q + ZERO) {
        e.alertas.push({ tipo: 'venda', id: r.id, texto: `Venda de ${f.quantidade(qtd)} em ${f.data(data)}, mas havia só ${f.quantidade(e.q)} em carteira. Falta registrar uma compra ou um evento anterior; o excedente ficou fora do cálculo.`, data });
        qtd = e.q;
      }
      if (qtd > ZERO) {
        const parte = Math.min(1, qtd / e.q), custoSaida = e.custo * parte, custoSaidaBRL = e.custoBRL * parte;
        const recebido = qtd * r.preco - taxas, resultado = recebido - custoSaida, resultadoBRL = recebido * fx - custoSaidaBRL;
        e.q -= qtd; e.custo -= custoSaida; e.custoBRL -= custoSaidaBRL; e.mantidas = parte < 1 ? e.mantidas.map(x => ({ ...x, brl: x.brl * (1 - parte) })) : [];
        if (Math.abs(e.q) < ZERO) { e.q = 0; e.custo = 0; e.custoBRL = 0; }
        e.realizado += resultado; e.realizadoBRL += resultadoBRL; e.taxasBRL += taxas * fx;
        e.vendas.push({ data, id: r.id, resultado, resultadoBRL });
        e.fluxos.push({ data, tipo, orig: -recebido, brl: -recebido * fx });
        passo(`Venda de ${f.quantidade(qtd)} a ${f.preco(r.preco, cod)}${taxas ? ` − ${f.moeda(taxas, cod)} de taxas` : ''}. O preço médio não muda.`, { resultado });
      } else if (!aberto) passo('Venda sem posição em carteira: ignorada no cálculo.');
      if (aberto > ZERO) {
        const custoTaxas = (r.taxas || 0) * aberto / r.quantidade, recebido = aberto * r.preco - custoTaxas;
        e.q -= aberto; e.custo -= recebido; e.custoBRL -= recebido * fx; e.taxasBRL += custoTaxas * fx;
        e.fluxos.push({ data, tipo, orig: -recebido, brl: -recebido * fx });
        passo(`Venda a descoberto de ${f.quantidade(aberto)} a ${f.preco(r.preco, cod)}: a posição fica negativa até a recompra.`);
      }
    } else if (tipo === 'desdobramento' || tipo === 'grupamento') {
      e.q *= fatorDoEvento(r);
      passo(`${tipo === 'grupamento' ? 'Grupamento' : 'Desdobramento'} de ${f.quantidade(r.de)} para ${f.quantidade(r.para)}: muda a quantidade, o custo total continua o mesmo.`);
    } else if (tipo === 'bonificacao') {
      const novas = e.q * r.percentual / 100, custo = novas * (r.custoUnitario || 0), fx = cambio();
      e.q += novas; e.custo += custo; e.custoBRL += custo * fx; e.bonificadoBRL += custo * fx;
      if (custo) e.bonificacoes.push({ data, brl: custo * fx });
      passo(`Bonificação de ${f.numero(r.percentual, 6)}%: entram ${f.quantidade(novas)} ao custo atribuído de ${f.preco(r.custoUnitario || 0, cod)}.`);
    } else if (tipo === 'descoberto') {
      e.descoberto = true;
      passo('Venda a descoberto autorizada: a partir daqui a posição pode ficar negativa, até ser zerada.');
    } else if (tipo === 'troca') {
      const destino = doAtivo(r.destinoId);
      const { q, custo, custoBRL } = e;
      if (Math.abs(q) > ZERO && destino.ativo) {
        destino.q += q * r.para / r.de; destino.custo += custo; destino.custoBRL += custoBRL; destino.mantidas.push(...e.mantidas); e.mantidas = [];
        e.q = 0; e.custo = 0; e.custoBRL = 0;
        e.fluxos.push({ data, tipo, orig: -custo, brl: -custoBRL });
        destino.fluxos.push({ data, tipo, orig: custo, brl: custoBRL });
        passo(`Troca por ${destino.ativo.ticker} (${f.quantidade(r.de)} para ${f.quantidade(r.para)}): o custo inteiro migra.`);
        destino.passos.push({ id: r.id, data, tipo, texto: `Recebido na troca de ${e.ativo.ticker}: ${f.quantidade(q * r.para / r.de)} com custo de ${f.moeda(custo, cod)}.`, q: destino.q, custo: destino.custo, pm: destino.q ? destino.custo / destino.q : null });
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
        // Quem vendeu entre a data-com e o pagamento recebeu também pelas ações que já saíram.
        const base = r.quantidade || (r.dataCom && situacaoEm(e, r.dataCom).q) || e.q; if (e.q > ZERO) e.mantidas.push({ data, brl: valor * fx * Math.min(1, e.q / base) });
        e.rendas.push({ data, id: r.id, brl: valor * fx });
      }
    }
    marcar(e, data);
  }

  for (const e of porAtivo.values()) {
    e.pm = Math.abs(e.q) > ZERO ? e.custo / e.q : null;
    e.pmBRL = Math.abs(e.q) > ZERO ? e.custoBRL / e.q : null;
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
