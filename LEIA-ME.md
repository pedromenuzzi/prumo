# Prumo

App web para acompanhar uma carteira de investimentos no notebook e no iPhone. Mostra posições, preço médio, distribuição, rentabilidade e proventos.

Não há servidor nem cadastro. Os dados ficam gravados no navegador de cada aparelho.

## Abrir no notebook

Precisa do Node 20.11 ou mais novo. Na pasta do Prumo:

```bash
npm run dev
```

Depois abra <http://localhost:5190>. Esse endereço só funciona no próprio notebook.

## Instalar no iPhone

1. Abra <https://pedromenuzzi.github.io/prumo/> no Safari.
2. Toque no menu ao lado do endereço e em **Compartilhar**.
3. Toque em **Ver Mais**, escolha **Adicionar à Tela de Início** e deixe **Abrir como app web** ligado.
4. Toque em **Adicionar** e abra o Prumo pelo ícone novo.

Instale antes de importar. O iPhone separa os dados do app instalado dos dados do Safari.

## Começar com os seus dados

1. Entre em <https://www.investidor.b3.com.br> e baixe em Excel os extratos **Negociação** e **Movimentação**, com o período inteiro. Um arquivo de cada basta.
2. No Prumo, vá em **Importar** e escolha os dois arquivos. A Negociação é conferida primeiro.
3. Confira a lista, corrija o que estiver marcado e grave. Nada entra antes disso. A tela também compara a carteira com os saldos que a B3 informa no extrato.
4. Para o que não está na B3, registre à mão ou use o modelo CSV, que se baixa na mesma tela.
5. Para ter a rentabilidade por período e o gráfico de evolução, baixe do site da B3 os arquivos COTAHIST dos anos em que você investiu (de 70 a 115 MB cada) e abra todos juntos em **Ajustes › Histórico de preços**. O Prumo guarda só os preços dos seus ativos.
6. Faça um backup em **Ajustes › Backup e exportação**.

Para conhecer o app antes, use **Ver demonstração**. Os ativos e preços são fictícios e ficam em um banco separado do seu.

## Arquivos aceitos

| Arquivo | Formato | O que entra |
|---|---|---|
| B3 · Negociação | .xlsx, .csv | compras e vendas |
| B3 · Movimentação | .xlsx, .csv | Tesouro Direto, proventos, aluguel recebido, desdobramentos, grupamentos, bonificações, trocas de código e direitos vendidos |
| B3 · Proventos recebidos ou a receber | .xlsx, .csv | proventos |
| Conta global do Inter, extrato mensal | .pdf ou .zip com vários | compras, vendas, dividendos com imposto retido e preço do fim de cada mês |
| Modelo do Prumo | .csv | compras, vendas e proventos, inclusive do exterior |
| Planilha própria | .xlsx, .csv | compras e vendas; você indica as colunas |
| Open Finance | .json gerado por `ferramentas/pluggy.mjs` | compras, vendas e proventos |
| Preços | COTAHIST .zip ou .txt, .csv, .xlsx | fechamentos passados |

O limite das planilhas é de 20 MB. Nota de corretagem, outros PDFs e .xls antigo não são aceitos.

Lançamentos que já existem aparecem como "possível duplicidade" e ficam desmarcados. Uma importação inteira pode ser desfeita.

## De onde vêm os dados

