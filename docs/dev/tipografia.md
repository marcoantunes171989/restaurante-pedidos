# Fonte global do sistema

Padrão pedido em 21/12/2026 e revisto em 24/12/2026 (h2 de 18 para 20 px, h3 de
16 para 18 px, h4 criado com 16 px, cabeçalho de tabela de 12 para 13 px). Fonte: **Inter**.

Para mudar um tamanho ou peso, edite as variáveis em
`src/styles/tipografia.css`.

| Elemento | Tamanho | Peso |
|---|---|---|
| Título principal da página (h1) | 24 px | 700 |
| Subtítulo (h2) | 20 px | 600 |
| Título de seção (h3) | 18 px | 600 |
| Subseção (h4) e nome de item (`pp-titulo-item`) | 16 px | 600 |
| Texto padrão | 14 px | 400 |
| Texto de formulários | 14 px (16 px no celular) | 400 |
| Labels | 13 px | 500 |
| Botões | 14 px (compacto 12 px) | 600 |
| Menus laterais | 14 px | 500 |
| Tabelas | 14 px (cabeçalho 13 px) | 400 (cabeçalho 600) |
| Informações secundárias e mínimo | 12 px | 400 |
| Indicadores e métricas | 24 a 30 px (no admin, 24) | 700 |

## Onde vale

Todas as telas do sistema: login, admin, PDV, Central do Caixa, cozinha,
tablet e cardápio.

## Exceção: tela de login (31/12/2026)

Layout aprovado pelo Marco em 31/12/2026, em `src/login/login.css`. No login (`.pp-login-shell`) os campos e
os botões usam **16 px**, o texto e os rótulos **15 px**, dicas, erros e avisos **14 px** e o título da etapa
**28 px**. A frase sobre a foto é marca, não texto corrido. Todo alvo de toque tem 44 px.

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
| `text-[12.5px]` a `text-[15.5px]` | 14 px (texto) | como está |
| `text-xl`, `text-[20px]`, `text-[22px]` em número ou texto solto | 24 px (indicador) | 700 |
| `text-[26px]`, `text-[28px]`, `text-[34px]` | 30 px (total em destaque) | 700 |
| `h2` com `text-xl` | 20 px | 600 |
| `h3` com `text-xl` | 18 px | 600 |
| `h2` a `h4` com `text-xs`, 10.5, 11 ou 12 px (rótulo) | 12 px | como está |
| `h2`/`h3` com `text-2xl` ou `text-3xl` | 24 px (título) | 700 |

Nome de produto, número de pedido e coluna de quadro não são título de seção: use
a classe `pp-titulo-item` (16 px). Título de página feito com `h2` usa `text-2xl`
(24 px); em tela nova, prefira `h1`.

No celular (até 640 px) o `h2` cai para 18 px. Barra de topo de tela cheia do PDV usa
`h1` com a classe `pp-titulo-barra` (mesmo tamanho do `h2`).

Texto não pode sumir: no lugar de `truncate`, use `pp-cabe` (quebra a linha sem partir
palavra). `truncate` só quando o texto completo aparece em outro lugar da mesma tela.

Ficam de fora: teclas (`button`), o número da mesa do PDV
(classe `pp-mesa-numero`, 20 px), cupom e site de divulgação.
Nenhuma tela escolhe família de fonte: tudo é Inter (`font-mono` e `font-display` também).

### Retaguarda (Etapa 4, 24/12/2026)

- Cartão de indicador: `pp-cartao-valor` no cartão e `pp-valor-cartao` no número. O valor fica entre
  18 e 24 px conforme a largura do cartão e nunca parte ao meio.
- Linha com texto e botões: `flex-wrap` no pai e `min-w-0 flex-[1_1_10rem]` no texto. Sem espaço, o
  botão desce; o texto não some.
- Grade com muitas colunas só a partir de `2xl`: com o menu lateral aberto, 1024 a 1366 px é estreito.
- Gráficos do Dashboard: em cartão de até 460 px os rótulos do eixo alternam de altura (`dg-escada`).

### Cardápio do cliente (Etapa 5, 24/12/2026)

`src/styles/cardapio-premium.css` tem regras próprias, na mesma escala: título de seção e
de categoria 18 px no celular e 20 px a partir de 640 px; nome de produto e subseção 16 px;
texto e botões 14 px; rótulos 13 px; apoio 12 px. A descrição do produto na lista mostra até
3 linhas; o texto completo aparece ao abrir o produto.

## Conforto por aparelho (28/12/2026)

`src/styles/conforto.css` ajusta a escala ao aparelho. O que decide é o **toque**
(`pointer: coarse`), não a largura: um iPad deitado tem largura de computador, mas é usado com o
dedo. Com mouse nada muda.

| | Computador | Tablet | Celular |
|---|---|---|---|
| Texto e tabela | 14 px | 15 px | 15 px |
| Apoio (mínimo) | 12 px | 13 px | 13 px |
| Rótulo | 13 px | 14 px | 14 px |
| Botão e menu | 14 px | 15 px | 15 px |
| Campo | 14 px | 16 px | 16 px |
| Título da página | 24 px | 24 px | 22 px |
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
| Verde (situação) | `#1F7A3D` (`--pp-verde-texto`) |
| Cinza de apoio | `#5B6577` (`--pp-text-muted`) |
| Dica do campo | `#667085` (`--pp-dica-texto`) |
| Marrom do tablet | `#71655E` (`--client-text-muted`) |

Sobre fundo laranja a letra é azul-petróleo; sobre azul-petróleo, branca. A marca "PRIME" em
laranja sobre fundo escuro leva a classe `pp-marca` e não muda.
