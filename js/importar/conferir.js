// Confere as propostas contra o que já existe: duplicidades, códigos desconhecidos, proporção de eventos e vendas sem saldo.
import { calcular, situacaoEm } from '../motor/posicoes.js';
import { diasEntre, hoje, somarDias } from '../datas.js';
import { data as dataBR, quantidade as qtdBR } from '../formato.js';

const r = (v, c = 6) => (v == null ? '' : Number(v).toFixed(c));
export const assinatura = (destino, d, ativoId) =>
  destino === 'operacao' ? `o|${ativoId}|${d.tipo}|${d.data}|${r(d.quantidade)}|${r(d.preco, 4)}`
    : destino === 'provento' ? `p|${ativoId}|${d.tipo}|${d.dataPagamento}|${r(d.valorBruto - (d.imposto || 0), 2)}`
      : `e|${ativoId}|${d.tipo}|${d.data}`;

export const idDoAtivo = d => (d.ticker && d.mercado ? `${d.mercado}:${d.ticker}` : null);

/**
 * Preenche em cada proposta: ativoId, situacao ('ok' | 'atencao' | 'erro' | 'ignorar'), duplicata, incluir.
 * @param cobertoAte (conta) => último dia que um extrato da B3 já importado cobre | null
 * @param fechamentos (ativoId) => [[dia, preço como foi negociado]...] em ordem
 * @param conhecido (mercado, ticker) => dados de catálogo | null | undefined (undefined = catálogo indisponível)
 */
