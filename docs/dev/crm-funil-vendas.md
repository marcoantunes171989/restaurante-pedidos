# CRM — funil de vendas

Referência de produto: PipeRun (só as funções; código, textos e visual são do Pedido Prime).

## Parte 1 (branch `feat/crm-funil`)
- Tela: WhatsApp → CRM → aba **Funil de vendas** (`src/pages/admin/CrmFunilAdmin.jsx`, contas em `src/lib/crmFunil.js`).
- Banco: migration `331_crm_funil_vendas.sql` (4 tabelas `tab_crm_*`; acesso só por funções `app_crm_*` do gestor da loja).
- Quadro com arrastar; etapas com cor, chance de ganho e alerta de parado; valor; ganhar/perder com motivo;
  previsão de venda; até 10 funis por loja; modelos prontos (o de venda do Pedido Prime só para o super admin);
  atalho "Criar oportunidade" na ficha do contato.
- Prévia sem banco: `e2e/crm-app/index.html?aba=funil` (dados em `e2e/crm-app/funil-exemplo.js`).
- Estado: em HML desde 14/12 (migration 331 aplicada em HML). Testado logado em HML em 14/12; na PROD o CRM segue escondido.

## Parte 2 (rotina) — em HML e testada logada em 14/12 (migration `332_crm_rotina.sql`)
- Tarefas por oportunidade (data e tipo), aviso no cartão, na aba e no indicador "Tarefas para hoje".
- Histórico automático (trigger) com anotações; na ficha do contato, histórico pelo telefone.
- Tarefa automática ao entrar numa etapa (nada é enviado ao cliente).
- Sem a 332 o quadro segue funcionando e mostra "Tarefas indisponíveis".

## Ainda não feito
- Parte 3 (gestão): relatório de conversão por período, metas, formulário de captação da loja.
- Fora do escopo: assinatura eletrônica, comissões, telefonia, e-mail, propostas.
