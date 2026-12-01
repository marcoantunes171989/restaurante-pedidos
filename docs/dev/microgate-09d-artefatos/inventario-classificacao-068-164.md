# DEV-LOCAL-DB-09-D — Inventário classificado 068–164

Gerado em 2026-10-26. Fonte: `supabase/migrations/*.sql` no HEAD
`e9458a6ef0e4549b9defc9fb001561d220bfe924` (branch `feat/pp-local-dev-foundation`).
Nenhum arquivo original foi alterado. Hashes completos (64 hex) de todos os
92 arquivos presentes estão em `inventory-hashes-068-164.txt` (scratchpad da
sessão) e os 8 arquivos exigidos pela FASE 3 estão hasheados individualmente
no relatório principal.

Ausências confirmadas: **091, 092, 093, 094, 119** (5 números sem arquivo).
Presentes: **92** arquivos no intervalo 068–164.

Categorias:
- **DDL/Schema** — cria/altera tabelas, colunas, índices, sem RPC nem RLS.
- **RPC pública/autenticada** — cria/altera função chamada pelo front.
- **AUTH/CREDENCIAL** — toca login, senha, hash, sessão.
- **RLS** — cria/altera `POLICY` ou `ENABLE/DISABLE ROW LEVEL SECURITY`.
- **ACL/GRANT** — só GRANT/REVOKE, sem mudança de corpo de função/tabela.
- **FISCAL** — cadastros/regras fiscais (NCM/CFOP/CST/CEST/ICMS/PIS/COFINS).
- **MAINTENANCE/ORCHESTRATION** — plano de controle de release/manutenção
  (PDB), sem efeito direto em dado de negócio do restaurante.
- **DIAGNÓSTICO** — somente leitura/relatório, não muda estado.

