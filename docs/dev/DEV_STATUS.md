# Dev Status

Retrato do Git em **26/12/2026**. Envelhece a cada push: antes de confiar, rode os comandos do fim.

| Branch remota | Último commit | Papel |
|---|---|---|
| `main` | `1243baea` (24/12/2026) | PRODUÇÃO |
| `homologacao` | `d045bb91` (26/12/2026), antes do pacote único | HML |

- O que está em `homologacao` e ainda não em `main`: login em uma coluna, sem biometria e com QR Code opcional; Dashboard
  em abas; correções do funil, do aviso de conexão do WhatsApp, do PIN de supervisor; novo visual do caixa (PDV).
- Migrations só em `homologacao`: 377 a 385, 390 e 391 (as 381 a 384, 390 e 391 entram com o pacote único). O Git não diz se foram aplicadas; isso se confere em cada banco.
- `master` não aparece entre as branches remotas: não é usado.

## Autorizações

Nenhuma é permanente. Push, deploy, mudança em HML e qualquer ação em PROD pedem autorização explícita a cada vez.
O fluxo está em `CLAUDE.md` e `RELEASE_CHECKLIST.md`.

PDB: 72.5%, congelado (código arquivado em 18/12/2026; ver `pdb-arquivado.md`).

## Atualizar este retrato

```bash
git fetch origin
git log -1 --format='%h %cs' origin/main
git log -1 --format='%h %cs' origin/homologacao
git rev-list --left-right --count origin/main...origin/homologacao   # atrás / à frente
git diff --name-only origin/main origin/homologacao -- supabase/migrations
```