export function conferir(propostas, { ativos, operacoes, eventos, proventos, previstos = [], conhecido = () => undefined, cobertoAte = () => null, cambioEm, fechamentos = () => [] }) {
  const existentes = new Map(), externos = new Set();
  const contar = k => existentes.set(k, (existentes.get(k) ?? 0) + 1);
  for (const [destino, lista] of [['operacao', operacoes], ['provento', proventos], ['evento', eventos]]) for (const x of lista) { contar(assinatura(destino, x, x.ativoId) + (x.status === 'anunciado' ? '|anunciado' : '')); if (x.externoId) externos.add(x.externoId); }
  const vistas = new Map();
  // O que depende da carteira é decidido de novo a cada conferência, a partir do estado original da linha.
  for (const p of propostas) {
    p.original0 ??= { destino: p.destino, motivo: p.motivo, dados: { ...p.dados } };
    if (p.derivada) { p.destino = p.original0.destino; p.motivo = p.original0.motivo; p.dados = { ...p.original0.dados }; p.derivada = false; }
    p.resolvida = null;
    if (p.destino === 'evento' && p.dados.creditadoEm && p.dados.quantidadeRecebida && !p.dataInformada) { p.dados.data = p.dados.creditadoEm; delete p.dados.exConferida; }
  }
  const temCarteira = operacoes.length > 0;
  direitosVendidos(propostas, operacoes); subscricoesExercidas(propostas); juntarCorretoras(propostas);

  for (const p of propostas) {
    p.checagens = []; p.falhas = []; p.duplicata = null; p.substitui = null; p.antiga = false;
    if (p.destino === 'ignorar' || p.somada) continue;
    const d = p.dados;
    p.ativoId = idDoAtivo(d);
    const quando = d.data ?? d.dataPagamento;
    if (quando && quando > hoje() && d.status !== 'anunciado') p.falhas.push('A data está no futuro.');
    if (d.ticker && !d.mercado) p.falhas.push(`“${d.ticker}” não parece um código da B3. Escolha o mercado.`);
    if (p.ativoId && !ativos.has(p.ativoId)) {
      const c = conhecido(d.mercado, d.ticker);
      if (c === null) p.checagens.push(d.mercado === 'TD' ? `${d.ticker} não está entre os títulos com preço hoje. Se já venceu, é normal; se não, confira o nome e o ano.` : `${d.ticker} não está na lista de ativos em negociação. Pode ter mudado de código ou saído da bolsa.`);
    }
    if (p.fixa && p.derivada) p.checagens.push(p.fixa);
    if (p.erros.length || p.falhas.length || !p.ativoId) continue;

    const k = assinatura(p.destino, d, p.ativoId), noArquivo = (vistas.get(k) ?? 0) + 1;
    vistas.set(k, noArquivo);
    if (d.externoId && externos.has(d.externoId)) p.duplicata = 'Já importado antes (mesmo identificador do banco).';
    else if ((existentes.get(k) ?? 0) + (d.status === 'anunciado' ? existentes.get(`${k}|anunciado`) ?? 0 : 0) >= noArquivo) p.duplicata = 'Já existe um lançamento idêntico na carteira.';
    else if (noArquivo > 1 && !p.banco) p.duplicata = 'Linha idêntica a outra deste arquivo. Marque se foram dois negócios iguais.';
    else if (!p.banco) p.duplicata = parecida(p, { operacoes, proventos, eventos });
  }

  // Proporção de desdobramentos e bonificações a partir da posição do dia anterior, na ordem cronológica.
  const todosAtivos = new Map(ativos);
  for (const p of propostas) for (const t of [p.dados.ticker, ...(p.parentes ?? [])]) if (t && p.dados.mercado && !todosAtivos.has(`${p.dados.mercado}:${t}`)) todosAtivos.set(`${p.dados.mercado}:${t}`, { id: `${p.dados.mercado}:${t}`, ticker: t, moeda: p.dados.moeda ?? 'BRL' });
  const base = () => ({
    ativos: todosAtivos, cambioEm,
    operacoes: [...operacoes, ...propostas.filter(p => usavel(p, 'operacao')).map(registro)],
    eventos: [...eventos, ...propostas.filter(p => usavel(p, 'evento') && (p.dados.para || p.dados.percentual || p.dados.tipo === 'descoberto')).map(registro)],
    proventos: [...proventos, ...propostas.filter(p => usavel(p, 'provento')).map(registro)]
  });
  for (const p of propostas.filter(x => x.destino === 'evento' && x.ativoId && x.dados.quantidadeRecebida && !x.erros.length).sort((a, b) => (a.dados.data < b.dados.data ? -1 : 1))) {
    const estado = calcular(base()).get(p.ativoId) ?? { linha: [] }, novas = p.dados.quantidadeRecebida, credito = p.dados.creditadoEm, ex = credito && !p.dataInformada ? dataEx(p, estado, fechamentos(p.ativoId)) : null;
    if (ex) { p.dados.data = ex.data; if (ex.preco) p.dados.exConferida = true; }
    const { q } = situacaoEm(estado, somarDias(p.dados.data, -1));
    if (!(q > 0)) { p.falhas.push(`Não há posição de ${p.dados.ticker} antes de ${dataBR(p.dados.data)} para calcular a proporção. Importe antes as compras.`); continue; }
    if (p.dados.tipo === 'bonificacao') p.dados.percentual = novas / q * 100;
    else Object.assign(p.dados, { de: q, para: p.dados.tipo === 'desdobramento' ? q + novas : novas });
    if (p.duplicata && !p.manual) continue; // a conta só interessa se a pessoa disser que é outro evento
    p.checagens.push(p.dados.tipo === 'bonificacao' ? `Calculado: ${qtdBR(novas)} novas sobre ${qtdBR(q)} em carteira.` : `Calculado pela sua posição: ${qtdBR(q)} viraram ${qtdBR(p.dados.para)}.`);
    if (p.corretoras) p.checagens.push(`Soma o que entrou em ${p.corretoras.join(' e ')}.`);
    if (ex?.preco) p.checagens.push(`O preço mudou de patamar em ${dataBR(ex.data)}: esta é a data ex. O extrato mostra o crédito, em ${dataBR(credito)}.`);
    else if (credito && !p.dataInformada) p.checagens.push(`O extrato traz o dia do crédito (${dataBR(credito)}), mas o preço muda antes, na data ex. Procure a data no aviso da empresa e toque em Corrigir.`);
  }

  if (temCarteira) { liquidacoesConhecidas(propostas, operacoes); casarComBanco(propostas, operacoes, proventos, previstos); }
  for (const p of propostas) if (p.banco && !p.duplicata && !p.resolvida && p.destino !== 'ignorar' && (p.dados.data ?? p.dados.dataPagamento) <= (cobertoAte(p.dados.conta) ?? '')) p.antiga = true;
  for (const p of propostas) if (p.antiga) p.checagens.push('O extrato da B3 que você importou cobre esta data e não mostra este lançamento. Marque só se tiver certeza.');
  trocasDeCodigo(propostas, () => calcular(base()));

  for (const p of propostas) {
    p.situacao = p.destino === 'ignorar' || p.resolvida ? 'ignorar' : p.erros.length || p.falhas.length || !p.ativoId ? 'erro' : p.duplicata || p.avisos.length || p.checagens.length ? 'atencao' : 'ok';
    if (p.manual == null) p.incluir = p.situacao === 'ok' || (p.situacao === 'atencao' && !p.duplicata && !p.liquidacao && !p.antiga && !p.subscricao);
    else p.incluir = p.manual && p.situacao !== 'erro' && p.situacao !== 'ignorar';
  }
  // Depois de decidir o que entra, simula a carteira e aponta vendas sem saldo.
  const alertas = new Map();
  const simular = () => calcular({ ...base(), operacoes: [...operacoes, ...propostas.filter(p => p.incluir && p.destino === 'operacao').map(registro)], eventos: [...eventos, ...propostas.filter(p => p.incluir && p.destino === 'evento').map(registro)] });
  let simulada = simular(); const recusadas = new Set();
  while (vendaADescoberto(propostas, simulada, recusadas)) simulada = simular();
  if (temCarteira || propostas.some(p => p.deQuem)) compararSaldos(propostas, simulada);
  for (const e of simulada.values()) for (const a of e.alertas) if (a.tipo === 'venda') alertas.set(a.id, a.texto);
  for (const p of propostas) if (p.incluir && alertas.has(`proposta-${p.n}`)) { p.checagens.push(alertas.get(`proposta-${p.n}`)); p.situacao = 'atencao'; }
  return propostas;
}

