---
name: numeros-admin
description: Tamanho PADRÃO dos NÚMEROS do painel administrativo do restaurante-pedidos (Pedido Prime) — IGUAL em todas as telas. Todo número grande (KPI, total, faturamento, ticket, contagem, %, valor de card) do admin usa 24px (cartão estreito encolhe até 18px). Use SEMPRE que criar/alterar cards de indicador, KPIs, resumos, totais ou qualquer número em destaque no painel administrativo, ou quando pedirem "tamanho da fonte dos números", "padronizar números", "número menor", "número maior", "KPI grande demais". Trabalha com escala-de-fontes, tipografia-clean e identidade-visual.
---

# Números do painel administrativo = 24px

No painel administrativo (`.pp-admin-module`), **todo número em destaque** — KPI,
faturamento, ticket médio, total, contagem, porcentagem, valor de card — usa um
**único tamanho: 24px**, peso 600, **igual em todas as telas**. É o mesmo tamanho
do título da tela. Escala completa: `docs/dev/tipografia-admin.md`.

## Regra

| Papel | Tamanho | Peso |
|---|---|---|
| **Número em destaque** (KPI, total, %, contagem) | **24px** | 600 |
| Número em cartão estreito (celular ou muitos por linha) | 18 a 24px, pela largura do cartão | 600 |
| Rótulo do número (uppercase acima) | 12px | 600 |
| Legenda do número (abaixo) | 12px | 400–500 |

- Alinhe números em coluna com **`tabular-nums`** (classe `font-data` ou
  `tabular-nums`) para as casas baterem.
- **Não** defina o tamanho do número com `style={{ fontSize }}`: o estilo na
  própria peça foge do padrão.
- Nada abaixo de 12px na tela do admin.

## Como está implementado (lever central — não estilizar número por tela)

Em `src/index.css`:

- `.pp-admin-module .tema-claro-area :is(.text-xl, .text-\[20px\],
  .text-\[22px\], .text-2xl, .text-3xl)` → **24px**.
- `.pp-cartao-valor` (no cartão) + `.pp-valor-cartao` (no número) →
  `clamp(18px, 14cqi, 24px)`: 24px quando cabe, encolhe em cartão estreito.
- A classe utilitária `.pp-kpi` também é 24px.

Escopo: **não** afeta cardápio do cliente, tablet, PDV, cozinha, tela de login
nem o splash de carregamento. O projeto usa Tailwind 3: a classe `@container`
não existe.

## Ao criar um card de KPI novo

Use primeiro o componente `Indicador` (`src/components/graficos/Graficos.jsx`),
que já segue a regra. Fora dele: `pp-cartao-valor` no cartão e
`pp-valor-cartao font-semibold tabular-nums` no número, rótulo `text-xs
font-semibold uppercase` acima e legenda `text-xs` abaixo. Cor do número na
paleta (petróleo para valor neutro; verde/vermelho para variação).
