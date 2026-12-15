# CRM — Clientes (`/admin/crm`)

Tela em `src/pages/admin/CrmClientesAdmin.jsx` (saiu do `App.jsx` em 14/12/2026). Não confundir com o CRM do WhatsApp (`whatsapp-crm`).

Organização:
- Cabeçalho: Configurar, Exportar, Criar campanha.
- Período + 4 números (faturamento, ticket médio, clientes que compraram, recorrência).
- Aba **Clientes**: segmentos com contagem, busca, ordenação, filtros extras, lista paginada (20). O detalhe abre no `ModalCentral`.
- Aba **Oportunidades**: grupos acionáveis ("Ver clientes"), retenção e destaques.

Mudanças de comportamento: a visão "Ranking" virou a própria lista (coluna #); a ordenação "Clientes VIP" saiu (há o segmento VIP); "Resumo inteligente" e "Oportunidades identificadas" foram unidos.

Sem mudança de banco.

## Campanha pelo WhatsApp da loja (15/12/2026, migration 336)

Em "Criar campanha", além do envio um por um (wa.me), a campanha pode sair sozinha pela conexão da loja. Muda a regra anterior de "nada em massa" (aprovado pelo dono do projeto em 15/12/2026).

- **Quem recebe:** quem comprou na própria loja nos últimos 12 meses, não está "não contatar" e não recebeu campanha nos últimos 7 dias. O banco confere (`app_campanha_elegiveis`); a lista da tela não é aceita sozinha.
- **Saída:** o servidor põe "Para não receber mais, responda SAIR." em toda mensagem. O descadastro vale com e sem o 9 no telefone.
- **Limites:** 10 por dia na 1ª semana, 20 na 2ª, 30 depois; 1 a 3 min entre envios; 9h às 20h (Brasília).
- **Pausa sozinha:** WhatsApp desconectado, 3 falhas seguidas, ou mais de 8% de saídas depois de 15 envios (essa não retoma).
- **Falha não é reenviada** pela recuperação de mensagens (253).
- Uma campanha aberta por loja. Regras em `supabase/functions/whatsapp-evolution/campanha.js`.

**Para ligar num ambiente (nesta ordem, com autorização):** rodar a migration 336; publicar a função `whatsapp-evolution` a partir da `homologacao` atualizada; publicar o front. Sem os dois primeiros, a tela avisa que o envio automático não está disponível e o manual continua.

**Limites conhecidos:** um "SAIR" que chegue com o servidor fora do ar (recuperado depois) não descadastra sozinho; marque "não contatar" no CRM.
