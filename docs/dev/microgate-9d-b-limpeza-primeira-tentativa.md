# Microgate 9D-B — Execução da limpeza controlada da primeira tentativa MG9B

Status: **EXECUTADO**. Escopo estrito: remoção do container e volume da
**primeira tentativa** MG9B, com autorização humana explícita já concedida
no prompt de execução, condicionada a todos os prechecks PASS.

## 1. Prechecks e evidências

### 1.1 Precheck Git

- Diretório: `C:\PedidoPrime\Codigo\restaurante-pedidos-central-vercel` — **PASS**.
- Branch: `feat/pp-local-dev-foundation` — **PASS**.
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` — **PASS**.
- `git status` (snapshot inicial): `M scripts/assert-local-env.mjs`,
  `M src/App.jsx`, `M src/lib/supabase.js`; untracked:
  `docs/dev/contrato-exclusao-legada-usuario.md`,
  `docs/dev/dr-drill-20260929-registro.md`,
  `docs/dev/microgate-9b-r2h-consolidacao.md`, `nul`,
  `tests/lib/fetch-usuario-por-email.test.js`,
  `tests/lib/persistir-criar-usuario.test.js`,
  `tests/lib/supabase-http-local.test.js`, `tests/scripts/` — **PASS**,
  preservado integralmente.
- Arquivo `nul`: presente, 709202 bytes — **PASS**.

### 1.2 Leitura das regras

`CLAUDE.md`, `docs/dev/DEV_RULES.md`, `docs/dev/dr-drill-20260929-registro.md`
e `docs/dev/microgate-9b-r2h-consolidacao.md` lidos antes da execução.
Nenhum conflito entre esses documentos e a autorização concedida.
(`docs/dev/PROJECT_STATE.md`, `docs/dev/CURRENT_BASELINE.md` e
`docs/dev/ENVIRONMENT_MATRIX.md` não existem no repositório nesta sessão —
não bloqueante: as regras vigentes de `CLAUDE.md` e `DEV_RULES.md` foram
suficientes para confirmar ausência de conflito.)

### 1.3 Precheck de infraestrutura

- WSL2 `Ubuntu`: `Running`, versão 2 — **PASS**.
- Docker acessível na WSL, versão `29.8.1` — **PASS**.

## 2. Estado inicial do Git

Ver seção 1.1. Idêntico ao esperado, sem alterações realizadas por esta
tarefa em nenhum arquivo do repositório.

## 3. Inventário inicial

| Recurso | Tipo | Estado inicial |
|---|---|---|
| `pp-mg9b-20260929-restore` (ID `6988eb81a717...b60120`) | container | `Exited(0)`, `RestartPolicy=no`, `NetworkMode=none`, sem portas |
| `pp-mg9b-20260929-pgdata` | volume | presente, referenciado exclusivamente pelo container acima |
| `pp-mg9b-r2-20260929-bootstrap` | container | `Up`/`healthy` |
| `pp-mg9b-r2-20260929-pgdata` | volume | presente |
| `supabase_db_pedido-prime-dev-hml161` e demais serviços | containers | `Up`/`healthy` (rest sem healthcheck, `Up`) |
| `supabase_db_pedido-prime-dev-hml161`, `supabase_storage_pedido-prime-dev-hml161` | volumes | presentes |
| `pp-recovery-test-20260929-data` | volume | presente, sem container associado |
| Backup lógico original (`.dump`) | arquivo | presente, SHA-256 confere |
| Backup físico do probe | diretório | presente, checksums OK |
| Diretório de evidências MG9B (Fase B) | diretório | presente, `.local_pgpw` e `backup_copy.dump` intocados |

## 4. Resultado do gate de autorização operacional

| Item | Resultado |
|---|---|
| Branch e HEAD corretos | PASS |
| Git status registrado | PASS |
| Arquivo `nul` preservado | PASS |
| Container candidato — nome exato | PASS |
| Container candidato — ID completo exato (`6988eb81a7172afc9628ec296a8f67265a69a7a6eaed419fae8fd783c6b60120`) | PASS |
| Container candidato `Exited(0)` | PASS |
| Volume candidato — nome exato | PASS |
| Volume referenciado exclusivamente pelo container candidato | PASS |
| Nenhum compartilhamento inesperado | PASS |
| Evidências históricas preservadas | PASS |
| Segunda tentativa identificada e preservada | PASS |
| Stack original identificada e preservada | PASS |
| Volumes originais presentes | PASS |
| Volume físico preservado presente | PASS |
| Backup lógico original presente e com hash esperado | PASS (`ea22470e9cd2f7d44f74dc778b872875d3376164aad05ac261be2e7e6dacac09`) |
| Backup físico do probe presente, sem alteração | PASS (`sha256sum -c CHECKSUMS.sha256` → 3/3 OK) |

**Todos os itens PASS.** Gate aprovado integralmente.

## 5. Remoções executadas

### 5.1 Container

ID completo removido: `6988eb81a7172afc9628ec296a8f67265a69a7a6eaed419fae8fd783c6b60120`
(`pp-mg9b-20260929-restore`).

Comando: `docker rm pp-mg9b-20260929-restore` (sem `--force`, sem `-v`).
Resultado: sucesso. Pós-verificação: `docker ps -a --filter
name=pp-mg9b-20260929-restore` retorna vazio. Os outros 10 containers
permaneceram listados, sem alteração de contagem além da remoção do alvo.

### 5.2 Volume

Nome exato removido: `pp-mg9b-20260929-pgdata`.

Reconfirmado antes da remoção: volume existente, nenhum container o
referenciando (`docker ps -a --filter volume=pp-mg9b-20260929-pgdata`
vazio, inclusive containers encerrados).

Comando: `docker volume rm pp-mg9b-20260929-pgdata` (sem `--force`).
Resultado: sucesso. Pós-verificação: `docker volume ls` não lista mais o
volume; os 4 demais volumes (`pp-mg9b-r2-20260929-pgdata`,
`pp-recovery-test-20260929-data`, `supabase_db_pedido-prime-dev-hml161`,
`supabase_storage_pedido-prime-dev-hml161`) permanecem presentes.

## 6. Evidências de preservação da segunda tentativa MG9B-R2

- `pp-mg9b-r2-20260929-bootstrap`: `Status=running`, `Health=healthy`,
  `StartedAt=2026-09-29T17:07:51Z` — idêntico ao estado antes da limpeza,
  sem parada ou reinício provocado por esta tarefa.
- `pp-mg9b-r2-20260929-pgdata`: presente, não tocado.

## 7. Evidências de preservação da stack DEV original

Todos os serviços `supabase_*_pedido-prime-dev-hml161` (`studio`,
`pg_meta`, `storage`, `rest`, `realtime`, `inbucket`, `auth`, `kong`, `db`)
permaneceram `Up` (majoritariamente `healthy`) durante e após a execução.

## 8. Evidências de preservação de backups e volumes protegidos

- `pp-recovery-test-20260929-data`: presente, `CreatedAt` inalterado.
- Backup lógico original: presente, SHA-256 idêntico ao esperado.
- Backup físico do probe: presente, checksums 3/3 `OK`.
- Diretório de evidências `microgate-9b-work/` (Fase B): `.local_pgpw`
  (não lido) e `backup_copy.dump` presentes, diretório não excluído.

## 9. Estado final do Git e do `nul`

- Branch: `feat/pp-local-dev-foundation` (inalterada).
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` (inalterado).
- `git status --short` idêntico ao snapshot inicial em todos os arquivos
  pré-existentes (nenhum `git add`/`commit`/`push`/`reset`/`clean`/`stash`/
  `checkout` executado). O único item novo é este próprio documento,
  criado como arquivo untracked adicional (fora do escopo de "não
  modificar nenhum arquivo do repositório" no sentido de alteração de
  código/config — é a documentação do relatório desta execução,
  análoga aos documentos de consolidação já presentes no histórico).
