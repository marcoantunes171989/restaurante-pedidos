# Dev Rules (ativas)

## LOCAL FIRST

- Nunca desenvolver diretamente em `main` ou `homologacao`.
- Nenhum push sem autorização humana explícita.
- Nenhum deploy sem autorização humana explícita.
- Nunca force push.

## Git staging

Nunca usar:

- `git add .`
- `git add -A`
- `git add --all`

Somente staging explícito, arquivo por arquivo.

## Dados

- Não usar dados de negócio reais de HML/PROD em DEV.
- Não copiar dados do banco HML para PROD.
- Schema/migrations e dados de negócio são conceitos separados.

## Testes durante o desenvolvimento

- Testes focados primeiro.
- Suíte completa / build somente em checkpoints de release ou quando
  tecnicamente necessário.

## Comandos proibidos na rotina local

| Comando | Motivo |
|---|---|
| `npm run deploy:prod` | `vercel --prod` direto; contorna o fluxo de release via Git |
| `npm run test:e2e` | fallback para PROD se `PW_URL` ausente; proibido até `PW_URL` apontar explicitamente para alvo seguro não-PROD |
| `node scripts/seed-demo.mjs` | contém dependência/credencial ligada a PROD; proibido até ser removida ou protegida (nunca expor o valor) |
| `npm run dev` direto | não é o fluxo local normal (sem guard de ambiente) |

## Comando preferido

```
npm run dev:local
```

Roda `scripts/assert-local-env.mjs` antes do Vite; só sobe se `.env.local`
apontar para Supabase **local** (`https://localhost|127.0.0.1:54321`).

> Estado atual: `.env.local` ainda aponta para HML → `dev:local` **BLOQUEIA**
> (esperado) até o gate de ambiente local.

## Outros riscos conhecidos

- `api/ambientes.js` tem alvos de health-check HML/PROD hardcoded (read-only).
  Vite não serve `/api`; `vercel dev` futuro exige configuração de segurança
  separada.
