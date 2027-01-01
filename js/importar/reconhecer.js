// Reconhece o tipo de planilha e transforma cada linha em uma proposta de lançamento.
// Nada é gravado aqui: as propostas passam pela tela de conferência.
import { lerData, lerNumero, numeroAmbiguo, semAcento } from '../formato.js';
import { aliquotaJcp } from '../motor/impostos.js';
import { lerTitulo } from '../motor/tesouro.js';
import { MOEDAS } from '../fontes/bcb.js';

const chave = t => semAcento(t).toLowerCase().replace(/[^a-z0-9]/g, '');
const NOMES_DE_MOEDA = new Map([['r$', 'BRL'], ['us$', 'USD'], ['u$', 'USD'], ['u$s', 'USD'], ['€', 'EUR'], ['£', 'GBP'], ...Object.entries(MOEDAS).map(([codigo, nome]) => [chave(nome), codigo]),
  ...Object.entries({ BRL: 'reais realbrasileiro reaisbrasileiros', USD: 'dolar dolares dolaresamericanos dollar dollars usdollar', EUR: 'euros', GBP: 'libra libras', JPY: 'ienes' }).flatMap(([codigo, l]) => l.split(' ').map(n => [n, codigo]))]);
/** Como as pessoas escrevem a moeda: "R$", "real", "US$", "dólar", "USD". Vazio devolve undefined; o que não dá para reconhecer, null. */
export function lerMoeda(bruto) {
  const t = String(bruto ?? '').trim(); if (!t) return undefined;
  const codigos = (t.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? []).filter(c => MOEDAS[c]);
  return NOMES_DE_MOEDA.get(t.toLowerCase().replace(/\s/g, '')) ?? NOMES_DE_MOEDA.get(chave(t)) ?? (new Set(codigos).size === 1 ? codigos[0] : null);
}
export const LAYOUTS = {
  negociacao: { nome: 'B3 · Negociação', exige: ['codigodenegociacao', 'datadonegocio', 'quantidade', 'preco'] },
  movimentacao: { nome: 'B3 · Movimentação', exige: ['entradasaida', 'data', 'movimentacao', 'produto', 'quantidade'] },
  proventos: { nome: 'B3 · Proventos recebidos', exige: ['produto', 'pagamento', 'tipodeevento'] },
  provisionados: { nome: 'B3 · Proventos a receber', exige: ['produto', 'previsaodepagamento', 'tipodeevento'] },
  modelo: { nome: 'Modelo do Prumo', exige: ['tipo', 'ativo', 'data', 'quantidade', 'preco', 'situacao'] }
};

/** Campos que o usuário pode ligar a colunas quando o layout não é conhecido. */
export const CAMPOS = {
  data: { nome: 'Data', sinonimos: ['data', 'datadonegocio', 'datapregao', 'pregao', 'datadopregao', 'dtnegocio', 'datadaoperacao', 'datanegociacao', 'date', 'tradedate'], obrigatorio: true },
  ativo: { nome: 'Ativo (código)', sinonimos: ['ativo', 'ticker', 'codigo', 'papel', 'codigodenegociacao', 'symbol', 'simbolo', 'produto', 'codigodoativo'], obrigatorio: true },
  tipo: { nome: 'Compra ou venda', sinonimos: ['tipo', 'operacao', 'cv', 'compravenda', 'tipodemovimentacao', 'tipooperacao', 'action', 'side', 'tipodeoperacao'], obrigatorio: true },
  quantidade: { nome: 'Quantidade', sinonimos: ['quantidade', 'qtd', 'qtde', 'quant', 'quantity', 'shares'], obrigatorio: true },
  preco: { nome: 'Preço unitário', sinonimos: ['preco', 'precounitario', 'precomedio', 'price', 'valorunitario', 'precors'], obrigatorio: true },
  taxas: { nome: 'Taxas', sinonimos: ['taxas', 'custos', 'corretagem', 'outroscustos', 'fees', 'commission', 'taxascorretagem', 'taxa'] },
  conta: { nome: 'Corretora', sinonimos: ['corretora', 'instituicao', 'conta', 'broker', 'corretagemconta'] },
  moeda: { nome: 'Moeda', sinonimos: ['moeda', 'currency'] },
  cambio: { nome: 'Câmbio', sinonimos: ['cambio', 'cotacaododolar', 'fx', 'fxrate'] }
};

