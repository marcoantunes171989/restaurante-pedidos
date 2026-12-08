# Admin: menu enxuto, tela Entregadores e relatório Canais

Branch `feat/admin-entregadores-relatorio` (a partir de `origin/homologacao` 9f3f2b1f). Sem migration nova.

## 1. Menu lateral
- Saíram do grupo **Operação**: "Operação Mobile" e "Acessos Operacionais" (duplicavam o PDV, sem uso).
- Só a entrada do menu saiu. Continuam funcionando:
  - `/operacional` (app do celular: garçom, entregador, perfis `op_managed`);
  - os acessos `op_*` / `op_managed` dos usuários (nada muda em `ids_acesso`);
  - as rotas `/admin/operacaomobile` e `/admin/acessosop` (link antigo não quebra).
- A busca "Buscar telas" é montada do próprio menu, então os dois itens somem dela também.

## 2. Tela Entregadores (Gestão → Entregadores)
Tudo calculado dos pedidos já carregados no admin (`orders`), em `src/lib/relatorios/analiseEntregas.js`:
- **Em rota agora**: despachados, sem código confirmado, não cancelados nem marcados entregues pelo caixa, últimas 24 h. Agrupado por entregador; (+) de cada entrega abre os produtos. "Na rua há 45 min ou mais" fica em laranja.
- **Desempenho por entregador**: filtro de período padrão do sistema + comparativo com o período anterior. Entregas, confirmadas, pedido→saída, rota média, total médio, valor. (+) do entregador abre os produtos somados e a lista das entregas (cada uma com o seu (+)). Exporta CSV.
- **Confirmar entrega com o código**: se o usuário logado está ligado a um entregador, aparecem as entregas dele com o campo do código (mesmo cartão do celular, `app_entrega_confirmar`, migration 292, 5 tentativas). Para os demais, o passo a passo.
- **Cadastro**: o componente de antes.
- O relatório da migration 295 (`app_relatorio_entregas`) deixou de ser usado pela tela (a função continua no banco). Motivo: período livre, comparativo e lista de entregas por entregador vêm dos pedidos já carregados.
- `dbParaPedido` agora traz `entregadorId` (coluna `entregador_id` da 289).

## 3. Relatórios → Canais (`/admin/relatorios/controle-por-canal`)
- `src/lib/relatorios/analiseCanais.js`: canais Entrega (delivery), WhatsApp, Balcão, Retirada, Externo · consumo no local, Mesa / QR Code, Outros.
- Pedidos e valor = vendas pagas (mesmo faturamento da Visão geral); cancelados e em aberto à parte.
- Indicadores com comparativo, participação no faturamento, tabela (cartões no celular), CSV e PDF (janela de impressão).

## Testes
- `src/lib/relatorios/analiseEntregas.test.js`, `analiseCanais.test.js`; contratos de navegação atualizados (8 relatórios).
- E2E no Chromium: `node e2e/entregadores-canais.mjs` (telas reais, banco falso, celular/tablet/computador). Prints: `E2E_PRINTS=pasta`.

## Escrita no banco
Nenhuma função nova grava em `tab_pedidos` (sem impacto no WFC-2/PDB).
