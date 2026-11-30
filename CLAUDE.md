# Pedido Prime (restaurante-pedidos)

## ⚠️ CURRENT OPERATING MODE — LOCAL FIRST

Este é o fluxo de desenvolvimento **atualmente ativo**. As regras desta seção
**têm precedência** sobre qualquer nota de fluxo histórica/conflitante no
restante deste arquivo.

- `main` = **PRODUÇÃO**.
- `homologacao` = **HML**.
- O desenvolvimento acontece em **feature branches, localmente**.
- **Nenhum push automático** — só com autorização humana explícita.
- **Nenhum deploy automático** — só com autorização humana explícita.
- **Nada direto em PROD** (código, banco ou migrations).
- O PDB permanece **congelado em 72.5%**, salvo retomada explícita.
- O DEV local **não** deve usar credenciais de banco de HML/PROD
  (guard: `npm run dev:local` → `scripts/assert-local-env.mjs`).
- Use `docs/dev/*` como estado atual do projeto (`PROJECT_STATE.md`,
  `CURRENT_BASELINE.md`, `DEV_RULES.md`, `ENVIRONMENT_MATRIX.md`,
  `DEV_STATUS.md`, `RELEASE_CHECKLIST.md`).
- **Fechamento de tarefa (atual):** use a skill `finalizar-tarefa-local` —
  commit local sempre (lint + build + testes antes), **nunca** push/deploy
  sozinho. Sincronizar com `homologacao` (dispara build na Vercel) só com
  autorização explícita, de preferência juntando vários commits — ver o
  incidente de rate-limit de 2026-11-30 documentado na própria skill.

**Legado / DEPRECATED:** as instruções abaixo que falam em "push no `master`
→ deploy automático", aplicar migrations diretamente em PRODUÇÃO (incl.
`apply_migration` em produção) e a skill `finalizar-tarefa` com push/deploy
são **registro histórico**. **Não** são defaults executáveis; qualquer uma
delas só pode ser feita com autorização humana explícita e seguindo
`docs/dev/RELEASE_CHECKLIST.md`.

---

## Histórico (fluxo anterior — ver precedência acima)

SPA React 19 + Vite 8, backend Supabase. Produção: push no `master` → deploy
automático na Vercel (`pedidoprime.com.br`).

## Migrations do Supabase — SEMPRE disponibilizar o arquivo

O Vercel **não aplica migrations**. Elas ficam em `supabase/migrations/NNN_*.sql`
e precisam ser rodadas no banco de **produção** (projeto `rwnzggjxhxnfrhstbxkm`).

Mapeamento de ambientes Supabase (não trocar):
- **HML/homologação**: `zzixvyspwszewhxzusot`
- **PRODUÇÃO**: `rwnzggjxhxnfrhstbxkm`

Regra permanente: **sempre que uma migration for criada/alterada ou precisar ser
executada**, disponibilize o script automaticamente para execução manual —
executando a skill **`migrations-supabase`**:

1. Gere o SQL consolidado: `bash .claude/skills/migrations-supabase/bundle-migrations.sh <nºs|all>`
   (saída em `supabase/_migrations-bundle.sql`, idempotente).
2. Entregue o arquivo ao usuário com **SendUserFile** (display `attach`) e cole o
   SQL na resposta, com a instrução: SQL Editor do Supabase → New query → Run.
3. Se a ferramenta do Supabase estiver conectada à conta dona do projeto
   (confirme com `list_projects`), aplique via `apply_migration` na ordem.

Automação: um hook **PostToolUse** (`.claude/settings.json` →
`.claude/skills/migrations-supabase/hook-on-migration-change.sh`) regenera o
bundle e injeta um lembrete sempre que um arquivo de migration muda. Ainda assim,
a entrega do arquivo (SendUserFile) é feita por mim ao ver o lembrete.

## Fechamento de tarefa

Use a skill `finalizar-tarefa` (lint + build, commit PT-BR, push `master`,
confirmar deploy na Vercel).