/** Direitos recebidos de graça só entram se você os vendeu; os outros vencem sem mudar a carteira. */
function direitosVendidos(propostas, operacoes) {
  const vendas = [...operacoes.filter(o => o.tipo === 'venda').map(o => ({ id: o.ativoId, data: o.data })), ...propostas.filter(p => p.destino === 'operacao' && !p.liquidacao && p.dados.tipo === 'venda').map(p => ({ id: idDoAtivo(p.dados), data: p.dados.data }))];
  for (const p of propostas) if (p.direito) {
    const v = vendas.find(x => x.id === idDoAtivo(p.dados) && x.data >= p.dados.data);
    if (!v) continue;
    p.derivada = true; p.destino = 'operacao'; p.motivo = null; p.fixa = `Direitos que você recebeu e vendeu em ${dataBR(v.data)}. Entram com custo zero.`;
  }
}

/** Com o ativo em duas corretoras, o extrato traz uma linha do mesmo evento para cada uma. A proporção é uma só e sai da soma: a primeira linha vale por todas. */
function juntarCorretoras(propostas) {
  const grupos = new Map();
  for (const p of propostas) {
    const o = p.original0; p.somada = false; p.corretoras = null;
    if (o.destino !== 'evento' || p.destino !== 'evento' || !o.dados.quantidadeRecebida || !o.dados.conta || !o.dados.ticker) continue;
    const k = [o.dados.mercado, o.dados.ticker, o.dados.tipo, o.dados.creditadoEm].join('|'), g = grupos.get(k) ?? grupos.set(k, []).get(k);
    if (!g.some(x => x.original0.dados.conta === o.dados.conta)) g.push(p); // repetida na mesma corretora continua como possível duplicidade
  }
  for (const [a, ...outras] of grupos.values()) if (outras.length) {
    a.corretoras = [a, ...outras].map(p => p.original0.dados.conta);
    if (a.dados.quantidadeRecebida) a.dados.quantidadeRecebida = [a, ...outras].reduce((s, p) => s + p.original0.dados.quantidadeRecebida, 0);
    for (const p of outras) { p.somada = true; p.resolvida = p.motivo = `Mesmo evento em outra corretora: já está somado na linha de ${a.original0.dados.conta}.`; }
  }
}

