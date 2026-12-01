# Procedimento de aplicação futura (DEV local) — `app_alternar_loja_usuarios`

Status: **procedimento documentado, NÃO executado** (R23-B6M1N-M3).
Aplica-se somente ao Postgres de **DEV local**. Não usar para HML/PROD —
esses ambientes seguem `docs/dev/RELEASE_CHECKLIST.md` e a skill
`migrations-supabase`, com autorização humana explícita própria.

Migration alvo: `supabase/migrations/163_app_alternar_loja_usuarios.sql`.

## 1. Verificação de identidade do ambiente

- Confirmar a connection string/host aponta para o Postgres **local** (não
  `zzixvyspwszewhxzusot`/HML nem `rwnzggjxhxnfrhstbxkm`/PROD) — rodar
  `npm run dev:local` (que já falha via `scripts/assert-local-env.mjs` se as
  credenciais não forem locais) antes de qualquer coisa.
- Confirmar que `npm run dev:local` sobe sem erro de guard.

## 2. Backups (objetos afetados)

- `pg_dump --schema-only -t public.tab_lojas -t public.tab_usuarios` do
  banco DEV local, salvo fora do repositório (mesma convenção usada nesta
  sessão: `C:\Users\Administrator\AppData\Local\PedidoPrimeLocal\...`).
- Dump lógico (`pg_dump --data-only`) das duas tabelas, para permitir
  restaurar o estado de dados de teste caso o rollback manual (seção 6)
  precise ir além do que a própria transação da RPC desfaz.
- Registrar hash SHA-256 de cada arquivo de backup.

## 3. Conferência de privilégios antes de aplicar

- Confirmar que a role usada para aplicar a migration tem privilégio para
  `CREATE OR REPLACE FUNCTION` em `public` e para `GRANT`/`REVOKE` na nova
  function (mesma role/owner das demais RPCs administrativas do arquivo
  124/162).
- Confirmar que `public.app_caller_email()` existe no banco local (função
  usada por `app_atualizar_loja` e por esta nova RPC) — sem ela a function
  falha na primeira chamada.
- Confirmar que `tab_usuarios` e `tab_lojas` têm as colunas usadas
  (`ativo`, `super_admin`, `perfil`, `ids_acesso`, `loja_id`) no schema
  local antes de aplicar.

## 4. Ordem de aplicação

1. Aplicar `163_app_alternar_loja_usuarios.sql` isolada (não depende de
   nenhuma migration entre 159 e 162 além do que já está aplicado).
2. **Não** alterar `atualizarUsuariosPorLoja`/`toggleLoja` no mesmo passo —
   validar a RPC isoladamente primeiro (ver testes abaixo), só then trocar
   o call site em um commit/gate separado, exatamente como o contrato M2
   já deixou explícito ("Fora de escopo... qualquer mudança em
   atualizarUsuariosPorLoja/toggleLoja").

## 5. Testes de integração (local, pós-aplicação)

Executar via `psql`/cliente Supabase local autenticado como um usuário de
teste real (JWT), não via service role (para validar RLS/`app_caller_email`
de verdade):

1. Operador admin da própria loja chama `app_alternar_loja_usuarios(loja_propria, false)`
   → espera `ok:true`, `usuarios_afetados` = contagem de não-super da loja,
   super_admins da loja continuam `ativo=true`.
2. Reverter: mesmo operador chama com `p_ativo = true` → usuários voltam a
   `ativo=true`, super_admins inalterados o tempo todo.
3. Operador admin tenta chamar para OUTRA loja (não-super) → espera
   exceção `forbidden`, nenhuma linha alterada em nenhuma das duas tabelas.
4. Operador super_admin chama para uma loja arbitrária → sucesso.
5. Operador com `ativo=false` em `tab_usuarios` tenta chamar → exceção
   `forbidden`.
6. `p_loja_id` inexistente → exceção `loja_nao_encontrada`, nenhuma escrita.
7. `p_ativo` nulo → exceção `invalid_input`.

## 6. Testes de isolamento entre empresas

- Criar duas lojas com IDs adjacentes (ex.: N e N+1) e usuários não-super em
  cada uma. Alternar a loja N e confirmar, por SELECT direto (fora da RPC),
  que NENHUM usuário da loja N+1 mudou de `ativo`. Repetir com IDs não
  adjacentes para descartar coincidência de índice/paginação.

## 7. Testes funcionais (fluxo completo)

- No app local (`npm run dev:local`), inativar uma loja pela UI (`toggleLoja`)
  usando ainda o código ATUAL (`atualizarUsuariosPorLoja`, sem trocar o call
  site) e confirmar que nada quebrou com a RPC nova apenas presente no banco
  (a RPC não é chamada por ninguém enquanto o call site não for trocado —
  este passo só confirma ausência de regressão pela presença da function).
- Só depois de um gate separado que troque `atualizarUsuariosPorLoja` para
  chamar `app_alternar_loja_usuarios`: repetir o fluxo de UI e confirmar que
  a loja e os usuários mudam juntos, e que a contagem em `usuarios_afetados`
  bate com o que a UI mostra.

## 8. Critérios PASS / BLOCKED

**PASS** exige TODOS:
- Migration aplica sem erro no DEV local.
- Todos os 7 cenários da seção 5 com o resultado esperado.
- Isolamento entre empresas (seção 6) confirmado nos dois pares de loja.
- Nenhuma regressão no fluxo funcional atual (seção 7, primeira parte).

**BLOCKED** se qualquer um:
- `app_caller_email()` ausente ou com comportamento diferente do esperado.
- Qualquer cenário da seção 5 retorna resultado diferente do esperado
  (inclusive um `ok:true` onde deveria falhar, ou vice-versa).
- Vazamento de isolamento (usuário de outra loja afetado).
- Super_admin afetado em qualquer cenário.

## 9. Rollback específico

- Rollback de schema: o número `164` já está reservado (`supabase/migrations/
  164_db_release_write_coverage_probe.sql`, atualização do probe WFC-2) — não
  reutilizar. No momento da reversão:
  1. Conferir o inventário real de migrations (`ls supabase/migrations/` ou
     `list_migrations`) para achar o próximo número livre, em vez de assumir
     um valor fixo neste documento.
  2. Criar a migration de rollback nesse próximo número, com
     `drop function if exists public.app_alternar_loja_usuarios(bigint, boolean);`
     — não há dado migrado/backfill a reverter (esta migration só cria a
     function; não toca linhas existentes de `tab_lojas`/`tab_usuarios`).
  3. Nunca reutilizar um número de migration já existente; preservar o
     histórico das migrations já aplicadas (não editar/renumerar migrations
     antigas).
  4. Qualquer migration de rollback exige revisão e autorização humana
     explícita antes de ser executada — mesma regra de toda migration deste
     projeto (ver seção "CURRENT OPERATING MODE" em `CLAUDE.md`).
- Rollback de dados de teste: restaurar o dump `--data-only` da seção 2 se
  os testes da seção 5-7 tiverem alterado dados que precisem voltar ao
  estado anterior (normalmente desnecessário — os cenários já revertem uns
  aos outros, mas o dump cobre falha no meio de um teste).
- Rollback do call site (se já trocado no passo funcional): reverter o
  commit que trocou `atualizarUsuariosPorLoja` → `app_alternar_loja_usuarios`
  em `src/App.jsx`; a function no banco pode continuar existindo sem uso
  (não precisa ser dropada só porque o call site voltou atrás).