export function identificar(linhas) {
  for (let i = 0; i < Math.min(linhas.length, 25); i++) {
    const cab = linhas[i].map(chave);
    for (const [tipo, l] of Object.entries(LAYOUTS)) if (l.exige.every(x => cab.includes(x))) return { tipo, nome: l.nome, cabecalho: i };
  }
  // Layout desconhecido: a linha com mais nomes de coluna reconhecíveis é o cabeçalho provável.
  let melhor = { cabecalho: 0, acertos: 0 };
  for (let i = 0; i < Math.min(linhas.length, 25); i++) {
    const acertos = Object.keys(sugerir(linhas[i])).length;
    if (acertos > melhor.acertos) melhor = { cabecalho: i, acertos };
  }
  return { tipo: 'generico', nome: 'Planilha própria', cabecalho: melhor.cabecalho, mapa: sugerir(linhas[melhor.cabecalho] ?? []) };
}
export function sugerir(cabecalho) {
  const cab = cabecalho.map(chave), mapa = {};
  for (const [campo, { sinonimos }] of Object.entries(CAMPOS)) for (const s of sinonimos) { const i = cab.indexOf(s); if (i >= 0 && !Object.values(mapa).includes(i)) { mapa[campo] = i; break; } }
  return mapa;
}

const TICKER = /^[A-Z][A-Z0-9]{3}\d{1,2}$/;
/** "petr4f" → "PETR4" (o F marca o mercado fracionário: é o mesmo papel). */
export function normalizarTicker(t) {
  const s = String(t ?? '').trim().toUpperCase().replace(/\.SA$/, '');
  return /^[A-Z][A-Z0-9]{3}\d{1,2}F$/.test(s) ? s.slice(0, -1) : s;
}
const SIGLAS = /^(xp|btg|bb|cm|nu|c6|jp|ubs|hsbc|rb|ici|csf|ing)$/i;
/** "INTER DISTRIBUIDORA DE TITULOS E VALORES MOBILIARIOS LTDA" → "Inter": o nome curto evita a mesma corretora repetida nos filtros. */
export function nomeDaCorretora(t) {
  const bruto = String(t ?? '').trim();
  const curto = bruto.replace(/\b(distribuidora|corretora|sociedade corretora)\b.*$/i, '').replace(/\b(cctvm|ctvm|dtvm|cvmc|cvm|s\.?\/?a\.?|ltda\.?)(?=\s|$|-|,)/gi, '').replace(/[\s,\-–]+$/, '').replace(/\s+/g, ' ').trim();
  if (!curto) return bruto;
  return curto === curto.toUpperCase() ? curto.toLowerCase().replace(/[^\s]+/g, p => (SIGLAS.test(p) ? p.toUpperCase() : /^(de|do|da|e)$/.test(p) ? p : p[0].toUpperCase() + p.slice(1))) : curto;
}
const doProduto = p => normalizarTicker(String(p ?? '').split(/\s+-\s+/)[0]);
const FORA = /^(tesouro|cdb|lci|lca|deb|debenture|cra|cri|rdb|lc|lf|coe|futuro|opcao|termo|dolar)\b/i;

