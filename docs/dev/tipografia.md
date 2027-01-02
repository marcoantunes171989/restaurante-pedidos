# Fonte global do sistema

> Regras e escala oficiais: `docs/design-system/TYPOGRAPHY.md`. Aqui ficam o detalhe técnico, as exceções e o histórico.

Padrão pedido em 21/12/2026 e revisto em 24/12/2026 (h2 de 18 para 20 px, h3 de
16 para 18 px, h4 criado com 16 px, cabeçalho de tabela de 12 para 13 px).

**Desde 01/01/2027 (aprovado pelo Marco):** duas fontes no projeto todo e letras menores.

- **Manrope** (`--pp-fonte-titulo`): títulos (h1 a h3), números em destaque e títulos do site e do login.
- **Inter** (`--pp-fonte`): menu, textos, tabelas, campos, botões, nome de item (`pp-titulo-item`) e impressão.
- Impressão e cupom guardam as medidas anteriores. Nenhuma tela escolhe outra família.

Para mudar um tamanho ou peso, edite as variáveis em
`src/styles/tipografia.css`.

| Elemento | Tamanho | Peso |
|---|---|---|
| Título principal da página (h1) | 20 px | 700 |
| Subtítulo (h2) | 16 px | 600 |
| Título de seção (h3) | 14 px | 600 |
| Subseção (h4) e nome de item (`pp-titulo-item`) | 14 px | 600 |
| Texto padrão | 13 px | 400 |
| Texto de formulários | 13 px (16 px no toque) | 400 |
| Labels | 12 px | 500 |
| Botões | 13 px (compacto 12 px) | 600 |
| Menus laterais | 13 px | 500 |
| Tabelas | 13 px (cabeçalho 12 px) | 400 (cabeçalho 600) |
| Informações secundárias e mínimo | 12 px | 400 |
| Indicadores e métricas | 20 px (valor principal do Dashboard e da Análise 34; total do caixa 30) | 700 |

## Onde vale

Todas as telas do sistema: login, admin, PDV, Central do Caixa, cozinha,
tablet e cardápio.

## Exceção: tela de login (31/12/2026)

Layout aprovado em 31/12/2026 e tamanhos revistos em 01/01/2027, em `src/login/login.css`. No login (`.pp-login-shell`) os campos
usam **16 px**, os botões **15 px**, o texto e os rótulos **14 px**, dicas, erros e avisos **13 px** e o título da
etapa **24 px**. A frase sobre a foto é marca, não texto corrido. Todo alvo de toque tem 44 px.

## Exceção: cozinha (01/01/2027)

A tela da cozinha (`.pp-cozinha`, em `src/styles/conforto.css`) é lida de longe: item, texto e botão **16 px**, mesa e
pedido **18 px**, apoio **14 px**, em qualquer aparelho. Medida provisória até a etapa da cozinha na repaginação.

## De fora

- Impressão: tamanhos não mudam. Os relatórios usam a Inter embutida por `estiloFonteImpressao()`
  (`src/lib/fonteImpressao.js`); DANFE e cupom térmico ficam como estão.
- Prévia de cupom: classe `pp-cupom` no contêiner.
- Site de divulgação (`.pp-landing`).

A busca de pedidos segue em 18 px (`pp-busca-pedidos`).

## Tamanhos soltos que a regra global leva para a escala (22/12/2026)

| No código | Vira | Peso |
|---|---|---|
| `text-[8px]` a `text-[11.5px]` | 12 px (secundário) | como está |
| `text-[12.5px]` a `text-[15.5px]` | 13 px (texto) | como está |
| `text-xl`, `text-[20px]`, `text-[22px]` em número ou texto solto | 20 px (indicador) | 700 |
| `text-[26px]`, `text-[28px]`, `text-[34px]` | 30 px (total em destaque) | 700 |
| `text-base` e `text-lg` | 14 e 16 px | como está |
| `h2` com `text-xl` | 16 px | 600 |
| `h3` com `text-xl` | 14 px | 600 |
| `h2` a `h4` com `text-xs`, 10.5, 11 ou 12 px (rótulo) | 12 px | como está |
| `h2`/`h3` com `text-2xl` ou `text-3xl` | 20 px (título) | 700 |

