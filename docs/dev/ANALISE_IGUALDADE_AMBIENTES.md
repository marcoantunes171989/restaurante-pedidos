# Análise de igualdade estrutural — DEV × HML × PROD

- **Data:** 2026-11-14
- **Modo:** somente leitura (DEV via `psql` com `default_transaction_read_only=on`; HML/PROD via conectores MCP `*-ro`, usuário `supabase_read_only_user`, `transaction_read_only=on`; Vercel/Git somente consulta).
- **Nenhuma alteração** foi feita em banco, Git, deploy ou configuração. Este documento é a análise + plano; a execução exige autorização humana por fase (`docs/dev/RELEASE_CHECKLIST.md`).

## 1. Identidade dos ambientes

| | DEV (local) | HML | PROD |
|---|---|---|---|
| Banco | `pedido-prime-dev-local` @ 127.0.0.1:54421 | `zzixvyspwszewhxzusot` | `rwnzggjxhxnfrhstbxkm` |
| Código em execução | `feat/pp-local-dev-foundation` @ `bf6d072` + 8 arquivos não commitados | Vercel `pedido-prime-homologacao` → `8d2303a` | Vercel `pedido-prime` → `5abe71b` |
| Histórico de migrations | 142 registros (001…167 com lacunas) | 156 registros (até 161) | **sem** `supabase_migrations` |
| public: tabelas / funções | 86 / 172 | 86 / 175 | 73 / 133 |

Código é **linear**: `main 5abe71b` ⊂ `homologacao 8d2303a` (+62 commits) ⊂ `feat bf6d072` (+6 commits, não publicado). Não há conflito de histórico.

## 2. Conclusão principal

**Nenhum ambiente é a referência completa.** A versão mais atualizada é diferente por camada:

| Camada | Mais atualizado | Situação dos demais |
|---|---|---|
| **Funcionalidades versionadas** (migrations 139–167: manutenção, release, checkout, onboarding, sessão canônica, feature flags) | **DEV / branch feat** | HML falta 162–167; PROD falta 139–167 |
| **Integridade e segurança** (FKs de tenant, policies seguras, colunas, índice único por loja, realtime, relatórios) | **HML = PROD** (idênticos entre si) | DEV não tem — e **o repositório também não tem** (drift não versionado) |
| **Correções de ACL/hardening 126–137** | **HML = PROD** | DEV pulou essas migrations |

Portanto o alvo de igualdade = **DEV (features) ∪ HML/PROD (integridade)**, consolidado no repositório.

## 3. Divergências encontradas (banco / backend)

### 3.1 Drift não versionado — existe em HML e PROD, não existe no repo nem em DEV
Verificado por `grep` em `supabase/migrations/*.sql` (0 ocorrências):

- **~65 foreign keys `fk_*`** em 44 tabelas — p.ex. `fk_pedidos_loja`, `fk_usuarios_loja`, `fk_impressoes_pedido`, `fk_promocoes_categoria`, `fk_fid_trans_pedido`, `fk_caixas_aberto_por`… (todas `loja_id → tab_lojas(id)` e relações usuário/produto/pedido; `ON DELETE SET NULL/CASCADE/RESTRICT`).
- **Policies:** `rls_leads_select_seguro`, `rls_pag_insert_seguro`, `rls_loja_tab_lancamentos`, `rls_pesquisa_select_seguro` (substituem `leads_leitura`, `rls_pag_insert`, `lancamentos_all`, `pesquisa_leitura` do DEV).
- **Colunas:** `tab_lojas.config_taxa_servico jsonb default '{}'`, `tab_pagamentos.loja_id bigint`; `tab_fidelidade_transacoes.order_id` é **text** no remoto (DEV: bigint — remoto é o correto, pois referencia `tab_pedidos.id`).
- **Funções:** `app_relatorio_vendas_resumo_v1`, `app_pode_ver_relatorio_vendas`, `app_loja_timezone`.
- **Realtime:** `tab_acessos`, `tab_cupom_usos`, `tab_lancamentos`, `tab_usuarios` na publicação `supabase_realtime`.
- **Extensões:** `pg_net` (HML+PROD), `pg_cron` (só HML).

### 3.2 Migrations do repo que o DEV não aplicou
`126`–`131`, `133`–`137` (reparos de ACL e hardening de impressoras/fila), `064` (push — DEV usa `165_push_notificacoes_dev_apply` não versionado), `016` (contém `uq_categorias_nome_loja`), seeds `002/015/046`, `049`, e `162/163/164`.
Efeito: grants divergentes em ~100 funções/tabelas, policies `*_tenant` ausentes em `tab_impressoras`/`tab_impressoes_cozinha`, índice único de categoria global (`tab_categorias_nome_key`) em vez de por loja.

