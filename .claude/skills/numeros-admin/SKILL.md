---
name: numeros-admin
description: Tamanho PADRÃO dos NÚMEROS do painel administrativo do restaurante-pedidos (Pedido Prime) — IGUAL em todas as telas. Todo número grande (KPI, total, faturamento, ticket, contagem, %, valor de card) do admin usa 20px (cartão estreito encolhe até 16px). Use SEMPRE que criar/alterar cards de indicador, KPIs, resumos, totais ou qualquer número em destaque no painel administrativo, ou quando pedirem "tamanho da fonte dos números", "padronizar números", "número menor", "número maior", "KPI grande demais". Trabalha com escala-de-fontes, tipografia-clean e identidade-visual.
---

# Números do painel

Escala em `docs/design-system/TYPOGRAPHY.md`. Número em destaque usa **Manrope, 20px (21px no toque), peso 700**, igual em
todas as telas.

| Papel | Tamanho |
|---|---|
| Número em destaque | 20px |
| Em cartão estreito | 16 a 20px, pela largura do cartão |
| Rótulo e legenda | 12px |
| Exceções aprovadas | Valor principal do Dashboard e da Análise: até 34px. Total do caixa: 30px |

- Usar o componente pronto: `Faixas` ou `Quadro` no visual de referência, `Indicador` no anterior.
- Fora deles, `pp-cartao-valor` no cartão e `pp-valor-cartao` no número, que nunca parte ao meio.
- Em coluna, `tabular-nums` e alinhado à direita. Não usar `style={{ fontSize }}`.
