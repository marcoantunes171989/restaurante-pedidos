# Validação ponta a ponta — "Agendar para depois" (04/12/2026)

Registro da validação real do agendamento de publicação (RELEASE-AUTO-06B),
depois de ligar o cron que faltava (migration 274).

## O que foi feito

1. Suíte de testes da área (680 testes) já passava 100%.
2. Diagnóstico: o executor (`/api/releases-executor`) existia, era seguro e
   testado, mas nada o chamava — faltava o cron.
3. Migration 274 (`pg_cron` + `pg_net`, segredo no Vault do Supabase)
   criada e aplicada em homologação; primeira tentativa de promoção para
   produção falhou (consulta de conferência quebrava sem `pg_cron` em
   PROD) — corrigida e repromovida com sucesso.
4. Confirmado por log real (`cron.job_run_details` + `net._http_response`):
   o cron chamou o executor e recebeu `200 {"ok":true,"result":"NO_DUE_RELEASE"}`.
5. Este arquivo é a mudança usada para testar um agendamento real de
   ponta a ponta pela tela "Atualizar Produção" (sem clique manual no
   horário marcado).

## Rollback

Nenhum — é só este documento. Removível a qualquer momento sem efeito em
código ou banco.
