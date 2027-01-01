// Lançamentos iguais nos dois aparelhos: a lista para conferir e o aviso de que a sincronia espera a resposta.
import { html, folha, nota } from '../ui.js';
import * as f from '../formato.js';
import { estado, mapa, demo } from '../estado.js';
import { TIPOS_CAIXA, TIPOS_EVENTO, TIPOS_PROVENTO } from '../formularios.js';

const contasDiferentes = ({ aqui, vindo }) => Boolean(aqui.conta && vindo.conta && aqui.conta !== vindo.conta);
function descrever(p, onde) {
  const { tipo, aqui: a, vindo: v } = p, at = mapa('ativo').get(a.ativoId), de = at?.ticker ? ` de ${at.ticker}` : '', cod = at?.moeda ?? 'BRL';
  const conta = contasDiferentes(p) ? `${a.conta} aqui, ${v.conta} ${onde}` : a.conta || v.conta || '', linha = (...x) => x.filter(Boolean).join(' · ');
  if (tipo === 'operacao') return [`${a.tipo === 'compra' ? 'Compra' : 'Venda'}${de}`, linha(f.data(a.data), `${f.quantidade(a.quantidade)} × ${f.preco(a.preco, cod)}`, conta)];
  if (tipo === 'provento') return [`${TIPOS_PROVENTO[a.tipo] ?? 'Provento'}${de}`, linha(f.data(a.dataPagamento), f.moeda(a.valorBruto - (a.imposto || 0), cod), conta)];
  if (tipo === 'evento') return [`${TIPOS_EVENTO[a.tipo] ?? 'Evento'}${de}`, a.data === v.data ? f.data(a.data) : `${f.data(a.data)} aqui, ${f.data(v.data)} ${onde}. Fica a data mais antiga`];
  return [TIPOS_CAIXA[a.tipo] ?? 'Caixa', linha(f.data(a.data), f.moeda(a.valor, a.moeda), conta)];
}

/** Pergunta, par a par, se é o mesmo negócio. Devolve as respostas ou null se a pessoa deixar para depois. */
export function perguntarRepetidos(pares, onde = 'no outro aparelho') {
  return new Promise(ok => {
    let respostas = null; const um = pares.length === 1;
    const { form } = folha({ titulo: um ? 'Lançamento igual' : 'Lançamentos iguais', salvar: 'Juntar', voltar: 'Agora não', corpo: html`
      <p>${um ? 'Este lançamento está' : `Estes ${f.numero(pares.length)} lançamentos estão`} aqui e ${onde}, ${um ? 'registrado' : 'registrados'} em separado. Nada foi juntado ainda.</p>
      <p><b>Marcado:</b> é o mesmo negócio e fica uma vez só.<br><b>Desmarcado:</b> foram dois negócios, e ficam os dois.</p>
      <div class="repetidos">${pares.map((p, i) => { const [nome, sub] = descrever(p, onde); return html`<label class="marcar"><input type="checkbox" name="p${i}" ${contasDiferentes(p) ? '' : html`checked`}><span><b>${nome}</b><br><span class="mini suave">${sub}</span></span></label>`; })}</div>`,
      aoSalvar: d => { respostas = new Map(pares.map((p, i) => [p.chave, d[`p${i}`] != null])); } });
    form.closest('dialog').addEventListener('close', () => ok(respostas));
  });
}

export function avisoDeRepetidos() {
  const n = demo() ? 0 : estado.meta.sincronia?.repetidos; if (!n) return '';
  return nota(html`<p><b>Sincronização em espera</b>: ${n === 1 ? '1 lançamento igual' : `${f.numero(n)} lançamentos iguais`} nos dois aparelhos. Diga se ${n === 1 ? 'é o mesmo negócio' : 'são os mesmos negócios'}, para nada entrar em dobro. Até lá, nada é enviado nem recebido. <button class="link" data-acao="conferirRepetidos">Conferir</button></p>`, 'alerta');
}
