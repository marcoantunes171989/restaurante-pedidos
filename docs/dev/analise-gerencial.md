# Análise Gerencial (aprovada em 01/01/2027)

Responde se as vendas melhoraram ou pioraram em relação ao período anterior, e por quê. O Dashboard mostra como a loja está. Abre em **7 dias**.

- Leitura dos dados e período: `src/pages/admin/AnaliseGerencial.jsx`.
- Cálculo: `analise/dadosDaAnalise.js` (puro, com testes). Tela: `analise/AnalisePainel.jsx`, `GraficoDePares.jsx`, `analise.css`, sobre a base visual do Dashboard (`src/components/painel/estilos/base.css`, `Pecas.jsx`, `formatos.js`).
- Turnos: `src/lib/turnosDoDia.js`; cadastro em Parâmetros › Análise de vendas (`components/admin/TurnosDoDia.jsx`).

## Regras
- Período anterior: a mesma quantidade de dias, até a mesma hora quando o período está em andamento (`baseDeComparacao`, a mesma do Dashboard). Loja sem histórico completo não ganha comparação.
- As barras, os canais, os turnos e as formas de pagamento somam os dois totais do topo.
- "De onde veio a diferença": pedidos a mais ou a menos pelo valor antigo de cada pedido, mais a mudança no valor de cada pedido. As duas linhas somam a diferença.
- Barras: um dia só, por hora; até 7 dias, por dia; de 8 a 62 dias, por semana (dia a dia compararia sábado com quinta); acima disso, por mês, sem barra de antes.
- "Em resumo": até cinco frases, primeiro o que melhorou. O botão só aparece se a pessoa tem acesso à tela.
- "Sobrou (estimado)": a mesma conta do Dashboard; não aparece sem o módulo financeiro.

## Turnos do dia (migration 419)
- Padrão: almoço 11h às 15h, tarde 15h às 18h, noite 18h às 23h. Cada empresa muda os horários; administrador ou gestor grava.
- O fim não entra no turno. Pode passar da meia-noite; dois turnos não podem se cruzar. O que fica fora vira "Outros horários".
- Banco sem a 419: a tela usa o padrão e o parâmetro não aparece.
