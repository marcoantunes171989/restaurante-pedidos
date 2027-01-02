# Resultados (antes "Relatórios", layout aprovado em 01/01/2027)

Dez telas com o mesmo desenho, sobre os pedidos já carregados: o número principal com um gráfico, "Em resumo", dois quadros e uma
tabela com busca, filtros, ordem, Excel e PDF. Abre em **30 dias**. Os ids e endereços continuam `relatorios` e `/admin/relatorios…`.

| Parte | Arquivo |
|---|---|
| Entrada, período e troca de tela | `src/app/RelatoriosAdmin.jsx` |
| A tela (cabeçalho, painel, tabela, fechamento) | `src/pages/admin/resultados/Resultados.jsx` |
| Cálculo de cada tela (puro, com testes) | `resultados/telas/*.js`, ligadas em `telas/index.js` |
| Período, comparação e pontos dos gráficos | `resultados/base.js` |
| Tabela com busca e exportação | `Pesquisa.jsx`, `useTabela.js`, `pesquisa.js` |
| Excel e PDF | `exportar.js` |
| O que abre ao escolher uma linha | `JanelasDaLinha.jsx`, `Detalhe.jsx` |
| Pagamentos e Movimentações (lidos do banco, migration 225) | `src/pages/admin/relatorios/` |

## Regras
- Tela nova: uma função `montarX(base)` no formato das outras, o id em `relatoriosNav.js`, o nome em `relatoriosMenu.js` e a linha em `MONTAR`.
- Coluna com `soExcel` só sai na planilha. `tipo` define como o valor aparece na tela e vai como número para o Excel.
- Excel e PDF levam **o que foi pesquisado** (busca, filtros e ordem), todas as linhas, com empresa, período e critérios.
- O PDF abre a janela de impressão do navegador ("Salvar como PDF"). "Baixar fechamento" é um Excel com uma folha por tela.
- Comparação: a mesma base do Dashboard e da Análise Gerencial (`baseDeComparacao`). Loja sem histórico completo não ganha comparação.
- Os gráficos de vendas e clientes mostram até 12 meses, qualquer que seja o período.
- Clientes: só compra paga, com nome ou telefone. "Sumiu" é quem está há mais de 30 dias sem comprar.
- Estoque: situação de agora; só saídas e vendas seguem o período. O sistema não registra perda com valor: a tela mostra "Custo do que vendeu".
- Aviso com "Ver" abre a lista já filtrada (`abrir: { aba, filtro }`), e some para quem não tem acesso à tela de destino.
- `Pesquisa.jsx`, `pesquisa.js`, `exportar.js` e `formatos.js` ficam em `src/components/painel/` e servem para as próximas telas do painel com pesquisa (produtos, clientes, financeiro).
- Satisfação: junta as respostas do cardápio (`tab_pesquisa_satisfacao`) e do WhatsApp (`tab_whatsapp_pesquisa`, uma nota só, contada como
  experiência geral). Abre em **Tudo**. Quem só comentou entra na lista como "Sem nota" e fica fora das médias. A tabela avisa quantas
  estão fora do período e quantas enviadas no WhatsApp ninguém respondeu.
