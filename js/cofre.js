// Gravação local em IndexedDB: um armazém de pares chave → valor por carteira (real e demonstração ficam em bancos separados).
let banco = null, aberto = null, canal = null;
/** Chama `fn` quando outra aba grava na mesma carteira. */
export function aoMudarEmOutraAba(fn) {
  if (!globalThis.BroadcastChannel) return;
  canal = new BroadcastChannel('prumo'); canal.onmessage = e => { if (e.data === aberto) fn(); };
}

/** O navegador explica as falhas em inglês e em termos técnicos. Aqui elas viram o que aconteceu e o que fazer. */
export function explicar(e) {
  const t = `${e?.name} ${e?.message}`;
  if (/Quota|disk|space/i.test(t)) return new Error('Não há espaço livre neste aparelho, e nada foi gravado. Libere espaço e tente de novo.', { cause: e });
  if (/InvalidState|clos|connection|lost/i.test(t)) return new Error('O navegador fechou os dados deste aparelho, e nada foi gravado. O que está na tela ainda pode ser salvo: faça um backup em Ajustes › Backup e exportação e depois abra o app de novo.', { cause: e });
  return new Error('O navegador não conseguiu usar os dados deste aparelho, e nada foi gravado. Tente de novo; se repetir, feche e abra o app.', { cause: e });
}
const pronta = p => new Promise((ok, erro) => { p.onsuccess = () => ok(p.result); p.onerror = () => erro(explicar(p.error)); });
const transacao = (...x) => { try { return banco.transaction('itens', ...x); } catch (e) { throw explicar(e); } };

export async function abrir(nome) {
  if (aberto === nome) return;
  banco?.close();
  const pedido = indexedDB.open(nome, 1);
  pedido.onupgradeneeded = () => pedido.result.createObjectStore('itens');
  banco = await pronta(pedido); aberto = nome;
  banco.onversionchange = () => { banco.close(); aberto = null; };
}
export async function lerTudo() {
  const s = transacao().objectStore('itens');
  const [chaves, valores] = await Promise.all([pronta(s.getAllKeys()), pronta(s.getAll())]);
  return chaves.map((c, i) => [c, valores[i]]);
}
/** Grava tudo ou nada. Valor undefined apaga a chave. */
export function gravar(pares) {
  return new Promise((ok, erro) => {
    const t = transacao('readwrite', { durability: 'strict' }), s = t.objectStore('itens');
    for (const [c, v] of pares) if (v === undefined) s.delete(c); else s.put(v, c);
    t.oncomplete = () => { canal?.postMessage(aberto); ok(); }; t.onerror = t.onabort = () => erro(explicar(t.error));
  });
}
export async function limpar() {
  await pronta(transacao('readwrite').objectStore('itens').clear()); canal?.postMessage(aberto);
}
