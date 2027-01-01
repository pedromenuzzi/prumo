import { html } from '../ui.js';
export const titulo = 'Como calculamos';
export const voltar = '#/ajustes';

export const diferencaDasRentabilidades = () => html`<div class="texto"><ul>
  <li><b>Variação</b>: o preço de hoje contra o seu preço médio, sem proventos.</li>
  <li><b>Rentabilidade</b>: quanto o <b>seu dinheiro</b> rendeu. É a valorização mais os proventos, dividida pelo que você pagou.</li>
  <li><b>Por cotas</b>: quanto o <b>ativo</b> rendeu desde a sua primeira compra, com os proventos reinvestidos, sem importar quanto você tinha nele. É a conta de fundos, índices e de muitos sites.</li></ul>
  <p><b>Exemplo:</b> você compra 1 ação a R$ 10. Ela sobe para R$ 20, você compra mais 9 e o preço para aí. O ativo dobrou: +100% por cotas. Mas você pagou R$ 190 e tem R$ 200: rentabilidade de +5,3%.</p>
  <p>Para saber quanto você ganhou, olhe a <b>Rentabilidade</b>. Para comparar com o CDI, o Ibovespa ou outro ativo, olhe a <b>Por cotas</b>.</p></div>`;

export const explicacaoDosMetodos = () => html`<div class="texto">
  <p>Comparar o patrimônio de hoje com o de ontem engana: um aporte aumenta o patrimônio sem render nada. Por isso todo cálculo separa o dinheiro que você colocou ou tirou do que os ativos renderam.</p>
  <h3>Por cotas (ponderada pelo tempo ou TWR)</h3><p>A história é cortada em cada dia com entrada ou saída de dinheiro. Calcula-se o retorno de cada trecho e multiplicam-se todos. Exige o fechamento da véspera e do dia de cada compra. O Prumo não inventa fechamentos que faltam: usa o preço real mais próximo, a até 45 dias, e marca o ativo como “aproximado”. No começo do período a regra é mais dura: o preço precisa estar a até um quarto do período, cerca de uma semana em um mês, e ser anterior ao que fecha a conta. Quem nem isso tem fica de fora, e o nome aparece ao lado. Se quem fica de fora pesa mais da metade da carteira, mostra “indisponível”.</p>
  <h3>Ponderada pelo dinheiro (MWR ou TIR)</h3><p>É a taxa única que, aplicada a cada aporte desde a sua data, chega ao valor de hoje. O número mostrado é o acumulado do período; a versão ao ano aparece a partir de 365 dias.</p>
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
      <li><b>Rentabilidade de cada posição</b>: valorização mais os proventos das ações que você ainda tem, sobre o custo delas, em reais. Quando você vende uma parte, a mesma parte dos proventos sai da conta. O total recebido continua em Proventos.</li>
      <li><b>Por cotas em uma classe</b>: conta também os ativos que você já vendeu.</li>
      <li><b>Lucro total</b>: valorização do que você tem, resultado das vendas, proventos e bonificações, desde o início.</li>
      <li><b>Tesouro Direto</b>: usa o preço de resgate do Tesouro Nacional, publicado no dia útil seguinte; por isso o ganho de cada dia entra com um dia de atraso. O valor é bruto: imposto de renda e taxa de custódia não são descontados. No extrato da B3, a data é a da entrada do título na conta, um dia útil depois do pedido.</li>
      <li><b>CDI</b>: soma, dia a dia, a taxa publicada pelo Banco Central. <b>IPCA</b>: só meses inteiros.</li>
      <li><b>Direitos de subscrição</b>: entram com custo zero quando você os vende. Se não vender, vencem sem mudar nada.</li>
      <li><b>Venda a descoberto</b>: com o evento registrado, a posição fica negativa pelo valor recebido, e a recompra realiza a diferença. Sem ele, vender mais do que se tem é tratado como erro.</li>
      <li><b>Frações</b>: a sobra de um evento continua na posição até você registrar a venda do leilão.</li>
      <li><b>Ativos em outra moeda</b>: o custo em reais usa o câmbio de cada compra. Se você não informar o seu, vale a PTAX de venda do dia.</li></ul>
    <p>Com o filtro de corretora ligado, o preço médio considera só as operações dela. Se você transferiu papéis entre corretoras, use o filtro “Todas”.</p></div></section>
  <section class="cartao"><header><h2>Variação, rentabilidade e por cotas</h2></header>${diferencaDasRentabilidades()}</section>
  <section class="cartao"><header><h2>Rentabilidade da carteira</h2></header>${explicacaoDosMetodos()}</section>
  <section class="cartao"><header><h2>Aportes e preço teto</h2></header><div class="texto"><ul>
      <li><b>Divisão</b>: valor do aporte × prioridade de cada ativo. Se as prioridades somam menos de 100%, o resto fica no caixa; se passam de 100%, o valor é dividido na proporção.</li>
      <li><b>Quantidade</b>: o que cabe em ações inteiras, pela última cotação. Com “Usar o troco”, a sobra compra mais uma de quem ficou mais longe da parte dela. Taxas não entram.</li>
      <li><b>Margem de segurança</b>: (preço teto − preço) ÷ preço teto. Positiva, o preço está abaixo do teto; negativa, passou dele.</li>
      <li><b>Teto pelos dividendos</b>: dividendos por ação em 12 meses ÷ rendimento que você quer. Os dois números são seus: o Prumo não prevê dividendos.</li>
      <li><b>Aviso</b>: aparece quando o preço cruza o teto entre uma cotação e outra. O app só consulta preços enquanto está aberto.</li></ul></div></section>
  <section class="cartao"><header><h2>Três resultados que não se misturam</h2></header><div class="texto"><ul><li><b>Valorização não realizada</b>: quanto as posições abertas valem acima ou abaixo do custo. Muda todo dia.</li><li><b>Resultado realizado</b>: ganho ou perda das vendas já feitas.</li><li><b>Proventos recebidos</b>: dividendos, JCP e rendimentos que já caíram na conta, líquidos de imposto. Anunciados e estimados ficam fora.</li></ul></div></section>
  <section class="cartao"><header><h2>O que o Prumo não faz</h2></header><div class="texto"><p>Não calcula imposto a pagar, não faz recomendação de investimento e não acompanha CDB, LCI, LCA, debêntures, fundos comuns nem opções. Os números ajudam a acompanhar a carteira e não substituem o informe da corretora.</p></div></section></div>`;
