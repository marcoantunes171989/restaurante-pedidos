# Letras

Decisão do dono em 01/01/2027: **duas fontes, e nenhuma outra, em todo o projeto.**

| Fonte | Token | Uso |
|---|---|---|
| Manrope | `--pp-fonte-titulo` | Títulos (h1 a h3) e números em destaque |
| Inter | `--pp-fonte` | Menu, textos, tabelas, campos, botões, nome de item, impressão |

## Escala

Os tamanhos ficam em `src/styles/tipografia.css`. Para mudar um, altere a variável, nunca a tela.

| Elemento | Computador | Toque | Peso |
|---|---:|---:|---:|
| Título da página (h1) | 20 | 21 | 700 |
| Subtítulo (h2) | 16 | 17 | 600 |
| Seção (h3), subseção (h4) e nome de item | 14 | 15 | 600 |
| Texto | 13 | 14 | 400 |
| Campo | 13 | 16 | 400 |
| Rótulo | 12 | 13 | 500 |
| Botão | 13 | 14 | 600 |
| Menu | 13 | 14 | 500 |
| Tabela | 13 | 14 | 400 |
| Cabeçalho de tabela | 12 | 13 | 600 |
| Apoio, e o mínimo permitido | 12 | 13 | 400 |
| Número em destaque | 20 | 21 | 700 |

Medidas em px. "Toque" é tablet ou celular, pelo tipo de ponteiro, não pela largura.

Exceções aprovadas: valor principal do Dashboard e da Análise Gerencial (até 34), total do caixa (30), login, cozinha, site,
painel de TV, cardápio do cliente e cupom. Medidas em `docs/dev/tipografia.md`.

## Regras

- Pesos: 400, 500, 600 e 700. O 700 é só de título de página e número em destaque.
- Usar a tag certa (`h1`, `h2`, `label`, `th`) ou `text-xs` e `text-sm`. Não escrever tamanho em px na tela.
- Nome de produto, pedido ou coluna não é título de seção: classe `pp-titulo-item`.
- Números em coluna com `tabular-nums`, alinhados à direita.
- Texto não some: no lugar de `truncate`, use `pp-cabe`.