/** O mesmo exercício aparece como direito baixado e como recibo. Vale o recibo, e o direito recebido deixa de ser “não vendido”. */
function subscricoesExercidas(propostas) {
  const recibos = propostas.filter(p => p.subscricao === 'recibo'), usados = new Set();
  for (const p of propostas) if (p.subscricao === 'exercicio') {
    const r = recibos.find(x => !usados.has(x) && x.base === p.base && Math.abs(x.dados.quantidade - p.dados.quantidade) < 1e-6 && Math.abs(diasEntre(p.original0.dados.data, x.original0.dados.data)) <= 60);
    if (r) { usados.add(r); p.resolvida = p.motivo = `Direito exercido: as cotas entram pela linha do recibo de subscrição, de ${dataBR(r.dados.data)}.`; }
  }
  for (const p of propostas) if (p.direito && p.destino === 'ignorar') {
    const e = propostas.find(x => x.subscricao && x.base === p.base && x.dados.data >= p.dados.data && diasEntre(p.dados.data, x.dados.data) <= 120);
    p.motivo = e ? `Direito que você exerceu: veja a subscrição de ${dataBR(e.dados.data)}.` : p.original0.motivo;
  }
}

/**
 * Data ex de um evento que o extrato data no dia do crédito, olhando os dez dias antes dele.
 * Primeiro, o dia em que o preço mudou na mesma proporção. Sem preços, uma compra nesse meio já foi no preço novo se, sem ela, a proporção fica redonda.
 * @returns { data, preco: true se veio do preço } ou null
 */
function dataEx(p, estado, precos) {
  if (p.dados.tipo === 'bonificacao') return null; // poucos por cento se confundem com um dia comum de mercado
  const credito = p.dados.creditadoEm, inicio = somarDias(credito, -10), novas = p.dados.quantidadeRecebida;
  const fator = d => { const { q } = situacaoEm(estado, somarDias(d, -1)); return q > 0 ? (p.dados.tipo === 'grupamento' ? novas / q : (q + novas) / q) : null; };
  for (let i = 1; i < precos.length; i++) {
    const [[antes, a], [dia, b]] = [precos[i - 1], precos[i]]; if (dia < inicio || dia > credito || diasEntre(antes, dia) > 5) continue;
    const k = fator(dia), salto = a / b; if (k && Math.abs(Math.log(k)) > 0.2 && Math.abs(Math.log(salto / k)) < 0.15) return { data: dia, preco: true };
  }
  const redonda = k => k && [k, 1 / k].some(x => x > 1.5 && Math.abs(x - Math.round(x)) < 1e-6); if (redonda(fator(credito))) return null;
  const dia = (estado.fluxos ?? []).filter(x => x.tipo === 'compra' && x.data >= inicio && x.data < credito).map(x => x.data).reverse().find(d => redonda(fator(d)));
  return dia ? { data: dia } : null;
}

/** Uma liquidação cujo negócio já está na carteira não precisa de revisão. Compara o total do papel no dia do negócio. */
function liquidacoesConhecidas(propostas, operacoes) {
  const chave = (id, tipo, data) => `${id}|${tipo}|${data}`, negocios = new Map(), grupos = new Map(), aluguel = new Map(), temAtivo = new Set(operacoes.map(o => o.ativoId));
  for (const o of operacoes) { const k = chave(o.ativoId, o.tipo, o.data); negocios.set(k, (negocios.get(k) ?? 0) + o.quantidade); }
  for (const p of propostas) {
    if (p.tomado != null || /aluguel/.test(p.motivo ?? '')) { const id = idDoAtivo(p.dados); (aluguel.get(id) ?? aluguel.set(id, []).get(id)).push(p.dados.data); }
    if (p.liquidacao && p.ativoId && !p.erros.length) { const k = chave(p.ativoId, p.dados.tipo, p.dados.data); (grupos.get(k) ?? grupos.set(k, []).get(k)).push(p); }
  }
  for (const l of grupos.values()) {
    const { tipo, data } = l[0].dados, id = l[0].ativoId, total = l.reduce((s, p) => s + p.dados.quantidade, 0);
    let achou = null;
    for (let n = 0; n <= 8 && !achou; n++) { const d = somarDias(data, -n); if (Math.abs((negocios.get(chave(id, tipo, d)) ?? 0) - total) < 1e-6) achou = d; }
    const deAluguel = (aluguel.get(id) ?? []).some(d => d && Math.abs(diasEntre(d, data)) <= 5);
    const motivo = achou ? `Já está na carteira: ${tipo} de ${dataBR(achou)}.` : temAtivo.has(id) && deAluguel ? 'Liquidação ligada a aluguel de ações, sem negócio correspondente.' : null;
    for (const p of l) if (motivo) { p.resolvida = motivo; p.motivo = motivo; p.duplicata = null; } else if (temAtivo.has(id) && !p.duplicata) p.checagens.push('Não encontrei este negócio na carteira. Pode faltar uma operação.');
  }
}

