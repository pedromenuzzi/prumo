// Leitor de ZIP sem bibliotecas: usa o descompressor do próprio navegador (Safari 16.4+, Chrome, Firefox).
export async function lerZip(blob) {
  const cauda = new DataView(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
  let fim = cauda.byteLength - 22;
  while (fim >= 0 && cauda.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) throw new Error('O arquivo não é um ZIP válido ou está incompleto.');
  const total = cauda.getUint16(fim + 10, true), tamanho = cauda.getUint32(fim + 12, true), inicio = cauda.getUint32(fim + 16, true);
  const dir = new DataView(await blob.slice(inicio, inicio + tamanho).arrayBuffer());
  const entradas = new Map(), texto = new TextDecoder();
  for (let p = 0, i = 0; i < total && p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; i++) {
    const nNome = dir.getUint16(p + 28, true), nExtra = dir.getUint16(p + 30, true), nNota = dir.getUint16(p + 32, true);
    const nome = texto.decode(new Uint8Array(dir.buffer, p + 46, nNome));
    entradas.set(nome, { nome, metodo: dir.getUint16(p + 10, true), comprimido: dir.getUint32(p + 20, true), original: dir.getUint32(p + 24, true), local: dir.getUint32(p + 42, true) });
    p += 46 + nNome + nExtra + nNota;
  }
  return {
    nomes: [...entradas.keys()], entradas,
    async fluxo(nome) {
      const e = entradas.get(nome); if (!e) return null;
      const cab = new DataView(await blob.slice(e.local, e.local + 30).arrayBuffer());
      const de = e.local + 30 + cab.getUint16(26, true) + cab.getUint16(28, true);
      const dados = blob.slice(de, de + e.comprimido).stream();
      if (e.metodo === 0) return dados;
      if (e.metodo !== 8) throw new Error('O ZIP usa um método de compressão não suportado.');
      return dados.pipeThrough(new DecompressionStream('deflate-raw'));
    },
    async texto(nome) { const f = await this.fluxo(nome); return f && new Response(f).text(); }
  };
}