export function propor(linhas, ident, { mapa = ident.mapa, decimal = 'auto' } = {}) {
  const cab = linhas[ident.cabecalho].map(chave);
  const corpo = linhas.slice(ident.cabecalho + 1).map((celulas, i) => ({ celulas, n: ident.cabecalho + 2 + i })).filter(l => l.celulas.some(c => c !== '' && c != null));
  const col = nome => cab.indexOf(nome);
  const parentes = ident.tipo === 'movimentacao' ? codigosPorEmpresa(corpo.map(l => l.celulas[col('produto')])) : null;
  const fn = { negociacao, movimentacao, proventos: proventosRecebidos, provisionados: (p, pegar, x) => proventosRecebidos(p, pegar, x, true), modelo, generico }[ident.tipo];
  return corpo.map(l => {
    const p = { n: l.n, destino: null, dados: {}, erros: [], avisos: [], original: l.celulas.filter(c => c !== '').join(' · ') };
    const pegar = nome => l.celulas[col(nome)] ?? '';
    const num = (bruto, rotulo, { obrigatorio = true, positivo = true } = {}) => {
      const v = lerNumero(bruto, decimal);
      if (v == null && obrigatorio) p.erros.push(`${rotulo}: “${bruto || 'vazio'}” não é um número.`);
      if (v != null && positivo && v <= 0 && obrigatorio) p.erros.push(`${rotulo} precisa ser maior que zero.`);
      if (decimal === 'auto' && numeroAmbiguo(bruto)) p.avisos.push(`${rotulo} “${bruto}” foi lido como ${v} (milhar). Se o ponto for decimal, corrija a linha.`);
      return v;
    };
    const moeda = bruto => { const m = lerMoeda(bruto); if (m === null) p.erros.push(`Moeda “${bruto}” não reconhecida. Escreva R$, US$ ou o código, como EUR.`); return m ?? undefined; };
    const dia = (bruto, rotulo = 'Data') => { const d = lerData(bruto); if (!d) p.erros.push(`${rotulo}: “${bruto || 'vazia'}” não é uma data válida. Use dd/mm/aaaa.`); return d; };
    fn(p, pegar, { num, dia, moeda, celulas: l.celulas, mapa, parentes });
    if (p.destino !== 'ignorar') {
      const t = p.dados.ticker;
      if (!t) p.erros.push('Falta o código do ativo.');
      p.dados.mercado ??= TICKER.test(t ?? '') || !t ? 'B3' : null;
    } else { p.erros = []; }
    return p;
  });
}
const ignorar = (p, motivo) => { p.destino = 'ignorar'; p.motivo = motivo; };
/** Códigos que aparecem no arquivo com o mesmo nome de empresa: é assim que se reconhece uma troca de código. */
function codigosPorEmpresa(produtos) {
  const nome = x => semAcento(String(x ?? '').split(/\s+-\s+/).slice(1).join(' ')).toLowerCase().replace(/[^a-z0-9]/g, ''), m = new Map();
  for (const x of produtos) { const t = doProduto(x), n = nome(x); if (n && TICKER.test(t)) (m.get(n) ?? m.set(n, new Set()).get(n)).add(t); }
  return x => [...(m.get(nome(x)) ?? [])].filter(t => t !== doProduto(x));
}

function negociacao(p, pegar, { num, dia }) {
  const tipo = chave(pegar('tipodemovimentacao')), mercado = chave(pegar('mercado'));
  const ticker = normalizarTicker(pegar('codigodenegociacao'));
  if (/opc|termo|futuro/.test(mercado)) return ignorar(p, 'Opções, termo e futuros não são acompanhados.');
  p.destino = 'operacao';
  const op = tipo.startsWith('compra') || tipo === 'c' ? 'compra' : tipo.startsWith('venda') || tipo === 'v' ? 'venda' : null;
  if (!op) p.erros.push(`Tipo “${pegar('tipodemovimentacao')}” não é compra nem venda.`);
  Object.assign(p.dados, { tipo: op, ticker, mercado: 'B3', data: dia(pegar('datadonegocio')), quantidade: num(pegar('quantidade'), 'Quantidade'), preco: num(pegar('preco'), 'Preço'), taxas: 0, conta: nomeDaCorretora(pegar('instituicao')) });
}

const RENDAS = [[/^juros sobre capital/, 'jcp'], [/^(pagamento de )?juros/, 'juros'], [/^dividendo/, 'dividendo'], [/^rendimento/, 'rendimento'], [/^amortizac/, 'amortizacao'], [/^(reembolso|restituic)/, 'outro']];
function valores(p, qtd, unit, liquidoInformado, tipo, data) {
  // A planilha traz o valor pago; quando ele é menor que quantidade × valor unitário, a diferença é imposto retido.
  // A B3 arredonda o valor unitário em três casas: com muitas ações, isso muda o total em vários centavos.
  const cheio = qtd && unit ? qtd * unit : null, folga = (qtd || 0) * 0.0005 + 0.01;
  const reteve = cheio && liquidoInformado && cheio - liquidoInformado > Math.max(0.02, cheio * 0.005, folga);
  if (tipo === 'jcp' && cheio && liquidoInformado && data) {
    // No JCP a alíquota é conhecida: o bruto calculado por ela é mais exato que o unitário arredondado.
    const certo = [aliquotaJcp(data), 0.15, 0.175].map(a => liquidoInformado / (1 - a)).find(b => Math.abs(b - cheio) <= folga);
    if (certo) return void Object.assign(p.dados, { valorBruto: arred(certo), imposto: arred(arred(certo) - liquidoInformado) });
  }
  Object.assign(p.dados, { valorBruto: reteve ? arred(cheio) : liquidoInformado, imposto: reteve ? arred(arred(cheio) - liquidoInformado) : 0 });
  if (tipo === 'jcp' && !reteve) p.avisos.push('JCP tem IR retido na fonte e a planilha não mostra a retenção. Confira se o valor já é líquido.');
}
const arred = v => Math.round(v * 100) / 100;

