// Dividir um aporte pelas prioridades que a própria pessoa definiu, e comparar preços com o preço teto dela.
// Só contas: nenhuma prioridade, preço ou teto é sugerido aqui.
const centavos = v => Math.round(v * 100) / 100;

/** Reparte `total` (inteiro) pelos pesos, sem perder nem sobrar: as sobras vão para os maiores restos. */
function repartir(total, pesos) {
  const soma = pesos.reduce((s, x) => s + x, 0); if (!(soma > 0)) return pesos.map(() => 0);
  const exatos = pesos.map(p => total * p / soma), r = exatos.map(x => Math.floor(x + 1e-9)); let falta = total - r.reduce((s, x) => s + x, 0);
  for (const i of exatos.map((x, i) => i).filter(i => pesos[i] > 0).sort((a, b) => (exatos[b] - r[b]) - (exatos[a] - r[a]) || a - b)) { if (falta <= 0) break; r[i]++; falta--; }
  return r;
}
/** Porcentagens com uma casa que somam 100 e mantêm a proporção entre si. */
export const ajustarPara100 = pesos => (pesos.some(p => p > 0) ? repartir(1000, pesos).map(x => x / 10) : dividirIgual(pesos.length));
export const dividirIgual = n => repartir(1000, Array(n).fill(1)).map(x => x / 10);

/**
 * @param itens [{ id, peso (% do aporte), preco em reais | null, passo (menor quantidade que se compra), acima (do preço teto) }]
 * @param pularAcima quem está acima do teto não recebe nada, e a parte dele vai para os outros
 * @param aproveitar o troco das ações inteiras compra mais uma de quem ficou mais longe do alvo
 * @returns { itens: [{ id, parte, alvo, quantidade, gasto, pulado }], soma, livre, comprado, semPreco, sobra }
 *   livre: o que nenhuma prioridade pegou. semPreco: reservado a quem não tem cotação. sobra: tudo o que não virou compra (inclui `livre`).
 */
export function dividirAporte({ valor, itens, pularAcima = false, aproveitar = true }) {
  const total = Math.max(0, valor || 0), pesos = itens.map(x => Math.max(0, x.peso || 0)), soma = centavos(pesos.reduce((s, x) => s + x, 0));
  const pulado = itens.map(x => Boolean(pularAcima && x.acima)), valem = pesos.map((p, i) => (pulado[i] ? 0 : p)), ha = valem.some(p => p > 0);
  // Abaixo de 100%, a porcentagem é do aporte inteiro e o resto fica no caixa. Acima, vira proporção.
  const usado = ha ? Math.round(total * 100 * Math.min(1, soma / 100)) : 0, alvos = repartir(usado, valem).map(x => x / 100);
  const r = itens.map((x, i) => {
    const q = x.preco > 0 ? Math.floor(alvos[i] / x.preco / x.passo + 1e-9) : null; // em passos
    return { id: x.id, parte: total ? alvos[i] / total : 0, alvo: alvos[i], passos: q, pulado: pulado[i], lote: x.preco > 0 ? x.preco * x.passo : null };
  });
  const gastoDe = x => (x.passos ?? 0) * (x.lote ?? 0), comprar = () => r.reduce((s, x) => s + gastoDe(x), 0), semPreco = centavos(r.reduce((s, x) => s + (x.passos == null ? x.alvo : 0), 0));
  if (aproveitar) {
    let troco = usado / 100 - semPreco - comprar(); const falta = x => (x.alvo - gastoDe(x)) / x.lote;
    for (const x of r.filter(x => x.lote && x.alvo > 0).sort((a, b) => falta(b) - falta(a))) if (falta(x) > 1e-9 && x.lote <= troco + 1e-9) { x.passos++; troco -= x.lote; }
  }
  const comprado = centavos(comprar());
  return {
    itens: r.map((x, i) => ({ id: x.id, parte: x.parte, alvo: x.alvo, quantidade: x.passos == null ? null : +(x.passos * itens[i].passo).toFixed(8), gasto: x.passos == null ? null : centavos(gastoDe(x)), pulado: x.pulado })),
    soma, livre: centavos(total - usado / 100), comprado, semPreco, sobra: Math.max(0, centavos(total - comprado - semPreco))
  };
}

/** Margem de segurança: quanto o preço está abaixo do teto, em relação ao teto. Negativa quando passou dele. */
export function margemDoTeto(preco, teto) {
  if (!(preco > 0) || !(teto > 0)) return null;
  const margem = (teto - preco) / teto;
  return { margem, lado: Math.abs(margem) < 0.00005 ? 'teto' : margem > 0 ? 'abaixo' : 'acima' };
}
/** O preço em que os dividendos que a pessoa espera, por ação em 12 meses, dão o rendimento que ela quer. */
export const tetoPorDividendos = (dividendo, rendimento) => (dividendo > 0 && rendimento > 0 ? centavos(dividendo / (rendimento / 100)) : null);

/**
 * De que lado do teto cada preço está, e se ele cruzou desde a última vez. Definir ou mudar o teto não é cruzar.
 * @param precoDe id => { valor } | null, na moeda do teto
 * @param antes o resultado anterior: id => { teto, lado, preco, em, visto }
 */
export function vigiarTetos(planos, precoDe, antes = {}, agora = new Date().toISOString()) {
  const novo = {};
  for (const { id, teto } of planos) if (teto > 0) {
    const a = antes[id], v = precoDe(id)?.valor; if (!(v > 0)) { if (a) novo[id] = a; continue; }
    const lado = v > teto ? 'acima' : 'abaixo';
    novo[id] = a?.teto !== teto ? { teto, lado, visto: true } : a.lado === lado ? a : { teto, lado, preco: v, em: agora, visto: false };
  }
  const ids = Object.keys(novo);
  return { novo, mudou: ids.length !== Object.keys(antes).length || ids.some(i => novo[i] !== antes[i]) };
}
