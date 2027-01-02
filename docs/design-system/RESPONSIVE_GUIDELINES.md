# Tamanhos de tela

Uma tela só está pronta quando funciona em computador, notebook, tablet e celular. Reorganizar, não encolher.

| Aparelho | Largura | Comportamento |
|---|---|---|
| Computador | 1280 px ou mais | Menu fixo, grades e tabelas completas, detalhe ao lado |
| Notebook e tablet deitado | 1024 a 1279 px | Menu fixo ou recolhido, menos colunas |
| Tablet em pé | 640 a 1023 px | Menu por cima da tela, cartões em duas colunas, detalhe no lugar da lista |
| Celular | até 639 px | Barra inferior, uma coluna, filtros em lista de seleção, janela em tela cheia |

## Regras

- O **toque** decide letra e área de clique, não a largura: mínimo de 44 px e campo com letra de 16 px.
- Em quadro, prefira `@container`: com o menu aberto, 1024 a 1366 px é estreito.
- Grade com muitas colunas só a partir de 1536 px.
- O que fica preso ao rodapé usa `bottom-[var(--pp-barra-inferior,0px)]` e respeita `env(safe-area-inset-*)`.
- Linha com texto e botões quebra: `flex-wrap` no pai e `min-w-0` no texto.
- Rolagem lateral só dentro da tabela, nunca na página.

## Não pode acontecer

Elemento sobreposto, texto cortado, botão fora do alcance, formulário maior que a tela, menu cobrindo o conteúdo,
informação essencial escondida.

## Conferência

```bash
node e2e/conforto-dispositivos.mjs
E2E_TELAS=mesas,users E2E_APARELHOS=celular,tablet E2E_PRINTS=pasta node e2e/conforto-dispositivos.mjs
```

Abre as telas reais com dados de exemplo, sem banco. Tela nova entra na lista `TELAS` do arquivo. Ainda fora dela: PDV,
Funil de vendas, celular do garçom e Minha Empresa.
