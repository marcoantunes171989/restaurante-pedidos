# CRM — Clientes (`/admin/crm`)

Tela em `src/pages/admin/CrmClientesAdmin.jsx` (saiu do `App.jsx` em 14/12/2026). Não confundir com o CRM do WhatsApp (`whatsapp-crm`).

Organização:
- Cabeçalho: Configurar, Exportar, Criar campanha.
- Período + 4 números (faturamento, ticket médio, clientes que compraram, recorrência).
- Aba **Clientes**: segmentos com contagem, busca, ordenação, filtros extras, lista paginada (20). O detalhe abre no `ModalCentral`.
- Aba **Oportunidades**: grupos acionáveis ("Ver clientes"), retenção e destaques.

Mudanças de comportamento: a visão "Ranking" virou a própria lista (coluna #); a ordenação "Clientes VIP" saiu (há o segmento VIP); "Resumo inteligente" e "Oportunidades identificadas" foram unidos.

Sem mudança de banco.
