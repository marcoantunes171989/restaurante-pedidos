# Padrão de fontes do painel administrativo

Aprovado em 16/12/2026. Fonte: **Inter** em todas as telas.

| Onde | Tamanho | Peso |
|---|---|---|
| Título da tela (h1) | 20 px | 600 |
| Título de seção ou janela (h2) | 16 px | 600 |
| Título de cartão (h3) | 15 px | 600 |
| Menu lateral | 13 px | 500 (ativo mais forte) |
| Texto comum, descrição e tabela | 13 px | 400 |
| Cabeçalho de tabela | 11 px, maiúsculas | 600 |
| Campos | 14 px (16 px no celular) | 400 |
| Busca de pedidos | 18 px (16 px no celular) | 400 |
| Botões | 13 px | 600 |
| Números de destaque | 20 px | 600 |
| Legendas | 12 px | 400 |
| Mínimo | 11 px | |

## Onde está

- `src/index.css`, bloco "PADRÃO DE FONTES do painel administrativo": vale para
  `.pp-admin-module .pp-admin-content`, só na tela (não muda impressão).
- Menu lateral: `src/App.jsx`.
- Busca de pedidos: classe `pp-busca-pedidos` no campo.
- Prévia de cupom: classe `pp-cupom` no contêiner deixa tudo como estava.

## Fora do padrão (não mexido)

PDV, Central do Caixa, cozinha, tablet, cardápio do cliente e página de
divulgação. O valor grande (28 px) nas janelas de caixa ficou de fora porque o
caixa não faz parte do painel administrativo.

## Referência

GrandChef (central de ajuda pública, telas de 2017–2020): aproveitada a ideia de
um só tamanho de tabela e busca grande. Os tamanhos pequenos (11–12 px) não.