/**
 * Casa o que o banco informa com o que já está na carteira, um para um: cada lançamento da carteira explica só um do banco.
 * O banco pode partir um negócio em vários e usar outra data (no Tesouro, a B3 mostra o dia seguinte ao pedido), então compara o total do dia.
 */
function casarComBanco(propostas, operacoes, proventos, previstos) {
  const juntar = (lista, id) => { const m = new Map(); for (const x of lista) { const d = x.dados ?? x, k = `${id(x)}|${d.tipo}|${d.data}`, g = m.get(k) ?? m.set(k, { id: id(x), tipo: d.tipo, data: d.data, q: 0, v: 0, itens: [] }).get(k); g.q += d.quantidade; g.v += d.quantidade * d.preco; g.itens.push(x); } return [...m.values()]; };
  const valida = p => p.ativoId && !p.erros.length && !p.falhas.length, doBanco = propostas.filter(p => p.banco && valida(p)), idsDoBanco = new Set(doBanco.map(p => p.dados.externoId));
  const pendentes = juntar(doBanco.filter(p => p.destino === 'operacao' && !/identificador/.test(p.duplicata ?? '')), p => p.ativoId), livres = new Set(juntar(operacoes.filter(o => !idsDoBanco.has(o.externoId)), o => o.ativoId));
  const mesmo = (a, b) => a.id === b.id && a.tipo === b.tipo && Math.abs(a.q - b.q) < 1e-6, resta = new Set(pendentes);
  const casar = (g, o) => { livres.delete(o); resta.delete(g); for (const p of g.itens) { p.resolvida = p.motivo = `Já está na carteira: ${g.tipo} de ${dataBR(o.data)}.`; p.duplicata = null; } };
  for (const g of pendentes) { const o = [...livres].find(o => o.data === g.data && mesmo(g, o)); if (o) casar(g, o); }
  for (const g of [...resta].sort((a, b) => (a.data < b.data ? -1 : 1))) {
    const perto = [...livres].filter(o => mesmo(g, o) && diasEntre(o.data, g.data) <= 5 && diasEntre(g.data, o.data) <= 5 && Math.abs(o.v / g.v - 1) <= 0.02).sort((a, b) => Math.abs(diasEntre(a.data, g.data)) - Math.abs(diasEntre(b.data, g.data)))[0];
    if (perto) { casar(g, perto); continue; }
    const noDia = [...livres].find(o => o.id === g.id && o.tipo === g.tipo && o.data === g.data);
    if (noDia) for (const p of g.itens) if (!p.duplicata) p.checagens.push(`Neste dia a carteira já tem ${g.tipo} de ${qtdBR(noDia.q)}, e o banco mostra ${qtdBR(g.q)}. Confira se não é a mesma.`);
  }
  const usados = new Set();
  for (const p of doBanco) if (p.destino === 'provento' && !/identificador/.test(p.duplicata ?? '')) {
    p.duplicata = null; const livresP = proventos.filter(x => !usados.has(x.id) && !idsDoBanco.has(x.externoId)), antes = p.checagens.length;
    p.duplicata = parecida(p, { operacoes: [], proventos: livresP, aoAchar: x => usados.add(x.id) });
    if (p.duplicata) { p.resolvida = p.motivo = `Já está na carteira. ${p.duplicata}`; p.duplicata = null; p.checagens.length = antes; }
    else if (!p.substitui) completar(p, previstos);
  }
  // Ao contrário: o extrato da B3 traz, somado, um negócio que já veio do banco.
  const vindas = juntar(operacoes.filter(o => o.externoId), o => o.ativoId);
  for (const g of juntar(propostas.filter(p => !p.banco && !p.liquidacao && p.destino === 'operacao' && valida(p) && !p.duplicata), p => p.ativoId)) if (vindas.some(o => o.data === g.data && mesmo(g, o))) for (const p of g.itens) p.duplicata = 'O banco já trouxe este negócio, pelo Open Finance.';
}

