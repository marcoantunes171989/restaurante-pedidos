# DR Drill 2026-09-29 — Registro de auditoria independente pré-execução

Status: EM ANDAMENTO — nenhuma ação de escrita em banco, volume ou
container foi executada até o momento. Este documento é um registro
técnico de uma trilha independente, **não** parte do PDB (que permanece
congelado em 72,5%) e **não** altera o roadmap funcional em
`DEV_STATUS.md`.

## Escopo

Ensaio de recuperação de disaster-recovery em ambiente DEV local
(WSL2 Ubuntu + Docker), isolado do fluxo HML/PROD. Não afeta `main`,
`homologacao`, nem bancos remotos.

## Estado do repositório no momento da auditoria

- Branch: `feat/pp-local-dev-foundation`
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f`

## A. Evidências verificadas diretamente nesta auditoria independente

Comandos executados e saídas observadas:

- `wsl.exe -l -v` → distro `Ubuntu`, estado `Running`, versão 2.
- `wsl.exe -d Ubuntu -- docker version --format '{{.Server.Version}}'`
  → `29.8.1`.
- `git rev-parse --abbrev-ref HEAD` → `feat/pp-local-dev-foundation`.
- `git rev-parse HEAD` → `b56aeccfcba63e87c4f214d3db49095c8d6dd54f`.
- `docker inspect supabase_db_pedido-prime-dev-hml161` →
  `State.Status=running`, `Health.Status=healthy`,
  imagem `public.ecr.aws/supabase/postgres:17.6.1.167`,
  rede `pedido-prime-local-network`, porta `5432/tcp -> 127.0.0.1:54322`.
- `docker inspect pp-restore-probe-20260929` →
  ID `90e3a02c5d4fddd602800fc26b686afc365ff9c1fad7207b9c8d10309a67a812`
  (confere com o valor previamente informado), `State.Status=running`,
  `Health.Status=healthy`, rede `none`, volume próprio montado
  `pp-restore-probe-20260929-data`.
- `docker volume ls` (filtrado por `pp-`) → confirma **dois volumes
  distintos**: `pp-recovery-test-20260929-data` e
  `pp-restore-probe-20260929-data`.
- `docker volume inspect pp-recovery-test-20260929-data` → existe,
  `CreatedAt=2026-09-29T10:09:36-03:00`, driver `local`.
- `docker ps -a --filter name=pp-recovery-test-20260929` → nenhum
  container encontrado (confirma isolamento: o volume de recuperação
  não está anexado a nenhum container).
- Inspeção read-only do volume via container descartável:
  `docker run --rm --network none -v pp-recovery-test-20260929-data:/checkvol:ro
  --entrypoint /bin/sh public.ecr.aws/supabase/postgres:17.6.1.167 -c "..."`
  (imagem já presente localmente, sem pull) →
  - `PG_VERSION` = `17`
  - `backup_manifest` presente (`-rw-------`, 199822 bytes)
  - `backup_label` presente (`-rw-r-----`, 234 bytes)
  - `pg_wal/` populado (contém segmento WAL e `archive_status/`)
  - Ownership `postgres:postgres` em todo o diretório; permissões
    `700`/`750` consistentes com um data directory do PostgreSQL.
- Pós-inspeção: `docker ps` confirma que o container auxiliar foi
  auto-removido (`--rm`); `docker ps -a --filter volume=pp-recovery-test-20260929-data`
  retorna vazio — nenhum container remanescente referencia o volume.
- `sha256sum -c CHECKSUMS.sha256` executado em
  `/home/administrator/pedido-prime-backups/dev-local-temp-probe/pp_probe_20260929_basebackup/`
  → `base.tar.gz: OK`, `pg_wal.tar.gz: OK`, `backup_manifest: OK`,
  código de saída `0`.

## B. Evidência histórica não revalidada nesta auditoria

- Um resultado de `pg_verifybackup PASS` foi mencionado em relatório de
  execução anterior a esta sessão. **Não foi reexecutado nesta
  auditoria independente** e não deve ser tratado como fato verificado
  até que seja repetido com comando e saída registrados.

## C. Recuperação funcional — ainda não testada

O PostgreSQL do volume `pp-recovery-test-20260929-data` **não foi
iniciado** nesta auditoria. Nenhuma validação lógica (conexão,
consultas, integridade de schema/dados) foi realizada.

## D. Recuperação íntegra do banco original — ainda não comprovada

O que foi comprovado é a **integridade física** dos artefatos de
backup (checksums corretos) e a **presença estrutural esperada** de um
base backup do PostgreSQL 17 (PG_VERSION, backup_manifest,
backup_label, pg_wal). Isso não constitui prova de que o banco
recuperado, uma vez iniciado, será funcional ou conterá os dados
originais íntegros — essa validação depende das etapas 8C-3/8C-4
abaixo, ainda não autorizadas.

## Plano futuro proposto (não autorizado para execução)

O próximo ensaio deverá ser dividido em autorizações separadas:

- **8C-1** — clonagem isolada do volume `pp-recovery-test-20260929-data`
  para um volume novo, preservando o volume originalmente auditado
  intocado.
- **8C-2** — validação da cópia (checksums/estrutura) e verificação das
  condições de inicialização antes de qualquer boot do Postgres.
- **8C-3** — criação e inicialização do container de recuperação
  usando **somente a cópia** (nunca o volume original auditado),
  `NetworkMode=none`, sem publicação de porta.
- **8C-4** — consultas de leitura no container recuperado e comparação
  dos objetos relevantes com o container temporário protegido
  (`pp-restore-probe-20260929`).
- **8D** — limpeza dos recursos temporários, mediante autorização
  posterior e separada.

Estas etapas são propostas para discussão; nenhuma delas está
autorizada para execução neste momento.

## 8C-2 — Validação técnica pré-inicialização (execução em 2026-09-29)

Modo: exclusivamente leitura. Nenhum container final criado, nenhum volume
modificado, nenhum PostgreSQL adicional iniciado.

### Precheck

- Branch confirmada: `feat/pp-local-dev-foundation`.
- HEAD confirmado: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` (inalterado).
- `git status --short` idêntico ao snapshot inicial da sessão (mesmos
  arquivos modificados/untracked); arquivo `nul` preservado.
