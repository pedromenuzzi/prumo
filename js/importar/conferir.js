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
      if (c === null) p.checagens.push(`${d.ticker} não está na lista de ativos em negociação. Pode ter mudado de código ou saído da bolsa.`);
    }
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
  for (const p of propostas) if (p.ativoId && !todosAtivos.has(p.ativoId)) todosAtivos.set(p.ativoId, { id: p.ativoId, ticker: p.dados.ticker, moeda: 'BRL' });
  const base = () => ({
    ativos: todosAtivos, cambioEm,
    operacoes: [...operacoes, ...propostas.filter(p => usavel(p, 'operacao')).map(registro)],
    eventos: [...eventos, ...propostas.filter(p => usavel(p, 'evento') && (p.dados.para || p.dados.percentual)).map(registro)],
    proventos: [...proventos, ...propostas.filter(p => usavel(p, 'provento')).map(registro)]
  });
  for (const p of propostas.filter(x => x.destino === 'evento' && x.ativoId && x.dados.quantidadeRecebida && !x.erros.length).sort((a, b) => (a.dados.data < b.dados.data ? -1 : 1))) {
    const { q } = situacaoEm(calcular(base()).get(p.ativoId) ?? { linha: [] }, somarDias(p.dados.data, -1)), novas = p.dados.quantidadeRecebida;
    if (!(q > 0)) { p.falhas.push(`Não há posição de ${p.dados.ticker} antes de ${dataBR(p.dados.data)} para calcular a proporção. Importe antes as compras.`); continue; }
    if (p.dados.tipo === 'bonificacao') p.dados.percentual = novas / q * 100;
    else Object.assign(p.dados, { de: q, para: p.dados.tipo === 'desdobramento' ? q + novas : novas });
    p.checagens.push(p.dados.tipo === 'bonificacao' ? `Calculado: ${qtdBR(novas)} novas sobre ${qtdBR(q)} em carteira.` : `Calculado pela sua posição: ${qtdBR(q)} viraram ${qtdBR(p.dados.para)}.`);
  }

  for (const p of propostas) {
    p.situacao = p.destino === 'ignorar' ? 'ignorar' : p.erros.length || p.falhas.length || !p.ativoId ? 'erro' : p.duplicata || p.avisos.length || p.checagens.length ? 'atencao' : 'ok';
    if (p.manual == null) p.incluir = p.situacao === 'ok' || (p.situacao === 'atencao' && !p.duplicata && !p.liquidacao);
    else p.incluir = p.manual && p.situacao !== 'erro' && p.situacao !== 'ignorar';
  }
  // Depois de decidir o que entra, simula a carteira e aponta vendas sem saldo.
  const alertas = new Map();
  const simulada = calcular({ ...base(), operacoes: [...operacoes, ...propostas.filter(p => p.incluir && p.destino === 'operacao').map(registro)], eventos: [...eventos, ...propostas.filter(p => p.incluir && p.destino === 'evento').map(registro)] });
  for (const e of simulada.values()) for (const a of e.alertas) if (a.tipo === 'venda') alertas.set(a.id, a.texto);
  for (const p of propostas) if (p.incluir && alertas.has(`proposta-${p.n}`)) { p.checagens.push(alertas.get(`proposta-${p.n}`)); p.situacao = 'atencao'; }
  return propostas;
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