function movimentacao(p, pegar, { num, dia, parentes }) {
  const mov = semAcento(pegar('movimentacao')).toLowerCase().trim(), credito = chave(pegar('entradasaida')).startsWith('cred');
  const produto = String(pegar('produto')), ticker = doProduto(produto), data = dia(pegar('data'));
  const titulo = lerTitulo(produto);
  if (titulo) return doTesouro(p, titulo, pegar, { num, mov, credito, data });
  if (FORA.test(semAcento(produto)) || !TICKER.test(ticker)) return ignorar(p, 'Renda fixa e derivativos não são acompanhados.');
  Object.assign(p.dados, { ticker, mercado: 'B3', conta: nomeDaCorretora(pegar('instituicao')) });
  const qtd = lerNumero(pegar('quantidade')), unit = lerNumero(pegar('precounitario')), valor = lerNumero(pegar('valordaoperacao'));

  const renda = RENDAS.find(([r]) => r.test(mov));
  if (renda) {
    if (!credito || /transferido/.test(mov)) return ignorar(p, 'Ajuste de provento transferido (aluguel ou estorno). Lance à mão se for seu.');
    p.destino = 'provento';
    Object.assign(p.dados, { tipo: renda[1], dataPagamento: data, quantidade: qtd, valorUnitario: unit, status: 'recebido' });
    if (!valor) p.erros.push('Falta o valor do provento.');
    return valores(p, qtd, unit, valor, renda[1], data);
  }
  if (/^emprestimo/.test(mov)) {
    p.dados.data = data; p.tomado = !credito;
    if (credito && valor > 0) { p.destino = 'provento'; return void Object.assign(p.dados, { tipo: 'aluguel', dataPagamento: data, valorBruto: valor, imposto: 0, status: 'recebido' }); }
    return ignorar(p, valor > 0 ? `Custo de aluguel de ações (R$ ${valor.toFixed(2).replace('.', ',')}): não entra no cálculo.` : 'Aluguel de ações: as ações continuam suas, a posição não muda.');
  }
  if (/^transferencia - liquidacao/.test(mov) || mov === 'compra' || mov === 'venda' || /^compra \/ venda/.test(mov)) {
    p.dados.data = data;
    if (!unit && !valor) return ignorar(p, 'Movimento de aluguel de ações, sem compra nem venda.');
    p.destino = 'operacao'; p.liquidacao = true;
    p.avisos.push('Data de liquidação, não do negócio. Prefira o arquivo de Negociação; importar os dois duplica as operações.');
    return void Object.assign(p.dados, { tipo: credito ? 'compra' : 'venda', data, quantidade: num(pegar('quantidade'), 'Quantidade'), preco: num(pegar('precounitario'), 'Preço'), taxas: 0 });
  }
  if (/^leilao de frac/.test(mov)) {
    p.destino = 'operacao';
    if (!qtd || !valor) p.erros.push('Falta a quantidade ou o valor do leilão de fração.');
    p.avisos.push('Venda da fração que sobrou de um evento.');
    return void Object.assign(p.dados, { tipo: 'venda', data, quantidade: qtd, preco: unit || valor / qtd, taxas: 0 });
  }
  if (/^desdobr/.test(mov) || /^grupamento/.test(mov) || /^bonificac/.test(mov)) {
    if (!credito) return ignorar(p, 'Saída da posição antiga no evento; a entrada já representa a mudança.');
    p.destino = 'evento';
    const tipo = mov.startsWith('desd') ? 'desdobramento' : mov.startsWith('grup') ? 'grupamento' : 'bonificacao';
    if (!qtd) p.erros.push('Falta a quantidade recebida no evento.');
    if (tipo === 'bonificacao' && !unit) p.avisos.push('O extrato não traz o custo atribuído às ações novas. Sem ele, elas entram com custo zero. Procure o valor no aviso da empresa e toque em Corrigir.');
    // A planilha informa quantas ações entraram; a proporção sai da posição que havia no dia (calculada na conferência).
    return void Object.assign(p.dados, { tipo, data, creditadoEm: data, quantidadeRecebida: qtd, custoUnitario: tipo === 'bonificacao' ? unit || 0 : undefined });
  }
  if (/^fracao/.test(mov)) return ignorar(p, 'A fração sai quando o leilão é pago.');
  if (/^atualizacao/.test(mov) && credito && qtd) {
    // A B3 repete aqui o saldo do dia. Serve para conferir a carteira e para descobrir trocas de código.
    p.saldoB3 = qtd; p.dados.data = data; p.parentes = parentes?.(produto) ?? [];
    if (codigoFinal(ticker)) { p.saldoB3 = null; return ignorar(p, `Saldo de direitos ou recibos de subscrição: conta como ${codigoFinal(ticker)} quando a subscrição é exercida.`); }
    return ignorar(p, `Saldo informado pela B3: ${qtd}.`);
  }
  if (/^direito de subscricao/.test(mov) && credito && qtd) {
    p.direito = true; p.base = ticker.slice(0, 4);
    Object.assign(p.dados, { tipo: 'compra', data, quantidade: qtd, preco: 0, taxas: 0 });
    return ignorar(p, 'Direito de subscrição que você não vendeu: sai sozinho da conta no vencimento.');
  }
  // Direito exercido e recibo são o mesmo negócio visto duas vezes: a conferência fica com um só.
  const exercido = /^direitos? de subscricao\b.*\bexercid/.test(mov) && !/\bnao exercid/.test(mov), recibo = /^recibos? de subscricao/.test(mov) && credito, final = codigoFinal(ticker);
  if ((exercido || recibo) && qtd && final) {
    const pago = unit || (valor ? valor / qtd : null);
    p.destino = 'operacao'; p.subscricao = recibo ? 'recibo' : 'exercicio'; p.base = ticker.slice(0, 4);
    p.avisos.push(`Subscrição exercida: ${ticker} vira ${final}. Confira o preço e marque para entrar.`);
    if (!pago) p.erros.push('O extrato não traz o preço da subscrição. Toque em Corrigir e informe quanto você pagou por unidade.');
    return void Object.assign(p.dados, { ticker: final, tipo: 'compra', data, quantidade: qtd, preco: pago ?? undefined, taxas: 0 });
  }
  if (/^(atualizacao|incorporac|cisao|resgate)/.test(mov)) return ignorar(p, `“${pegar('movimentacao')}” pode ser troca de código ou reorganização: cadastre o evento à mão se mudou sua posição.`);
  ignorar(p, `“${pegar('movimentacao')}” não altera posição nem proventos.`);
}

