# PDB (pipeline de release de banco): código arquivado (18/12/2026)

**Estado:** o código JavaScript do PDB foi retirado da árvore. O PDB continua **congelado em 72.5%**, sem
retomada. As migrations SQL (`supabase/migrations/160_*` em diante) **não** foram tocadas.

## Por que saiu

- Nenhuma função de `api/` e nada de `src/` importava esse código. O caminho real do botão "Atualizar Produção"
  é `api/releases.js` + `server/release-core.js` + `server/release-store.js` + `server/release-prod-*`, e é independente dele.
- Eram 33 arquivos em `server/` (~13 mil linhas), 28 testes em `tests/server/` e 6 testes de migration em
  `src/lib/` (~10 mil linhas de teste), mais 3 geradores antigos de migration. Só os testes os executavam.
- O dono pediu que o código fosse do Claude Code. Esse conjunto concentrava 2.465 das 8.171 linhas do Cursor
  que sobravam (30%).
- O custo de mantê-lo em tempo de teste era pequeno (1.042 testes em ~8 s); o motivo é o peso morto e a
  autoria, não a velocidade.

## O que foi removido

- `server/db-*.js` (backup, `db-release-*`, `db-migration-safety`, `db-sql-structure`, `db-release-executor*`,
  `db-release-write-fence-manifest` etc.), **exceto `server/db-metrics.js`** (usado por `api/ambientes.js`).
- `server/session-admission-contract.js` (contrato "PDB-I1B", só testes o usavam) e seus testes.
- `tests/server/db-*.test.js`, `tests/server/fixtures/`, `tests/server/helpers/` do PDB.
- Testes de texto das migrations 160, 161 e 162 (`src/lib/supabase.migration160|161|162*.test.js`): comparavam o SQL
  com os contratos removidos. As migrations em si seguem como estavam.
- `scripts/dev/gerar-migration-240|280|305.mjs`: geradores únicos, dependiam do manifesto removido; as migrations
  que geraram já existem em `supabase/migrations/`.

## O que ficou

`server/release-core.js`, `release-store.js`, `release-prod-*.js`, `migration-sql-prod.js`, `db-metrics.js`,
`migration-rollback-check.js` (usado por `scripts/dev/checar-rollback-migration.mjs`), os testes deles e os
testes de texto das migrations 163 em diante.

## Como recuperar

O último commit que ainda tem o PDB é `a5e7bc60` (HML em 18/12/2026). Para trazer de volta:

```powershell
git checkout a5e7bc60 -- server tests/server src/lib scripts/dev
```

(ou `git revert` do commit que removeu). Depois rode `npm test`. Para retomar o PDB de fato, é preciso decidir o
escopo de novo: a automação de banco continuaria bloqueada (`DATABASE_STATUS`) até lá.

## Riscos desta remoção

- Quem alterar as migrations 160 a 162 não terá mais o teste de texto contra os contratos. Migration aplicada não
  se edita; mudança nova entra como migration nova.
- Os documentos `docs/dev/microgate-*` e `dr-drill-*` descrevem o PDB e ficam como histórico; os arquivos que
  citam deixaram de existir.
