# Tokens de design do Pedido Prime

Fonte única de cor: o `:root` de `src/index.css`. Tipografia: `src/styles/tipografia.css`.
Contraste de texto: `src/styles/contraste.css`. Regras de uso: `.claude/skills/identidade-visual`.
Não criar outra lista de cores (nem no `tailwind.config.js`).

## Correspondência com o Design System oficial

| Design System | Token no projeto | Valor |
|---|---|---|
| Azul-petróleo (`--pp-primary`) | `--pp-petroleo` | `#012E46` |
| Laranja (`--pp-accent`) | `--pp-laranja` | `#F38525` |
| Fundo | `--pp-fundo`, `--pp-bg` | `#FFFFFF` |
| Superfície | `--pp-surface` | `#FFFFFF` |
| Texto principal | `--pp-text`, `--pp-text-body`, `--pp-graphite` | `#111111` |
| Texto auxiliar | `--pp-text-muted` | `#5B6577` (ver abaixo) |
| Borda | `--pp-border` | `#D1D5DB` |
| Fontes e tamanhos | `--pp-fonte`, `--pp-fonte-titulo`, `--pp-fs-*`, `--pp-fw-*` | Inter e Manrope, 12 a 20px (30px em total) |
| Raio 6 / 8 / 12px | `rounded-md` / `rounded-lg` / `rounded-xl` | Tailwind |
| Espaço 4 a 32px | `1` `2` `3` `4` `5` `6` `8` (`p-4`, `gap-3`...) | Tailwind |

`--pp-text-muted` é um pouco mais escuro que o cinza oficial `#6B7280`: ele também aparece sobre
fundos tingidos, onde o oficial fica abaixo de 4,5:1.

## Ação

`--pp-primary` é petróleo no painel (`.pp-admin-module`) e no caixa (`.pdv-tema`). No `:root` ele ainda é
laranja, porque parte das telas escreve texto petróleo sobre esse fundo; a troca é feita por tela,
fundo e texto juntos. O `--client-primary` (tablet da mesa) já é petróleo, com texto branco; as
ofertas usam `--client-offer` (laranja de destaque).

## Cores de status

`--pp-success`, `--pp-danger`, `--pp-warning`, `--pp-info`: só para situação, nunca decoração. Como
texto, usar a variante `-text`. Fundos suaves: `--pp-*-soft`.

## Cuidado com o Tailwind

Não combinar `var()` com opacidade (`bg-[var(--pp-x)]/20`): o Tailwind v3 descarta a classe sem erro.
Usar o hex (`bg-[#F38525]/20`) ou o token `-soft`.