/** Direitos (1, 2 e 12) e recibos (9, 10, 13 a 15) de subscrição têm código próprio até virarem a ação ou a cota. Devolve o código final ou null. */
export function codigoFinal(ticker) {
  const [, base, n] = /^([A-Z][A-Z0-9]{3})(\d{1,2})$/.exec(ticker ?? '') ?? [];
  const fim = { 1: '3', 2: '4', 9: '3', 10: '4', 12: '11', 13: '11', 14: '11', 15: '11' }[n];
  return fim ? base + fim : null;
}

/** Tesouro Direto: só aparece na Movimentação, com a data em que o título entrou ou saiu da conta (o dia útil seguinte ao pedido). */
function doTesouro(p, titulo, pegar, { num, mov, credito, data }) {
  const valor = lerNumero(pegar('valordaoperacao')), qtd = lerNumero(pegar('quantidade')), unit = lerNumero(pegar('precounitario'));
  Object.assign(p.dados, { ticker: titulo.ticker, mercado: 'TD', conta: nomeDaCorretora(pegar('instituicao')) });
  if (/juros/.test(mov) && credito) {
    p.destino = 'provento'; if (!valor) p.erros.push('Falta o valor dos juros.');
    p.avisos.push('Confira na corretora se este valor já desconta o imposto de renda.');
    return void Object.assign(p.dados, { tipo: 'juros', dataPagamento: data, quantidade: qtd, valorUnitario: unit, valorBruto: valor, imposto: 0, status: 'recebido' });
  }
  const ambos = /^compra ?\/ ?venda/.test(mov), compra = credito && (ambos || /^(compra|aplicac)/.test(mov)), venda = !credito && (ambos || /^(venda|resgate|vencimento)/.test(mov));
  if (!compra && !venda) return ignorar(p, `“${pegar('movimentacao')}” do Tesouro não altera a quantidade aqui. Se mudou, registre à mão.`);
  p.destino = 'operacao';
  if (venda) p.avisos.push('Confira o valor com a corretora: o extrato pode mostrar o preço antes do imposto de renda.');
  Object.assign(p.dados, { tipo: compra ? 'compra' : 'venda', data, quantidade: num(pegar('quantidade'), 'Quantidade'), preco: unit || (valor && qtd ? valor / qtd : num(pegar('precounitario'), 'Preço')), taxas: 0 });
}