### 3.3 PROD atrás em funcionalidades
- Faltam **46 funções** e **13 tabelas** (`app_maintenance_*`, `app_db_release_*`, `app_checkout_*`, `app_canonical_session_*`, `app_onboarding_*`, `app_active_sessions`, `vw_app_maintenance_public`…) — migrations 139–161.
- **50 corpos de função** diferentes de DEV/HML (RPCs que receberam o guard de manutenção em 143–152).
- Sem triggers `aaa_maintenance_guard_*` em `tab_grupos_opcoes`/`tab_opcoes`/`tab_promocoes`.
- Exclusivo de PROD: `fn_notificar_pedido_evento` + triggers `trg_notificar_pedido_insert/update` em `tab_pedidos` (push via `pg_net`, migration 064).

### 3.4 HML × DEV (corpos de função)
- `pub_criar_pedido_v2`: HML tem versão antiga; DEV = PROD (migration **166**, decisão C166 fechada) → HML precisa da 166.
- `app_loja_id`, `app_sessao_trocar_contexto`, `app_pode_controle_acessos`, `app_listar_cargos`, `app_listar_eventos_acesso`: **HML = PROD**, DEV diverge (efeito das migrations 126–137 puladas no DEV).
- `app_alternar_loja_usuarios` (163): ausente nos **três** bancos.

### 3.5 Storage
- Bucket `produto-imagens`: DEV e PROD têm; **HML não tem** (DR-HML-REMOTE-BUCKET).
- PROD não tem a policy `produto_imagens_update`; escrita sem predicado de tenant (DR-STORAGE-TENANT-WRITE).

## 4. Divergências de código (frontend / backend)

| Passo | Arquivos | Principais áreas |
|---|---|---|
| PROD → HML | 238 (+85k/−0,9k) | `src/pages` 76, `src/lib` 40, `server` 36, migrations 24 (139–162), `api` 3 |
| HML → DEV (commitado) | 49 (+4,8k) | tests 16, docs 8, `server` 6, `api` 5, migrations 163/164/166/167 |
| DEV não commitado | 8 modificados + ~50 não rastreados | `src/App.jsx`, `src/lib/supabase.js`, `src/lib/lojaScope.js`, `vite.config.js`, guards de env, migration 165 |

O código de HML/DEV (`api/maintenance.js`, `api/releases*.js`, `server/db-backup-*`) depende das tabelas/RPCs 139–162 → **o banco precisa ser promovido antes do código** em cada ambiente.

## 5. Plano de igualdade (proposta — cada fase exige autorização explícita)

**Fase 0 — Consolidar a verdade no repositório (somente local)**
1. Extrair (leitura) de PROD o DDL exato do drift da seção 3.1 e versionar como migration nova **idempotente** (ex.: `168_reconciliacao_drift_remoto.sql`, com `IF NOT EXISTS`/`DROP … IF EXISTS` + recriação), que deve ser **no-op** em HML/PROD.
2. Decidir os itens pendentes (seção 6).
3. Commitar/descartar o trabalho não commitado do DEV.

**Fase 1 — DEV**
Recriar o banco local aplicando a cadeia completa do repo (incl. 126–137, índice do 016, 168, decisão sobre 064×165). Gate: rodar novamente esta comparação → 0 diferenças na camada de integridade vs HML/PROD.

**Fase 2 — HML**
Aplicar, em ordem e com ensaio em clone: 162 (pendente de canário, já bloqueado em sessões anteriores), 163, 164, 166, 167, 168 (no-op esperado) + bucket. Depois publicar o código da branch feat em `homologacao`. Gate: DEV×HML = 0 diferenças (exceto exceções aprovadas).

**Fase 3 — PROD**
Decidir watermark (DR-PROD-MIGRATION-WATERMARK); aplicar 139→167 em lotes com janela, backup e canário (maior risco: triggers/guards de manutenção em tabelas de negócio e 50 RPCs substituídas); depois promover `homologacao` → `main`. Gate: HML×PROD = 0 diferenças.

### 5.1 Status da Fase 0 (2026-11-14)

