// Séries históricas oficiais da B3 (COTAHIST), que você baixa do site da B3 e abre aqui.
// Registro de largura fixa: 245 caracteres; preços com duas casas implícitas.
import { lerZip } from '../importar/zip.js';

/** @returns { pontos: {ticker: {data: [preco,'b3',0]}}, linhas, de, ate } apenas para os papéis pedidos. */
export async function lerCotahist(arquivo, tickers, progresso = () => {}) {
  const inicio = new Uint8Array(await arquivo.slice(0, 2).arrayBuffer());
  let fluxo, total = arquivo.size;
  if (inicio[0] === 0x50 && inicio[1] === 0x4b) {
    const zip = await lerZip(arquivo), nome = zip.nomes.find(n => /COTAHIST/i.test(n)) ?? zip.nomes[0];
    fluxo = await zip.fluxo(nome); total = zip.entradas.get(nome).original || total;
  } else fluxo = arquivo.stream();
  const saida = { pontos: {}, linhas: 0, de: null, ate: null }, dec = new TextDecoder('windows-1252');
  let resto = '', lido = 0, conferido = false;
  const linha = l => {
    if (l.length < 121 || l[0] !== '0' || l[1] !== '1') return;
    saida.linhas++;
    const d = `${l.slice(2, 6)}-${l.slice(6, 8)}-${l.slice(8, 10)}`;
    if (!saida.de || d < saida.de) saida.de = d;
    if (!saida.ate || d > saida.ate) saida.ate = d;
    if (l.slice(24, 27) !== '010') return; // só mercado à vista
    const t = l.slice(12, 24).trim();
    if (!tickers.has(t)) return;
    const fator = +l.slice(210, 217) || 1, p = +l.slice(108, 121) / 100 / fator;
    if (p > 0) (saida.pontos[t] ??= {})[d] = [p, 'b3', 0];
  };
  const leitor = fluxo.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    const texto = resto + dec.decode(value, { stream: true });
    if (!conferido && texto.length >= 16) { if (!/^00COTAHIST/.test(texto)) { leitor.cancel(); throw new Error('Este arquivo não é uma série histórica da B3 (COTAHIST).'); } conferido = true; }
    const partes = texto.split('\n'); resto = partes.pop();
    for (const l of partes) linha(l);
    lido += value.length; progresso(Math.min(1, lido / total));
  }
  if (resto) linha(resto);
  if (!saida.linhas) throw new Error('O arquivo não trouxe nenhuma cotação.');
  return saida;
}