| Dado | Fonte | Cadastro | O que a fonte recebe |
|---|---|---|---|
| Cotação da B3 | lista pública da [brapi.dev](https://brapi.dev) | não | nada sobre a sua carteira |
| Cotação da B3 com hora e 3 meses de histórico | brapi.dev com token gratuito | opcional | códigos dos seus ativos |
| Proventos anunciados de ações e units | página pública da B3, copiada para `dados/proventos` por uma rotina diária no GitHub | não | nada sobre a sua carteira: o arquivo traz todas as empresas |
| Desdobramentos e proventos mais antigos de PETR4, VALE3, ITUB4 e MGLU3 | brapi.dev | não | nada sobre a sua carteira: pede sempre os quatro |
| Proventos anunciados de FIIs, ETFs e BDRs | brapi.dev, plano pago | opcional | códigos dos seus ativos |
| Logos das empresas da B3 | brapi.dev; dá para desligar em Ajustes › Fontes | não | códigos dos seus ativos da B3 |
| Logos dos ativos do exterior | Twelve Data | a mesma chave | códigos dos seus ativos do exterior |
| CDI e IPCA | [Banco Central](https://api.bcb.gov.br) | não | data da sua primeira operação |
| Ibovespa, small caps, dividendos e S&P 500 | preço dos ETFs BOVA11, SMAL11, DIVO11 e IVVB11 | não | nada |
| Tesouro Direto | lista oficial do [Tesouro Nacional](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto), copiada para este repositório | não | só os anos consultados |
| Ativos dos Estados Unidos | [Twelve Data](https://twelvedata.com), plano gratuito | chave gratuita | códigos dos seus ativos |
| Câmbio | PTAX de venda do [Banco Central](https://olinda.bcb.gov.br) | não | datas consultadas |
| Fechamentos antigos da B3 | arquivo COTAHIST, aberto por você | não | nada |

Pagamento anunciado entra sozinho em **A receber**, sem virar lançamento. O recebimento chega pelo banco ou pelo extrato da B3. A tela lista os ativos que ficaram sem consulta.

Cada cotação mostra data e fonte. Quando falta preço, o Prumo diz que não há cotação e deixa o ativo fora do patrimônio. Ele nunca estima um preço.

O Tesouro aparece pelo preço de resgate, bruto: imposto de renda e taxa de custódia não são descontados. O preço de um dia sai na manhã do dia útil seguinte.

ETFs de renda fixa não vêm no COTAHIST. A rentabilidade é calculada sem eles, e o Prumo escreve isso ao lado do número. No gráfico de patrimônio, entram pelo custo.

## Aportes e preço teto

- **Dividir aporte:** busque os ativos, dê uma porcentagem de prioridade a cada um e diga quanto vai investir. O app mostra quanto vai para cada empresa e quantas ações inteiras dá para comprar. O ativo não precisa estar na carteira.
- **Preço teto:** defina o máximo que você pagaria. O app mostra a margem de segurança, que fica negativa quando o preço passa do teto.
- **Aviso:** quando o preço cruza o teto, aparece uma nota no Painel e um ponto no menu. O app só consulta preços enquanto está aberto, então não há aviso com ele fechado.
- **Anotação:** cada ativo pode ter um texto seu.

As prioridades, os tetos e as anotações entram no backup e na sincronização. O valor do aporte e os avisos já vistos ficam só em cada aparelho.

## Notebook e iPhone

- **Por arquivo:** faça o backup em um aparelho e, no outro, use **Restaurar backup › Juntar**. Vence a alteração mais recente de cada lançamento. Importe cada extrato em um aparelho só. Se o mesmo negócio estiver registrado nos dois, o app mostra a lista e pergunta quais são o mesmo, antes de gravar. Vale também para a sincronização pelo GitHub, que espera a resposta sem enviar nem receber nada. Com a sincronização ligada, **Substituir** pergunta se a troca vale para todos os aparelhos ou só para este, que então deixa de sincronizar.
- **Automático:** o Prumo grava um arquivo cifrado em um repositório **privado** seu no GitHub. É preciso criar um token com acesso só a esse repositório e escolher uma frase-senha. Se ela for esquecida, o arquivo não pode ser aberto.

## Segurança

- O Prumo nunca pede senha de banco, senha da B3 ou código de autenticação.
- Chaves e tokens ficam só no aparelho em que foram digitados. Não entram no backup nem na sincronização.
- O backup em arquivo não é cifrado. Guarde em lugar seguro.
- O app só consegue falar com a brapi, a Twelve Data, o Banco Central e o GitHub. O navegador bloqueia qualquer outro endereço.
- Quem usa o aparelho desbloqueado consegue abrir o app: não há senha própria.

## Conexão com a B3 e com o Inter

Verificado em 30/12/2026:

- **B3:** a API da Área do Investidor é contratada por empresas. A partir de janeiro de 2027, há um piso de R$ 500 por mês.
- **Banco Inter, direto:** o portal de desenvolvedores é para empresas e não lista investimentos.
- **Banco Inter, pelo Open Finance:** o caminho autorizado é o [Pluggy Passport](https://passport.pluggy.ai), gratuito para ler os próprios dados. Cobre ações, FIIs, ETFs, BDRs e Tesouro. Conferido com uma conta real em 30/12/2026: bateu com o extrato da B3. O Inter manda só os últimos 12 meses.

Antes de ligar, saiba quem vê o quê:

- **A Pluggy** recebe e guarda os dados que você autorizar no Inter. A autorização costuma incluir também conta, cartão, empréstimos e cadastro, e a chave gerada dá acesso de leitura a tudo isso.
- **A ferramenta do Prumo** só consulta investimentos. As chaves ficam nas Chaves do Mac.
- **O GitHub** guarda um arquivo cifrado, se você ligar a busca automática.

Você cancela quando quiser, no app do Inter ou no Passport.

### 1. Ligar o Inter

1. Em <https://passport.pluggy.ai>, crie a conta e conecte o Inter na Carteira.
2. Em **Acesso via API**, selecione o Inter e toque em **Criar acesso**. O Client Secret só aparece uma vez.
3. Na pasta do Prumo, guarde as chaves. A ferramenta testa a conexão na hora:

```bash
node ferramentas/pluggy.mjs configurar
```

4. Gere o arquivo, que vai para a pasta Downloads, e abra em **Importar**:

```bash
node ferramentas/pluggy.mjs
```

### 2. Deixar automático

Ligue antes a sincronização em **Ajustes › Notebook e iPhone** e use os mesmos dados aqui:

```bash
node ferramentas/pluggy.mjs automatico
```

O Mac passa a buscar todo dia, meia hora depois de a Pluggy atualizar os dados, ou quando acordar, e entrega os dados cifrados no seu repositório privado. O que for novo aparece no Painel, para você conferir. Nada entra na carteira sozinho.

- `node ferramentas/pluggy.mjs desligar` para a busca diária.
- `node ferramentas/pluggy.mjs esquecer` também apaga as chaves deste Mac.
- A chave da Pluggy vence a cada 180 dias.

## Limitações

- O extrato da B3 traz desdobramentos e bonificações no dia do crédito, e não na data ex. Com o histórico de preços, o app acha a data ex dos desdobramentos pelo salto do preço; sem ele, pede que você confira.
- Subscrição exercida entra desmarcada na conferência, para você confirmar o preço. Os nomes dessas linhas ainda não foram conferidos com um extrato real.
- Não acompanha CDB, LCI, LCA, debêntures, fundos comuns nem opções.
- No Tesouro Direto, só as compras foram conferidas com um extrato real. Resgates e juros semestrais foram feitos sem um exemplo da B3.
- Não calcula imposto a pagar.
- A lista pública da brapi traz o último preço, mas não a hora do negócio.
- Sem o fechamento de um dia de compra ou venda, a rentabilidade por cotas (ponderada pelo tempo) usa o preço real mais próximo do ativo, a até 45 dias, e o marca como “aproximado”. No começo do período, esse preço precisa estar a até um quarto dele e ser anterior ao que fecha a conta. Quem não tem nem esse preço fica de fora da conta, com o nome ao lado. Se os que faltam pesam mais da metade da carteira, ela fica indisponível; a ponderada pelo dinheiro continua funcionando.
- Dividendos do exterior entram pelo extrato mensal da conta global. Até ele ser importado, os do mês não aparecem; a tela de Proventos diz a data do último registrado.
- A Negociação da B3 não traz corretagem. Acrescente as taxas editando a operação.
- O leitor dos proventos a receber foi feito sem um arquivo real da B3 para conferir.
- O extrato não traz o custo atribuído em bonificações. Procure o valor no aviso da empresa.
- O custo de aluguel de ações tomadas não entra no cálculo.
- O filtro por corretora não considera a transferência de papéis entre corretoras.

## Publicar

O app é formado só por arquivos estáticos e está no GitHub Pages, a partir da branch `main`. O código não contém nenhum dado da carteira, e o `.gitignore` impede que planilhas e backups sejam publicados.

Uma rotina do GitHub (`.github/workflows/tesouro.yml`) atualiza `dados/tesouro` nos dias úteis, com os preços de todos os títulos do Tesouro. Ela não usa nenhum dado seu. Para desligar, abra a aba **Actions › Preços do Tesouro** e escolha **Disable workflow**.

Outra rotina (`.github/workflows/proventos.yml`) consulta uma vez por dia a página pública da B3 e guarda em `dados/proventos` o que todas as empresas anunciaram. A página não é uma API oficial: se a B3 mudar o formato, a rotina falha sem gravar nada, e o GitHub avisa por e-mail. Para desligar, use **Actions › Proventos da B3**.

Depois de mudar qualquer arquivo, gere uma nova versão antes de publicar. Sem isso, os aparelhos continuam com a antiga:

```bash
npm run versao
```

## Testes

```bash
npm test
```

Os testes cobrem preço médio, eventos, câmbio, rentabilidade, importação, duplicidades, backup, cifra e demonstração.

O GitHub também os roda a cada envio (`.github/workflows/testes.yml`), só com permissão de leitura. Se algum falhar, o resultado aparece na aba **Actions**.
