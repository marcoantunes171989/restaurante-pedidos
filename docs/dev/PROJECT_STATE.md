# Project State — context bootstrap

Resumo curto para iniciar sessões (humanas ou Claude) sem re-derivar contexto.

## Stack

- **Frontend:** SPA React 19 + Vite 8 (`src/`).
- **API/server:** funções serverless Vercel em `api/*.js` (servidas apenas pela
  Vercel / `vercel dev`; o `vite` puro **não** serve `/api`).
- **Banco/Auth:** Supabase (Postgres + GoTrue). Migrations em
  `supabase/migrations/NNN_*.sql`.
- **Código:** GitHub.
- **Deploy:** Vercel — HML (`homologacao`) e PROD (`main`).

## Transição atual: local-first

- O desenvolvimento acontece **localmente** em feature branch, antes do HML.
- HML vem antes de PROD.
- O **mesmo SHA testado** em HML é o que deve ser promovido a PROD.
- O PDB (pipeline de release de banco) está **congelado em 72.5%** e seu código JS foi
  **arquivado** em 18/12/2026 (ver `pdb-arquivado.md`; as migrations SQL ficaram), tratado
  separadamente desta trilha.

Ver: `CURRENT_BASELINE.md`, `DEV_RULES.md`, `ENVIRONMENT_MATRIX.md`,
`DEV_STATUS.md`, `RELEASE_CHECKLIST.md`.

## Riscos conhecidos (hazards)

A. **`.env.local` ainda aponta para HML** até um gate futuro. Portanto
   `npm run dev:local` **deve BLOQUEAR** agora — comportamento esperado.

B. **`npm run deploy:prod`** existe e faz `vercel --prod` direto, contornando o
   fluxo de release via Git. **Proibido** no desenvolvimento local de rotina.

C. **`npm run test:e2e`** (`e2e/categorias.cjs`) usa PROD como fallback quando
   `PW_URL` não está definido. **Proibido** até ser protegido/configurado para
   um alvo seguro não-PROD.

D. **`scripts/seed-demo.mjs`** contém referência/credencial anon ligada a PROD.
   Não executar localmente. Não expor o valor.

E. **`api/ambientes.js`** contém alvos de health-check HML/PROD hardcoded
   (somente leitura). `npm run dev` (Vite) não serve `/api`; um futuro
   `vercel dev` exige configuração de segurança própria antes de uso.
