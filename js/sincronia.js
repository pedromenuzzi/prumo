// Sincronização opcional entre aparelhos por um repositório PRIVADO do GitHub que é seu.
// O arquivo sobe cifrado: nem o GitHub consegue ler a carteira. O token fica só neste aparelho.
import { cifrar, decifrar } from './cripto.js';

const ARQUIVO = 'carteira.prumo.json', BANCO = 'banco.prumo.json', API = 'https://api.github.com';
const utf8B64 = t => btoa(unescape(encodeURIComponent(t)));

export class ErroSincronia extends Error {}
/** A sincronia parou porque a pessoa desligou, apagou os dados ou abriu a demonstração. Não é falha. */
export class SincroniaInterrompida extends Error { constructor() { super('A sincronização foi interrompida.'); } }
async function pedir(cfg, caminho, opcoes = {}) {
  let r;
  try {
    r = await (cfg.buscar ?? fetch)(`${API}/repos/${cfg.repo}${caminho}`, { ...opcoes, signal: cfg.sinal, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...opcoes.headers } });
  } catch { if (cfg.sinal?.aborted) throw new SincroniaInterrompida(); throw Object.assign(new ErroSincronia('Sem conexão com o GitHub. Seus dados continuam salvos neste aparelho.'), { rede: true }); }
  if (r.status === 401) throw new ErroSincronia('O GitHub recusou o token. Ele pode ter vencido: gere outro e atualize aqui.');
  if (r.status === 403) throw new ErroSincronia('O token não tem permissão de leitura e escrita (Contents) nesse repositório.');
  return r;
}
export async function testar(cfg) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo ?? '')) throw new ErroSincronia('Informe o repositório no formato usuario/nome.');
  const r = await pedir(cfg, '');
  if (r.status === 404) throw new ErroSincronia('Repositório não encontrado com esse token.');
  if (!r.ok) throw new ErroSincronia(`O GitHub respondeu com erro ${r.status}.`);
  if (!(await r.json()).private) throw new ErroSincronia('Esse repositório é público. Use um repositório privado.');
}
async function baixar(cfg, arquivo = ARQUIVO, conhecido = null) {
  const r = await pedir(cfg, `/contents/${arquivo}`);
  if (r.status === 404) return { sha: null, pacote: null };
  if (!r.ok) throw new ErroSincronia(`O GitHub respondeu com erro ${r.status}.`);
  const j = await r.json();
  if (conhecido && j.sha === conhecido) return { sha: j.sha, pacote: null };
  let conteudo = j.content;
  if (!conteudo) conteudo = (await (await pedir(cfg, `/git/blobs/${j.sha}`)).json()).content; // acima de 1 MB
  return { sha: j.sha, pacote: await decifrar(atob(conteudo.replace(/\s/g, '')), cfg.senha) };
}
/**
 * Baixa, junta e envia. Se outro aparelho gravar no meio do caminho, o GitHub recusa o envio e tudo recomeça.
 * @param incorporar (pacote) => Promise<quantas mudanças vieram>
 * @param valida () => a carteira aberta ainda é a do início? Conferido depois de cada espera, antes de gravar ou enviar.
 */
export async function sincronizar(cfg, { retrato, incorporar, valida = () => true }) {
  const seguir = () => { if (cfg.sinal?.aborted || !valida()) throw new SincroniaInterrompida(); };
  await testar(cfg);
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const { sha, pacote } = await baixar(cfg); seguir();
    if (pacote?.demonstracao) throw new ErroSincronia(`O arquivo ${ARQUIVO} do seu GitHub é da demonstração, não da sua carteira. Nada dele entrou aqui. Apague esse arquivo no repositório e sincronize de novo.`);
    const recebidas = pacote ? await incorporar(pacote) : 0; seguir();
    const meu = retrato(); if (meu.demonstracao) throw new SincroniaInterrompida();
    if (pacote && impressao(meu) === impressao(pacote)) return { recebidas, enviou: false };
    const content = utf8B64(await cifrar(meu, cfg.senha)); seguir();
    const r = await pedir(cfg, `/contents/${ARQUIVO}`, { method: 'PUT', body: JSON.stringify({ message: 'Atualiza a carteira (cifrada)', content, ...(sha && { sha }) }) });
    if (r.ok) return { recebidas, enviou: true };
    if (r.status !== 409 && r.status !== 422) throw new ErroSincronia(`O GitHub recusou o envio (erro ${r.status}).`);
  }
  throw new ErroSincronia('Outro aparelho está sincronizando agora. Tente de novo em instantes.');
}
/** O que o Mac trouxe do banco, se mudou desde `conhecido`. Devolve { sha, pacote } ou null. */
export async function receberDoBanco(cfg, conhecido) {
  const { sha, pacote } = await baixar(cfg, BANCO, conhecido);
  return pacote ? { sha, pacote } : null;
}
/** Usado pela ferramenta do Mac: entrega os dados do banco cifrados com a mesma frase-senha da carteira. */
export async function enviarDoBanco(cfg, pacote) {
  await testar(cfg);
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const atual = await pedir(cfg, `/contents/${BANCO}`), sha = atual.ok ? (await atual.json()).sha : null;
    const r = await pedir(cfg, `/contents/${BANCO}`, { method: 'PUT', body: JSON.stringify({ message: 'Atualiza os dados do banco (cifrados)', content: utf8B64(await cifrar(pacote, cfg.senha)), ...(sha && { sha }) }) });
    if (r.ok) return;
    if (r.status !== 409 && r.status !== 422) throw new ErroSincronia(`O GitHub recusou o envio (erro ${r.status}).`);
  }
  throw new ErroSincronia('O GitHub recusou o envio três vezes seguidas.');
}
/** Compara conteúdos sem depender da ordem nem da hora em que o retrato foi feito. */
export function impressao(r) {
  const l = [];
  for (const [t, regs] of Object.entries(r.registros)) for (const x of regs) l.push(`${t}/${x.id}@${x.atualizadoEm}`);
  for (const [k, q] of Object.entries(r.excluidos ?? {})) l.push(`x${k}@${q}`);
  for (const [id, pontos] of Object.entries(r.series ?? {})) { const d = Object.keys(pontos).sort(); let s = 0; for (const k of d) s += pontos[k][0]; l.push(`s${id}:${d.length}:${d.at(-1)}:${s.toFixed(4)}`); }
  return l.sort().join('\n');
}
