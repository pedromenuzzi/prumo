// Carteira fictícia para conhecer o app. Fica em um banco separado: nunca se mistura com os seus dados.
// Códigos e empresas são inventados, e os preços vêm de um passeio aleatório com semente fixa.
import { diaDaSemana, somarDias, somarMeses, hoje, inicioDoMes } from './datas.js';
import { incorporar, gravarMercado, iniciar, demo, lista } from './estado.js';

const ATIVOS = [
  ['DMEN3', 'Demo Energia (fictícia)', 'acao', 'Energia', 'Brasil', 31, .0004, .016], ['DMBK4', 'Demo Banco (fictício)', 'acao', 'Financeiro', 'Brasil', 24, .0005, .013], ['DMVJ3', 'Demo Varejo (fictícia)', 'acao', 'Consumo', 'Brasil', 14, -.0006, .024],
  ['DMLG11', 'Demo Logística FII (fictício)', 'fii', 'FII · Logística', 'Brasil', 152, .0001, .006], ['DMSH11', 'Demo Shoppings FII (fictício)', 'fii', 'FII · Shoppings', 'Brasil', 104, .0002, .007], ['DMIB11', 'Demo Índice Brasil ETF (fictício)', 'etf', null, 'Brasil', 118, .0004, .010],
  ['DMTC34', 'Demo Tecnologia BDR (fictício)', 'bdr', 'Tecnologia da Informação', 'Exterior (via BDR)', 58, .0009, .017], ['DMUS', 'Demo US Market ETF (fictício)', 'etf_ext', null, 'Estados Unidos', 410, .0005, .009, 'EUA', 'USD']
];
const semente = n => () => { n |= 0; n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export function gerarDemo(dia = hoje()) {
  const inicio = somarMeses(inicioDoMes(dia), -29), agora = new Date().toISOString(), origem = { tipo: 'demo' }, series = {}, cotacoes = {}, r = semente(20240718), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const uteis = []; for (let d = inicio; d <= dia; d = somarDias(d, 1)) if (diaDaSemana(d) % 6) uteis.push(d);
  const passeio = (p0, mi, sigma, casas) => { let p = p0; const o = {}; for (const d of uteis) { p *= Math.exp(mi - sigma * sigma / 2 + sigma * gauss()); o[d] = [+p.toFixed(casas), 'demo', 0]; } return o; };
  const ativo = ATIVOS.map(([ticker, nome, classe, setor, pais, p0, mi, sg, mercado = 'B3', moeda = 'BRL']) => { const id = `${mercado}:${ticker}`; series[id] = passeio(p0, mi, sg, 2); return { id, ticker, nome, classe, setor: setor ?? undefined, pais, mercado, moeda, criadoEm: agora, atualizadoEm: agora }; });
  series['FX:USD'] = passeio(5.35, .0001, .006, 4);
  series['IX:CDI'] = Object.fromEntries(uteis.map(d => [d, [.045, 'demo', 0]]));
  // Desdobramento de 1 para 2 em DMBK4, no meio da história: o preço bruto cai pela metade.
  const dataSplit = uteis[Math.floor(uteis.length * .55)]; for (const d of uteis) if (d >= dataSplit) series['B3:DMBK4'][d][0] = +(series['B3:DMBK4'][d][0] / 2).toFixed(2);
  const util = d => { while (!series['FX:USD'][d]) d = somarDias(d, -1); return d < inicio ? uteis[0] : d; }, preco = (id, d) => series[id][d][0], rec = { ativo, operacao: [], evento: [], provento: [], caixa: [], preferencia: [], plano: [] }; let n = 0;
  const por = (t, x) => rec[t].push({ id: `demo-${++n}`, criadoEm: agora, atualizadoEm: agora, origem, ...x });
  const op = (tipo, ticker, mes, dd, quantidade, conta = 'Corretora Demo') => { const a = ativo.find(x => x.ticker === ticker), data = util(somarDias(somarMeses(inicio, mes), dd)); if (data > dia) return; const p = preco(a.id, data); por('operacao', { tipo, ativoId: a.id, data, quantidade, preco: p, taxas: a.mercado === 'B3' ? +(quantidade * p * .0003).toFixed(2) : 0, conta: a.mercado === 'B3' ? conta : 'Demo Global' }); };
  op('compra', 'DMEN3', 0, 4, 200); op('compra', 'DMLG11', 0, 9, 30); op('compra', 'DMBK4', 1, 6, 150); op('compra', 'DMIB11', 2, 11, 40); op('compra', 'DMUS', 3, 8, 6); op('compra', 'DMVJ3', 4, 5, 300); op('compra', 'DMSH11', 5, 12, 45); op('compra', 'DMEN3', 7, 3, 100); op('compra', 'DMTC34', 8, 14, 60); op('compra', 'DMUS', 11, 7, 5.5); op('compra', 'DMLG11', 13, 10, 25);
  op('venda', 'DMVJ3', 15, 6, 300); op('compra', 'DMBK4', 18, 13, 200); op('compra', 'DMIB11', 20, 4, 30); op('venda', 'DMEN3', 22, 9, 80); op('compra', 'DMSH11', 24, 5, 30); op('compra', 'DMUS', 26, 12, 4);
  por('evento', { tipo: 'desdobramento', ativoId: 'B3:DMBK4', data: dataSplit, de: 1, para: 2 });
  const qEm = (id, d) => rec.operacao.filter(o => o.ativoId === id && o.data <= d).reduce((q, o) => q + (o.tipo === 'compra' ? 1 : -1) * o.quantidade * (id === 'B3:DMBK4' && o.data < dataSplit && d >= dataSplit ? 2 : 1), 0);
  const prov = (tipo, id, data, dy, ir = 0, status = 'recebido') => { const ref = util(data > dia ? dia : data), q = qEm(id, somarDias(ref, -10)); if (q > 0) { const bruto = +(q * preco(id, ref) * dy).toFixed(2); por('provento', { tipo, ativoId: id, dataPagamento: status === 'recebido' ? ref : data, valorBruto: bruto, imposto: +(bruto * ir).toFixed(2), status, conta: ativo.find(a => a.id === id).mercado === 'B3' ? 'Corretora Demo' : 'Demo Global' }); } };
  for (let m = 1; m < 30; m++) {
    const d = somarDias(somarMeses(inicio, m), 14); if (d > dia) break;
    prov('rendimento', 'B3:DMLG11', d, .0072); if (m > 5) prov('rendimento', 'B3:DMSH11', d, .0078);
    if (m % 3 === 1) prov('jcp', 'B3:DMBK4', somarDias(d, 6), .013, d >= '2026-01-01' ? .175 : .15);
    if (m % 6 === 3) prov('dividendo', 'B3:DMEN3', somarDias(d, 9), .031); if (m % 3 === 2 && m > 3) prov('dividendo', 'EUA:DMUS', somarDias(d, 11), .0035, .3);
  }
  prov('dividendo', 'B3:DMEN3', somarDias(dia, 38), .022, 0, 'anunciado'); prov('jcp', 'B3:DMBK4', somarDias(dia, 24), .012, .175, 'anunciado');
  por('caixa', { tipo: 'saldo', data: dia, moeda: 'BRL', valor: 1840.55, conta: 'Corretora Demo' });
  for (const a of ativo) { const [ant, ult] = uteis.slice(-2); cotacoes[a.id] = { preco: preco(a.id, ult), anterior: preco(a.id, ant), data: ult, dataHora: null, consultadoEm: agora, fonte: 'demo', moeda: a.moeda }; }
  const plano = (id, prioridade, folga, nota) => rec.plano.push({ id, prioridade, teto: folga == null ? undefined : +(cotacoes[id].preco * folga).toFixed(2), nota, criadoEm: `${agora.slice(0, -2)}${rec.plano.length}Z`, atualizadoEm: agora, origem });
  plano('B3:DMEN3', 35, 1.14, 'Exemplo de anotação: empresa de energia com receita previsível. Rever se a dívida crescer.'); plano('B3:DMBK4', 25, 1.03); plano('B3:DMLG11', 20, .95, 'Exemplo: só comprar mais se voltar para baixo do teto.'); plano('B3:DMIB11', 10); plano('B3:DMVJ3', undefined, .8, 'Exemplo de ativo que não está na carteira, só em observação.');
  return { pacote: { formato: 'prumo-backup', versao: 1, registros: rec, excluidos: {}, series }, cotacoes };
}
export async function entrarNaDemo() {
  await iniciar('demo');
  const { pacote, cotacoes } = gerarDemo();
  if (demo()) { await incorporar(pacote, 'substituir'); await gravarMercado({ cotacoes }); }
}
