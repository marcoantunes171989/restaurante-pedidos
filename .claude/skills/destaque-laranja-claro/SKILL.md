---
name: destaque-laranja-claro
description: Destaque de DADOS do Pedido Prime — como realçar o maior valor, o 1º do ranking ou a barra escolhida em gráficos e listas. No visual de referência o destaque é petróleo sobre barras claras; laranja só no visual anterior. Use ao criar ou alterar ranking, gráfico, comparativo, "mais vendidos", "top N", ou quando pedirem "destacar o maior", "cor do destaque".
---

# Destaque de dados

Um destaque por conjunto: o maior valor, o primeiro do ranking ou a barra escolhida.

| Onde | Destaque | Demais |
|---|---|---|
| Visual de referência (Dashboard, Análise, Resultados e telas novas) | Petróleo `#012E46` | `#D3E0E7` |
| Visual anterior, até a etapa de cada tela | Laranja `--pp-destaque` | Petróleo |

- Não misturar os dois na mesma tela. Tela redesenhada passa para o visual de referência.
- O laranja é um só, `#F38525`, e **nunca é cor de texto** sobre fundo claro: o texto do destaque é petróleo.
- Empate: destaca o primeiro. Situação de pedido não usa esta regra; vale a cor da situação.
- O destaque vem também em texto: "Melhor dia, ter 29/12".

Padrão completo em `docs/design-system/`.
