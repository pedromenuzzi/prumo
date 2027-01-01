export class ErroFonte extends Error { constructor(msg, codigo) { super(msg.charAt(0).toUpperCase() + msg.slice(1)); this.codigo = codigo; } }

export async function buscarJson(url, { headers, nome, espera = 20000, cache = 'default' } = {}) {
  let r;
  try { r = await fetch(url, { headers, signal: AbortSignal.timeout(espera), credentials: 'omit', referrerPolicy: 'no-referrer', cache }); }
  catch (e) { throw new ErroFonte(e.name === 'TimeoutError' ? `${nome} demorou demais para responder.` : `Sem conexão com ${nome}.`, 'rede'); }
  // Alguns servidores respondem "não mudou" sem o navegador ter a cópia: pede de novo, por inteiro.
  if (r.status === 304 && cache !== 'no-store') try { r = await fetch(url, { headers, signal: AbortSignal.timeout(espera), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); } catch { throw new ErroFonte(`Sem conexão com ${nome}.`, 'rede'); }
  let j = null; try { j = await r.json(); } catch { /* corpo vazio ou não JSON: tratado abaixo */ }
  if (!r.ok) {
    const msg = { 304: `${nome} não entregou os dados agora. Tente de novo em alguns minutos.`, 401: `${nome} recusou a chave de acesso. Confira em Ajustes.`, 402: `O plano da sua conta em ${nome} não inclui este dado.`, 403: `O plano da sua conta em ${nome} não inclui este dado.`, 404: `${nome} não encontrou este ativo.`, 429: `Limite de consultas de ${nome} atingido. Tente mais tarde.` }[r.status];
    throw new ErroFonte(msg ?? `${nome} respondeu com erro ${r.status}.`, r.status);
  }
  if (j == null) throw new ErroFonte(`${nome} devolveu uma resposta ilegível.`, 'formato');
  return j;
}
