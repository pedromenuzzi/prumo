// Gravação local em IndexedDB: um armazém de pares chave → valor por carteira (real e demonstração ficam em bancos separados).
let banco = null, aberto = null;

const pronta = p => new Promise((ok, erro) => { p.onsuccess = () => ok(p.result); p.onerror = () => erro(p.error); });

export async function abrir(nome) {
  if (aberto === nome) return;
  banco?.close();
  const pedido = indexedDB.open(nome, 1);
  pedido.onupgradeneeded = () => pedido.result.createObjectStore('itens');
  banco = await pronta(pedido); aberto = nome;
  banco.onversionchange = () => { banco.close(); aberto = null; };
}
export async function lerTudo() {
  const s = banco.transaction('itens').objectStore('itens');
  const [chaves, valores] = await Promise.all([pronta(s.getAllKeys()), pronta(s.getAll())]);
  return chaves.map((c, i) => [c, valores[i]]);
}
/** Grava tudo ou nada. Valor undefined apaga a chave. */
export function gravar(pares) {
  return new Promise((ok, erro) => {
    const t = banco.transaction('itens', 'readwrite', { durability: 'strict' }), s = t.objectStore('itens');
    for (const [c, v] of pares) if (v === undefined) s.delete(c); else s.put(v, c);
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => erro(t.error ?? new Error('Gravação cancelada pelo navegador.'));
  });
}
export async function limpar() {
  await pronta(banco.transaction('itens', 'readwrite').objectStore('itens').clear());
}
