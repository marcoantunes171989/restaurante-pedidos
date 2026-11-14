# Análise para melhoria do desenvolvimento — Pedido Prime

- **Data:** 2026-11-14 · **Branch:** `feat/pp-local-dev-foundation` (11 commits à frente de `origin/homologacao`, sem push)
- **Base:** portão de qualidade completo (lint, build, vitest, node:test), revisão do diff e a análise
  de ambientes em `docs/dev/ANALISE_IGUALDADE_AMBIENTES.md`.

## 1. Estado atual medido

| Portão | Resultado |
|---|---|
| Build (`npm run build`) | ✅ OK |
| Vitest (`npm run test`) | ⚠️ 5048 ✅ / **5 ❌** (2 arquivos) — ver §2.1 |
| node:test (`npm run test:node`) | ✅ 39/39 |
| Lint (`npm run lint`) | ⚠️ 212 erros / 38 avisos — **todos pré-existentes** (antes: 1220 problemas por lint de artefato `dist-vpn`) |
| Guard de ambiente | ✅ `verify-contract: PASS`, `LOCAL_ENV_GUARD = PASS` |

## 2. Prioridades

### P0 — Corrigir antes de qualquer promoção para HML

**2.1 Migration 166 desfaz o write-fence da 162 em `pub_criar_pedido_v2`.**
A 166 (PROD-exact) recria a função *depois* da 162, então numa aplicação sequencial a RPC pública de
pedido perde o guard de manutenção. Os testes `tests/server/db-release-i2d1-write-fence.test.js`
(4 falhas) detectam isso corretamente — **não ajustar os testes para passar**.
Caminhos possíveis (decisão humana):
- a) reescrever a 162 tomando o corpo da 166 como pré-imagem + as 2 linhas do guard; ou
- b) uma migration posterior (ex. 169) que reaplica o guard sobre o corpo PROD-exact; ou
- c) mover a 166 para antes da 162 na cadeia (renumeração — exige cuidado com o histórico de HML).

> **Status (2026-11-14): RESOLVIDO pela migration 169** (`169_pub_criar_pedido_v2_write_fence_reaplicado.sql`,
> opção b). Corpo = 166 + as 2 linhas do guard (removidas, byte a byte igual à 166); pré-imagens aceitas
> 166/162/169, demais fail-closed; probe WFC-2 recriado com o manifesto atual
> (`066562a5…`; entrada v2 → origin 169, md5 `7006fcdd…`). Dry-run com ROLLBACK no laboratório local de HML:
> caminho HML (162→163→164→169) e caminho PROD-like (…→166→169) → probe `inventoryComplete=true`, sem
> caminhos ausentes/não verificados; antes da 169 o probe acusava `RPC:pub_criar_pedido_v2/12:BODY_DRIFT`.
> Suíte: 5061/5061. **Não aplicada em nenhum ambiente.**
>
> **Novo bloqueio encontrado (decisão humana):** o precheck da 162 exige que `pub_criar_pedido_v2` tenha o corpo
> da 134 (md5 `fab6da07…`). HML tem esse corpo ✅, mas **PROD e DEV têm o corpo PROD-exact da 166
> (`8290a354…`) → a 162, como está escrita, falha fechado em PROD/DEV**. Opções: (1) aceitar também a
> pré-imagem 166 no precheck da 162 (ela não foi aplicada em lugar nenhum, mas o sha256 dela está pinado nos
> testes); (2) em PROD, restaurar temporariamente o corpo 134 antes da 162 (não recomendado); (3) migration
> separada que aplica o restante da 162 sem a reescrita da v2 em ambientes PROD-exact, seguida da 169.
> Ordem por ambiente: HML `162 → 163 → 164 → 169` (a 166 vira desnecessária ali; se aplicada, exige o GUC
> `app.pp_allow_pub_v2_overwrite`); PROD depende da decisão acima.
>
> **Decisão tomada (2026-11-14): opção (1) — aceitar a pré-imagem 166 na 162.** O precheck da 162 ganhou
> `alt_preimage_md5` (`8290a354…`) **somente** para `pub_criar_pedido_v2`; demais funções seguem com pré-imagem única.
> Novo sha256 (LF) da 162: `772ab945…` (antes `6cd6c556…`; a 162 não estava aplicada em nenhum ambiente).
> Em PROD/DEV a 162 instala o corpo 134 + guard e a **169 deve ser aplicada na mesma janela de manutenção**.
> Ensaio com ROLLBACK no laboratório local: `166 → 162 → 163 → 164 → 169` → probe `inventoryComplete=true`;
> caso negativo (corpo desconhecido) → precheck da 162 falha fechado.
>
> | Ambiente | Corpo atual da v2 | Sequência |
> |---|---|---|
> | HML | 134 (`fab6da07`) | `162 → 163 → 164 → 169` |
> | PROD | 166 (`8290a354`) | `139 … 161 → 162 → 163 → 164 → 169` (mesma janela para 162…169) |
> | DEV | 166 (`8290a354`) | `162 → 163 → 164 → 169` após a reconstrução da Fase 1 |

