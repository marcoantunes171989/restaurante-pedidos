# Dev Rules (ativas)

## Autocorreção controlada (permanente)

Após tarefa **autorizada**: executar → diagnosticar → corrigir (mínimo) →
revalidar → concluir com evidências, sem pedir aprovação por comando.

- Máx. 3 tentativas por causa, cada uma com hipótese nova verificável.
- Não contornar autorização humana, isolamento DEV/HML/PROD, migrations,
  recovery, segurança admin ou aprovações do Cursor.
- Correção fora do escopo autorizado = fail-closed; seguir só o que for seguro.
- Entregar `RESULTADO_GLOBAL` + causas/correções/bloqueios; sem PASS sem prova.
- Regra Cursor: `.cursor/rules/autocorrecao-controlada.mdc`.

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
apontar para Supabase **local** (`http://127.0.0.1:54421` / `http://localhost:54421`).
A porta `54321` no host pertence a outra stack (ex.: HML local) e é
**rejeitada** pelo guard — não usar como fallback.

> Estado atual (PP-DEV05-R1): `.env.local` classificado como `LOCAL_HTTP`
> em `127.0.0.1:54421` → `dev:local` **PERMITIDO** quando o guard passa.

## Outros riscos conhecidos

- `api/ambientes.js` tem alvos de health-check HML/PROD hardcoded (read-only).
  Vite não serve `/api`; `vercel dev` futuro exige configuração de segurança
  separada.
