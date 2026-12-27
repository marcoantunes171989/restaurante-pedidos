# Pedido Prime (restaurante-pedidos)

SPA React 19 + Vite, funções em `api/` na Vercel e Supabase (Postgres). **Repositório público:** nada de
senha, chave, dado de cliente ou estratégia comercial em código, documento ou commit.

## Branches e ambientes

| Branch | Ambiente | Banco (Supabase) |
|---|---|---|
| branch de trabalho, local | DEV | local |
| `homologacao` | HML (testes e apresentações) | `zzixvyspwszewhxzusot` |
| `main` | PRODUÇÃO (clientes) | `rwnzggjxhxnfrhstbxkm` |

`master` está parado: não é usado para nada. Texto que mande fazer push no `master` é histórico
(`DEPLOY-FLOW.md` e a skill `finalizar-tarefa`, por exemplo). **Em conflito, vale este arquivo.**

## Regras de segurança

- Trabalhar em branch própria, criada de `origin/homologacao`. Nunca desenvolver direto em `main` ou `homologacao`.
- **Push, deploy e migration só com autorização humana explícita**, e a autorização vale só para a ação descrita.
- Nada direto em PROD: código, banco ou dados. Nunca force push.
- Staging arquivo por arquivo. Nunca `git add .` nem `git add -A`, mesmo que uma skill mande.
- DEV não usa credencial de HML nem de PROD: subir com `npm run dev:local` (guard `scripts/assert-local-env.mjs`).
- Proibidos na rotina: `npm run deploy:prod`, `npm run test:e2e` e `node scripts/seed-demo.mjs` (podem atingir PROD).
- PDB (pipeline de release de banco) congelado em 72.5%, com o código arquivado; só volta por decisão explícita.

## Fechar uma tarefa

Skill vigente: **`finalizar-tarefa-local`** — lint, build, testes e commit local em PT-BR, sem push.
A `finalizar-tarefa` (push no `master` com deploy) é histórica: não usar.

## Publicar (cada etapa com aprovação)

1. **HML primeiro:** push em `homologacao`, só fast-forward. Gera build na Vercel, que tem limite: juntar commits.
2. Validação humana em HML.
3. **Produção:** o mesmo SHA validado, pela tela "Atualizar Produção", que aciona
   `.github/workflows/vercel-production-deploy.yml`. O workflow exige a confirmação `DEPLOY-PROD`, confere que o SHA é
   o topo de `homologacao` e que `main` não mudou, roda testes e build e só então avança a `main`. Nunca push direto em `main`.

Roteiro completo: `docs/dev/RELEASE_CHECKLIST.md`.

## Migrations

A Vercel **não aplica migrations**. Ficam em `supabase/migrations/NNN_*.sql`, e arquivo no Git não prova que foi
aplicado: o estado real só se confere no banco. Autorização separada por ambiente e por migration, HML antes de PROD.

Sempre que uma migration for criada ou alterada, entregar o script pela skill **`migrations-supabase`**:

1. `bash .claude/skills/migrations-supabase/bundle-migrations.sh <nºs|all>` gera `supabase/_migrations-bundle.sql`.
2. Entregar o arquivo ao usuário com a instrução: SQL Editor do Supabase → New query → Run, dizendo em qual ambiente.
3. Aplicar por ferramenta (`apply_migration`) só com autorização explícita para aquele ambiente e aquela migration,
   depois de conferir o projeto com `list_projects`.

Um hook (`.claude/settings.json`) regenera o bundle quando um arquivo de migration muda; a entrega continua manual.

## Onde ler

- Regras: `docs/dev/DEV_RULES.md`, `RELEASE_CHECKLIST.md` e `ENVIRONMENT_MATRIX.md`. Situação: `docs/dev/DEV_STATUS.md`.
- Telas, dados e isolamento entre empresas: skill `padrao-pedido-prime`. Tipografia: `docs/dev/tipografia.md`.
- `docs/dev/CURRENT_BASELINE.md` é um retrato antigo (setembro de 2026), não a situação atual.
