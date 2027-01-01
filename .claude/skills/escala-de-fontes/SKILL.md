---
name: escala-de-fontes
description: Padrão OFICIAL de TAMANHO de fonte do restaurante-pedidos (Pedido Prime) — uma escala tipográfica fixa e SEM negrito pesado, para um visual consistente, clean e elegante em todo o projeto. Define os tamanhos por papel (título, número, corpo, rótulo, micro) e reforça o teto de peso em SEMIBOLD (600). Use SEMPRE que criar/alterar textos, títulos, números, cards, tabelas, formulários. Gatilhos: "tamanho da fonte", "fonte grande/pequena", "padrão de fonte", "sem bold", "sem negrito", "diminuir a fonte", "escala tipográfica", "hierarquia", "deixar clean/elegante". Trabalha com tipografia-clean (peso), identidade-visual (cor) e designer-grafico-senior.
---

# Escala de fontes — tamanhos padrão (Pedido Prime)

Um só conjunto de tamanhos, usado em todo o projeto. A ênfase vem de **TAMANHO +
COR + espaço** — nunca de negrito pesado. **Teto de peso = 600 (semibold)**, salvo título de página e
número de destaque (700).

## Escala (papel → tamanho → peso)

Fonte única: `src/styles/tipografia.css` (tabela completa em `docs/dev/tipografia.md`).
Duas famílias: **Manrope** em título (`h1` a `h3`) e número de destaque; **Inter** no resto.
No toque (tablet e celular) cada tamanho cresce 1px.

| Papel | Tamanho | Peso | Como usar |
|---|---|---|---|
| Título da página | 20px | 700 | `h1` |
| Subtítulo | 16px | 600 | `h2` |
| Título de seção | 14px | 600 | `h3` |
| Subseção | 14px | 600 | `h4` |
| Nome de item (produto, pedido, coluna) | 14px | 600 | classe `pp-titulo-item` |
| Texto padrão e campo | 13px (campo 16px no toque) | 400 | `text-sm` |
| Rótulo de campo | 12px | 500 | `label` |
| Botão | 13px (compacto 12px) | 600 | `button` |
| Tabela | 13px (cabeçalho 12px) | 400 (cabeçalho 600) | `td` / `th` |
| Apoio, legenda, chip | 12px | 400–600 | `text-xs` |
| Número de destaque | 20px (30px no total do caixa) | 700 | `text-2xl` / `text-3xl` |

Regras:
- **Nada abaixo de 12px na tela.** Não escreva `text-[9px]`, `text-[10px]` nem `text-[11px]`.
- **700 só em título de página e número de destaque**; o resto para em 600.
- Não use `style={{ fontSize }}` nem tamanho solto: use a tag ou a classe da tabela.
- O mesmo papel usa o mesmo tamanho em todas as telas.
- Exceções: painel de TV, teclado do caixa, número da mesa, peso da balança, cupom,
  DANFE, login (13px) e site de divulgação.

## Regra automática (já ativa) — `src/index.css`

```css
[data-theme="light"] .tema-claro-area .font-black,
[data-theme="light"] .tema-claro-area .font-bold { font-weight: 600; }
```

Rebaixa qualquer `font-black`/`font-bold` legado para 600 em admin, cardápio,
login, splash e boas-vindas — o "negrito pesado" some em todo o projeto de uma vez.

## A replicar quando tocar/criar telas

Ao mexer numa tela, alinhe os tamanhos à escala acima e troque `font-black`/`font-bold`
por `font-semibold` (ou menos).

> Peso: skill **tipografia-clean**. Cor: skill **identidade-visual**. Esta skill
> define o TAMANHO/escala e reforça o teto de peso (600).
