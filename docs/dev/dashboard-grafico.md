# Dashboard em uma tela só (aprovado em 31/12/2026)

Tela `src/pages/admin/DashboardGerencial.jsx`. Ordem: Vendas (valor, comparação em uma frase, números de apoio e evolução), Horários, Dias da semana, Mais vendidos, Por onde você vendeu, "Precisa de você" e Próximos 7 dias. As abas Resumo, Vendas, Dinheiro e Notas fiscais saíram. Abre em **30 dias**.

- Leitura dos dados e período: `DashboardGerencial.jsx` + `dashboard/useDadosAoVivo.js`.
- Cálculo: `dashboard/dadosDoDashboard.js` e `dashboard/graficosDoPainel.js` (puros, com testes que refazem os números).
- Tela: `dashboard/DashboardPainel.jsx`, com `GraficoBarras.jsx`, `Cartao.jsx` e `estilos/base.css` de `src/components/painel/`.
- Textos dos números: `src/components/painel/valores.js`.
- `dadosDoDashboard.js` ainda calcula o que só as abas mostravam (fluxo, clientes, cancelamentos por motivo, formas de pagamento, notas por dia): está coberto por testes e pode servir a outra tela.

## Gráficos
- Visual limpo, a pedido do Marco: sem traço do período anterior, sem número em cima da barra, sem legenda e sem borda nos quadros. **Não recolocar.** A comparação fica na frase de Vendas e nos números de apoio.
- Barra escura = destaque, com o valor escrito em cima. Começa na maior e fica **fixa**: só muda com clique, toque ou setas. O mouse apenas consulta (balão). Trocar o período volta para a maior.
- Em um dia só ("Hoje", "Ontem"), a evolução já é por hora: saem Horários e Dias da semana.
- Dias da semana é a média de cada dia, só com dias fechados, e pede pelo menos 14. Os demais somam o total de Vendas.

## Precisa de você
- Cada aviso traz `acao` (botão) e `destinos` (telas que resolvem). O botão só aparece se a pessoa tem acesso a uma delas.
- Aparecem quatro; "Ver mais" abre o restante.
- Urgente (ponto vermelho, vem primeiro): conta vencida, nota rejeitada, falha de leitura.

## Regras dos números
- Faturamento: só pedidos pagos, pelo valor cobrado. Canais, pagamentos, série e fluxo fecham com esse total.
- Margem bruta: a mesma de Relatórios (venda − custo, só dos produtos com custo cadastrado, sem taxa de serviço). Custo incompleto vira ponto de atenção; sem nenhum custo, margem e resultado aparecem como "—".
- Resultado estimado = margem + produtos sem custo + taxa de serviço e ajustes − impostos − despesas pagas. Insumos ficam fora (já estão no custo). O indicador do topo, a tabela do Financeiro e o "Sobrou" da Análise Gerencial usam a mesma conta (`resultadoDoPeriodo`).
- Comparação: os dias imediatamente anteriores, na mesma quantidade. Em "Hoje", ontem até a mesma hora (a tela não aponta queda de canal). Loja sem venda até o primeiro dia do período anterior não ganha comparação.
- "Sobrou" mostra aviso quando falta custo de produto ou não há despesa paga no período fora impostos e insumos. Em "Hoje" ele não é comparado (o lançamento não guarda a hora).
- Pontos de atenção: queda de canal a partir de 3%; margem baixa só abaixo de 30%; cancelamentos quando sobem.
- "Datas": data inicial e final, com os dois dias inteiros.
- Sem base de comparação: "—", nunca um percentual.
- Notas: número descartado ou que a SEFAZ confirmou não usado (`naoUsada`) não conta como emitida nem como aguardando.
- Lista longa: o que não cabe vira uma linha "Demais…", para o total continuar fechando.
- Contas em aberto: até 30 dias a partir de hoje, sem depender do período.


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
Segue a fonte global (`src/styles/tipografia.css`). Única medida fora da escala: o valor de Vendas, até 34px. Pela largura do conteúdo: 1000px ou mais, 12 colunas; de 700 a 999px, quadros em pares; abaixo de 700px, um quadro por linha.
