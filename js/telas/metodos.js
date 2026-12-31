import { html } from '../ui.js';
export const titulo = 'Como calculamos';
export const voltar = '#/ajustes';

export const explicacaoDosMetodos = () => html`<div class="texto">
  <p>Comparar o patrimônio de hoje com o de ontem engana: um aporte aumenta o patrimônio sem render nada. Por isso todo cálculo separa o dinheiro que você colocou ou tirou do que os ativos renderam.</p>
  <h3>Ponderada pelo tempo (TWR)</h3><p>A história é cortada em cada dia com entrada ou saída de dinheiro. Calcula-se o retorno de cada trecho e multiplicam-se todos. Exige o fechamento da véspera e do dia de cada compra. O Prumo não inventa fechamentos que faltam: usa o último preço real, de até 45 dias antes, e marca o ativo como “aproximado”. Quem nem isso tem fica de fora, e o nome aparece ao lado. Se quem fica de fora pesa mais da metade da carteira, mostra “indisponível”.</p>
  <h3>Ponderada pelo dinheiro (MWR ou TIR)</h3><p>É a taxa única que, aplicada a cada aporte desde a sua data, chega ao valor de hoje. O número mostrado é o acumulado do período; a versão ao ano aparece a partir de 365 dias.</p>
  <h3>Por que outro site mostra outra rentabilidade</h3><p>Em Posições, a rentabilidade de um ativo é o que você ganhou dividido pelo que pagou. Muitos sites usam cotas, que é a ponderada pelo tempo: vale como se todo o dinheiro estivesse lá desde a primeira compra e os proventos fossem reinvestidos. Em um ativo comprado aos poucos, os dois números podem ficar bem distantes, e os dois estão certos. O segundo está na página de cada ativo, em “Pelo tempo”.</p>
  <h3>O que conta como entrada e saída</h3><p>Sem controle de caixa: compras (com taxas) entram; vendas (menos taxas) e proventos recebidos saem. Com caixa controlado: só aportes e retiradas contam, e o dinheiro parado faz parte da carteira.</p>
  <p>Entradas valem desde o começo do dia e saídas, no fim. O provento conta na data do pagamento, então pode haver uma queda temporária entre a data ex e o pagamento.</p></div>`;

export const montar = () => html`<div class="pilha">
  <section class="cartao"><header><h2>Preço médio e eventos</h2></header><div class="texto">
    <p>O Prumo usa o custo médio ponderado, a regra aplicada no Brasil. Na página de cada ativo, “Como chegamos ao preço médio” mostra a conta passo a passo.</p>
    <ul><li><b>Compra</b>: soma quantidade × preço <b>mais as taxas</b> ao custo. Preço médio = custo ÷ quantidade.</li>
      <li><b>Venda</b>: não muda o preço médio. O resultado realizado é o valor vendido, menos as taxas, menos quantidade × preço médio.</li>
      <li><b>Desdobramento e grupamento</b>: mudam a quantidade. O custo total fica igual, então o preço médio se ajusta na mesma proporção.</li>
      <li><b>Bonificação</b>: as ações novas entram pelo custo atribuído que a empresa divulga. Sem esse valor, entram com custo zero.</li>
      <li><b>Amortização</b>: é devolução de capital. Reduz o custo e não conta como renda.</li>
      <li><b>Troca de código ou incorporação</b>: o custo inteiro passa para o novo código, na proporção informada.</li>
      <li><b>Rentabilidade de cada posição</b>: valorização mais os proventos recebidos desde que a posição atual foi aberta, sobre o custo, em reais. Em posições vendidas em parte, os proventos das ações já vendidas também contam.</li>
      <li><b>Lucro total</b>: valorização do que você tem, resultado das vendas, proventos e bonificações, desde o início.</li>
      <li><b>Tesouro Direto</b>: usa o preço de resgate do Tesouro Nacional, publicado no dia útil seguinte; por isso o ganho de cada dia entra com um dia de atraso. O valor é bruto: imposto de renda e taxa de custódia não são descontados. No extrato da B3, a data é a da entrada do título na conta, um dia útil depois do pedido.</li>
      <li><b>CDI</b>: soma, dia a dia, a taxa publicada pelo Banco Central. <b>IPCA</b>: só meses inteiros.</li>
      <li><b>Direitos de subscrição</b>: entram com custo zero quando você os vende. Se não vender, vencem sem mudar nada.</li>
      <li><b>Venda a descoberto</b>: com o evento registrado, a posição fica negativa pelo valor recebido, e a recompra realiza a diferença. Sem ele, vender mais do que se tem é tratado como erro.</li>
      <li><b>Frações</b>: a sobra de um evento continua na posição até você registrar a venda do leilão.</li>
      <li><b>Ativos em outra moeda</b>: o custo em reais usa o câmbio de cada compra. Se você não informar o seu, vale a PTAX de venda do dia.</li></ul>
    <p>Com o filtro de corretora ligado, o preço médio considera só as operações dela. Se você transferiu papéis entre corretoras, use o filtro “Todas”.</p></div></section>
  <section class="cartao"><header><h2>Rentabilidade</h2></header>${explicacaoDosMetodos()}</section>
  <section class="cartao"><header><h2>Três resultados que não se misturam</h2></header><div class="texto"><ul><li><b>Valorização não realizada</b>: quanto as posições abertas valem acima ou abaixo do custo. Muda todo dia.</li><li><b>Resultado realizado</b>: ganho ou perda das vendas já feitas.</li><li><b>Proventos recebidos</b>: dividendos, JCP e rendimentos que já caíram na conta, líquidos de imposto. Anunciados e estimados ficam fora.</li></ul></div></section>
  <section class="cartao"><header><h2>O que o Prumo não faz</h2></header><div class="texto"><p>Não calcula imposto a pagar, não faz recomendação de investimento e não acompanha CDB, LCI, LCA, debêntures, fundos comuns nem opções. Os números ajudam a acompanhar a carteira e não substituem o informe da corretora.</p></div></section></div>`;
