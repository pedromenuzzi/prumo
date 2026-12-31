// Logos das empresas, publicados pela brapi.dev. Só com a sua autorização, porque a brapi fica sabendo os códigos pedidos.
// Cada logo é baixado uma vez, guardado no aparelho e mostrado como imagem: um SVG dentro de <img> não executa nada.
const BASE = 'https://icons.brapi.dev/icons/', LIMITE = 60000;
export async function baixarLogo(ticker) {
  const r = await fetch(`${BASE}${encodeURIComponent(ticker)}.svg`, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Logo de ${ticker}: resposta ${r.status}`);
  return emImagem(await r.text());
}
/** Texto de um SVG como endereço de imagem. Devolve null se não for um SVG ou se for grande demais. */
export function emImagem(t) {
  return /^\s*(<\?xml[^>]*>\s*)?(<!--.*?-->\s*)*<svg[\s>]/s.test(t) && t.length <= LIMITE ? `data:image/svg+xml,${encodeURIComponent(t)}` : null;
}
