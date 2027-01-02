---
name: tipografia-clean
description: Pesos de letra do Pedido Prime (400, 500, 600 e 700), sem negrito pesado, e as duas fontes oficiais. Use ao criar ou alterar textos, títulos, números, rótulos, cards e tabelas, ou quando pedirem "fonte", "negrito", "bold", "está muito pesado", "tipografia", "hierarquia de texto". Padrão completo em docs/design-system/TYPOGRAPHY.md.
---

# Pesos de letra

Escala completa em `docs/design-system/TYPOGRAPHY.md`. Duas fontes: Manrope em títulos e números em destaque, Inter no resto.

| Uso | Peso |
|---|---|
| Texto e tabela | 400 |
| Rótulo, menu, leve ênfase | 500 |
| Botão, subtítulo, nome de item | 600 |
| Título de página e número em destaque | 700, aplicado por `src/styles/tipografia.css` |

- No código, escrever no máximo `font-semibold`. Não usar `font-bold` nem `font-black`: a camada central já os leva a 600.
- A ênfase vem de tamanho, cor e espaço, não de peso.
