# Current Baseline

Snapshot registrado em PP-LOCAL-DEV-01E (2026-09-24). Sem segredos.

| Referência | SHA |
|---|---|
| LOCAL DEV BASE | `8d2303a0f1d5699c519a300290ee68bc6cb5564d` |
| origin/homologacao | `8d2303a0f1d5699c519a300290ee68bc6cb5564d` |
| origin/main | `5abe71b12e61b42e03b76283a3f3e2ff47bf597c` |

- Local development branch: `feat/pp-local-dev-foundation`
- PDB (Database Release Pipeline): **72.5% — FROZEN** (código JS arquivado em 18/12/2026, ver `pdb-arquivado.md`)

## HML database — estado conhecido

| Migration | HML |
|---|---|
| 160 | applied |
| 161 | applied |
| 162 | **NOT applied** |

**Distinção importante:** a migration 162 existe no Git, mas **NÃO** está aplicada no HML.

> Nunca interpretar a presença de um arquivo em `supabase/migrations/` como
> aplicação no banco remoto. Estado remoto só se confirma no próprio banco,
> com autorização explícita.