function proventosRecebidos(p, pegar, { dia }, previsto = false) {
  const evento = semAcento(pegar('tipodeevento')).toLowerCase(), ticker = doProduto(pegar('produto'));
  if (!ticker || /^total/i.test(String(pegar('produto')))) return ignorar(p, 'Linha de total.');
  const titulo = lerTitulo(pegar('produto'));
  if (!titulo && !TICKER.test(ticker)) return ignorar(p, 'Renda fixa não é acompanhada.');
  p.destino = 'provento';
  const tipo = RENDAS.find(([r]) => r.test(evento))?.[1] ?? 'outro';
  const qtd = lerNumero(pegar('quantidade')), unit = lerNumero(pegar('precounitario')), valor = lerNumero(pegar('valorliquido'));
  if (!valor) p.erros.push('Falta o valor líquido.');
  Object.assign(p.dados, { tipo, ticker: titulo?.ticker ?? ticker, mercado: titulo ? 'TD' : 'B3', dataPagamento: previsto && !lerData(pegar('previsaodepagamento')) ? null : dia(pegar(previsto ? 'previsaodepagamento' : 'pagamento'), 'Pagamento'), quantidade: qtd, valorUnitario: unit, status: previsto ? 'anunciado' : 'recebido', conta: nomeDaCorretora(pegar('instituicao')) });
  if (previsto && !p.dados.dataPagamento) p.erros.push('A empresa ainda não informou a data de pagamento.');
  valores(p, qtd, unit, valor, tipo, p.dados.dataPagamento);
}

/** Código como ele é guardado em cada mercado. No Tesouro, null quando o nome não é de um título. */
export function codigoNoMercado(mercado, texto) {
  if (mercado === 'TD') return lerTitulo(texto)?.ticker ?? null;
  return mercado === 'B3' ? normalizarTicker(texto) : String(texto ?? '').trim().toUpperCase();
}
export const TIPOS_RENDA = ['dividendo', 'jcp', 'rendimento', 'juros', 'amortizacao', 'aluguel', 'outro'];
function modelo(p, pegar, { num, dia, moeda }) {
  const tipo = chave(pegar('tipo')), titulo = lerTitulo(pegar('ativo')), mercado = { b3: 'B3', td: 'TD', tesouro: 'TD', tesourodireto: 'TD', eua: 'EUA', outro: 'OUTRO', '': titulo ? 'TD' : 'B3' }[chave(pegar('mercado'))];
  const comum = { ticker: codigoNoMercado(mercado, pegar('ativo')) ?? '', mercado, conta: String(pegar('conta')).trim(), moeda: moeda(pegar('moeda')), cambio: lerNumero(pegar('cambio')) ?? undefined, nota: String(pegar('observacao')).trim() || undefined };
  if (!mercado) p.erros.push(`Mercado “${pegar('mercado')}” inválido. Use B3, TD, EUA ou OUTRO.`);
  if (tipo === 'compra' || tipo === 'venda') {
    p.destino = 'operacao';
    Object.assign(p.dados, comum, { tipo, data: dia(pegar('data')), quantidade: num(pegar('quantidade'), 'Quantidade'), preco: num(pegar('preco'), 'Preço', { positivo: tipo === 'venda' }), taxas: num(pegar('taxas'), 'Taxas', { obrigatorio: false }) ?? 0 });
    if (p.dados.preco < 0) p.erros.push('Preço não pode ser negativo.');
  } else if (TIPOS_RENDA.includes(tipo)) {
    p.destino = 'provento';
    const q = num(pegar('quantidade'), 'Quantidade'), u = num(pegar('preco'), 'Preço'), situacao = chave(pegar('situacao')) || 'recebido';
    if (!['recebido', 'anunciado'].includes(situacao)) p.erros.push(`Situação “${pegar('situacao')}” inválida. Use recebido ou anunciado.`);
    Object.assign(p.dados, comum, { tipo, dataPagamento: dia(pegar('data')), quantidade: q, valorUnitario: u, valorBruto: q && u ? arred(q * u) : null, imposto: num(pegar('taxas'), 'Taxas', { obrigatorio: false }) ?? 0, status: situacao });
  } else { p.destino = 'operacao'; p.erros.push(`Tipo “${pegar('tipo') || 'vazio'}” inválido. Use compra, venda, dividendo, jcp, rendimento, juros, amortizacao ou outro.`); Object.assign(p.dados, comum); }
}