- WSL `Ubuntu` — `Running`, versão 2.
- Docker Engine acessível na WSL, versão `29.8.1`.
- Imagem `public.ecr.aws/supabase/postgres:17.6.1.167` presente localmente
  (ID `6942962433a5`) — sem pull.
- `supabase_db_pedido-prime-dev-hml161` — `running`/`healthy`.
- `pp-restore-probe-20260929` — `running`/`healthy`, rede `none`.
- Volumes do ensaio existentes: `pp-recovery-test-20260929-data` e
  `pp-recovery-test-20260929-clone-data`.
- Nenhum container `pp-recovery-test-20260929` (final) encontrado.
- Nenhum container associado ao volume clone
  (`docker ps -a --filter volume=pp-recovery-test-20260929-clone-data`
  vazio).

Nenhuma divergência. Precheck: PASS.

### Inspeção comparativa dos volumes (origem vs. clone)

Container descartável único, `--rm --network none --entrypoint /bin/sh`,
ambos os volumes montados `:ro` simultaneamente (sem tocar no volume do
original nem no do temporário):

- `PG_VERSION`: `17` em ambos.
- `backup_manifest`: 199822 bytes em ambos (`-rw-------`, `postgres:postgres`).
- `backup_label`: 234 bytes em ambos (`-rw-r-----`, `postgres:postgres`).
- Contagem de arquivos: 1010 em ambos.
- Links simbólicos: 0 em ambos.
- `pg_wal/`: idêntico em estrutura — segmento
  `000000010000000000000002` (16 MiB), `archive_status/`, `summaries/`.
- Ownership/permissões do diretório raiz do data directory: idênticos
  entre origem e clone (`postgres:postgres`, `700` no topo, `750` em
  subdiretórios, consistente com data directory PostgreSQL padrão).
- Nenhuma divergência estrutural encontrada entre origem e clone.

Exit code do container de inspeção: `0`.

### Verificação de backup (pg_verifybackup no clone, read-only)

- Binário: `/nix/var/nix/profiles/default/bin/pg_verifybackup`,
  versão `pg_verifybackup (PostgreSQL) 17.6` — mesma major version do
  cluster (17), compatível.
- Execução completa (sem `-n`, portanto **incluindo verificação de WAL**)
  sobre o volume clone montado `:ro`:
  resultado `backup successfully verified`, exit code `0`.
- A montagem somente-leitura funcionou sem necessidade de escrita —
  `pg_verifybackup` é uma operação de leitura pura.

### Compatibilidade de inicialização

- Entrypoint da imagem: `docker-entrypoint.sh`.
- CMD padrão da imagem: `postgres -D /etc/postgresql` (o container
  original usa um wrapper `sh -c` que injeta configuração de secrets via
  `ALTER DATABASE`/`ALTER USER` antes de `exec docker-entrypoint.sh
  postgres -D /etc/postgresql` — não há segredo impresso neste registro).
- `PGDATA` (env da imagem): `/var/lib/postgresql/data`. O container
  original e o temporário montam o respectivo volume nesse mesmo caminho
  (`/var/lib/postgresql/data`, `RW=true`).
- UID/GID do usuário `postgres` no container original: `uid=100(postgres)
  gid=101(postgres)`, grupos `101(postgres),102(wal-g)` — consistente com
  o ownership `postgres:postgres` observado nos volumes.
