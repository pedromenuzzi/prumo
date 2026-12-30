// O que o banco trouxe pelo Open Finance: separa o que é novo e compara as quantidades com a carteira. Nada é gravado aqui.
import { proporPluggy, ativoDoBanco, contaDoBanco } from './reconhecer.js';
import { conferir } from './conferir.js';
import { somarDias, emSaoPaulo } from '../datas.js';

/** Último dia coberto pelos extratos da B3 já importados para uma corretora: a véspera da importação mais recente. */
export function cobertura(registros) {
  const por = {}; for (const r of registros) if (/^B3 · (Negociação|Movimentação)/.test(r.origem?.formato ?? '') && !(por[r.conta ?? ''] >= r.origem.em)) por[r.conta ?? ''] = r.origem.em;
  return conta => (por[conta ?? ''] ? somarDias(emSaoPaulo(por[conta ?? '']).data, -1) : null);
}

/** `novas`: o que ainda não está na carteira. `fora`: o que você dispensou e o que é de datas que o extrato da B3 já cobre, mas não está nele. */
export function novidades(pacote, contexto, porIsin, vistos = []) {
  if (!pacote?.transacoes?.length) return { novas: [], fora: [] };
  const ja = new Set(vistos), ps = conferir(proporPluggy(pacote, porIsin), contexto);
  const restam = ps.filter(p => p.situacao !== 'ignorar' && !p.duplicata), nova = p => !p.antiga && !ja.has(p.dados.externoId);
  return { novas: restam.filter(nova), fora: restam.filter(p => !nova(p)) };
}

/**
 * Compara a quantidade de cada ativo. Papéis do mesmo código em outra corretora explicam uma diferença, então basta bater com a corretora ou com o total.
 * @param estados Map(ativoId → { q }) @param naConta (ativoId, conta) => quantidade só daquela corretora
 */
export function compararPosicoes(pacote, estados, naConta, porIsin) {
  const somas = new Map(), semCodigo = [];
  for (const p of pacote?.posicoes ?? []) {
    const a = ativoDoBanco(p, porIsin); if (!a) { semCodigo.push(p.nome ?? p.codigo); continue; }
    const id = `${a.mercado}:${a.ticker}`, s = somas.get(id) ?? somas.set(id, { id, ticker: a.ticker, conta: contaDoBanco(p.instituicao), banco: 0 }).get(id); s.banco += p.quantidade;
  }
  const igual = (a, b) => Math.abs(a - b) < 1e-4;
  const linhas = [...somas.values()].map(s => ({ ...s, carteira: estados.get(s.id)?.q ?? 0 }));
  return { iguais: linhas.filter(s => igual(s.banco, s.carteira) || igual(s.banco, naConta(s.id, s.conta))).length, total: linhas.length, diferentes: linhas.filter(s => !igual(s.banco, s.carteira) && !igual(s.banco, naConta(s.id, s.conta))), semCodigo };
}