| # | Arquivo | Categoria | Observação |
|---|---|---|---|
| 068 | produto_categoria_id | DDL/Schema | coluna categoria_id em tab_produtos |
| 069 | categoria_id_diagnostico | DIAGNÓSTICO | somente SELECT de verificação |
| 070 | auditoria_categorias_produtos | DDL/Schema | tabela de auditoria |
| 071 | pedido_troco | RPC pública | `security definer`; chama `pub_validar_pedido_mesa` (3-arg) |
| 072 | leads | DDL/Schema + RLS | tabela + policies de captação |
| 073 | fidelidade_resgate | RPC pública | `security definer` |
| 074 | fidelidade_regra_publica | RPC pública | `security definer` |
| 075 | cupons | DDL/Schema + RLS | tabelas + policies |
| 076 | cupons_canal_horario | DDL/Schema | colunas extras |
| 077 | setores_impressora_fila | DDL/Schema + RLS | tabelas + policies |
| 078 | tab_impressoras | DDL/Schema + RLS | tabela + policies |
| 079 | produto_fiscal | FISCAL/DDL | colunas fiscais em tab_produtos |
| 080 | fiscal_perfis | FISCAL/DDL + RLS | tabela + policies permissivas |
| 081 | fiscal_cadastros | FISCAL/DDL + RLS | tabelas NCM/CFOP/etc, policies permissivas |
| 082 | fiscal_cadastros_fase2 | FISCAL/DDL + RLS | idem, fase 2 |
| 083 | fiscal_ncm_tipo | FISCAL/DDL | coluna tipo em NCM |
| 084 | fiscal_lote_log | FISCAL/DDL + RLS | log de lote fiscal |
| 085 | central_fiscal | FISCAL/DDL + RLS | central fiscal prime |
| 086 | fiscal_regras | FISCAL/DDL + RLS | regras fiscais |
| 087 | loja_fiscal_regra | FISCAL/DDL + RLS | vínculo loja↔regra |
| 088 | login_validar_rpc | **AUTH/CREDENCIAL** | cria `app_validar_login` (senha texto claro) — lido na íntegra (FASE 4) |
| 089 | usuario_salvar_rpc | **AUTH/CREDENCIAL** | cria `app_operador_admin/app_salvar_usuario/app_criar_usuario` — lido na íntegra |
| 090 | admin_senha_usuario_rpc | **AUTH/CREDENCIAL** | cria `app_admin_autenticado/app_admin_salvar_usuario/app_admin_criar_usuario` — lido na íntegra |
| 095 | usuarios_cargos_listar_rpc | RPC pública + RLS | lista usuários/cargos |
| 096 | rls_helpers_por_email | AUTH/CREDENCIAL + ACL | helpers de RLS por e-mail |
| 097 | consistencia_leitura_rls | RLS/ACL | ajuste de consistência |
| 098 | controle_acessos | DDL/Schema + RLS + ACL | base do módulo de acessos |
| 099 | controle_acessos_fase2 | ACL | fase 2 |
| 100 | controle_acessos_permanencia | DDL/Schema + RLS + ACL | permanência de sessão |
| 101 | controle_acessos_bloqueio_dispositivo | DDL/Schema + RLS + ACL | bloqueio de dispositivo; base de `app_sessao_iniciar` (citada por 126/161) |
| 102 | controle_acessos_somente_super | ACL | restringe a super admin |
| 103 | controle_acessos_filtro_loja_eventos | ACL | filtro por loja |
| 104 | fiscal_templates | FISCAL/DDL + RLS | templates fiscais |
| 105 | produto_config_fiscal | FISCAL/DDL | config fiscal por produto |
| 106 | fiscal_rls_por_loja | **RLS** | lido na íntegra (FASE 4) — troca RLS permissiva por isolamento por loja em 8 tabelas fiscais; condicional a helpers da 047 |
| 107 | loja_fiscal_emitente | FISCAL/DDL + RLS | emitente fiscal |
| 108 | fiscal_emitente_constraints | FISCAL/DDL | constraints |
| 109 | loja_fiscal_segmento_flags | FISCAL/DDL | flags de segmento |
| 110 | loja_funcionamento | DDL/Schema | horário de funcionamento |
| 111 | auth_nao_retornar_senha | **AUTH/CREDENCIAL** | lido na íntegra — reescreve RPCs de 088/089/090 para nunca devolver senha |
| 112 | hash_senhas | **AUTH/CREDENCIAL** | lido na íntegra — bcrypt; `begin;...commit;` próprio; gate que ABORTA se sobrar usuário sem hash |
| 113 | fix_search_path_pgcrypto | **AUTH/CREDENCIAL** (hotfix) | lido na íntegra — corrige bug introduzido pela 112 que quebrava TODO login |
| 114 | landing_analytics | DDL/Schema + RLS + ACL | analytics da landing |
| 115 | landing_sessions_realtime | DDL/Schema | sessões de landing |
| 116 | super_admin_contexto_sessao | AUTH/CREDENCIAL + ACL | contexto de sessão do super admin |
| 117 | nfce_emissao_simulada | FISCAL/DDL + RLS + ACL | simulação de NFC-e |
| 118 | pagamentos_v2 | DDL/Schema + RLS + ACL | aditivo; comentário explícito: "NÃO toca tab_pagamentos (LEGADO)" |
| 120 | auth_bootstrap_minimo | **ACL** (P0) | lido na íntegra — só GRANT/REVOKE + 2 RPCs novas (`app_listar_produtos/app_listar_lojas`); autovalidação com `RAISE EXCEPTION` |
| 121 | cupons_admin_seguro | ACL/RLS | hardening de cupons |
| 122 | mesas_seguras | **RLS/ACL** | lido em parte (FASE 5) — fecha `tab_mesas` a clientes (`tab_mesas_deny_client`); fluxo QR só via RPC |
| 123 | cardapio_publico_leitura_segura | ACL | leitura pública restrita |
| 124 | catalogo_admin_seguro | ACL | catálogo administrativo |
| 125 | dispositivos_sessao_seguros | ACL/RLS | dispositivos |
| 126 | reparo_acl_sessao_iniciar | ACL | reparo de `app_sessao_iniciar` (legado 101) |
| 127 | reparo_acl_sessao_encerrar | ACL | hasheado (FASE 3); reparo de encerramento de sessão |
| 128 | reparo_acl_fidelidade_publica | ACL | fidelidade pública |
| 129 | hardening_fila_impressoes | ACL/RLS | fila de impressão |
| 130 | reparo_acl_helpers_tenant | ACL | helpers de tenant; cabeçalho reserva doc. do nº 131 (ver achado) |
| 131 | canonical_application_table_acl_hardening | ACL | **lido na íntegra — cabeçalho diz "NÃO EXECUTAR neste ambiente — arquivo local para revisão humana e aplicação posterior em homologação". EXCLUIR do replay automático 068–164.** |
| 132 | criar_pedido_autenticado_seguro | RPC pública + ACL | pedido autenticado |
| 133 | reparo_acl_formas_pagamento | ACL | formas de pagamento |
| 134 | pub_criar_pedido_v2 | RPC pública (grande) | reescreve `pub_criar_pedido`; valida presença de `pub_validar_pedido_mesa` no código fonte |
| 135 | reparo_acl_super_admin_contexto | ACL | contexto super admin |
| 136 | reparo_acl_grants_relatorios_e_modulos | ACL/RLS | relatórios/módulos |
| 137 | hardening_tab_impressoras | ACL | impressoras |
| 138 | release_control_plane | MAINTENANCE/ORCHESTRATION | hasheado (FASE 3); base do plano de controle PDB |
| 139 | release_events_timeline | MAINTENANCE/ORCHESTRATION | timeline de eventos |
| 140 | maintenance_state | MAINTENANCE/ORCHESTRATION | `app_maintenance_state` (citado por 161) |
| 141 | maintenance_operations | MAINTENANCE/ORCHESTRATION | operações |
| 142 | maintenance_write_assert | MAINTENANCE/ORCHESTRATION (AUTH) | assert de escrita |
| 143 | maintenance_rpc_guard_allowlist | MAINTENANCE/ORCHESTRATION (AUTH) | allowlist de RPC |
| 144 | maintenance_table_guard_triggers | MAINTENANCE/ORCHESTRATION (AUTH) | triggers de guarda |
| 145 | maintenance_rpc_guard_cupons | MAINTENANCE/ORCHESTRATION (AUTH) | guarda cupons |
| 146 | maintenance_rpc_guard_produtos | MAINTENANCE/ORCHESTRATION (AUTH) | guarda produtos |
| 147 | maintenance_rpc_guard_admin_final | MAINTENANCE/ORCHESTRATION (AUTH) | guarda admin |
| 148 | maintenance_rpc_guard_device_heartbeat | MAINTENANCE/ORCHESTRATION (AUTH) | guarda heartbeat |
| 149 | maintenance_operation_lifecycle_canceled | MAINTENANCE/ORCHESTRATION | ciclo de vida cancelado |
| 150 | maintenance_operation_registry_core | MAINTENANCE/ORCHESTRATION (AUTH/ACL) | registry core |
| 151 | onboarding_operation_registry_integration | MAINTENANCE/ORCHESTRATION (AUTH) | integração onboarding |
| 152 | checkout_operation_registry_integration | MAINTENANCE/ORCHESTRATION (RLS/AUTH) | integração checkout |
| 153 | maintenance_release_orchestration_core | MAINTENANCE/ORCHESTRATION (AUTH) | orquestração core |
| 154 | maintenance_fence_drain_quiescence | MAINTENANCE/ORCHESTRATION (AUTH) | fence/drain |
| 155 | maintenance_fence_drain_quiescence_reconciliation | MAINTENANCE/ORCHESTRATION (AUTH) | hasheado (FASE 3); reconciliação |
| 156 | maintenance_notice_orchestration | MAINTENANCE/ORCHESTRATION (AUTH) | hasheado (FASE 3) |
| 157 | maintenance_smoke_recovery_orchestration | MAINTENANCE/ORCHESTRATION (AUTH) | smoke recovery |
| 158 | maintenance_smoke_recovery_reconciliation | MAINTENANCE/ORCHESTRATION (AUTH) | reconciliação |
| 159 | maintenance_abort_reopen_orchestration | MAINTENANCE/ORCHESTRATION (AUTH) | abort/reopen |
| 160 | db_release_orchestrator_foundation | MAINTENANCE/ORCHESTRATION (AUTH/RLS/DDL) | adiciona `login_gate` em `app_maintenance_state` — pré-requisito direto da 161 |
| 161 | canonical_session_admission | **AUTH/CREDENCIAL + DDL + RLS** | lido na íntegra (FASE 4) — registry canônico de sessão; PRECHECK/POSTCHECK próprios; `begin;...commit;` próprio |
| 162 | db_release_runtime_hardening | MAINTENANCE/ORCHESTRATION (AUTH) | runtime hardening; referenciado pela memória de sessão como "não executado" no ensaio |
| 163 | app_alternar_loja_usuarios | AUTH/CREDENCIAL (RPC) | troca de loja do usuário |
| 164 | db_release_write_coverage_probe | MAINTENANCE/ORCHESTRATION (probe) | probe de cobertura de escrita |

Nenhum arquivo do intervalo ficou sem classificação.