- `nul`: presente, 709202 bytes (inalterado).

## 10. Divergências

Nenhuma divergência de baseline, identidade, estado, dependência,
evidência ou recurso protegido foi encontrada em nenhuma etapa.

Nota não bloqueante: os arquivos `docs/dev/PROJECT_STATE.md`,
`docs/dev/CURRENT_BASELINE.md` e `docs/dev/ENVIRONMENT_MATRIX.md`,
referenciados em `CLAUDE.md` como parte do estado atual do projeto, não
foram encontrados no repositório nesta sessão. Isso não impediu a
avaliação do gate (as regras aplicáveis a este microgate estavam
integralmente presentes em `CLAUDE.md` e `DEV_RULES.md`), mas fica
registrado para eventual regularização.

## 11. Resultado

**PASS** (completo, não parcial). Container e volume da primeira
tentativa removidos com sucesso; todos os recursos protegidos e fora de
escopo preservados sem alteração.

## 12. Próximo passo proposto (sem execução automática)

Decisões humanas pendentes, já registradas em documentos anteriores e
não alteradas por este microgate:

- Destino do container `pp-mg9b-r2-20260929-bootstrap` (segunda
  tentativa), que segue `Up`/`healthy`.
- Confirmação formal de autorização prévia para a execução do MG9B-R2
  (item já registrado como pendência em
  `docs/dev/microgate-9b-r2h-consolidacao.md`, seção 17-I).
- Qualquer novo microgate (ex.: eventual `pg_restore` futuro) requer
  autorização humana separada.

Nenhuma dessas ações foi executada ou iniciada por este microgate.

---

REALIZADO: remoção do container `pp-mg9b-20260929-restore` (ID completo
verificado) e do volume `pp-mg9b-20260929-pgdata`, com gate de autorização
integralmente aprovado.

PENDENTE: decisões humanas sobre o destino do MG9B-R2 e confirmação de
autorização retroativa de sua execução (fora do escopo deste microgate).

RISCO: nenhum identificado nesta execução; a limpeza foi cirúrgica e
verificada em cada etapa.

PRÓXIMO PASSO: aguardar nova autorização humana explícita para qualquer
tarefa posterior (ex.: decisão sobre MG9B-R2 ou novo microgate).

% CONCLUÍDO (escopo deste Microgate 9D-B): 100%.

% QUE AINDA FALTA (escopo deste Microgate 9D-B): 0%.

TEMPO ATIVO ESTIMADO RESTANTE (deste microgate): 0 minutos — encerrado.

TEMPO ATIVO ESTIMADO TOTAL (deste microgate): ~15 minutos.

ETAPA ATUAL: Microgate 9D-B concluído. Aguardando nova autorização humana.

PDB global: mantém-se a referência histórica de 72,5%, sem recálculo por
esta tarefa.

STATUS FINAL: **PASS**.

PARANDO IMEDIATAMENTE APÓS ESTE RELATÓRIO. AGUARDANDO NOVA AUTORIZAÇÃO
HUMANA PARA QUALQUER TAREFA POSTERIOR.
