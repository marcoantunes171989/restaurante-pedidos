# Environment Matrix

| | DEV | HML | PROD |
|---|---|---|---|
| Código | feature branch local | `homologacao` | `main` |
| Banco | Supabase local | projeto `zzixvyspwszewhxzusot` | projeto `rwnzggjxhxnfrhstbxkm` |
| Deploy | nenhum | Vercel HML | Vercel PROD |
| Dados de negócio | somente seed fictício | — | reais |
| Propósito | desenvolvimento | validação humana | produção |

## Regras

- DEV **nunca** faz fallback silencioso para HML ou PROD.
- Credenciais de HML e PROD **nunca** devem ser necessárias para o DEV de rotina.
- O guard `scripts/assert-local-env.mjs` bloqueia qualquer alvo não-local.