- `supabase/migrations/168_reconciliacao_drift_remoto_prod_exact.sql` criada (não commitada, **não aplicada** em nenhum banco).
  - 62 FKs, 4 policies seguras (remove 4 permissivas), 4 policies de leitura → `authenticated`, 2 colunas + `order_id → text`, `uq_categorias_nome_loja`, 3 funções de relatório (corpo PROD exato, validado por md5) + grants PROD, 4 tabelas no realtime.
  - Idempotente e fail-closed (aborta se objeto existir com definição divergente); pós-condições internas.
- **Dry-run em DEV** (transação + `ROLLBACK`, como owner `supabase_admin`): execução 1 OK (6 → 68 FKs, todas as pós-condições), execução 2 no-op, rollback restaurou o estado (6 FKs).
- **Prova somente leitura nos remotos:** PROD satisfaz 8/8 pós-condições (no-op). HML 7/8 — único efeito será `GRANT EXECUTE` das funções de relatório para `authenticated`/`service_role`.
- Achado novo: **owner** — HML/PROD: 100% das tabelas `public` são de `postgres`; DEV: 77/85 de `supabase_admin` (restauração Strategy A). Aplicar 168 no DEV exige o role owner. Entra em DR-OWNER-MODEL.
- Pendências da Fase 0 que continuam abertas: decisões da seção 6 e destino do trabalho não commitado do DEV.

## 6.1 Achado (2026-11-14): três modelos de ACL diferentes — bloqueia a Fase 1

Comparação de privilégios (tabelas, sequences e funções de `public`, excluindo o owner):

| Comparação | Iguais | Diferentes |
|---|---|---|
| HML × PROD | 2 | **262** |
| DEV × PROD | 167 | 94 |
| DEV × HML | 62 | 258 |

| Padrão | PROD | HML | DEV |
|---|---|---|---|
| `service_role` em tabelas / funções | CRUD completo + EXECUTE | **removido** (só MAINTAIN/REFERENCES/TRIGGER/TRUNCATE; sem EXECUTE) | completo |
| `anon` / `authenticated` em tabelas | CRUD amplo protegido por RLS, sem os 4 privilégios residuais (131 aplicada) | mínimo | amplo, com resíduo (131 não aplicada) |
| owner de `public` | 100% `postgres` | 100% `postgres` | 77% `supabase_admin` |

Consequência: a cadeia de catch-up do DEV (126–137 → 162–169) falha no precheck da 131 (DEV com ACL
diferente do estado que a 131 pressupõe). Igualar as estruturas exige escolher **uma referência de ACL**:

- **A) PROD como referência (recomendado):** é o estado que roda em produção; DEV e HML recebem os grants de PROD
  nos objetos compartilhados; objetos que só existem em HML/DEV (139–169) mantêm os grants definidos nas migrations.
  Corrige o `service_role` ausente em HML.
- **B) HML como referência:** mais restritivo, mas `service_role` sem grants pode quebrar rotinas server-side;
  em PROD removeria CRUD direto de anon/authenticated (risco de quebrar fluxos do app que leem tabelas diretamente).
- **C) Repositório como referência:** recriar o DEV do zero aplicando a cadeia sobre os defaults do Supabase e depois
  gerar migrations de ACL para HML/PROD convergirem a ele (mais lento; mais "limpo").

**Atualização (2026-11-14, após a decisão "PROD como referência"):** o ensaio mostrou que PROD **não tem o
hardening de ACL versionado nas migrations 126–137**. Em PROD, `anon` tem INSERT/UPDATE/DELETE em 52 das 73
tabelas e `authenticated` tem DELETE em 53; a 136 (versionada) restringe, por exemplo, `tab_caixas` a
SELECT/INSERT/UPDATE para `authenticated` — PROD concede D/I/S/U a `authenticated` **e** a `anon`. HML segue
o hardening das migrations, mas perdeu os grants de `service_role`. Adotar PROD como referência absoluta
**reduziria a segurança de HML e DEV**; a migration 170 gerada com essa baseline foi **retirada sem aplicar**
(arquivada nas evidências). Proposta revisada — **referência híbrida**:

- `anon` / `authenticated` / `PUBLIC`: conforme as migrations (126–137), que é o estado de HML;
- `service_role`: conforme PROD (CRUD + EXECUTE), corrigindo o drift de HML;
- PROD recebe o hardening das migrations que nunca recebeu (exige ensaio dos fluxos do app — RLS continua
  sendo a proteção principal, mas o app pode depender de grants diretos hoje).

