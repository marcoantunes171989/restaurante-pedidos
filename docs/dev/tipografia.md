# Fonte global do sistema

Padrão pedido em 21/12/2026. Substitui o padrão que valia só no painel
administrativo (16/12). Fonte: **Inter**.

Para mudar um tamanho ou peso, edite as variáveis em
`src/styles/tipografia.css`.

| Elemento | Tamanho | Peso |
|---|---|---|
| Título principal da página (h1) | 24 px | 700 |
| Subtítulo (h2) | 18 px | 600 |
| Título de seção (h3) | 16 px | 600 |
| Texto padrão | 14 px | 400 |
| Texto de formulários | 14 px (16 px no celular) | 400 |
| Labels | 13 px | 500 |
| Botões | 14 px (compacto 12 px) | 600 |
| Menus laterais | 14 px | 500 |
| Tabelas | 14 px (cabeçalho 12 px) | 400 (cabeçalho 600) |
| Informações secundárias e mínimo | 12 px | 400 |
| Indicadores e métricas | 24 a 30 px (no admin, 24) | 700 |

## Onde vale

Todas as telas do sistema: login, admin, PDV, Central do Caixa, cozinha,
tablet e cardápio.

## De fora

- Impressão: as regras são só de tela.
- Prévia de cupom: classe `pp-cupom` no contêiner.
- Site de divulgação (`.pp-landing`).
- Tamanhos próprios de `src/styles/cardapio-premium.css` (classes `cx-*`).

A busca de pedidos segue em 18 px (`pp-busca-pedidos`).