**2.2 Inventário 163+ desatualizado.** *(resolvido junto com a 169: lista 163–169)* `src/lib/supabase.migration162.test.js` fixa a lista `163–164`;
agora existem 163–168. Atualizar a lista **junto** com a decisão de 2.1 (é um gate de política).

### P1 — Processo de banco

- **Proibir alteração direta via SQL Editor** em HML/PROD: foi a origem do drift que a 168 precisou
  reconciliar (62 FKs, policies, funções de relatório, realtime).
- **Paridade automática:** transformar as consultas de catálogo/diff usadas na análise
  (catálogo por hash + detalhe por objeto) em `scripts/dev/env-parity/` e rodar como gate antes de cada
  release (resultado esperado: 0 diferenças fora das exceções aprovadas).
- **DEV reconstruído pela cadeia completa:** o DEV atual pulou 126–137, 016 (índice) e outras;
  reconstruir aplicando todas as migrations (Fase 1 do plano de igualdade).
- **Owner no DEV:** 77/85 tabelas de `supabase_admin` (remoto: `postgres`) → aplicar migrations no DEV
  exige o role owner; padronizar (DR-OWNER-MODEL).
- **Hook de migrations** (`.claude/skills/migrations-supabase/hook-on-migration-change.sh`) gera o bundle
  com **todas** as migrations (50 mil linhas) a cada edição. Gerar só as alteradas (`bundle-migrations.sh <nº>`),
  para nunca entregar um bundle perigoso por engano.

### P2 — Código

- **`src/App.jsx` tem 25.302 linhas** (e `src/lib/supabase.js`, 4.110). Concentra 167 dos 212 erros de lint
  (`react-hooks/purity` 34, `set-state-in-effect` 27, `static-components` 27, `no-empty` 35…).
  Recomendação: extrair por domínio (bootstrap/Realtime, pedidos, acessos, fiscal, cardápio) com
  testes de lifecycle já existentes como rede de proteção; zerar `react-hooks/*` primeiro — são riscos
  de runtime, não estética.
- **Bootstrap Realtime repetitivo:** ~45 blocos `if (!acessosCancelado) { try { unsubs.push(escutarX(...)) } catch {} }`.
  Um helper `assinar(escutarX, setter)` reduz para uma linha por tabela e elimina divergências.
- **Débito de lint pré-existente:** fixar baseline (ex.: `eslint --max-warnings` por arquivo ou lista de
  exceções) e impedir crescimento em CI.

### P3 — Fluxo de trabalho e higiene

- **Skills desatualizadas:** `finalizar-tarefa` e `testes-apos-execucao` ainda mandam “push no master + deploy”,
  contrariando o modo LOCAL FIRST do `CLAUDE.md`. Atualizar para: commit na feature branch → push só com
  autorização → PR para `homologacao` → `RELEASE_CHECKLIST`.
- **Branches locais defasadas:** `main` e `homologacao` locais estão atrás de `origin`; usar sempre
  `origin/*` como referência (ou `git fetch` antes de comparar).
- **Arquivos-lixo na raiz** criados por comandos de shell mal escapados (`%vn…`, `1{c[$NF]++}`,
  `{{.Destination}}…`, `\357\201\234`). Não versionados; remover manualmente.
- **Least privilege no assistente:** o conector `hml-write` fica disponível em toda sessão; manter
  habilitado só quando houver tarefa autorizada de escrita em HML. `.cursor/mcp.json` passou a ser ignorado pelo Git.
- **Documentação:** `docs/dev` tem 18+ registros de microgates; consolidar o estado vigente em
  `PROJECT_STATE.md` e arquivar os registros históricos em `docs/dev/historico/`.

## 3. Próximos passos sugeridos (ordem)

1. Decidir 2.1 (166 × 162) e atualizar 2.2 → suíte 100% verde.
2. Decisões pendentes da análise de ambientes (DR-PUSH, DR-PG-CRON, storage, watermark, 163).
3. Fase 1 do plano de igualdade (DEV reconstruído) com o gate de paridade automatizado.
4. Push da branch e PR para `homologacao` (com autorização).
5. Refatoração incremental do `App.jsx`, começando pelo bootstrap Realtime.
