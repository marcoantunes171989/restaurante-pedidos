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

## Parte 3 (gestão) — em HML e testada em 14/12 (migration `333_crm_gestao.sql`)
- Relatório por período (criadas, ganhas, perdidas, conversão, tempo para ganhar; por motivo, origem e responsável).
- Meta do mês por funil (valor e quantidade).
- Formulário público `/contato/<código>` (`src/pages/CrmFormularioPublico.jsx`): desligado por padrão, com limite de
  envios, campo-isca e aceite obrigatório. Na PROD o CRM está escondido, então ninguém consegue ligá-lo lá.

## Fora do escopo
Assinatura eletrônica, comissões, telefonia, e-mail e propostas.

## Liberação para PROD (preparada em 14/12, não publicada)
Feito no commit desta seção: scripts 310–315, 320 e 331–333 marcados para PROD, blocos de desfazer conferidos,
trava de manutenção opcional (a PROD não tem a 144) e CRM visível também em `pedidoprime.com.br`.
A tela Captação ativa foi removida (411); a base de CNPJ é usada só pelo Funil de vendas.

Roteiro, sempre com ação do usuário:
1. Enviar este commit para `homologacao`. A partir daí ele entra no próximo **Atualizar Produção**.
2. Em HML, tela **Atualizar Produção**: conferir a lista e o ensaio do banco (migration 294) e executar.
   Vai junto tudo o que está em HML e ainda não em `main`, não só o CRM.
3. Publicar a função `whatsapp-evolution` na PROD (à parte). Sem ela, salvar e enviar no CRM Ativo/Passivo não funcionam.
4. Conferir logado na PROD: CRM Ativo, CRM Passivo e Funil de vendas.

Limite conhecido: a PROD não tem `pg_cron`, então a pesquisa de satisfação (314) não dispara sozinha lá.
