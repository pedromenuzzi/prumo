// Consulta de preços e câmbio. Nunca inventa valor: quando não há observação próxima, devolve null.
//
// Cada ponto guardado é [valor, fonte, base, obtidoEm]:
//   base 0 = preço como foi negociado naquele dia (COTAHIST, manual)
//   base 1 = preço que a fonte já ajustou por desdobramentos até a data em que foi obtido
import { diasEntre } from '../datas.js';
import { fatorDoEvento } from './posicoes.js';

const TOLERANCIA = 7;    // dias corridos: cobre fins de semana e feriados prolongados
const TOLERANCIA_FX = 10;

export const FONTES = {
  b3: 'B3 · arquivo COTAHIST', brapi: 'brapi.dev', lista: 'brapi.dev · lista pública', td: 'Twelve Data', bcb: 'Banco Central · PTAX venda',
  manual: 'informada por você', operacao: 'preço da sua operação', tesouro: 'Tesouro Nacional · preço de resgate', demo: 'fictícia (demonstração)', csv: 'arquivo de preços importado', extrato: 'extrato da corretora, fim do mês'
};

export class Precos {
  constructor({ series, cotacoes, operacoes = [], eventos = [] }) {
    this.series = series; this.cotacoes = cotacoes;
    this.ops = agrupar(operacoes, 'ativoId'); this.evs = agrupar(eventos.filter(e => fatorDoEvento(e) !== 1), 'ativoId');
    this.indice = new Map();
  }

  /** Produto dos fatores de desdobramento/grupamento/bonificação em (de, ate]. */
  fator(id, de, ate) {
    let k = 1;
    for (const ev of this.evs.get(id) ?? []) if (ev.data > de && ev.data <= ate) k *= fatorDoEvento(ev);
    return k;
  }

  observacoes(id) {
    let lista = this.indice.get(id);
    if (!lista) {
      const porData = new Map();
      // Sem fechamento no dia, o preço que você pagou ou recebeu é um preço real de mercado daquela data.
      for (const o of this.ops.get(id) ?? []) if (o.preco > 0) porData.set(o.data, { data: o.data, valor: o.preco, fonte: 'operacao', base: 0 });
      for (const [data, [valor, fonte, base = 0, obtido]] of Object.entries(this.series.get(id)?.pontos ?? {})) porData.set(data, { data, valor, fonte, base, obtido });
      lista = [...porData.values()].sort((a, b) => (a.data < b.data ? -1 : 1));
      this.indice.set(id, lista);
    }
    return lista;
  }

  #ultimaAte(id, data) {
    const l = this.observacoes(id);
    let a = 0, b = l.length;
    while (a < b) { const m = (a + b) >> 1; if (l[m].data <= data) a = m + 1; else b = m; }
    return a ? l[a - 1] : null;
  }

  /** Fechamento mais recente até a data, na escala de quantidades daquela data. */
  em(id, data, tolerancia = TOLERANCIA) {
    const o = this.#ultimaAte(id, data);
    return !o || diasEntre(o.data, data) > tolerancia ? null : { valor: this.#naEscala(id, o, data), data: o.data, fonte: o.fonte };
  }

  /** Preço real mais próximo no tempo, antes ou depois, a até `folga` dias. Só para contas marcadas como aproximadas. */
  maisProximo(id, data, folga) {
    const antes = this.#ultimaAte(id, data), depois = this.observacoes(id).find(o => o.data > data), longe = o => (o ? Math.abs(diasEntre(o.data, data)) : Infinity);
    const o = longe(depois) < longe(antes) ? depois : antes;
    return longe(o) > folga ? null : { valor: this.#naEscala(id, o, data), data: o.data, fonte: o.fonte };
  }

  /** O preço de uma observação na escala de quantidades de outra data, contando desdobramentos entre as duas. */
  #naEscala(id, o, data) {
    const de = o.base === 1 && o.obtido ? o.obtido : o.data;
    return de >= data ? o.valor * this.fator(id, data, de) : o.valor / this.fator(id, de, data);
  }

  /** Cotação mais recente. `referencia` é o dia do preço; `data` é null quando a fonte não informa o horário do negócio. */
  atual(id, hoje) {
    const c = this.cotacoes.get(id), dataC = c && (c.data ?? c.sessao ?? c.consultadoEm.slice(0, 10));
    const fechamentos = this.observacoes(id).filter(o => o.fonte !== 'operacao' && o.data <= hoje), o = fechamentos.at(-1);
    if (c && (!o || dataC >= o.data)) {
      const k = this.fator(id, dataC, hoje);
      return { ...c, valor: c.preco / k, anterior: c.anterior == null ? null : c.anterior / k, referencia: dataC };
    }
    if (!o) return null;
    const { valor } = this.em(id, hoje, Infinity), antes = fechamentos.at(-2);
    return { valor, fonte: o.fonte, data: o.data, referencia: o.data, consultadoEm: null, anterior: antes && diasEntre(antes.data, o.data) <= TOLERANCIA ? this.em(id, antes.data).valor : null };
  }

  cambio(moeda, data) {
    if (moeda === 'BRL') return { valor: 1, data, fonte: null };
    return this.em(`FX:${moeda}`, data, TOLERANCIA_FX);
  }
  cambioAtual(moeda, hoje) {
    if (moeda === 'BRL') return { valor: 1, data: hoje, fonte: null };
    const o = this.#ultimaAte(`FX:${moeda}`, hoje);
    return o && { valor: o.valor, data: o.data, fonte: o.fonte };
  }
}

export function agrupar(lista, campo) {
  const m = new Map();
  for (const x of lista) (m.get(x[campo]) ?? m.set(x[campo], []).get(x[campo])).push(x);
  return m;
}