/** Se a B3 passa a mostrar um código novo, com o nome da mesma empresa e a mesma quantidade, o papel trocou de código. */
function trocasDeCodigo(propostas, calculo) {
  for (const p of propostas.filter(x => x.saldoB3 && x.parentes.length).sort((a, b) => (a.dados.data < b.dados.data ? -1 : 1))) {
    const calc = calculo(), noDia = situacaoEm(calc.get(`B3:${p.dados.ticker}`) ?? { linha: [] }, p.dados.data).q;
    if (Math.abs(noDia - p.saldoB3) < 1e-6) continue; // já registrada, ou nunca houve troca
    const antes = t => situacaoEm(calc.get(`B3:${t}`) ?? { linha: [] }, somarDias(p.dados.data, -1)).q, novo = p.dados.ticker, atual = antes(novo);
    const velho = p.parentes.find(t => antes(t) > 0 && Math.abs(antes(t) + atual - p.saldoB3) < 1e-6);
    if (!velho || propostas.some(x => x !== p && x.derivada && x.manual === false && x.dados.destinoTicker === novo)) continue;
    p.derivada = true; p.destino = 'evento'; p.motivo = null; p.ativoId = `B3:${velho}`;
    p.dados = { tipo: 'troca', data: p.dados.data, de: 1, para: 1, ticker: velho, mercado: 'B3', destinoTicker: novo, destinoId: `B3:${novo}` };
    p.checagens = [`O extrato traz a mesma empresa e a mesma quantidade (${qtdBR(antes(velho))}) com o código novo: ${velho} virou ${novo}.`]; p.falhas = [];
  }
}

/** Venda sem saldo com aluguel tomado na mesma época: a corretora cobriu a venda, ou seja, foi venda a descoberto. */
function vendaADescoberto(propostas, simulada, recusadas) {
  for (const e of simulada.values()) for (const a of e.alertas) {
    if (a.tipo !== 'venda' || recusadas.has(e.id)) continue;
    const prova = propostas.filter(p => p.tomado && p.destino === 'ignorar' && idDoAtivo(p.dados) === e.id && diasEntre(p.dados.data, a.data) <= 40 && diasEntre(p.dados.data, a.data) >= -90);
    if (!prova.length) continue;
    const p = prova[0];
    p.derivada = true; p.destino = 'evento'; p.motivo = null; p.ativoId = e.id;
    p.dados = { tipo: 'descoberto', data: a.data, ticker: p.dados.ticker, mercado: 'B3' };
    p.checagens = [`Havia uma venda de ${dataBR(a.data)} sem saldo, e o extrato mostra aluguel tomado nessa época. Foi uma venda a descoberto: a posição fica negativa até a recompra.`];
    p.situacao = 'atencao'; p.incluir = p.manual !== false;
    if (!p.incluir) recusadas.add(e.id);
    return true;
  }
  return false;
}

/** Compara os saldos que a B3 informa com a carteira, para mostrar se a importação está completa. */
function compararSaldos(propostas, simulada) {
  for (const p of propostas) {
    p.saldoCarteira = null; const b3 = p.saldoB3; if (!b3) continue;
    const { ticker, data, destinoTicker } = p.dados, q = situacaoEm(simulada.get(`${p.dados.mercado}:${destinoTicker ?? ticker}`) ?? { linha: [] }, data).q, quem = p.deQuem ?? 'A B3';
    p.saldoCarteira = q; if (p.destino === 'ignorar') p.motivo = Math.abs(q - b3) < 1e-6 ? `Saldo ${p.deQuem ? 'do extrato' : 'da B3'} confere: ${qtdBR(b3)}.` : `${quem} mostrava ${qtdBR(b3)}; na carteira havia ${qtdBR(q)}. Pode faltar uma operação, ou parte estar vendida a descoberto.`;
  }
}

