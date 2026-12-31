// Logos das empresas. Os da B3 vêm da brapi.dev, que recebe só o código; os do exterior, da Twelve Data, que já o conhece pela cotação.
// Cada logo é baixado uma vez, guardado no aparelho e mostrado como imagem: nada dentro de <img> é executado.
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
/** Logo em foto (JPEG, PNG ou WebP), como endereço de imagem. */
export async function baixarFoto(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' }), tipo = r.headers.get('content-type')?.split(';')[0].trim();
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Logo: resposta ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer()); if (!/^image\/(jpeg|png|webp)$/.test(tipo) || !b.length || b.length > LIMITE) return null;
  let t = ''; for (const x of b) t += String.fromCharCode(x); return `data:${tipo};base64,${btoa(t)}`;
}