Nome de produto, número de pedido e coluna de quadro não são título de seção: use
a classe `pp-titulo-item` (14 px). Título de página feito com `h2` usa `text-2xl`
(20 px); em tela nova, prefira `h1`.

Barra de topo de tela cheia do PDV usa
`h1` com a classe `pp-titulo-barra` (mesmo tamanho do `h2`).

Texto não pode sumir: no lugar de `truncate`, use `pp-cabe` (quebra a linha sem partir
palavra). `truncate` só quando o texto completo aparece em outro lugar da mesma tela.

Ficam de fora: teclas (`button`), o número da mesa do PDV
(classe `pp-mesa-numero`, 20 px), cupom e site de divulgação.
`font-display` é Manrope; `font-mono` e `font-data` são Inter.

### Retaguarda (Etapa 4, 24/12/2026)

- Cartão de indicador: `pp-cartao-valor` no cartão e `pp-valor-cartao` no número. O valor fica entre
  16 e 20 px conforme a largura do cartão e nunca parte ao meio.
- Linha com texto e botões: `flex-wrap` no pai e `min-w-0 flex-[1_1_10rem]` no texto. Sem espaço, o
  botão desce; o texto não some.
- Grade com muitas colunas só a partir de `2xl`: com o menu lateral aberto, 1024 a 1366 px é estreito.
- Gráficos do Dashboard: em cartão de até 460 px os rótulos do eixo alternam de altura (`dg-escada`).

### Cardápio do cliente (Etapa 5, 24/12/2026)

`src/styles/cardapio-premium.css` tem regras próprias, que **não** mudaram em 01/01/2027 (só a fonte dos títulos; revisão na etapa da tela): título de seção e
de categoria 18 px no celular e 20 px a partir de 640 px; nome de produto e subseção 16 px;
texto e botões 14 px; rótulos 13 px; apoio 12 px. A descrição do produto na lista mostra até
3 linhas; o texto completo aparece ao abrir o produto.

## Conforto por aparelho (28/12/2026)

`src/styles/conforto.css` ajusta a escala ao aparelho. O que decide é o **toque**
(`pointer: coarse`), não a largura: um iPad deitado tem largura de computador, mas é usado com o
dedo. Com mouse nada muda.

| | Computador | Tablet | Celular |
|---|---|---|---|
| Texto e tabela | 13 px | 14 px | 14 px |
| Apoio (mínimo) | 12 px | 13 px | 13 px |
| Rótulo | 12 px | 13 px | 13 px |
| Botão e menu | 13 px | 14 px | 14 px |
| Campo | 13 px | 16 px | 16 px |
| Título da página | 20 px | 21 px | 21 px |
| Área de toque | livre | 44 px | 44 px |

- `text-xs` e `text-sm` do Tailwind usam as variáveis da escala e crescem junto. Em tela nova,
  prefira essas classes a tamanhos escritos em px.
- A regra dos 44 px vale no painel (`.pp-admin-module`) e nas telas de venda e cozinha (`.pdv-toque`).
  Desenho próprio, como o quadro de calor, leva `pp-toque-livre`.
- Dica de atalho de teclado leva `pp-so-teclado` e some no toque.
- Fora: login (tamanhos de texto), site, cupom, impressão e painel de TV.
- Conferência: `node e2e/conforto-dispositivos.mjs` (telas reais com dados de exemplo, sem banco).

## Contraste (Etapa 6, 24/12/2026)

Texto precisa de 4,5:1 com o fundo (3:1 a partir de 24 px). `src/styles/contraste.css` escurece
só a letra; ícone, botão, fundo e borda seguem na cor da marca.

| Texto sobre fundo claro | Cor |
|---|---|
| Laranja (aviso, destaque) | `#012E46` (`--pp-laranja-texto`); cardápio do cliente ainda `#A84A05` |
| Verde (situação) | `#15803D` (`--pp-verde-texto`) |
| Cinza de apoio | `#5B6577` (`--pp-text-muted`) |
| Dica do campo | `#667085` (`--pp-dica-texto`) |
| Marrom do tablet | `#71655E` (`--client-text-muted`) |

Sobre fundo laranja a letra é azul-petróleo; sobre azul-petróleo, branca. A marca "PRIME" em
laranja sobre fundo escuro leva a classe `pp-marca` e não muda.