const usavel = (p, destino) => p.destino === destino && p.ativoId && !p.erros.length && !p.falhas.length && !p.duplicata && p.manual !== false && !((p.liquidacao || p.antiga || p.subscricao) && p.manual == null);
const registro = p => ({ ...p.dados, id: `proposta-${p.n}`, ativoId: p.ativoId });

const liquido = x => x.valorBruto - (x.imposto || 0);
/** O banco só traz o líquido e nem sempre o tipo; o anúncio da empresa completa. */
function completar(p, anuncios) {
  const d = p.dados, v = liquido(d), o = anuncios.find(x => x.ativoId === p.ativoId && x.dataPagamento && (d.tipo === 'outro' || x.tipo === d.tipo) && Math.abs(diasEntre(x.dataPagamento, d.dataPagamento)) <= 5 && Math.abs(liquido(x) - v) <= Math.max(0.05, v * 0.01));
  if (!o) return;
  if (d.tipo === 'outro') { d.tipo = o.tipo; p.avisos = []; }
  if (!d.imposto && o.imposto) { d.imposto = o.imposto; d.valorBruto = Math.round((v + o.imposto) * 100) / 100; }
}

const NOME_DO_EVENTO = { desdobramento: 'o desdobramento', grupamento: 'o grupamento', bonificacao: 'a bonificação', troca: 'a troca de código', descoberto: 'a venda a descoberto' };
function parecida(p, { operacoes, proventos, eventos = [], aoAchar = () => {} }) {
  const d = p.dados;
  // O extrato usa o dia do crédito; o formulário e a brapi, a data ex. São poucos dias de diferença para o mesmo evento.
  if (p.destino === 'evento') {
    const e = eventos.find(x => x.ativoId === p.ativoId && x.tipo === d.tipo && (Math.abs(diasEntre(x.data, d.data)) <= 5 || (d.creditadoEm && x.creditadoEm === d.creditadoEm)));
    if (e) return `Já existe ${NOME_DO_EVENTO[e.tipo] ?? 'este evento'} de ${dataBR(e.data)}${e.para ? `, de ${qtdBR(e.de)} para ${qtdBR(e.para)}` : e.percentual ? `, de ${qtdBR(e.percentual)}%` : ''}. O extrato usa o dia do crédito, que vem depois da data ex. Marque só se for outro.`;
  }
  if (p.destino === 'operacao') {
    const o = operacoes.find(x => x.ativoId === p.ativoId && x.tipo === d.tipo && Math.abs(x.quantidade - d.quantidade) < 1e-6 && Math.abs(diasEntre(x.data, d.data)) <= 5 && Math.abs(x.preco / d.preco - 1) < 0.01);
    if (o) return `Parecida com a ${o.tipo} de ${qtdBR(o.quantidade)} em ${dataBR(o.data)}.`;
  }
  if (p.destino === 'provento') {
    const v = liquido(d);
    const o = proventos.find(x => x.ativoId === p.ativoId && (x.tipo === d.tipo || x.tipo === 'outro' || d.tipo === 'outro') && x.dataPagamento && Math.abs(diasEntre(x.dataPagamento, d.dataPagamento)) <= 5 && Math.abs(liquido(x) - v) <= Math.max(0.05, v * 0.01));
    if (o) aoAchar(o);
    if (o?.status === 'anunciado' && d.status === 'recebido') {
      p.substitui = o.id;
      if (p.banco) completar(p, [o]);
      p.checagens.push(`Confirma o provento anunciado para ${dataBR(o.dataPagamento)}, que será substituído por este.`); return null;
    }
    if (o) return `Parecido com o provento ${o.status} de ${dataBR(o.dataPagamento)}.`;
  }
  return null;
}
