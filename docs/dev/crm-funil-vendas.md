# CRM — funil de vendas

Referência de produto: PipeRun (só as funções; código, textos e visual são do Pedido Prime).

## Parte 1 (branch `feat/crm-funil`)
- Tela: WhatsApp → CRM → aba **Funil de vendas** (`src/pages/admin/CrmFunilAdmin.jsx`, contas em `src/lib/crmFunil.js`).
- Banco: migration `331_crm_funil_vendas.sql` (4 tabelas `tab_crm_*`; acesso só por funções `app_crm_*` do gestor da loja).
- Quadro com arrastar; etapas com cor, chance de ganho e alerta de parado; valor; ganhar/perder com motivo;
  previsão de venda; até 10 funis por loja; modelos prontos (o de venda do Pedido Prime só para o super admin);
  atalho "Criar oportunidade" na ficha do contato.
- Prévia sem banco: `e2e/crm-app/index.html?aba=funil` (dados em `e2e/crm-app/funil-exemplo.js`).
- Estado: em HML desde 14/12 (migration 331 aplicada em HML). Falta conferência logada completa; na PROD o CRM segue escondido.

## Ainda não feito
- Parte 2 (rotina): tarefas de retorno com aviso, histórico do contato, ações automáticas por etapa.
- Parte 3 (gestão): relatório de conversão por período, metas, formulário de captação da loja.
- Fora do escopo: assinatura eletrônica, comissões, telefonia, e-mail, propostas.
