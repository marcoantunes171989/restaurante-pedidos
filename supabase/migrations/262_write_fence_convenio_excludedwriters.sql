-- ════════════════════════════════════════════════════════════
--  262 — Write fence (WFC-2): mais 5 escritores fora do escopo (Convênio).
--
--  Escopo-release: hml
--
--  Depende da 162/164/169/240/256 (probe), que são HML-only — por isso
--  esta migration também fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: as migrations 258-261 (Convênio: venda a prazo p/ empresa)
--  criam 5 RPCs novas (security definer) que gravam em tab_fechamento_convenio
--  e tab_lancamentos: app_convenio_gerar_fechamento, app_convenio_dar_baixa,
--  app_convenio_registrar_boleto, app_convenio_boleto_confirmar_pagamento e
--  app_convenio_titulo_vincular_nota. O teste estático do write fence
--  (tests/server/db-release-i2d1-write-fence.test.js) varre TODAS as
--  migrations via listMigrations() procurando funções que escrevem em
--  tabela de negócio e exige que cada uma esteja classificada no
--  manifesto (server/db-release-write-fence-manifest.js) — como entries,
--  coberta por tableTriggers, ou em excludedWriters. As 5 RPCs novas são
--  escritores de negócio fora do escopo do PDB-I2D1 hoje (mesmo domínio
--  caixa/fechamento de conta de app_fechar_conta, já excluído), então esta
--  migration estende excludedWriters com 5 entradas novas, todas com o
--  mesmo motivo já usado para app_fechar_conta:
--    { "name": "app_convenio_gerar_fechamento", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--    { "name": "app_convenio_dar_baixa", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--    { "name": "app_convenio_registrar_boleto", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--    { "name": "app_convenio_boleto_confirmar_pagamento", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--    { "name": "app_convenio_titulo_vincular_nota", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--
--  164 → 169 → 240 → 256 → 262 é uma cadeia de 5 gerações que se verificam
--  entre si (mesmo padrão que a 256 já usa sobre a 240: ESTENDE a
--  cadeia, nunca reescreve o passado). Só o literal do manifesto muda
--  (de 44 para 49 excludedWriters); o resto do corpo do probe é
--  idêntico ao da 256. Não afeta WRITE_FENCE_MANIFEST_HASH (que só
--  olha "entries": continuam as mesmas 79, nenhuma entry foi tocada).
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    4fe1b59161b0ff731ba4779ed16ae3e8  corpo do probe na 256 (literal anterior)
--    2e0dfbe90bde8ffa427b874898ee36d4  corpo desta migration (reaplicação idempotente)
--
--  Corpo final do probe: md5(prosrc) = 2e0dfbe90bde8ffa427b874898ee36d4
--  Manifesto WFC-2 após esta migration (computeManifestHash()):
--    c940690ba9a3e1ff611904e4afe2644e65ad4e4fbcbd8aa4934a805a2446a850
--  (hash igual ao da 256 — a função computeManifestHash() só considera
--  "entries", não "excludedWriters"; ver server/db-release-write-fence-
--  manifest.js.)
--
--  Ordem: requer 160/162 (app_assert_business_write_allowed), 164, 169,
--  240 e 256 (probe) e 258/259/260/261 (RPCs do Convênio já existentes).
--  Não altera tabelas, triggers, RLS, policies, pub_criar_pedido_v2 nem
--  qualquer outra função de negócio — só o corpo (read-only, STABLE) de
--  app_db_release_write_coverage_probe().
--
--  Reversível: função STABLE/read-only (o probe não muta nada) —
--  reverter é só reaplicar o CREATE OR REPLACE da migration 256 por
--  inteiro (corpo com md5(prosrc) = 4fe1b59161b0ff731ba4779ed16ae3e8), sem rodar nada desta
--  migration.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 256 (256_write_fence_disponibilidade_dias_produto.sql) por inteiro
-- ════════════════════════════════════════════════════════════

begin;

-- 0) Pré-condições + pré-imagem (fail-closed)
do $pre$
declare
  v_oid oid;
  v_md5 text;
begin
  if to_regprocedure('public.app_db_release_write_coverage_probe()') is null then
    raise exception 'migration 262: precheck — app_db_release_write_coverage_probe() ausente (aplique 162/164/169/240/256 antes)';
  end if;

  v_oid := to_regprocedure('public.app_db_release_write_coverage_probe()');
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 not in ('4fe1b59161b0ff731ba4779ed16ae3e8', '2e0dfbe90bde8ffa427b874898ee36d4') then
    raise exception 'migration 262: pré-imagem desconhecida do probe (md5 %) — fail-closed', v_md5;
  end if;

  -- As 5 RPCs do Convênio precisam já existir (migrations 258-261 as criam;
  -- esta migration só as classifica no manifesto do write fence).
  if to_regprocedure('public.app_convenio_gerar_fechamento(bigint, bigint[])') is null
     or to_regprocedure('public.app_convenio_dar_baixa(bigint)') is null
     or to_regprocedure('public.app_convenio_registrar_boleto(bigint, text, text, text, text, date)') is null
     or to_regprocedure('public.app_convenio_boleto_confirmar_pagamento(bigint)') is null
     or to_regprocedure('public.app_convenio_titulo_vincular_nota(bigint, uuid)') is null then
    raise exception 'migration 262: alguma RPC do Convênio ausente — aplique 258/259/260/261 antes';
  end if;
end;
$pre$;

-- 1) Probe WFC-2 — mesmo corpo da 256; SOMENTE o literal do manifesto muda
create or replace function public.app_db_release_write_coverage_probe()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_manifest constant jsonb := $manifest${"version":"WFC-2","entries":[{"id":"CORE:app_assert_business_write_allowed/2","kind":"CORE","name":"app_assert_business_write_allowed","signature":"uuid, text","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"f284b560cd4185e127f169b22c193a2b","origin":"160"},{"id":"CORE:app_assert_business_write_allowed_registry_callee_internal/0","kind":"CORE","name":"app_assert_business_write_allowed_registry_callee_internal","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"72bed2abe59d6b31ac78763a96d9625f","origin":"162"},{"id":"CORE:app_maintenance_business_write_registry_trigger/0","kind":"CORE","name":"app_maintenance_business_write_registry_trigger","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"7c30391e7791bf9f3a407e0d891b9eac","origin":"162"},{"id":"CORE:app_maintenance_business_write_trigger/0","kind":"CORE","name":"app_maintenance_business_write_trigger","signature":"","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"3a043468bb7a368f2136bcbf9fe112dd","origin":"144"},{"id":"CORE:app_maintenance_cutover_barrier_internal/1","kind":"CORE","name":"app_maintenance_cutover_barrier_internal","signature":"boolean","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"047ebd6b8c5f7c2d611078c79259bef7","origin":"155"},{"id":"CORE:app_maintenance_operation_begin_internal/1","kind":"CORE","name":"app_maintenance_operation_begin_internal","signature":"text","guard":"NONE","family":"GUARD_CORE","classification":"GUARD_CORE","guardStatement":null,"md5":"355a3ea0a38096fa6ae9f00291c189a6","origin":"155"},{"id":"RPC:app_admin_criar_usuario/3","kind":"RPC","name":"app_admin_criar_usuario","signature":"text, text, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"a270bf43df9ea5660a98de8abba9e3f2","origin":"162"},{"id":"RPC:app_admin_salvar_usuario/4","kind":"RPC","name":"app_admin_salvar_usuario","signature":"text, text, bigint, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"83c1e0bb81a8a9df219c839dc67f02d6","origin":"162"},{"id":"RPC:app_alternar_loja_usuarios/2","kind":"RPC","name":"app_alternar_loja_usuarios","signature":"bigint, boolean","guard":"PLAIN","family":"TENANT_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"2900ac2e5e3c3623faf9c22376f700b5","origin":"212"},{"id":"RPC:app_atualizar_categoria/2","kind":"RPC","name":"app_atualizar_categoria","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"4564c1f783c8de3dce412d429d67fd42","origin":"143"},{"id":"RPC:app_atualizar_cupom/13","kind":"RPC","name":"app_atualizar_cupom","signature":"bigint, text, text, text, numeric, numeric, integer, timestamptz, timestamptz, boolean, text, time, time","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"2c923c07d35459ae8a41fbd1011026b0","origin":"145"},{"id":"RPC:app_atualizar_loja/2","kind":"RPC","name":"app_atualizar_loja","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"29f7b088708a52db8a2fdd9a655efee0","origin":"212"},{"id":"RPC:app_atualizar_mesa/9","kind":"RPC","name":"app_atualizar_mesa","signature":"bigint, integer, text, integer, text, text, boolean, boolean, boolean","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"bc349c3460a1c9991b1c9d2c7108f265","origin":"143"},{"id":"RPC:app_atualizar_produto/2","kind":"RPC","name":"app_atualizar_produto","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"6935eab87ace6af2f0631cb67c9556d2","origin":"146"},{"id":"RPC:app_atualizar_produtos_fiscal_lote/3","kind":"RPC","name":"app_atualizar_produtos_fiscal_lote","signature":"bigint, bigint[], jsonb","guard":"PRE_EXISTING","family":"FISCAL_RULE_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"3c038ef5f93900dbe888c0fe77402c7e","origin":"146"},{"id":"RPC:app_baixar_estoque_produto/2","kind":"RPC","name":"app_baixar_estoque_produto","signature":"bigint, jsonb","guard":"PLAIN","family":"STOCK","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"8b653ed6b281a8b9f4bf50581ff16433","origin":"162"},{"id":"RPC:app_checkout_begin/2","kind":"RPC","name":"app_checkout_begin","signature":"bigint, text[]","guard":"REGISTRY_OPERATION","family":"OP_CHECKOUT","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"v_operation_id := public.app_maintenance_operation_begin_internal('checkout');","md5":"c396e77fe3fb05b882be9cda91811401","origin":"155"},{"id":"RPC:app_checkout_commit/2","kind":"RPC","name":"app_checkout_commit","signature":"uuid, jsonb","guard":"REGISTRY_OPERATION","family":"OP_CHECKOUT","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'checkout');","md5":"8353a2c135f9d2076bf8a8f5731a7439","origin":"152"},{"id":"RPC:app_criar_categoria/5","kind":"RPC","name":"app_criar_categoria","signature":"bigint, text, bigint, bigint, integer","guard":"CALLEE","family":"CATALOG_ONBOARDING_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"c88b836d176caaa3c8186e8bd1497a84","origin":"162"},{"id":"RPC:app_criar_cupom/13","kind":"RPC","name":"app_criar_cupom","signature":"bigint, text, text, text, numeric, numeric, integer, timestamptz, timestamptz, boolean, text, time, time","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"fd6fff60a3816cff99cb9a72fa779c70","origin":"145"},{"id":"RPC:app_criar_loja/7","kind":"RPC","name":"app_criar_loja","signature":"text, text, text, text, text, text, text","guard":"CALLEE","family":"TENANT_ONBOARDING_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"1aed5b7ef40319099b76a53bcfdc917e","origin":"162"},{"id":"RPC:app_criar_mesa/8","kind":"RPC","name":"app_criar_mesa","signature":"bigint, integer, text, integer, text, text, boolean, boolean","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"99f83d3cd5935b90e9fb7b1bbe21c3bd","origin":"143"},{"id":"RPC:app_criar_pedido/9","kind":"RPC","name":"app_criar_pedido","signature":"text, text, jsonb, text, text, text, text, numeric, bigint","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"951b9ccbbc24f4f4ce8baa50f7e2caa7","origin":"212"},{"id":"RPC:app_criar_produto/2","kind":"RPC","name":"app_criar_produto","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"103f40ade55e27a25ce0d2b5c549101f","origin":"146"},{"id":"RPC:app_criar_usuario/1","kind":"RPC","name":"app_criar_usuario","signature":"jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"7c4ec4a4e8968fe773fb9a0ae2d34cdd","origin":"162"},{"id":"RPC:app_definir_senha_hash/2","kind":"RPC","name":"app_definir_senha_hash","signature":"bigint, text","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"4b1072a507391470b9761ad131cbfbe5","origin":"162"},{"id":"RPC:app_dispositivo_registrar/8","kind":"RPC","name":"app_dispositivo_registrar","signature":"text, text, text, text, boolean, text, bigint, uuid","guard":"PRE_EXISTING","family":"MIG148_DEVICE_HEARTBEAT","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ce42c19bb024796cc6af1ab7cbe4113d","origin":"148"},{"id":"RPC:app_evento_acesso_excluir/1","kind":"RPC","name":"app_evento_acesso_excluir","signature":"uuid","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"5e9b50382301318fbc46021aa1686ce4","origin":"147"},{"id":"RPC:app_excluir_categoria/1","kind":"RPC","name":"app_excluir_categoria","signature":"bigint","guard":"PRE_EXISTING","family":"MIG143_ADMIN_ALLOWLIST","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"df52aada3d36ced72bbe5931485978ba","origin":"143"},{"id":"RPC:app_excluir_cupom/1","kind":"RPC","name":"app_excluir_cupom","signature":"bigint","guard":"PRE_EXISTING","family":"MIG145_CUPONS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"c5031f2f45466f0bf4f538f661fcd496","origin":"145"},{"id":"RPC:app_excluir_produto/1","kind":"RPC","name":"app_excluir_produto","signature":"bigint","guard":"PRE_EXISTING","family":"MIG146_PRODUTOS","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"b049cedd29a91b3ce4f057cc7e2dddb9","origin":"146"},{"id":"RPC:app_onboarding_criar_categoria/6","kind":"RPC","name":"app_onboarding_criar_categoria","signature":"uuid, bigint, text, bigint, bigint, integer","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"beb02949662d79032df0b1c7549e64b0","origin":"151"},{"id":"RPC:app_onboarding_criar_loja/7","kind":"RPC","name":"app_onboarding_criar_loja","signature":"text, text, text, text, text, text, text","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"v_operation_id := public.app_maintenance_operation_begin_internal('onboarding');","md5":"4f87f47a7bb03c01bd53c751505f5688","origin":"151"},{"id":"RPC:app_onboarding_salvar_emitente/3","kind":"RPC","name":"app_onboarding_salvar_emitente","signature":"uuid, bigint, jsonb","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"93c2c2e7956d1fa9599aab280d1b2cec","origin":"151"},{"id":"RPC:app_onboarding_seed_formas_pagamento/2","kind":"RPC","name":"app_onboarding_seed_formas_pagamento","signature":"uuid, bigint","guard":"REGISTRY_OPERATION","family":"OP_ONBOARDING","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(p_operation_id, 'onboarding');","md5":"9dc5c8b7c21112be1a188f187e2fc2e5","origin":"151"},{"id":"RPC:app_pedido_atualizar_cliente/3","kind":"RPC","name":"app_pedido_atualizar_cliente","signature":"text, text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"90ec8ecb342fb931f53981c495b4e2f8","origin":"162"},{"id":"RPC:app_pedido_atualizar_itens/2","kind":"RPC","name":"app_pedido_atualizar_itens","signature":"text, jsonb","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"47acf977c144403c1947a32f835e55d3","origin":"212"},{"id":"RPC:app_pedido_atualizar_status/3","kind":"RPC","name":"app_pedido_atualizar_status","signature":"text, text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"a43d6db649c0bcfc44c5b9f01d1e923a","origin":"212"},{"id":"RPC:app_pedido_marcar_pago/3","kind":"RPC","name":"app_pedido_marcar_pago","signature":"text, text, text","guard":"CALLEE","family":"INTERNAL_ORDER_CHECKOUT_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"2e71c98af4aacc298c7ddc9e1a945aca","origin":"212"},{"id":"RPC:app_pedido_marcar_setor_pronto/3","kind":"RPC","name":"app_pedido_marcar_setor_pronto","signature":"text, text, text[]","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ab9e85367c00dcc17dd3ee4ac25f6b98","origin":"162"},{"id":"RPC:app_pedido_solicitar_conta_mesa/2","kind":"RPC","name":"app_pedido_solicitar_conta_mesa","signature":"text, bigint","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"ec268594b4fa62642e1c0a9914b4e140","origin":"162"},{"id":"RPC:app_pedido_transferir_mesa/2","kind":"RPC","name":"app_pedido_transferir_mesa","signature":"text, text","guard":"PLAIN","family":"INTERNAL_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"dfe74cc09fc6ba11ce446270e8476cdb","origin":"212"},{"id":"RPC:app_registrar_pagamento_v2/11","kind":"RPC","name":"app_registrar_pagamento_v2","signature":"uuid, jsonb, numeric, bigint, text, text, bigint, bigint, numeric, jsonb, boolean","guard":"PLAIN","family":"PAYMENT","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"d4d9efe230d0277b4b47b6abc0b6ffe8","origin":"162"},{"id":"RPC:app_reservar_numero_nfce/1","kind":"RPC","name":"app_reservar_numero_nfce","signature":"bigint","guard":"PLAIN","family":"NFCE_EMISSION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"35a665ee68bfaa2f2ec65d36cb97790e","origin":"162"},{"id":"RPC:app_salvar_funcionamento_loja/2","kind":"RPC","name":"app_salvar_funcionamento_loja","signature":"bigint, jsonb","guard":"PRE_EXISTING","family":"MIG147_ADMIN_FINAL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"f6713d798f38109ee94413b4500c0208","origin":"147"},{"id":"RPC:app_salvar_usuario/2","kind":"RPC","name":"app_salvar_usuario","signature":"bigint, jsonb","guard":"PLAIN","family":"USER_ADMIN_MUTATION","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"078701cc6c89d30c7a4b6a945dc5d43f","origin":"162"},{"id":"RPC:cupom_consumir/7","kind":"RPC","name":"cupom_consumir","signature":"bigint, bigint, numeric, numeric, text, text[], text","guard":"PLAIN","family":"COUPON","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"c54b40d0b7407eef293f1d384755a0bf","origin":"212"},{"id":"RPC:cupom_consumir/8","kind":"RPC","name":"cupom_consumir","signature":"bigint, bigint, numeric, numeric, text, text[], text, text","guard":"CALLEE","family":"COUPON_CHECKOUT_CALLEE","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed_registry_callee_internal();","md5":"45e42245894275f8baa43844f23b86a5","origin":"212"},{"id":"RPC:pub_criar_pedido/11","kind":"RPC","name":"pub_criar_pedido","signature":"bigint, text, text, text, text, jsonb, text, text, integer, bigint, numeric","guard":"PLAIN","family":"PUBLIC_ORDER_LEGACY_071","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"10380c3068fe6794469840bf01fd1008","origin":"162"},{"id":"RPC:pub_criar_pedido_v2/12","kind":"RPC","name":"pub_criar_pedido_v2","signature":"bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text","guard":"PLAIN","family":"PUBLIC_ORDER","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"7006fcddd1208c6a367269406296ccc7","origin":"169"},{"id":"RPC:pub_solicitar_conta/2","kind":"RPC","name":"pub_solicitar_conta","signature":"bigint, text","guard":"PLAIN","family":"PUBLIC_ORDER_BILL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"9902d71e9d7cb17eeb74d2f5fb2d1def","origin":"162"},{"id":"RPC:pub_solicitar_conta/3","kind":"RPC","name":"pub_solicitar_conta","signature":"bigint, text, boolean","guard":"PLAIN","family":"PUBLIC_ORDER_BILL","classification":"FENCE_GUARD_REQUIRED","guardStatement":"perform public.app_assert_business_write_allowed(null, null);","md5":"222adbfa71b6b375e444c88183f75e0a","origin":"162"},{"id":"TABLE:fiscal_catalogo_cest","kind":"TABLE","table":"fiscal_catalogo_cest","trigger":"aaa_maintenance_guard_fiscal_catalogo_cest","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cfop","kind":"TABLE","table":"fiscal_catalogo_cfop","trigger":"aaa_maintenance_guard_fiscal_catalogo_cfop","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_csosn","kind":"TABLE","table":"fiscal_catalogo_csosn","trigger":"aaa_maintenance_guard_fiscal_catalogo_csosn","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_cofins","kind":"TABLE","table":"fiscal_catalogo_cst_cofins","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_cofins","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_icms","kind":"TABLE","table":"fiscal_catalogo_cst_icms","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_icms","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_cst_pis","kind":"TABLE","table":"fiscal_catalogo_cst_pis","trigger":"aaa_maintenance_guard_fiscal_catalogo_cst_pis","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_catalogo_ncm","kind":"TABLE","table":"fiscal_catalogo_ncm","trigger":"aaa_maintenance_guard_fiscal_catalogo_ncm","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_regra","kind":"TABLE","table":"fiscal_regra","trigger":"aaa_maintenance_guard_fiscal_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_regra_versao","kind":"TABLE","table":"fiscal_regra_versao","trigger":"aaa_maintenance_guard_fiscal_regra_versao","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_template","kind":"TABLE","table":"fiscal_template","trigger":"aaa_maintenance_guard_fiscal_template","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:fiscal_template_regra","kind":"TABLE","table":"fiscal_template_regra","trigger":"aaa_maintenance_guard_fiscal_template_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_emitente","kind":"TABLE","table":"loja_fiscal_emitente","trigger":"aaa_maintenance_guard_loja_fiscal_emitente","triggerFunction":"app_maintenance_business_write_registry_trigger","family":"TABLE_TRIGGER_162_REGISTRY_AWARE","classification":"FENCE_GUARD_PLUS_OPERATION_REGISTRY_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_nfce","kind":"TABLE","table":"loja_fiscal_nfce","trigger":"aaa_maintenance_guard_loja_fiscal_nfce","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:loja_fiscal_regra","kind":"TABLE","table":"loja_fiscal_regra","trigger":"aaa_maintenance_guard_loja_fiscal_regra","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_alocacoes","kind":"TABLE","table":"pagamento_alocacoes","trigger":"aaa_maintenance_guard_pagamento_alocacoes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_eventos","kind":"TABLE","table":"pagamento_eventos","trigger":"aaa_maintenance_guard_pagamento_eventos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:pagamento_transacoes","kind":"TABLE","table":"pagamento_transacoes","trigger":"aaa_maintenance_guard_pagamento_transacoes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_cargos","kind":"TABLE","table":"tab_cargos","trigger":"aaa_maintenance_guard_tab_cargos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_chamados","kind":"TABLE","table":"tab_chamados","trigger":"aaa_maintenance_guard_tab_chamados","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_clientes","kind":"TABLE","table":"tab_clientes","trigger":"aaa_maintenance_guard_tab_clientes","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_dispositivos","kind":"TABLE","table":"tab_dispositivos","trigger":"aaa_maintenance_guard_tab_dispositivos","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_dispositivos_bloqueados","kind":"TABLE","table":"tab_dispositivos_bloqueados","trigger":"aaa_maintenance_guard_tab_dispositivos_bloqueados","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_grupos_opcoes","kind":"TABLE","table":"tab_grupos_opcoes","trigger":"aaa_maintenance_guard_tab_grupos_opcoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"},{"id":"TABLE:tab_leads","kind":"TABLE","table":"tab_leads","trigger":"aaa_maintenance_guard_tab_leads","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_opcoes","kind":"TABLE","table":"tab_opcoes","trigger":"aaa_maintenance_guard_tab_opcoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"},{"id":"TABLE:tab_pesquisa_satisfacao","kind":"TABLE","table":"tab_pesquisa_satisfacao","trigger":"aaa_maintenance_guard_tab_pesquisa_satisfacao","triggerFunction":"app_maintenance_business_write_trigger","family":"TABLE_TRIGGER_162","classification":"FENCE_GUARD_REQUIRED","origin":"162"},{"id":"TABLE:tab_promocoes","kind":"TABLE","table":"tab_promocoes","trigger":"aaa_maintenance_guard_tab_promocoes","triggerFunction":"app_maintenance_business_write_trigger","family":"MIG144_TABLE_TRIGGERS","classification":"FENCE_GUARD_REQUIRED","origin":"144"}],"registry":[{"type":"CHECKOUT","members":["RPC:app_checkout_begin/2","RPC:app_checkout_commit/2","CORE:app_maintenance_operation_begin_internal/1"]},{"type":"ONBOARDING","members":["RPC:app_onboarding_criar_loja/7","RPC:app_onboarding_criar_categoria/6","RPC:app_onboarding_seed_formas_pagamento/2","RPC:app_onboarding_salvar_emitente/3","CORE:app_maintenance_operation_begin_internal/1"]}],"excludedTables":["tab_user_sessions","tab_access_events","tab_access_page_stays"],"excludedWriters":[{"name":"seed_demo_empresa","reason":"SEED_DEMO_SECURITY_INVOKER_SEM_PRIVILEGIO_DIRETO"},{"name":"seed_demo_produto","reason":"SEED_DEMO_SECURITY_INVOKER_SEM_PRIVILEGIO_DIRETO"},{"name":"app_sistema_manutencao_ligar","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_sistema_manutencao_desligar","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_release_migration_apply","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_release_migration_rollback","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_release_manutencao_ligar","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_release_manutencao_desligar","reason":"RELEASE_CONTROL_PLANE_SELF_REFERENCIAL"},{"name":"app_fiscal_salvar_config_venda","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_salvar_serie","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_reservar_documento","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_descartar_documento","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_credencial_registrar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_credencial_revogar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_documento_registrar_resultado","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_evento_registrar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_contingencia_salvar_xml","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_contingencia_abrir","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_contingencia_registrar_epec","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_documento_salvar_dados","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_documento_refazer","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_ibpt_importar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_documento_renovar_dh_emissao","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_documento_manutencao_salvar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_inutilizacao_registrar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_conferencia_registrar","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_lancamento_da_nota","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_lancar_financeiro","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_salvar_ibscbs_sn","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fiscal_salvar_entrega_nfce","reason":"FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_venda_caixa_registrar","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_salvar_parametros_caixa","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_fechar_conta","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pp_baixar_estoque_da_venda","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pp_registrar_venda","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pp_estoque_registrar_alteracao","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_estoque_ajustar","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_venda_estornar","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pontos_lancar","reason":"FIDELIDADE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pp_expirar_cliente","reason":"FIDELIDADE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_pp_pontos_depois","reason":"FIDELIDADE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"pub_criar_pedido_entrega","reason":"PEDIDO_ENTREGA_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_limite_publico","reason":"RATE_LIMIT_INTERNO_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_atualizar_disponibilidade_dias","reason":"PRODUTO_DISPONIBILIDADE_DIAS_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_convenio_gerar_fechamento","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_convenio_dar_baixa","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_convenio_registrar_boleto","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_convenio_boleto_confirmar_pagamento","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"},{"name":"app_convenio_titulo_vincular_nota","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"}]}$manifest$::jsonb;
  v_entry jsonb;
  v_reg jsonb;
  v_id text;
  v_kind text;
  v_name text;
  v_member text;
  v_oid oid;
  v_src text;
  v_norm text;
  v_prefix text;
  v_secdef boolean;
  v_config text[];
  v_owner text;
  v_guard_stmt text;
  v_overloads integer;
  v_expected_overloads integer;
  v_reason text;
  v_missing jsonb := '[]'::jsonb;
  v_unverified jsonb := '[]'::jsonb;
  v_bypass jsonb := '[]'::jsonb;
  v_reg_required jsonb := '[]'::jsonb;
  v_reg_verified jsonb := '[]'::jsonb;
  v_reg_ok boolean;
  v_verified_ids text[] := array[]::text[];
  v_manifest_oids oid[] := array[]::oid[];
  v_required_count integer := 0;
  v_verified_count integer := 0;
  v_tables text[];
  v_written text[];
  v_guarded_tables text[];
  v_dml_re text;
  v_dml_first_re constant text := '\m(?:insert\s+into|delete\s+from)\s+(?!(?:public\.)?(?:app_maintenance_|app_checkout_operation_))[a-z0-9_.]+|\mupdate\s+(?!(?:public\.)?(?:app_maintenance_|app_checkout_operation_))[a-z0-9_.]+\s+set\M';
  v_p record;
  v_t record;
  v_trig record;
  v_role text;
  v_guarded boolean;
  v_can_write boolean;
  v_can_truncate boolean;
  v_exposed boolean;
  v_role_oid oid;
  v_hash text;
  v_persistence jsonb;
  v_inventory_complete boolean := true;
  v_new_events text[] := array[
    'DB_EXECUTION_CLAIMED', 'DB_LOCK_ACQUIRED', 'DB_LOCK_RELEASED', 'DB_WRITE_FENCE_VERIFIED',
    'DB_MIGRATION_FAILED', 'DB_MIGRATION_AMBIGUOUS', 'DB_SMOKE_PASSED', 'DB_SMOKE_FAILED',
    'DB_EXECUTOR_HEARTBEAT_STALE', 'DB_EXECUTION_RECONCILED', 'DB_MAINTENANCE_PHASE_CHANGED'
  ];
begin
  -- ── manifesto: hash determinístico (ordem C, independente de collation) ──
  select encode(
           sha256(convert_to(
             (v_manifest ->> 'version') || E'\n' || coalesce(string_agg(x.line, E'\n' order by x.id collate "C"), ''),
             'UTF8'
           )),
           'hex'
         )
    into v_hash
  from (
    select
      e ->> 'id' as id,
      concat_ws(
        '|',
        e ->> 'id',
        e ->> 'kind',
        coalesce(e ->> 'name', e ->> 'table'),
        coalesce(e ->> 'signature', ''),
        coalesce(e ->> 'trigger', ''),
        coalesce(e ->> 'md5', '')
      ) as line
    from jsonb_array_elements(v_manifest -> 'entries') as e
  ) as x;

  -- ── entradas requeridas ──
  for v_entry in select value from jsonb_array_elements(v_manifest -> 'entries')
  loop
    v_required_count := v_required_count + 1;
    v_id := v_entry ->> 'id';
    v_kind := v_entry ->> 'kind';
    v_reason := null;

    if v_kind in ('RPC', 'CORE') then
      v_name := v_entry ->> 'name';
      v_oid := to_regprocedure('public.' || v_name || '(' || (v_entry ->> 'signature') || ')');
      if v_oid is null then
        v_missing := v_missing || jsonb_build_array(v_id);
        continue;
      end if;
      v_manifest_oids := v_manifest_oids || v_oid;

      select p.prosrc, p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner)
        into v_src, v_secdef, v_config, v_owner
      from pg_proc as p
      where p.oid = v_oid;

      select count(*) into v_overloads
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = v_name;

      select count(*) into v_expected_overloads
      from jsonb_array_elements(v_manifest -> 'entries') as x
      where x ->> 'name' = v_name and x ->> 'kind' in ('RPC', 'CORE');

      v_norm := regexp_replace(
        regexp_replace(
          regexp_replace(lower(replace(v_src, E'\r', '')), '/\*.*?\*/', ' ', 'g'),
          '--[^\n]*', ' ', 'g'
        ),
        '\s+', ' ', 'g'
      );

      if not coalesce(v_secdef, false) then
        v_reason := 'NOT_SECURITY_DEFINER';
      elsif v_owner is distinct from 'postgres' then
        v_reason := 'OWNER_DRIFT';
      elsif v_config is null or not exists (select 1 from unnest(v_config) as c where c like 'search_path=%') then
        v_reason := 'SEARCH_PATH_MISSING';
      elsif v_overloads is distinct from v_expected_overloads then
        v_reason := 'OVERLOAD_DRIFT';
      elsif md5(replace(v_src, E'\r', '')) is distinct from (v_entry ->> 'md5') then
        v_reason := 'BODY_DRIFT';
      elsif v_kind = 'RPC' then
        v_guard_stmt := lower(v_entry ->> 'guardStatement');
        if v_guard_stmt is null or v_guard_stmt = '' or position(v_guard_stmt in v_norm) = 0 then
          v_reason := 'GUARD_ABSENT';
        else
          v_prefix := split_part(v_norm, v_guard_stmt, 1);
          if v_prefix ~ v_dml_first_re then
            v_reason := 'GUARD_AFTER_MUTATION';
          end if;
        end if;
      end if;

    elsif v_kind = 'TABLE' then
      v_name := v_entry ->> 'table';
      v_oid := to_regclass('public.' || v_name);
      if v_oid is null then
        v_missing := v_missing || jsonb_build_array(v_id);
        continue;
      end if;
      select t.tgenabled, t.tgtype, t.tgfoid
        into v_trig
      from pg_trigger as t
      where t.tgrelid = v_oid
        and t.tgname = (v_entry ->> 'trigger')
        and not t.tgisinternal;
      if not found then
        v_reason := 'TRIGGER_ABSENT';
      elsif v_trig.tgenabled not in ('O', 'A')
         or (v_trig.tgtype & 1) <> 0
         or (v_trig.tgtype & 2) <> 2
         or (v_trig.tgtype & 4) <> 4
         or (v_trig.tgtype & 8) <> 8
         or (v_trig.tgtype & 16) <> 16 then
        v_reason := 'TRIGGER_NOT_BEFORE_STATEMENT_IUD';
      elsif v_trig.tgfoid is distinct from (to_regprocedure('public.' || (v_entry ->> 'triggerFunction') || '()'))::oid then
        v_reason := 'TRIGGER_FUNCTION_DRIFT';
      end if;
    else
      v_reason := 'KIND_UNKNOWN';
    end if;

    if v_reason is null then
      v_verified_count := v_verified_count + 1;
      v_verified_ids := v_verified_ids || v_id;
    else
      v_unverified := v_unverified || jsonb_build_array(v_id || ':' || v_reason);
    end if;
  end loop;

  -- ── cobertura do Operation Registry ──
  select p.prosrc into v_src
  from pg_proc as p
  where p.oid = to_regprocedure('public.app_maintenance_operation_begin_internal(text)');

  for v_reg in select value from jsonb_array_elements(v_manifest -> 'registry')
  loop
    v_reg_required := v_reg_required || jsonb_build_array(v_reg ->> 'type');
    v_reg_ok := v_src is not null
      and position(('''' || (v_reg ->> 'type') || '''') in v_src) > 0;
    for v_member in select value from jsonb_array_elements_text(v_reg -> 'members')
    loop
      if not (v_member = any (v_verified_ids)) then
        v_reg_ok := false;
      end if;
    end loop;
    if v_reg_ok then
      v_reg_verified := v_reg_verified || jsonb_build_array(v_reg ->> 'type');
    end if;
  end loop;

  -- ── inventário derivado do CATÁLOGO: tabelas de negócio ──
  select array_agg(c.relname::text order by c.relname::text)
    into v_tables
  from pg_class as c
  join pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and c.relname !~ '^(app_db_release_|app_backup_runs|app_schema_validation_results|app_maintenance_|app_release_|app_active_sessions|app_checkout_operation_)'
    and c.relname not in (
      select value from jsonb_array_elements_text(v_manifest -> 'excludedTables')
    );

  if v_tables is null or coalesce(array_length(v_tables, 1), 0) = 0 then
    v_inventory_complete := false;
    v_unverified := v_unverified || jsonb_build_array('INVENTORY:NO_BUSINESS_TABLES_FOUND');
  else
    v_dml_re := '\m(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?)\s+(?:only\s+)?(?:public\.)?"?('
      || array_to_string(v_tables, '|') || ')"?\M';

    -- tabelas com trigger de write fence habilitado (statement-level, BEFORE I/U/D)
    select coalesce(array_agg(distinct c.relname::text), array[]::text[])
      into v_guarded_tables
    from pg_trigger as t
    join pg_class as c on c.oid = t.tgrelid
    join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and not t.tgisinternal
      and t.tgenabled in ('O', 'A')
      and (t.tgtype & 1) = 0
      and (t.tgtype & 2) = 2
      and (t.tgtype & 4) = 4
      and (t.tgtype & 8) = 8
      and (t.tgtype & 16) = 16
      and t.tgfoid in (
        (to_regprocedure('public.app_maintenance_business_write_trigger()'))::oid,
        (to_regprocedure('public.app_maintenance_business_write_registry_trigger()'))::oid
      );

    -- funções executáveis por anon/authenticated que escrevem em tabela de negócio
    for v_p in
      select p.oid as oid, p.proname::text as proname,
             pg_get_function_identity_arguments(p.oid) as args, p.prosrc as prosrc
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prokind = 'f'
        and p.prorettype <> 'pg_catalog.trigger'::regtype
        and (
          has_function_privilege('anon', p.oid, 'EXECUTE')
          or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        )
    loop
      v_norm := lower(regexp_replace(replace(v_p.prosrc, E'\r', ''), '--[^\n]*', '', 'g'));
      if (v_norm ~ v_dml_re)
         or (v_norm ~ '\mexecute\M' and v_norm ~ '\m(insert|update|delete)\M') then
        select array_agg(distinct x[1]) into v_written
        from regexp_matches(v_norm, v_dml_re, 'g') as t(x);

        if not (v_p.oid = any (v_manifest_oids))
           and not (v_written is not null and v_written <@ v_guarded_tables)
           and not exists (
             select 1
             from jsonb_array_elements(v_manifest -> 'excludedWriters') as x
             where x ->> 'name' = v_p.proname
           ) then
          v_inventory_complete := false;
          v_unverified := v_unverified || jsonb_build_array(
            'UNCLASSIFIED_WRITER:' || v_p.proname || '(' || v_p.args || ')'
          );
        end if;
      end if;
    end loop;

    -- ── exposição de escrita DIRETA em tabela por anon/authenticated ──
    for v_t in
      select c.oid as oid, c.relname::text as relname, c.relrowsecurity as rls
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and c.relname::text = any (v_tables)
      order by c.relname::text
    loop
      v_guarded := exists (
        select 1
        from pg_trigger as t
        where t.tgrelid = v_t.oid
          and not t.tgisinternal
          and t.tgenabled in ('O', 'A')
          and (t.tgtype & 1) = 0
          and (t.tgtype & 2) = 2
          and (t.tgtype & 4) = 4
          and (t.tgtype & 8) = 8
          and (t.tgtype & 16) = 16
          and t.tgfoid in (
            (to_regprocedure('public.app_maintenance_business_write_trigger()'))::oid,
            (to_regprocedure('public.app_maintenance_business_write_registry_trigger()'))::oid
          )
      );

      foreach v_role in array array['anon', 'authenticated']
      loop
        v_can_truncate := has_table_privilege(v_role, v_t.oid, 'TRUNCATE');
        v_can_write := has_table_privilege(v_role, v_t.oid, 'INSERT')
          or has_table_privilege(v_role, v_t.oid, 'UPDATE')
          or has_table_privilege(v_role, v_t.oid, 'DELETE')
          or has_any_column_privilege(v_role, v_t.oid, 'INSERT')
          or has_any_column_privilege(v_role, v_t.oid, 'UPDATE');

        if v_can_truncate then
          v_bypass := v_bypass || jsonb_build_array(
            jsonb_build_object('table', v_t.relname, 'role', v_role, 'mode', 'TRUNCATE_PRIVILEGE')
          );
        elsif v_can_write and not v_guarded then
          select r.oid into v_role_oid from pg_roles as r where r.rolname = v_role;
          v_exposed := (not v_t.rls)
            or exists (
              select 1
              from pg_policy as pol
              where pol.polrelid = v_t.oid
                and pol.polcmd in ('*', 'a', 'w', 'd')
                and (pol.polroles = '{0}'::oid[] or v_role_oid = any (pol.polroles))
            );
          if v_exposed then
            v_bypass := v_bypass || jsonb_build_array(
              jsonb_build_object(
                'table', v_t.relname,
                'role', v_role,
                'mode', case when v_t.rls then 'RLS_POLICY_ALLOWS_WRITE' else 'NO_RLS' end
              )
            );
          end if;
        end if;
      end loop;
    end loop;
  end if;

  -- ── evidência de persistência (mapeia PERSISTENCE_GAPS do I2C2; true = gap aberto) ──
  v_persistence := jsonb_build_object(
    'LEASE_GENERATION_NOT_PERSISTED',
      coalesce(not exists (
        select 1 from pg_attribute as a
        where a.attrelid = to_regclass('public.app_db_release_executions')
          and a.attname = 'lease_generation' and not a.attisdropped and a.attnotnull
      ), true),
    'ACTIVE_EXECUTION_UNIQUENESS_NOT_ENFORCED',
      coalesce(not exists (
        select 1
        from pg_index as i
        join pg_class as ic on ic.oid = i.indexrelid
        where i.indrelid = to_regclass('public.app_db_release_executions')
          and ic.relname = 'app_db_release_executions_active_target_uidx'
          and i.indisunique and i.indisvalid and i.indpred is not null
      ), true),
    'PLAN_CORRELATION_UNIQUENESS_NOT_ENFORCED',
      coalesce(not exists (
        select 1 from pg_constraint as c
        where c.conrelid = to_regclass('public.app_db_release_executions')
          and c.conname = 'app_db_release_executions_plan_correlation_uidx'
          and c.contype = 'u'
      ), true),
    'AUDIT_TAXONOMY_INCOMPLETE',
      coalesce(not (
        select bool_and(position(('''' || ev || '''') in d.def) > 0)
        from unnest(v_new_events) as ev,
             (select pg_get_constraintdef(c.oid) as def
              from pg_constraint as c
              where c.conrelid = to_regclass('public.app_maintenance_events')
                and c.conname = 'app_maintenance_events_event_type_check') as d
      ), true),
    'MAINTENANCE_DB_EDGE_RPCS_MISSING',
      (
        to_regprocedure('public.app_maintenance_db_orchestration_transition(uuid, text, bigint, text, integer, text, uuid, text, text, jsonb)') is null
        or to_regprocedure('public.app_maintenance_db_orchestration_abort_to_normal(uuid, text, bigint, integer, uuid, text, text, jsonb)') is null
      ),
    'LOGIN_GATE_WRITER_MISSING',
      (
        to_regprocedure('public.app_maintenance_db_orchestration_login_gate(uuid, text, bigint, integer, text, uuid, text, text, jsonb)') is null
        or not exists (
          select 1 from pg_trigger as t
          where t.tgrelid = to_regclass('public.app_maintenance_state')
            and t.tgname = 'app_maintenance_login_gate_guard_trg'
            and not t.tgisinternal and t.tgenabled in ('O', 'A')
        )
      ),
    'DB_BINDING_RPC_MISSING',
      (to_regprocedure('public.app_maintenance_db_orchestration_start(uuid, text, bigint, integer, uuid, text, uuid, text, text, jsonb)') is null),
    'REOPEN_GUARD_FOR_DB_BINDING_MISSING',
      coalesce(not (
        exists (
          select 1 from pg_proc as p
          where p.oid = to_regprocedure('public.app_maintenance_orchestration_binding_guard()')
            and position('DB_BINDING_RELEASE_UNSAFE' in p.prosrc) > 0
        )
        and exists (
          select 1 from pg_trigger as t
          where t.tgrelid = to_regclass('public.app_maintenance_state')
            and t.tgname = 'app_maintenance_orchestration_binding_guard_trg'
            and not t.tgisinternal and t.tgenabled in ('O', 'A')
        )
      ), true)
  );

  return jsonb_build_object(
    'manifestVersion', v_manifest ->> 'version',
    'manifestHash', v_hash,
    'inventoryComplete', v_inventory_complete,
    'requiredPathCount', v_required_count,
    'verifiedPathCount', v_verified_count,
    'missingPaths', v_missing,
    'unverifiedPaths', v_unverified,
    'directWriteBypasses', v_bypass,
    'registryCoverage', jsonb_build_object(
      'required', v_reg_required,
      'verified', v_reg_verified,
      'complete', (jsonb_array_length(v_reg_required) > 0 and v_reg_required = v_reg_verified)
    ),
    'persistence', v_persistence,
    'evaluatedAt', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
end;
$$;


comment on function public.app_db_release_write_coverage_probe() is
  'RPC server-only, READ-ONLY (STABLE). Prova de cobertura do write fence derivada do catálogo (pg_proc/pg_trigger/pg_class/pg_policy/privilégios): assinatura, SECURITY DEFINER, owner, search_path, fingerprint md5 do corpo, sentinela do guard ANTES da primeira mutação, triggers de tabela, cobertura do registry, funções escritoras NÃO classificadas e privilégio de escrita direta de anon/authenticated. manifestVersion + manifestHash deterministicos; qualquer drift => incompleto. Literal atualizado pela migration 262 (mais 5 excludedWriters classificados: as RPCs do Convênio, das migrations 258-261; ver cabeçalho desta migration).';

revoke all on function public.app_db_release_write_coverage_probe() from public, anon, authenticated, service_role;
grant execute on function public.app_db_release_write_coverage_probe() to service_role;
alter function public.app_db_release_write_coverage_probe() owner to postgres;

-- 2) POSTCHECK fail-closed
do $$
declare
  v_probe jsonb;
  v_reason text;
begin
  v_probe := public.app_db_release_write_coverage_probe();
  if v_probe ->> 'manifestVersion' is distinct from 'WFC-2' then
    raise exception 'postcheck 262: manifestVersion inesperado (%).', v_probe ->> 'manifestVersion';
  end if;
  if v_probe ->> 'manifestHash' is distinct from 'c940690ba9a3e1ff611904e4afe2644e65ad4e4fbcbd8aa4934a805a2446a850' then
    raise exception 'postcheck 262: manifestHash não bate com o manifesto JS atual (esperado %, obtido %).',
      'c940690ba9a3e1ff611904e4afe2644e65ad4e4fbcbd8aa4934a805a2446a850', v_probe ->> 'manifestHash';
  end if;
  if (v_probe -> 'missingPaths') @> '["RPC:app_alternar_loja_usuarios/2"]'::jsonb then
    raise exception 'postcheck 262: RPC:app_alternar_loja_usuarios/2 ausente no probe.';
  end if;
  select u into v_reason
  from jsonb_array_elements_text(v_probe -> 'unverifiedPaths') as u
  where u like 'RPC:app_alternar_loja_usuarios/2:%'
  limit 1;
  if v_reason is not null then
    raise exception 'postcheck 262: RPC:app_alternar_loja_usuarios/2 não verificado pelo probe (%).', v_reason;
  end if;
  if jsonb_array_length(coalesce(v_probe -> 'missingPaths', '[]'::jsonb)) <> 0 then
    raise exception 'postcheck 262: missingPaths deveria estar vazio (%).', v_probe -> 'missingPaths';
  end if;
end $$;

commit;