function generico(p, _, { num, dia, moeda, celulas, mapa }) {
  const v = campo => (mapa[campo] == null ? '' : celulas[mapa[campo]] ?? '');
  const t = chave(v('tipo')), titulo = lerTitulo(v('ativo'));
  p.destino = 'operacao';
  let quantidade = num(v('quantidade'), 'Quantidade', { positivo: false });
  let tipo = /^(c|compra|buy|b|bought|aplicacao|credito)/.test(t) ? 'compra' : /^(v|venda|sell|s|sold|resgate|debito)/.test(t) ? 'venda' : null;
  if (!tipo && mapa.tipo == null && quantidade) tipo = quantidade > 0 ? 'compra' : 'venda';
  if (!tipo) p.erros.push(`Tipo “${v('tipo') || 'vazio'}” não é compra nem venda.`);
  if (quantidade === 0) p.erros.push('Quantidade precisa ser maior que zero.');
  Object.assign(p.dados, {
    tipo, ticker: titulo?.ticker ?? doProduto(v('ativo')), mercado: titulo ? 'TD' : undefined, data: dia(v('data')), quantidade: quantidade == null ? null : Math.abs(quantidade), preco: num(v('preco'), 'Preço'),
    taxas: mapa.taxas == null ? 0 : Math.abs(num(v('taxas'), 'Taxas', { obrigatorio: false }) ?? 0), conta: String(v('conta')).trim(),
    moeda: moeda(v('moeda')), cambio: mapa.cambio == null ? undefined : num(v('cambio'), 'Câmbio', { obrigatorio: false }) ?? undefined
  });
}

/** Título do Tesouro a partir do que o banco informa: nome por extenso, sigla antiga (LFT, NTN-B…) ou só indexador e vencimento. */
export function tituloDoBanco({ nome, vencimento, indexador }) {
  const n = semAcento(String(nome ?? '')).toUpperCase(), ano = vencimento?.slice(0, 4) ?? n.match(/20\d\d/)?.[0]; if (!ano) return null;
  const semData = n.replace(/\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/g, ' ').replace(/20\d\d/g, ' ').trim(), direto = lerTitulo(`${semData.replace(/^(TESOURO )?DIRETO /, '')} ${vencimento && !/RENDA|EDUCA/.test(n) ? ano : n.match(/20\d\d/)?.[0] ?? ano}`);
  if (direto) return direto;
  const familia = /SELIC|\bLFT\b/.test(n) ? 'Selic' : /NTN-?B1|RENDA|EDUCA/.test(n) ? null : /NTN-?B PRINC/.test(n) ? 'IPCA+' : /NTN-?B\b/.test(n) ? 'IPCA+ Juros' : /NTN-?F/.test(n) ? 'Prefixado Juros' : /NTN-?C/.test(n) ? 'IGPM+ Juros' : /\bLTN\b/.test(n) ? 'Prefixado' : indexador === 'SELIC' ? 'Selic' : null;
  return familia && lerTitulo(`${familia} ${ano}`);
}
/** Ativo de uma posição ou movimento do banco: { ticker, mercado } ou null. */
export function ativoDoBanco(x, porIsin) {
  if ((x.classe ?? x.tipo) === 'FIXED_INCOME') { const t = tituloDoBanco(x); return t && { ticker: t.ticker, mercado: 'TD' }; }
  const t = normalizarTicker(x.codigo), ticker = TICKER.test(t) ? t : porIsin(x.isin);
  return ticker ? { ticker, mercado: 'B3' } : null;
}
export const contaDoBanco = nome => nomeDaCorretora(nome).replace(/^banco (?!d[aeo] )/i, '') || 'Open Finance';

