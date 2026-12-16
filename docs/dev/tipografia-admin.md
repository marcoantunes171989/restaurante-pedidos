# Padrão de fontes do painel administrativo

Escala maior, pedida em 16/12/2026 (substitui a primeira, de 13 px, do mesmo dia).
Fonte: **Inter** em todas as telas.

| Onde | Tamanho | Peso |
|---|---|---|
| Título da tela (h1) | 24 px | 600 |
| Números de destaque | 24 px | 600 |
| Valor em cartão estreito (celular ou seis por linha) | 18 a 24 px, conforme a largura (`pp-valor-cartao`) | 600 |
| Título de seção ou janela (h2) | 18 px | 600 |
| Título de cartão (h3) | 16 px | 600 |
| Menu lateral | 14 px (nome comprido quebra em duas linhas) | 500 (ativo mais forte) |
| Texto comum, descrição e tabela | 14 px | 400 |
| Cabeçalho de tabela | 12 px, maiúsculas | 600 |
| Campos | 14 px (16 px no celular) | 400 |
| Busca de pedidos | 18 px (16 px no celular) | 400 |
| Botões | 14 px (botão compacto 12 px) | 600 |
| Legendas e mínimo | 12 px | 400 |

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

A skill `numeros-admin` (em `.claude/skills`) ainda diz 20 px e precisa ser
atualizada para 24 px.

## Referência

GrandChef (central de ajuda pública, telas de 2017–2020): aproveitada a ideia de
um só tamanho de tabela e busca grande. Os tamanhos pequenos (11–12 px) não.
