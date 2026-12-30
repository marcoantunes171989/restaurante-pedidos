# Dashboard em abas (25/12/2026)

Tela `src/pages/admin/DashboardGerencial.jsx`, com abas **Resumo**, **Vendas**, **Dinheiro** e **Notas fiscais**.
O Resumo responde, em linguagem de quem usa: quanto vendeu, quantos pedidos, média por pedido, quanto sobrou,
o que pede atenção, evolução, meta, mais vendidos, canais e formas de pagamento.

- Leitura dos dados e período: `DashboardGerencial.jsx` + `dashboard/useDadosAoVivo.js`.
- Cálculo: `dashboard/dadosDoDashboard.js` (puro). `dadosDoDashboard.test.js` refaz os números somando os pedidos um a um.
- Tela: `dashboard/DashboardPainel.jsx` (topo e abas), `Aba*.jsx`, `GraficoPrincipal.jsx`, `Pecas.jsx`, `dashboardPainel.css`.
- Textos dos números: `dashboard/formatos.js`.

## Regras dos números
- Faturamento: só pedidos pagos, pelo valor cobrado. Canais, pagamentos, série e fluxo fecham com esse total.
- Margem bruta: a mesma de Relatórios (venda − custo, só dos produtos com custo cadastrado, sem taxa de serviço). Custo incompleto vira ponto de atenção; sem nenhum custo, margem e resultado aparecem como "—".
- Resultado estimado = margem + produtos sem custo + taxa de serviço e ajustes − impostos − despesas pagas. Insumos ficam fora (já estão no custo). O indicador do topo, a tabela do Financeiro e o "Lucro líquido" da Análise Gerencial usam a mesma conta (`resultadoDoPeriodo`).
- Comparação: os dias imediatamente anteriores, na mesma quantidade. Em "Hoje", ontem até a mesma hora (o gráfico mostra ontem inteiro e a tela não aponta queda de canal). Loja sem venda até o primeiro dia do período anterior não ganha comparação.
- "Sobrou" mostra aviso quando falta custo de produto ou não há despesa paga no período fora impostos e insumos. Em "Hoje" ele não é comparado (o lançamento não guarda a hora).
- Pontos de atenção: queda de canal a partir de 3%; margem baixa só abaixo de 30%; cancelamentos quando sobem.
- Tempo de preparo (aba Vendas): de "em preparo" até "pronto", só dos pedidos com as duas horas gravadas; a tela diz quantos. Sem divisão por setor e sem meta, por falta de fonte.
- "Datas": data inicial e final, com os dois dias inteiros.
- Sem base de comparação: "—", nunca um percentual.
- Notas: número descartado ou que a SEFAZ confirmou não usado (`naoUsada`) não conta como emitida nem como aguardando.
- Lista longa: o que não cabe vira uma linha "Demais…", para o total continuar fechando.
- Contas em aberto: até 30 dias a partir de hoje, sem depender do período.

- Tempo de preparo na tela: o do meio (mediana) e "9 em cada 10"; a média saiu porque pedido esquecido em preparo a distorce.

## Fora da tela, por falta de fonte
- Tributos aproximados: a lista de notas não devolve o vTotTrib dividido por esfera.
- Taxa de cartão: falta taxa por forma de pagamento (há aviso na tabela de resultado).

## Limites
- Notas são lidas em páginas de 200 (teto de 10.000); uma função agregada no banco evitaria isso (precisa de migration autorizada).

## Meta do período (migration 367)
- Cadastro em Parâmetros › Metas: um valor por mês, por loja (`MetaFaturamento.jsx`, `lib/metaFaturamento.js`).
- Período: meta do mês ÷ dias do mês, somada nos dias do período até hoje. Mês sem meta no período ou filtro "Tudo": sem meta.
- Grava administrador/gestor; lê usuário ativo da loja. Banco sem a 367: o cartão mostra "Meta não cadastrada."

## Fontes e tamanhos de tela
Segue a fonte global (`src/styles/tipografia.css`). Abaixo de 1000px de conteúdo, um cartão por linha; no celular, indicadores em duas colunas, e períodos e abas deslizam na horizontal.