/** Dados trazidos por ferramentas/pluggy.mjs (Open Finance). `banco: true` liga a comparação por dia com o que já está na carteira. `conta` vale quando o banco não diz o próprio nome. */
export function proporPluggy(json, porIsin, conta = null) {
  return json.transacoes.map((t, i) => {
    const p = { n: i + 1, banco: true, destino: null, dados: {}, erros: [], avisos: [], original: `${t.tipo} · ${t.codigo ?? t.nome} · ${t.data} · ${t.quantidade ?? ''} × ${t.valorUnitario ?? ''}` };
    const ativo = ativoDoBanco({ ...t, classe: t.classe ?? 'EQUITY' }, porIsin), data = lerData(t.data);
    if (!ativo) p.erros.push(`Não foi possível saber o código de “${t.nome}”. Corrija antes de gravar.`);
    Object.assign(p.dados, { ticker: ativo?.ticker ?? '', mercado: ativo?.mercado ?? (t.classe === 'FIXED_INCOME' ? 'TD' : 'B3'), conta: contaDoBanco(t.instituicao ?? conta), externoId: t.id });
    if (!data) p.erros.push('Data inválida.');
    // O Inter manda rendimentos (a correção paga junto com o JCP, por exemplo) como venda sem quantidade.
    const d = semAcento(t.descricao).toLowerCase(), renda = t.tipo === 'INTEREST' || (!t.quantidade && t.valor > 0 && /rendimento|juros|jcp|dividendo/.test(d));
    if (renda || t.tipo === 'AMORTIZATION') {
      p.destino = 'provento';
      const tipo = t.tipo === 'AMORTIZATION' ? 'amortizacao' : p.dados.mercado === 'TD' ? 'juros' : /juros|jcp/.test(d) ? 'jcp' : /dividendo/.test(d) ? 'dividendo' : t.subtipo === 'REAL_ESTATE_FUND' || /rendimento/.test(d) ? 'rendimento' : 'outro';
      if (tipo === 'outro') p.avisos.push('O banco não diz se foi dividendo ou JCP. O valor é o que caiu na conta, já líquido.');
      if (!(t.valor > 0)) p.erros.push('O banco não informou o valor.');
      const liquido = t.valorLiquido > 0 && t.valorLiquido !== t.valor ? t.valorLiquido : t.valor - (t.impostoDeRenda || 0);
      Object.assign(p.dados, { tipo, dataPagamento: data, quantidade: t.quantidade ?? null, valorUnitario: t.valorUnitario ?? null, valorBruto: Math.max(t.valor, liquido), imposto: arred(Math.max(t.valor - liquido, 0)), status: 'recebido' });
    } else if (t.tipo === 'BUY' || t.tipo === 'SELL') {
      p.destino = 'operacao';
      const q = t.quantidade, porValor = t.valor > 0 && q > 0 ? t.valor / q : null; let preco = t.valorUnitario;
      if (porValor && !(Math.abs(preco / porValor - 1) <= 0.01)) { if (preco > 0) p.avisos.push('O preço informado não fecha com o valor total. Usei o total dividido pela quantidade: confira.'); preco = porValor; }
      if (!(q > 0) || !(preco > 0)) p.erros.push('O banco não informou quantidade ou preço.');
      if (t.impostoDeRenda > 0 && p.dados.mercado === 'TD') p.avisos.push(`O banco informa R$ ${t.impostoDeRenda.toFixed(2).replace('.', ',')} de imposto de renda, que não entra no cálculo.`);
      Object.assign(p.dados, { tipo: t.tipo === 'BUY' ? 'compra' : 'venda', data, quantidade: q, preco, taxas: arred(t.taxas || 0) });
    } else ignorar(p, t.tipo === 'TRANSFER' ? 'Transferência de custódia: se as ações vieram de outra corretora que já está na carteira, nada muda.' : `Movimento “${t.tipo}” não altera quantidade nem proventos aqui.`);
    if (p.destino === 'ignorar') p.erros = [];
    return p;
  });
}
