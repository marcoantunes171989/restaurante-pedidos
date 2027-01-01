# Operação: as telas (layout aprovado em 01/01/2027)

Permissões não mudaram. Única migration: 421 (impressora do setor), aplicada antes de publicar a tela. A Cozinha (KDS) ficou de fora e será revista à parte.

| Menu | Id | Arquivo |
|---|---|---|
| Mesas | `mesas` | `Mesas.jsx` |
| Comandas | `comandas-gestao` | `Comandas.jsx`, regras em `comandas.js`, `pdfDaComanda.js` |
| QR Code | `comandas` | `ComandasQr.jsx`, folha de impressão em `etiquetas.js` |
| Chamados | `chamados` | `Chamados.jsx`, contas em `chamados.js` |
| Setores de Produtos | `setores` | `Setores.jsx` |
| Impressoras (era Setor Impressoras) | `setor-impressoras` | `Impressoras.jsx` |
| Fila de impressão (era Impressões Setores) | `impressoes` | `FilaDeImpressao.jsx` |

Tudo em `src/pages/admin/operacao/`. Peças comuns: `Pecas.jsx`. Busca, exportação e carga aos poucos: `lista.js`. Estilo: `operacao.css`, por cima do Dashboard (`dp-`), de Resultados (`rs-`) e do WhatsApp (`wz-`).

## Regras
- **Ids não mudaram**: só o nome no menu. Permissões, planos e links salvos continuam valendo.
- **Números do topo filtram** a lista logo abaixo.
- **Detalhe ao lado** no computador; em tela estreita ocupa o lugar da lista, com Fechar.
- **Excel e PDF** levam o que está filtrado na tela.
- **Impressora de cada item**: a do produto tem prioridade; sem ela, a do setor (migration 421); sem as duas, a da categoria. Regra única em `src/lib/impressaoCozinha.js`.
- **Fila de impressão** conta como impressas as 80 mais recentes carregadas.
- **Uma tela chama a outra** por `irCom(id, pedido)` no `App.jsx` (mesa abre a comanda, WhatsApp abre o pedido).

Dados de exemplo para abrir as telas sem banco: `e2e/operacao-exemplo.js`.
