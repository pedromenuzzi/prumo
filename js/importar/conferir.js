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
 * @param conhecido (mercado, ticker) => dados de catálogo | null | undefined (undefined = catálogo indisponível)
 */
export function conferir(propostas, { ativos, operacoes, eventos, proventos, conhecido = () => undefined, cambioEm }) {
  const existentes = new Map(), externos = new Set();
  const contar = k => existentes.set(k, (existentes.get(k) ?? 0) + 1);
  for (const [destino, lista] of [['operacao', operacoes], ['provento', proventos], ['evento', eventos]]) for (const x of lista) { contar(assinatura(destino, x, x.ativoId) + (x.status === 'anunciado' ? '|anunciado' : '')); if (x.externoId) externos.add(x.externoId); }
  const vistas = new Map();
  // O que depende da carteira é decidido de novo a cada conferência, a partir do estado original da linha.
  for (const p of propostas) {
    p.original0 ??= { destino: p.destino, motivo: p.motivo, dados: { ...p.dados } };
    if (p.derivada) { p.destino = p.original0.destino; p.motivo = p.original0.motivo; p.dados = { ...p.original0.dados }; p.derivada = false; }
    p.resolvida = null;
  }
  const temCarteira = operacoes.length > 0;
  direitosVendidos(propostas, operacoes);

  for (const p of propostas) {
    p.checagens = []; p.falhas = []; p.duplicata = null; p.substitui = null;
    if (p.destino === 'ignorar') continue;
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
    else if (noArquivo > 1) p.duplicata = 'Linha idêntica a outra deste arquivo. Marque se foram dois negócios iguais.';
    else p.duplicata = parecida(p, { operacoes, proventos });
  }

  // Proporção de desdobramentos e bonificações a partir da posição do dia anterior, na ordem cronológica.
  const todosAtivos = new Map(ativos);
  for (const p of propostas) for (const t of [p.dados.ticker, ...(p.parentes ?? [])]) if (t && p.dados.mercado && !todosAtivos.has(`${p.dados.mercado}:${t}`)) todosAtivos.set(`${p.dados.mercado}:${t}`, { id: `${p.dados.mercado}:${t}`, ticker: t, moeda: 'BRL' });
  const base = () => ({
    ativos: todosAtivos, cambioEm,
    operacoes: [...operacoes, ...propostas.filter(p => usavel(p, 'operacao')).map(registro)],
    eventos: [...eventos, ...propostas.filter(p => usavel(p, 'evento') && (p.dados.para || p.dados.percentual || p.dados.tipo === 'descoberto')).map(registro)],
    proventos: [...proventos, ...propostas.filter(p => usavel(p, 'provento')).map(registro)]
  });
  for (const p of propostas.filter(x => x.destino === 'evento' && x.ativoId && x.dados.quantidadeRecebida && !x.erros.length).sort((a, b) => (a.dados.data < b.dados.data ? -1 : 1))) {
    const { q } = situacaoEm(calcular(base()).get(p.ativoId) ?? { linha: [] }, somarDias(p.dados.data, -1)), novas = p.dados.quantidadeRecebida;
    if (!(q > 0)) { p.falhas.push(`Não há posição de ${p.dados.ticker} antes de ${dataBR(p.dados.data)} para calcular a proporção. Importe antes as compras.`); continue; }
    if (p.dados.tipo === 'bonificacao') p.dados.percentual = novas / q * 100;
    else Object.assign(p.dados, { de: q, para: p.dados.tipo === 'desdobramento' ? q + novas : novas });
    p.checagens.push(p.dados.tipo === 'bonificacao' ? `Calculado: ${qtdBR(novas)} novas sobre ${qtdBR(q)} em carteira.` : `Calculado pela sua posição: ${qtdBR(q)} viraram ${qtdBR(p.dados.para)}.`);
  }

  if (temCarteira) liquidacoesConhecidas(propostas, operacoes);
  trocasDeCodigo(propostas, () => calcular(base()));

  for (const p of propostas) {
    p.situacao = p.destino === 'ignorar' || p.resolvida ? 'ignorar' : p.erros.length || p.falhas.length || !p.ativoId ? 'erro' : p.duplicata || p.avisos.length || p.checagens.length ? 'atencao' : 'ok';
    if (p.manual == null) p.incluir = p.situacao === 'ok' || (p.situacao === 'atencao' && !p.duplicata && !p.liquidacao);
    else p.incluir = p.manual && p.situacao !== 'erro' && p.situacao !== 'ignorar';
  }
  // Depois de decidir o que entra, simula a carteira e aponta vendas sem saldo.
  const alertas = new Map();
  const simular = () => calcular({ ...base(), operacoes: [...operacoes, ...propostas.filter(p => p.incluir && p.destino === 'operacao').map(registro)], eventos: [...eventos, ...propostas.filter(p => p.incluir && p.destino === 'evento').map(registro)] });
  let simulada = simular(); const recusadas = new Set();
  while (vendaADescoberto(propostas, simulada, recusadas)) simulada = simular();
  if (temCarteira) compararSaldos(propostas, simulada);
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
    const { ticker, data, destinoTicker } = p.dados, q = situacaoEm(simulada.get(`B3:${destinoTicker ?? ticker}`) ?? { linha: [] }, data).q;
    p.saldoCarteira = q; if (p.destino === 'ignorar') p.motivo = Math.abs(q - b3) < 1e-6 ? `Saldo da B3 confere: ${qtdBR(b3)}.` : `A B3 mostrava ${qtdBR(b3)}; na carteira havia ${qtdBR(q)}. Pode faltar uma operação, ou parte estar vendida a descoberto.`;
  }
}

const usavel = (p, destino) => p.destino === destino && p.ativoId && !p.erros.length && !p.falhas.length && !p.duplicata && p.manual !== false && !(p.liquidacao && p.manual == null);
const registro = p => ({ ...p.dados, id: `proposta-${p.n}`, ativoId: p.ativoId });

function parecida(p, { operacoes, proventos }) {
  const d = p.dados;
  if (p.destino === 'operacao') {
    const o = operacoes.find(x => x.ativoId === p.ativoId && x.tipo === d.tipo && Math.abs(x.quantidade - d.quantidade) < 1e-6 && Math.abs(diasEntre(x.data, d.data)) <= 5 && Math.abs(x.preco / d.preco - 1) < 0.01);
    if (o) return `Parecida com a ${o.tipo} de ${qtdBR(o.quantidade)} em ${dataBR(o.data)}.`;
  }
  if (p.destino === 'provento') {
    const liquido = x => x.valorBruto - (x.imposto || 0), v = liquido(d);
    const o = proventos.find(x => x.ativoId === p.ativoId && (x.tipo === d.tipo || x.tipo === 'outro' || d.tipo === 'outro') && x.dataPagamento && Math.abs(diasEntre(x.dataPagamento, d.dataPagamento)) <= 5 && Math.abs(liquido(x) - v) <= Math.max(0.05, v * 0.01));
    if (o?.status === 'anunciado' && d.status === 'recebido') { p.substitui = o.id; p.checagens.push(`Confirma o provento anunciado para ${dataBR(o.dataPagamento)}, que será substituído por este.`); return null; }
    if (o) return `Parecido com o provento ${o.status} de ${dataBR(o.dataPagamento)}.`;
  }
  return null;
}