- Nenhum arquivo de recovery/lock residual no clone: `recovery.signal`,
  `standby.signal`, `recovery.conf` e `postmaster.pid` — todos ausentes
  (confirmado com `ls` direto por arquivo, exit code 1 esperado "No such
  file or directory" para os cinco). Estado limpo, compatível com um
  base backup (`backup_label` presente + WAL disponível é o padrão
  esperado de `pg_basebackup`, não uma pendência de recovery).
- `postgresql.auto.conf`: apenas o cabeçalho padrão gerado pelo
  PostgreSQL (nenhuma diretiva customizada residual).
- `tablespace_map`: presente, 0 bytes (sem tablespaces adicionais).
- Nenhuma dependência externa ausente identificada para o boot dentro do
  próprio volume clonado.
- PostgreSQL **não foi iniciado** nesta etapa. `pg_hba.conf` não foi
  modificado nem inspecionado em conteúdo além da listagem de metadados.

### Plano definitivo do 8C-3 (preparado, não executado)

Comandos propostos para autorização futura — **nenhum executado nesta
etapa**:

```
# 1) Verificação de configuração antes do boot (leitura, sem iniciar Postgres)
docker run --rm --network none \
  -v pp-recovery-test-20260929-clone-data:/clone:ro \
  --entrypoint /bin/sh \
  public.ecr.aws/supabase/postgres:17.6.1.167 \
  -c "pg_verifybackup /clone && ls -la /clone/PG_VERSION"

# 2) Criação e start controlado do container final, isolado
docker create \
  --name pp-recovery-test-20260929 \
  --network none \
  -v pp-recovery-test-20260929-clone-data:/var/lib/postgresql/data \
  -e POSTGRES_HOST=/var/run/postgresql \
  public.ecr.aws/supabase/postgres:17.6.1.167 \
  postgres -D /var/lib/postgresql/data

docker start pp-recovery-test-20260929

# 3) Captura de logs e espera por prontidão (timeout definido, ex.: 60s)
docker logs -f pp-recovery-test-20260929   # observar recovery/WAL replay
docker exec pp-recovery-test-20260929 pg_isready -U postgres

# 4) Verificação lógica mínima (somente leitura)
docker exec pp-recovery-test-20260929 psql -U postgres -c "SELECT 1;"
```

Salvaguardas obrigatórias no 8C-3: imagem exata acima, `NetworkMode=none`,
nenhuma porta publicada, nenhum volume do original
(`pp-recovery-test-20260929-data`) ou do temporário
(`pp-restore-probe-20260929-data`) referenciado, nenhuma alteração de
`pg_hba.conf` ou outra configuração fora do que já está no clone.
Timeout de prontidão e captura de logs completos antes de qualquer
`SELECT`. Este plano **não foi executado** — aguarda autorização humana
separada para 8C-3.

### Estado final (pós 8C-2)

- Containers: `supabase_db_pedido-prime-dev-hml161`
  (`running`/`healthy`), `pp-restore-probe-20260929`
  (`running`/`healthy`). Nenhum container `pp-recovery-test-20260929`
  criado.
- Volumes: os três volumes do ensaio (`...-data`, `...-clone-data`,
  `pp-restore-probe-20260929-data`) permanecem exatamente como estavam,
  sem modificação (todas as montagens desta etapa foram `:ro`).
- Git: branch e HEAD inalterados; `git status --short` idêntico ao
  snapshot inicial; `nul` preservado.
- Nenhum commit, push ou deploy realizado.
- Nenhum acesso a HML ou produção realizado nesta etapa.

STATUS: **PASS**.

PARADA CONFORME INSTRUÇÃO (na época) — 8C-3 e 8C-4 ainda não haviam sido
executados neste ponto do registro. As seções abaixo consolidam os
resultados dos microgates 8C-3 e 8C-4, executados em sessões
subsequentes e autorizados separadamente.

## 8C-3 — Criação e inicialização do container de recuperação (consolidação)

Fonte: relatório de execução de sessão anterior a esta consolidação.
Os itens abaixo **não foram reexecutados** nesta sessão de consolidação
documental — ver seção "Verificação direta nesta sessão de consolidação"
logo adiante para o que foi confirmado agora por leitura.

### Resultados relatados

- Reconciliação de contagens do base backup: **1.010 arquivos regulares
  + 27 diretórios = 1.037 entradas**.
- Comparação física entre volume de origem (`pp-recovery-test-20260929-data`)
  e clone (`pp-recovery-test-20260929-clone-data`) sem divergência.
- `pg_verifybackup` com resultado **PASS**, incluindo verificação de WAL
  (execução completa, sem a flag `-n`).
- Criação controlada do container `pp-recovery-test-20260929`:
  - `NetworkMode=none`.
  - Nenhuma porta publicada.
  - Montagem exclusiva do volume **clone** em
    `/var/lib/postgresql/data` (o volume de origem
    `pp-recovery-test-20260929-data` e o volume do probe
    `pp-restore-probe-20260929-data` não foram referenciados).
  - Inicialização bem-sucedida do PostgreSQL (sem sinalizadores de
    recovery pendente, sem erros fatais reportados).
  - `pg_isready` e `SELECT 1;` bem-sucedidos.
- Preservação dos recursos protegidos
  (`supabase_db_pedido-prime-dev-hml161`, `pp-restore-probe-20260929` e
  seus volumes) — nenhum deles foi alterado, parado ou removido.

### Incidente documental durante o 8C-3

O relatório de execução do 8C-3 registra que **este documento foi
editado indevidamente durante a execução do 8C-3** (fora do escopo
autorizado daquela sessão) e que a alteração foi **revertida**, segundo
o próprio relatório da execução.

Esta consolidação **não possui evidência de hash/diff** (ex.: SHA-256
antes/depois, ou histórico de versionamento do arquivo — o documento é
`untracked` no Git, sem histórico de commits para comparar) que
comprove tecnicamente que a reversão foi completa e exata. Por isso,
**não se afirma aqui que a reversão foi comprovada por hash**; registra-se
apenas que (a) um desvio de escopo documental ocorreu, (b) uma reversão
foi relatada, e (c) essa reversão não foi verificada de forma
independente nesta sessão. O conteúdo do documento até a seção "8C-2"
(acima) foi conferido nesta sessão de consolidação e é consistente
internamente (numeração de etapas, referências de recursos e HEAD
batem com o restante do registro), o que é evidência indireta — não
prova criptográfica — de integridade.

## 8C-4 — Consultas de leitura e comparação de inventário lógico (consolidação)

### Resultados relatados (sessão de execução anterior)

- PostgreSQL 17.6 em ambos os ambientes (recuperado e probe).
- Recovery concluído sem pendências.
- Inventários lógicos equivalentes entre o container recuperado e o
  `pp-restore-probe-20260929`.
- 13 schemas · 8 tabelas · 3 views · 2 sequences · 77 functions ·
  6 extensions · 31 roles · 25 memberships · 13 owners ·
  54 permissões de tabela · 5 objetos em `auth` ·
  7 registros em `auth.schema_migrations`.
- `pg_net` na versão `0.20.4` entre as extensions.
- Roles específicas do Supabase equivalentes entre os dois ambientes.
- Contagens e amostras de dados comparáveis equivalentes.

### Verificação direta nesta sessão de consolidação

Autorização desta tarefa é restrita à edição do presente arquivo, mas o
próprio prompt de execução instrui confirmar dados relatados "quando
necessário" com comandos de leitura. Como o container
`pp-recovery-test-20260929` já estava `running`/`healthy` (criado em
sessão anterior — nenhum container foi criado, iniciado ou parado por
esta tarefa), foram executados apenas comandos de leitura
(`docker inspect`, `docker exec ... psql -c "SELECT ..."`,
`pg_isready`) contra esse container já existente, sem qualquer escrita:

- `docker inspect pp-recovery-test-20260929` → `Status=running`,
  `Health=healthy`, `NetworkMode=none`, sem portas publicadas, único
  mount = `pp-recovery-test-20260929-clone-data` → `/var/lib/postgresql/data`
  (`RW=true`). **Confirma diretamente** o isolamento de rede e a
  montagem exclusiva do clone relatados no 8C-3.
- `pg_isready -U postgres` → `accepting connections`. **Confirmado.**
- `SELECT 1;` → `1`. **Confirmado.**
- `SHOW server_version;` → `17.6`. **Confirmado.**
- Contagem de schemas (lista completa via
  `information_schema.schemata`): `auth, extensions, graphql,
  graphql_public, information_schema, net, pg_catalog, pg_toast,
  pgbouncer, public, realtime, storage, vault` = **13 schemas**.
  **Confirmado, bate com o relatado.**
- Tabelas base fora de `pg_catalog`/`information_schema`:
  `auth.audit_log_entries`, `auth.instances`, `auth.refresh_tokens`,
  `auth.schema_migrations`, `auth.users`, `net._http_response`,
  `net.http_request_queue`, `vault.secrets` = **8 tabelas**, das quais
  **5 em `auth`**. **Confirmado, bate com o relatado** (8 tabelas e 5
  objetos em `auth`). `public` não contém tabelas base neste probe
  (esperado — base bootstrap do Supabase, sem migrations de aplicação).
- Views: `extensions.pg_stat_statements`,
  `extensions.pg_stat_statements_info`, `vault.decrypted_secrets` =
  **3 views**. **Confirmado.**
- Sequences: `auth.refresh_tokens_id_seq`,
  `net.http_request_queue_id_seq` = **2 sequences**. **Confirmado.**
- Functions fora de `pg_catalog`/`information_schema`: **77**.
  **Confirmado.**
- Extensions (`pg_extension`): `pg_net 0.20.4`,
  `pg_stat_statements 1.11`, `pgcrypto 1.3`, `plpgsql 1.0`,
  `supabase_vault 0.3.1`, `uuid-ossp 1.1` = **6 extensions**, incluindo
  **`pg_net 0.20.4`**. **Confirmado.**
- Roles (`pg_roles`): **31**. **Confirmado.**
- Memberships (`pg_auth_members`): **25**. **Confirmado.**
- Permissões de tabela (`information_schema.role_table_grants`, fora de
  `pg_catalog`/`information_schema`): **54**. **Confirmado.**
- `auth.schema_migrations`: **7 registros**. **Confirmado.**
- Owners: uma consulta direta de proprietários distintos apenas sobre
  `pg_tables` (excluindo `pg_catalog`/`information_schema`) retornou
  **2**, não **13**. A definição usada no relatório original para
  "13 owners" não foi reproduzida nesta sessão (provavelmente conta
  proprietários distintos por um critério mais amplo — ex.: tabelas +
  views + sequences + schemas + functions, ou por schema em vez de por
  objeto). **Este item específico não foi reconciliado nesta sessão** e
  não deve ser tratado como confirmado nem como contraditado até que a
  metodologia exata de contagem seja documentada e a consulta seja
  repetida com ela.
- `supabase_migrations` (schema de controle de migrations do CLI
  Supabase): **ausente** neste probe. **Confirmado** — consistente com
  a limitação já registrada abaixo.

Todos os itens acima, exceto "owners", foram **confirmados diretamente
nesta sessão** por leitura no container já existente, sem qualquer
escrita, criação, parada ou remoção de container/volume.

A equivalência ponto a ponto entre o container recuperado e o
`pp-restore-probe-20260929` (comparação lado a lado dos dois ambientes)
não foi reexecutada nesta sessão — os números acima foram verificados
apenas no lado recuperado, e batem com os valores relatados para ambos
os lados no relatório da execução anterior.

## 4. Limitações

Registram-se expressamente as seguintes limitações do ensaio,
independentemente do resultado positivo do 8C-3/8C-4:

- O probe (`pp-restore-probe-20260929`) é um **ambiente parcial**, não
  uma réplica completa do banco DEV original.
- O teste demonstrou **recuperação funcional** do base backup e
  **equivalência lógica com esse probe parcial** — não com o banco DEV
  original completo em produção de desenvolvimento.
- A **recuperação íntegra do banco DEV original** (com todos os dados
  de aplicação, não apenas o bootstrap do Supabase) **não foi
  demonstrada** por este ensaio.
- A **ausência do schema `supabase_migrations`** no probe/recuperado
  (confirmada diretamente nesta sessão) **não deve ser apresentada
  como evidência de recuperação integral** — ao contrário, é evidência
  de que este é um ambiente de bootstrap, sem o histórico de migrations
  da aplicação aplicado.
- O **volume físico preservado** (`pp-recovery-test-20260929-data`,
  volume de origem, nunca montado em modo leitura-escrita nesta
  trilha) **não deve ser utilizado em testes destrutivos**. Todos os
  testes de inicialização usaram exclusivamente o volume **clone**
  (`pp-recovery-test-20260929-clone-data`).

## 5. Plano proposto para o 8D (não autorizado para execução)

### Inventário dos recursos do ensaio

**A. Recursos originais protegidos (não tocar):**

- Container `supabase_db_pedido-prime-dev-hml161` (ambiente DEV local
  ativo, fora do escopo do ensaio).
- Volume `pp-recovery-test-20260929-data` — cópia de backup original
  auditada no início do ensaio; nunca montado em RW.

**B. Backups e evidências a preservar:**

- `/home/administrator/pedido-prime-backups/dev-local-temp-probe/pp_probe_20260929_basebackup/`
  (com `CHECKSUMS.sha256` validado) e quaisquer logs/saídas de comando
  já capturados nos relatórios de execução do 8C-2/8C-3/8C-4.
- Este documento (`docs/dev/dr-drill-20260929-registro.md`).

**C. Recursos temporários potencialmente elegíveis para limpeza
futura (não presumir remoção automática — decisão humana no 8D):**

- Container `pp-recovery-test-20260929` (recuperado a partir do clone
  — atualmente `running`/`healthy`).
- Container `pp-restore-probe-20260929` (ambiente de comparação —
  atualmente `running`/`healthy`, rede `none`).
- Volume `pp-recovery-test-20260929-clone-data` (clone usado para o
  boot do 8C-3; consumido pelo container recuperado).
- Volume `pp-restore-probe-20260929-data` (usado pelo probe).

### Comandos propostos para o 8D (apresentados, não executados)

```
# Parar e remover o container recuperado (após validação humana final)
docker stop pp-recovery-test-20260929
docker rm pp-recovery-test-20260929

# Parar e remover o container probe (se decidido preservável apenas via backup)
docker stop pp-restore-probe-20260929
docker rm pp-restore-probe-20260929

# Remover volumes temporários (SOMENTE após confirmação de que
# evidências/backups relevantes já estão preservados fora do ensaio)
docker volume rm pp-recovery-test-20260929-clone-data
docker volume rm pp-restore-probe-20260929-data

# O volume de origem (pp-recovery-test-20260929-data) NÃO consta nesta
# lista de remoção proposta — decisão separada, deliberada, humana.
```

Nenhum destes comandos foi executado. **Nenhuma limpeza está
autorizada** nesta tarefa nem foi realizada.

## Estado final (pós-consolidação documental)

- Único arquivo alterado por esta tarefa:
  `docs/dev/dr-drill-20260929-registro.md`.
- Branch: `feat/pp-local-dev-foundation` (inalterada).
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` (inalterado).
- `git status --short` idêntico ao snapshot inicial da sessão em todos
  os demais arquivos (modificados/untracked); `nul` preservado
  (692,6 KB, não lido em conteúdo — apenas confirmada sua presença).
- Nenhum container criado, iniciado, parado ou removido por esta
  tarefa (o container `pp-recovery-test-20260929` já existia,
  `running`/`healthy`, de sessão anterior).
- Nenhum volume criado, modificado ou removido por esta tarefa.
- Nenhum banco alterado; nenhuma migration executada;
  `pg_hba.conf` não tocado; nenhum `pg_restore` executado.
- Nenhum acesso a HML ou produção; nenhum deploy.
- 8D **não executado** — apenas planejado e documentado acima.
- Nenhum `git add`, `commit` ou `push` realizado por esta tarefa.

STATUS: **PASS**.

PARAR E AGUARDAR AUTORIZAÇÃO HUMANA ANTES DE QUALQUER LIMPEZA (8D).

## 6. Reconciliação final de owners e fechamento documental pré-8D (execução desta sessão)

Escopo desta sessão: **exclusivamente documental**. Único arquivo autorizado
para edição é este (`docs/dev/dr-drill-20260929-registro.md`). Todos os
comandos executados nesta sessão foram de leitura pura (`docker ps`,
`docker volume ls`, `docker inspect`, `docker exec ... psql -c "SELECT ..."`)
contra os containers `pp-recovery-test-20260929` e `pp-restore-probe-20260929`,
já existentes e `running`/`healthy` de sessões anteriores. Nenhum container ou
volume foi criado, iniciado, parado, removido ou modificado por esta sessão.

### Precheck desta sessão

- Branch confirmada: `feat/pp-local-dev-foundation`.
- HEAD confirmado: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` (inalterado desde
  o início do registro).
- `git status --short` idêntico ao snapshot inicial (mesmos arquivos
  modificados/untracked, nenhum arquivo novo além do já registrado); `nul`
  preservado.
- CLAUDE.md e `docs/dev/*` lidos antes de qualquer edição; modo de operação
  vigente ("LOCAL FIRST") confirmado — nenhum push/deploy/commit automático,
  nenhuma ação em HML/PROD.
- Conteúdo integral deste documento lido antes de qualquer alteração; nenhum
  registro anterior foi sobrescrito — apenas acréscimo desta seção 6 em
  diante.

Precheck: PASS.

### Auditoria final de owners (reconciliação)

Quatro definições distintas de "owners" foram executadas via leitura direta
em ambos os ambientes (`pp-recovery-test-20260929` = recuperado,
`pp-restore-probe-20260929` = probe), fora de `pg_catalog`/`information_schema`:

| Definição | Probe | Recuperado |
|---|---|---|
| Owners distintos de tabelas (`pg_tables.tableowner`) | 2 | 2 |
| Owners distintos na união de tabelas, views, sequences, schemas, functions e extensions | 5 | 5 |
| Owners distintos de objetos `pg_class` dos tipos `r`/`v`/`S` | 2 | 2 |
| Total de schemas (`pg_namespace`, excluindo `pg_temp%`/`pg_toast_temp%`) | 13 | 13 |

Todas as quatro métricas batem exatamente entre probe e recuperado.

**Sobre o valor histórico "13 owners"**: a consulta original que teria
produzido esse número (mencionada em relatório de sessão anterior, seção
8C-4 acima) **não foi localizada** nesta sessão — não existe, neste
documento ou nos artefatos revisados, um comando registrado que reproduza
literalmente "13 owners" sob qualquer uma das quatro definições testadas
acima (que produzem 2, 5, 2 e 13-schemas, respectivamente). A coincidência
numérica entre "13 owners" (valor histórico) e "13 schemas" (métrica
confirmada nesta sessão e na anterior) **sugere uma possível troca/transcrição
do rótulo da métrica** (schemas registrado como se fosse owners), mas **isso
não constitui comprovação definitiva** — não há evidência direta (comando e
saída) da consulta original para confirmar essa hipótese. Este item permanece
como observação, não como fato estabelecido.

### Equivalência de `auth.schema_migrations`

Confirmada nesta sessão via leitura direta em ambos os ambientes:

- Lista ordenada de versões (7 registros, idêntica em ambos):
  `20171026211738,20171026211808,20171026211834,20180103212743,
  20180108183307,20180119214651,20180125194653`.
- Hash SHA-256 da lista ordenada (uma versão por linha, `ORDER BY version`):
  `2162867bfea35746f6eadc6b159a6a97445edd9fd9b32f3fa6315b2bd8821cf1`,
  **idêntico** em probe e recuperado.
- Equivalência confirmada tanto pela comparação literal da lista quanto pelo
  hash.

### Resultado funcional — distinções explícitas

Consolidando o que este ensaio comprova e o que **não** comprova,
distinguindo as quatro camadas exigidas:

1. **Integridade física do backup**: comprovada (`sha256sum -c
   CHECKSUMS.sha256` com sucesso sobre `base.tar.gz`, `pg_wal.tar.gz`,
   `backup_manifest`; `pg_verifybackup` com resultado `PASS` incluindo
   verificação de WAL, conforme seção 8C-2/8C-3 acima).
2. **Inicialização funcional do PostgreSQL**: comprovada (container
   `pp-recovery-test-20260929` `running`/`healthy`, `pg_isready` respondendo
   `accepting connections`, `SELECT 1;` bem-sucedido, `SHOW server_version;`
   = `17.6`, sem sinalizadores de recovery pendente).
3. **Equivalência lógica com o probe**: comprovada nas categorias
   efetivamente verificadas — 13 schemas, 8 tabelas, 3 views, 2 sequences,
   77 functions, 6 extensions, 31 roles, 25 memberships, 54 permissões de
   tabela, 5 objetos em `auth`, 7 registros em `auth.schema_migrations`
   (lista e hash idênticos), e as quatro métricas de owners reconciliadas
   nesta sessão (2, 5, 2, 13). Todas batem exatamente entre probe e
   recuperado.
4. **Recuperação integral do banco DEV original**: **continua NÃO
   COMPROVADA**. O probe é um ambiente de bootstrap parcial do Supabase, sem
   o schema `supabase_migrations` e sem o histórico de migrations de
   aplicação. A equivalência comprovada é probe ↔ recuperado, não
   recuperado ↔ banco DEV original completo. Esta distinção já estava
   registrada na seção "4. Limitações" acima e permanece válida sem
   alteração.

### Inventário pré-limpeza (verificação de leitura nesta sessão)

**Recursos protegidos (confirmados intocados, não candidatos a remoção):**

- Container `supabase_db_pedido-prime-dev-hml161` — fora do escopo do
  ensaio; não inspecionado nesta sessão (sem necessidade, sem alteração
  possível).
- Banco DEV original e seus volumes — fora do escopo desta trilha de
  DR drill.
- Backup lógico original e arquivos físicos de backup/checksums em
  `/home/administrator/pedido-prime-backups/dev-local-temp-probe/
  pp_probe_20260929_basebackup/` — não tocados nesta sessão.
- Volume físico preservado `pp-recovery-test-20260929-data` (origem) —
  confirmado via `docker ps -a --filter volume=pp-recovery-test-20260929-data`:
  **nenhum container o referencia** (nem mesmo o container recuperado, que
  usa exclusivamente o volume clone). Continua nunca montado em
  leitura-escrita nesta trilha.

**Recursos temporários candidatos à limpeza (inventário atualizado nesta
sessão, leitura direta):**

- Container `pp-recovery-test-20260929` — `running`, `healthy` (Up ~14 min
  no momento da checagem desta sessão), `NetworkMode=none`, mount único
  `pp-recovery-test-20260929-clone-data` → `/var/lib/postgresql/data`
  (`RW=true`).
- Container `pp-restore-probe-20260929` — `running`, `healthy` (Up ~3h no
  momento da checagem desta sessão), `NetworkMode=none`, mount único
  `pp-restore-probe-20260929-data` → `/var/lib/postgresql/data` (`RW=true`).
- Volume `pp-recovery-test-20260929-clone-data` — dependência confirmada:
  referenciado **somente** pelo container `pp-recovery-test-20260929`
  (`docker ps -a --filter volume=...` retorna apenas esse nome).
- Volume `pp-restore-probe-20260929-data` — dependência confirmada:
  referenciado **somente** pelo container `pp-restore-probe-20260929`.

**Dependências adicionais**: nenhuma identificada. Nenhum dos dois volumes
temporários é compartilhado entre containers; nenhum dos dois containers
temporários referencia o volume de origem protegido ou os backups físicos.
Ambos os containers seguem em rede `none`, sem porta publicada.

### Plano proposto do 8D (revisão final — comandos exatos, não executados)

Este plano substitui, com maior detalhamento operacional, o esboço já
apresentado na seção 5 acima (mantida como histórico). **Nenhum comando
abaixo foi executado nesta sessão.** Requer nova autorização humana explícita
e separada antes de qualquer execução.

```
# ===== PRECHECK (leitura, repetir imediatamente antes da execução do 8D) =====
docker ps -a --filter name=pp-recovery-test-20260929 --format '{{.Names}}\t{{.Status}}'
docker ps -a --filter name=pp-restore-probe-20260929 --format '{{.Names}}\t{{.Status}}'
docker ps -a --filter volume=pp-recovery-test-20260929-clone-data --format '{{.Names}}'
docker ps -a --filter volume=pp-restore-probe-20260929-data --format '{{.Names}}'
docker ps -a --filter volume=pp-recovery-test-20260929-data --format '{{.Names}}'
# Esperado: os dois primeiros filtros retornam os containers-alvo; os dois
# volumes-alvo aparecem referenciados apenas pelo container correspondente;
# o volume de origem (pp-recovery-test-20260929-data) não deve aparecer
# referenciado por nenhum container. Se qualquer expectativa falhar, PARAR
# e não prosseguir.

# ===== PASSO 1: parar e remover o container recuperado =====
docker stop pp-recovery-test-20260929
docker ps -a --filter name=pp-recovery-test-20260929 --format '{{.Names}}\t{{.Status}}'
# Verificar Status=Exited antes de prosseguir.
docker rm pp-recovery-test-20260929
docker ps -a --filter name=pp-recovery-test-20260929
# Esperado: saída vazia (container removido).
# Em caso de falha no stop/rm: NÃO forçar (--force); registrar o erro e
# parar, preservando o container para diagnóstico.

# ===== PASSO 2: parar e remover o container probe =====
docker stop pp-restore-probe-20260929
docker ps -a --filter name=pp-restore-probe-20260929 --format '{{.Names}}\t{{.Status}}'
docker rm pp-restore-probe-20260929
docker ps -a --filter name=pp-restore-probe-20260929
# Mesmas verificações e tratamento de falha do Passo 1.

# ===== PASSO 3: confirmar ausência de containers remanescentes antes de
# remover volumes =====
docker ps -a --filter volume=pp-recovery-test-20260929-clone-data --format '{{.Names}}'
docker ps -a --filter volume=pp-restore-probe-20260929-data --format '{{.Names}}'
# Esperado: ambas as saídas vazias. Se algum container ainda referenciar um
# volume-alvo, PARAR — não remover o volume.

# ===== PASSO 4: remover volumes temporários =====
docker volume rm pp-recovery-test-20260929-clone-data
docker volume ls --format '{{.Name}}' | grep -i pp-recovery-test-20260929-clone-data
docker volume rm pp-restore-probe-20260929-data
docker volume ls --format '{{.Name}}' | grep -i pp-restore-probe-20260929-data
# Esperado: cada grep retorna vazio após a remoção correspondente.
# Em caso de falha ("volume in use"): PARAR, reinvestigar dependências
# (não presumir causa) antes de tentar novamente.

# ===== PASSO 5: verificação final pós-limpeza =====
docker ps -a --filter volume=pp-recovery-test-20260929-data --format '{{.Names}}'
docker volume ls --format '{{.Name}}' | grep -i pp-recovery-test-20260929-data
# Esperado: o volume de origem (pp-recovery-test-20260929-data) permanece
# intacto e sem containers associados — este passo confirma que a limpeza
# não afetou o recurso protegido.
```

**Explicitamente fora do escopo do 8D:**

- Volume `pp-recovery-test-20260929-data` (origem) — **NÃO** remover.
- Banco DEV original e seus volumes — **NÃO** tocar.
- Backup lógico original e arquivos físicos de backup/checksums — **NÃO**
  remover.
- Container `supabase_db_pedido-prime-dev-hml161` — **NÃO** tocar.

**Salvaguardas obrigatórias:** cada passo é precedido por uma verificação de
leitura e seguido por uma verificação de confirmação; nenhum comando usa
`--force`; qualquer falha interrompe a sequência em vez de prosseguir;
nenhuma migration, `pg_restore` ou alteração de `pg_hba.conf` está envolvida;
nenhum acesso a HML/PROD; nenhum `git add`/`commit`/`push`/`deploy`.

**Este plano não foi executado. Requer nova autorização humana explícita,
separada desta tarefa documental, antes de qualquer execução do 8D.**

### Estado final (pós-reconciliação, sessão atual)

- Único arquivo alterado por esta tarefa:
  `docs/dev/dr-drill-20260929-registro.md` (acréscimo da seção 6; nenhum
  conteúdo anterior removido ou reescrito).
- Branch: `feat/pp-local-dev-foundation` (inalterada).
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f` (inalterado).
- `git status --short` idêntico ao snapshot inicial da sessão em todos os
  demais arquivos; `nul` preservado.
- Nenhum container criado, iniciado, parado ou removido por esta sessão
  (ambos os containers temporários já existiam, `running`/`healthy`, de
  sessões anteriores; apenas inspecionados via `docker inspect`/`docker ps`).
- Nenhum volume criado, modificado ou removido por esta sessão.
- Nenhuma escrita em banco: todas as consultas SQL executadas foram
  `SELECT` puros, sem `INSERT`/`UPDATE`/`DELETE`/DDL.
- Nenhuma migration executada; `pg_hba.conf` não tocado; nenhum
  `pg_restore` executado.
- Nenhum acesso a HML ou produção; nenhum deploy.
- 8D **não executado** — apenas planejado e documentado acima, aguardando
  nova autorização humana explícita.
- Nenhum `git add`, `commit` ou `push` realizado por esta tarefa.

STATUS: **PASS**.

PARAR E AGUARDAR AUTORIZAÇÃO HUMANA ANTES DE QUALQUER EXECUÇÃO DO 8D.