Evidências: `C:\PedidoPrime\Preservacao\pp-env-convergence-17-dev-catchup\` (backup do DEV, dry-runs, baseline
de ACL de PROD, 170 rejeitada).
Script DEV-only preparado: `scripts/dev/env-parity/dev_owner_alignment.sql` (não executado de forma persistente).

## 6.2 Execução (2026-11-14) — referência híbrida adotada

**DEV (local) — APLICADO** via `scripts/dev/env-parity/dev_catchup_c17.sh --apply` (backup prévio em
`Preservacao/pp-env-convergence-17-dev-catchup/`): owner → `postgres`; 170; 126–131, 133, 135, 136, 137
(134 fora: corpo antigo da v2; shim pré-136 só no DEV); 162, 163, 164, 168, 169; 170 de novo; e depois 171.
Resultado: 86 tabelas, 199 funções, **118 FKs (= HML)**, probe WFC-2 completo, histórico até 171.
Smoke do cardápio público (anon): todas as RPCs `pub_*` 200 (exceto `pub_setores_publico`, da migration 119
pausada — ausente nos 3 ambientes, o front tolera).

Novas migrations desta etapa:
- **170** ACL híbrida (anon/authenticated = migrations/HML; service_role = PROD; 166/167/168 = PROD;
  `app_db_release_executions` = pós-162). 321 objetos; nenhuma tabela com escrita para anon.
- **171** corpo PROD-exact de 4 funções que diferiam só na formatação.
- **168 (revisada)** também versiona as policies `rls_tab_*_read/_write` do catálogo SaaS (drift remoto).

Diferenças que restam **DEV × HML** (todas explicadas): efeitos de 162–171 ainda não aplicados em HML;
FKs de push (DR-PUSH); `pg_cron`/`pg_net` (DR-PG-CRON); bucket `produto-imagens` (DR-HML-REMOTE-BUCKET);
`app_loja_id` (decisão abaixo).

**Pacote HML pronto (não aplicado):** `162 → 163 → 164 → 167 → 168 → 169 → 170 → 171` no projeto
`zzixvyspwszewhxzusot`. Ensaiado com ROLLBACK no laboratório local de HML: sem erro, 170 = 139 iguais / 182
ajustados, probe completo. (165 e 166 não entram em HML: 165 é a variante DEV do push; a 169 já leva o corpo
da 166 com o guard.)

**Pacote PROD (não aplicado):** `139 … 161 → 162 → 163 → 164 → 167 → 168 → 169 → 170 → 171`, na mesma janela
de manutenção e junto com a promoção do código de `homologacao` (a 170 retira de anon/authenticated grants
que o código antigo de `main` pode usar). Requer antes: ensaio em clone de PROD (pendência C16: DSN somente
leitura para dump) e decisão de watermark.

**Nova decisão — `app_loja_id`:** repositório (097) resolve a loja pelo **banco primeiro** e usa o claim do
JWT como fallback; HML/PROD resolvem pelo **claim primeiro**. Afeta o "contexto de empresa" do super admin
e tokens desatualizados. Precisa de escolha antes de igualar.

## 6. Decisões humanas necessárias

| ID | Pergunta |
|---|---|
| DR-FUNCTION-BODIES | Aceitar a regra "corpo canônico = versão das migrations + drift da 168"? |
| DR-PUSH | Push de pedidos: manter 064 (`pg_net` + trigger, como em PROD) ou 165 (DEV)? HML hoje não tem o trigger. |
| DR-PG-CRON | `pg_cron` existe só em HML — adotar nos três ou remover de HML? |
| DR-HML-REMOTE-BUCKET / DR-STORAGE-TENANT-WRITE | Criar bucket em HML e modelo de escrita por tenant (C16). |
| DR-PROD-MIGRATION-WATERMARK | Criar histórico em PROD marcando BASELINE_INCLUDED? |
| DR-163 | `app_alternar_loja_usuarios` entra no pacote ou fica fora? |
| DR-OWNER-MODEL | Owners: ACLs comparadas excluindo o owner (ruído `postgres` × `supabase_admin`). |

## 7. Limites desta análise

- Não comparados: Edge Functions deployadas (conector só tem `database`), configuração do Auth/hooks, jobs do `pg_cron`, Vault/segredos, variáveis de ambiente da Vercel, **dados**.
- ACLs comparadas por hash (sem o owner); a lista nominal de grants por função ainda deve ser extraída antes da Fase 0.
- `origin/*` conferido com `git ls-remote` (atualizado). Catálogos e consultas usados: scratchpad da sessão (`catalog.sql`, `detail.sql`, `dev.cat`, `dev.detail`).
