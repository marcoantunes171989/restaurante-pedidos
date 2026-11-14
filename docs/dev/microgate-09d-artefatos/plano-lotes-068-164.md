# DEV-LOCAL-DB-09-D/09-F/09-F-R1 — Plano de ensaio FUTURO para 068–164 (não executado)

Este plano é só preparação. Nenhum lote foi aplicado neste microgate (nem no
09-D, nem no 09-F que o revisou, nem no 09-F-R1 de recovery documental que
corrigiu este documento mais uma vez). Revisão 09-F corrigiu duas premissas
erradas do rascunho original: a origem do replay e a matriz de transações
internas de 120–162 (ver seções abaixo). Revisão 09-F-R1 corrigiu um erro
remanescente da própria 09-F: o agrupamento em lotes antecipava 111→112→113
antes de 095–110, o que reabriria a exposição de senha que a 111 existe
para fechar (ver nota de correção na seção "Lotes" abaixo) — e fundiu os
antigos lotes B/C/D num único Lote B em ordem numérica estrita. Nenhum
arquivo SQL foi alterado por nenhuma dessas correções — só este documento.

## Origem do replay (ÚNICA fonte válida)

O replay descrito aqui parte **exclusivamente de um clone isolado do ensaio
pós-067** (`pp-f11-b2-b6-ensaio-db` no estado em que ficou após a migration
067, antes de qualquer uma das 068–164). **HML não é origem deste plano em
nenhuma hipótese** — HML hoje está em 159+160+161 (memória PDB-I2D2-B2) por
um caminho de aplicação diferente e documentado à parte; esse estado de HML
não é clonado, não é restaurado e não é usado como ponto de partida para
este replay. Qualquer menção a "159" neste documento é sobre a migration
159 do próprio intervalo 068–164 sendo replayada a partir do zero (068→164
sequencial), nunca sobre o banco de HML.

Pré-condição transversal, todo lote: clone isolado e descartável (ex.: novo
container `pp-f11-bN-ensaioN`, nunca o `supabase_db_pedido-prime-dev-local`
definitivo, nunca HML/PROD, nunca o ensaio original `pp-f11-b2-b6-ensaio-db`
que fica preservado como ponto de restauração), **sem portas publicadas**
além de localhost do próprio clone, **sem conexão externa** de qualquer
tipo durante o replay, estado inicial = clone do ensaio pós-067 (zero das
068–164 aplicadas), rollback = descartar o container do clone e recriar do
mesmo snapshot pós-067.

## Cobertura confirmada

92 arquivos presentes no intervalo 068–164 (fonte: `supabase/migrations/*.sql`
no HEAD `e9458a6ef0e4549b9defc9fb001561d220bfe924`, branch
`feat/pp-local-dev-foundation`). Ausências confirmadas, sem arquivo e sem
substituto no intervalo: **091, 092, 093, 094, 119** (119 tem reserva
documental citada no cabeçalho da 131, mas nunca existiu como migration
aplicável — permanece pausada em `docs/paused-migrations/`). Nenhuma
migration duplicada; ordem numérica 068→164 preservada em todos os lotes
abaixo, sem sobreposição entre lotes.

## Correção 09-F: matriz transacional real de 112–162 (achado que substitui o rascunho 09-D)

O rascunho original (09-D) afirmava que só 112, 113, 120, 131 e 161 tinham
`begin;`/`commit;` próprios, e marcava 138–160 como REQUIRES_REVIEW por
amostragem parcial (só 138, 155 e 156 lidos integralmente). **Esta revisão
leu a matriz completa por varredura de todos os 92 arquivos e corrige o
achado**: todo o intervalo **120–162 contém `begin;`/`commit;` próprios**,
sem exceção — não só os cinco citados. Tabela completa:

| Intervalo | `begin`/`commit` próprio? | Implicação |
|---|---|---|
| 068–111 (exceto lacunas) | NÃO (confirmado, 0 ocorrências em todos) | podem ser concatenados numa única transação externa por lote, na ordem numérica |
| 112, 113 | SIM (já identificado no 09-D) | cada uma, script próprio e isolado |
| 114–118 | NÃO (confirmado) | podem ser concatenados |
| 120 | SIM (já identificado no 09-D) | script próprio |
| **121–130** | **SIM (correção 09-F — rascunho dizia NÃO)** | cada uma, script próprio e isolado |
| 131 | SIM (já identificado) | HOLD — não entra no replay automático (ver seção própria) |
| **132–137** | **SIM (correção 09-F — rascunho dizia NÃO)** | cada uma, script próprio e isolado |
| **138–160** | **SIM (correção 09-F — rascunho dizia REQUIRES_REVIEW)** | cada uma, script próprio e isolado |
| 161 | SIM (já identificado) | script próprio |
| **162** | **SIM (correção 09-F — rascunho não classificava)** | script próprio; nunca executada em nenhum ambiente conhecido (memória de sessão) — tratar como não testada |
| 163, 164 | NÃO | HOLD — propostas não executadas, fora do replay automático (ver seção própria) |

**Regra transversal corrigida**: nenhuma migration de 112 a 162 (exceto
114–118, que não têm transação própria) pode ser concatenada com outra
dentro de um `begin` externo compartilhado — cada uma é enviada ao psql
como seu próprio script, mesmo dentro do "mesmo lote" lógico (o lote agrupa
para fins de precheck/postcheck/dependência, não para fins de transação
SQL). Um `commit` interno fecharia prematuramente qualquer transação externa
que a envolvesse, deixando os comandos seguintes em autocommit — quebrando
a atomicidade pretendida do lote. Esta era a suposição certa do rascunho
09-D para 112/113/120/131/161; a correção 09-F é estendê-la a **todo** o
intervalo 121–162.

## HOLD — Migration 131 (ACL hardening de tabela)

`131_canonical_application_table_acl_hardening.sql` tem no próprio
cabeçalho: **"NÃO EXECUTAR neste ambiente — arquivo local para revisão
humana e aplicação posterior em homologação."** Lida na íntegra nesta
revisão: `begin;`/`commit;` próprio; precheck fail-closed confirma estado
de ACL de `tab_acessos`/`tab_impressoes_cozinha` antes de agir; objetivo A
revoga dinamicamente (via catálogo `pg_class`, não lista fixa) MAINTAIN/
REFERENCES/TRIGGER/TRUNCATE de `anon`/`authenticated` em toda tabela
regular/particionada de `public`; objetivo B aplica o mesmo via `ALTER
DEFAULT PRIVILEGES` para tabelas futuras criadas pelo owner `postgres`;
validação final fail-closed confere convergência. Não toca SELECT/INSERT/
UPDATE/DELETE, não toca RLS/POLICY, não toca FUNCTION/SEQUENCE, não toca
`service_role`/`supabase_admin`/`supabase_auth_admin`. Risco de omissão:
os 4 privilégios residuais (vetores de DDL/DoS, não de CRUD) continuam
concedidos a `anon`/`authenticated` em ~67 tabelas — superfície de ataque
de negação de serviço via DDL direto (ex.: `TRUNCATE` se mal configurado em
alguma role), não de vazamento de dado. Risco de execução: nenhum
consumidor legítimo encontrado em `src/` para esses 4 privilégios (achado
read-only citado no próprio cabeçalho) — baixo risco de quebra funcional,
mas a migration nunca foi testada em ensaio isolado nesta sessão. Impacto
no controle de privilégios: reduz superfície sem remover CRUD de
aplicação; não interfere com login, QR público, nem caixa.

**Classificação: 131 = REQUIRES_HUMAN_APPROVAL.** Permanece FORA de todos
os lotes abaixo. Replay-la exige autorização humana explícita e dedicada,
testada primeiro em ensaio isolado, fora do escopo deste plano. O aviso
NÃO EXECUTAR não foi e não deve ser retirado do arquivo.

## HOLD — Migrations 163/164 (propostas não executadas)

Ambas têm cabeçalho próprio: **"PROPOSTA, NÃO EXECUTADA. Não aplicar em
DEV/HML/PROD sem autorização humana explícita e sem passar por
`docs/dev/RELEASE_CHECKLIST.md`."** Lidas na íntegra nesta revisão:

- **163 (`app_alternar_loja_usuarios`)**: é **operacional**, não é só
  documentação — `create or replace function` real, com efeito de escrita
  (`UPDATE tab_lojas` + `UPDATE tab_usuarios` em cascata, mesma transação
  implícita). Ausência de `begin;`/`commit;` explícito não significa
  ausência de efeito: toda `CREATE OR REPLACE FUNCTION`/`GRANT`/`REVOKE` já
  é uma transação implícita própria no Postgres. Depende de infraestrutura
  já presente antes da 162 (`app_caller_email`, `app_assert_business_write_
  allowed` da 142/160) — **não depende tecnicamente da 162** para ser
  instalada, mas complementa o desenho de write-fence que a 162
  estabelece. Não é necessária ao funcionamento básico do app hoje: o
  fluxo atual (`atualizarUsuariosPorLoja` em `src/lib/supabase.js`, chamado
  por `toggleLoja` em `src/App.jsx`) já funciona via UPDATE direto, só sem
  atomicidade nem autorização no servidor — 163 é correção de segurança/
  integridade, não pré-requisito funcional.
  **Classificação: INCLUDE_WITH_APPROVAL** — deve integrar um replay
  futuro, mas só com decisão humana explícita e depois de 162 estar
  decidida (ver nota de dependência abaixo), nunca no replay automático
  deste plano.
- **164 (`app_db_release_write_coverage_probe`, atualização)**: é
  **diagnóstico puro** (`STABLE`, não altera tabela/trigger/RLS/privilégio
  de nenhuma tabela de negócio, conforme o próprio cabeçalho e corpo —
  confirmado por leitura integral, não presumido pela ausência de `begin`/
  `commit`). Redefine só o literal `jsonb` do manifesto embutido na função
  de probe (78→79 entradas, incluindo a RPC da 163) sem alterar contrato,
  assinatura, `SECURITY DEFINER`, `search_path` nem ACL. **Depende
  diretamente da 162** (o manifesto cataloga `CORE`/`RPC`/`TABLE` com
  `"origin":"162"` em várias entradas; sem 162 aplicada, o probe já reporta
  `inventoryComplete=false` antes mesmo de 163/164 entrarem em jogo) e tem
  **ordem estrita 163→164** reforçada por postcheck interno fail-closed
  (aborta se a RPC da 163 não estiver instalada e verificada pelo probe —
  nunca a ordem inversa).
  **Classificação: INCLUDE_WITH_APPROVAL, com HOLD adicional sobre 162** —
  não pode entrar em nenhum replay antes de 162 ser decidida e aplicada
  (ou documentada como deliberadamente pulada, caso em que 164 também
  fica BLOCKED até reavaliação), e nunca antes de 163 na mesma janela.

Nenhuma das duas foi executada nesta revisão. Nenhuma foi incluída nos
lotes A–F abaixo.

## Lotes (sem sobreposição, ordem numérica global preservada)

**Correção 09-F sobre o próprio rascunho revisado nesta etapa**: a versão
anterior deste documento (09-F, pré-recovery) definia um "Lote B" que
antecipava 111→112→113 logo após 088→089→090, **antes** de 095–103/104–110
(antigos Lotes C/D). Essa antecipação **não tinha a necessidade, os
efeitos e a segurança demonstrados** (regra permanente deste plano, ver
critério de ordem abaixo) — e, verificada agora, é **insegura**: 111
reescreve `app_listar_usuarios()`/`app_usuario_sessao(text)` para nunca
devolver `tab_usuarios.senha` (achado crítico da fase 7.1, cabeçalho da
111), mas essas duas funções são **criadas pela primeira vez pela própria
095** (`usuarios_cargos_listar_rpc`) retornando `setof public.tab_usuarios`
— ou seja, a linha inteira, **incluindo a coluna `senha`**. Se 111 for
aplicada antes de 095 (como o rascunho anterior propunha), 095 roda
*depois* e **sobrescreve a versão segura da 111 pela versão insegura
original**, reabrindo a exposição de senha em texto claro que a própria
111 existe para fechar — e nada depois (120 só mexe em ACL/GRANT,
comentário da própria 120: "NÃO altera o corpo de app_usuario_sessao /
app_listar_usuarios") volta a corrigir o corpo da função. Este achado é
novo nesta revisão (não estava no rascunho 09-F anterior). **Correção:**
111/112/113 deixam de ter lote próprio e passam a fechar o Lote B em
ordem numérica estrita, depois de 095–110 já aplicadas — exatamente a
ordem em que estas migrations já rodam em qualquer ambiente onde foram
aplicadas sequencialmente (HML/PROD, por caminho documentado à parte,
nunca usado como origem deste replay). Os antigos "Lote C" e "Lote D"
(095–103 e 104–110) deixam de existir como lotes separados e são
absorvidos pelo Lote B abaixo; a numeração de lotes foi refeita (A,B,C,D,E,F)
para não deixar letras órfãs.

**Lote A — fiscal/cadastros aditivos (068–087)**
Conteúdo: 068,069,070,071,072,073,074,075,076,077,078,079,080,081,082,
083,084,085,086,087. Todas aditivas/DDL, confirmado sem `begin`/`commit`
próprio em nenhuma — podem ir numa única transação externa, na ordem
numérica, desde que o clone de origem seja o ensaio pós-067 (zero das
068–164 aplicadas) — nunca um clone que já tenha estas migrations.
PRECHECK: clone recém-criado do snapshot pós-067; nenhuma tabela nova
deste lote já existe.
POSTCHECK: `to_regclass` das tabelas novas não é null.
PASS/BLOCKED: BLOCKED se qualquer `create table` colidir (já existe).

**Lote B — credenciais + RLS/ACL de acesso + fiscal II, ordem numérica
estrita (088→090, 095→110, 111→112→113)**
Conteúdo, nesta ordem exata: 088,089,090,095,096,097,098,099,100,101,102,
103,104,105,106,107,108,109,110,111 — todas confirmadas sem `begin`/
`commit` próprio (ver matriz acima), **podem ir num único script/transação
externa, mas só se enviadas nesta ordem numérica** (096 usa helpers "por
e-mail" que pressupõem `app_validar_login`/`app_admin_autenticado` já
corrigidos por 088/089/090; 106 é RLS condicional sobre os helpers da 047,
já presentes antes de 068; 111 precisa que 095 já tenha criado
`app_listar_usuarios()`/`app_usuario_sessao(text)` para poder ser a
**última** a redefini-las nesta janela — ver correção 09-F acima). Em
seguida, **112 sozinha**, depois **113 sozinha**, imediatamente em
sequência, sem gap — **nunca aplicar 112 sem 113 na mesma janela**: entre
as duas, login de QUALQUER usuário fica quebrado (bug de `search_path`
documentado no próprio cabeçalho da 113).
PRECHECK: Lote A com POSTCHECK PASS; `senha_hash` ainda não existe em
`tab_usuarios`; `app_listar_usuarios()`/`app_usuario_sessao(text)` ainda
não existem (só 095 em diante as cria).
POSTCHECK: `tab_acessos` com RLS habilitada; `select pgcrypto_ok` (query
final da 113) retorna `true`; contagem de `usuarios_sem_hash` (query final
da 112) = 0 antes de seguir; corpo de `app_listar_usuarios()` não contém
mais `senha` no retorno (checagem textual de `pg_get_functiondef`, para
confirmar que 111 ficou por último e não foi sobrescrita).
PASS/BLOCKED: BLOCKED se o gate da 112 abortar (usuário sem hash), ou se a
checagem de retorno sem `senha` falhar — rollback = descartar o clone, não
tentar corrigir dado/função manualmente.

**Lote C — fiscal II residual + auth bootstrap (114–118, 120)**
114,115,116,117,118,120. 114–118 confirmados sem `begin`/`commit` próprio
(podem ir numa transação). 120 tem `begin`/`commit` próprio e
autovalidação com `RAISE EXCEPTION` (inclusive confere que
`app_listar_usuarios`/`app_usuario_sessao` têm EXECUTE correto para
`authenticated`/`anon` — falha aqui também indicaria regressão do achado
do Lote B): enviar 120 **sozinha**, depois das demais do lote, nunca
concatenada com elas.
PRECHECK: Lote B com POSTCHECK PASS.
POSTCHECK: queries de `has_function_privilege`/`has_table_privilege`
embutidas na própria 120 (já abortam a migration se divergir — não
precisa de postcheck externo adicional).

**Lote D — hardening de mesas/cupons/sessão (121–130, 132–137)**
121,122,123,124,125,126,127,128,129,130,132,133,134,135,136,137.
**Correção 09-F (herdada, confirmada nesta revisão)**: todas as 16 têm
`begin`/`commit` próprio (ver matriz acima) — cada uma é enviada ao psql
como script individual, **nunca** concatenada com as demais nem dentro de
um `begin` externo compartilhado, mesmo sendo tratadas como "um lote" para
fins de precheck/postcheck. A ordem numérica dentro do lote é preservada
(121 antes de 122, etc.) porque 130 reserva documentalmente o nº 131 e 134
valida a presença de `pub_validar_pedido_mesa` no código-fonte da função
legada — não remover essa função antes. **131 fica FORA deste lote** (ver
seção HOLD acima).
PRECHECK: Lote C PASS; `131` permanece não aplicada e documentada como
pulada deliberadamente (não como falha).
POSTCHECK por migration: cada uma destas 16 já tem suas próprias
asserções internas dentro do `begin`/`commit` (fail-closed); postcheck
externo adicional só verifica, após a sequência completa, que `tab_mesas`
tem a policy `tab_mesas_deny_client` presente.

**Lote E — plano de controle de manutenção/release (138–160)**
138,139,140,141,142,143,144,145,146,147,148,149,150,151,152,153,154,
155,156,157,158,159,160. **Correção 09-F (herdada, confirmada nesta
revisão)**: as 23 têm `begin`/`commit` próprio confirmado por varredura
completa (não mais amostragem parcial) — cada uma, script individual,
nunca concatenada com as demais do lote.
PRECHECK: Lote D PASS.
POSTCHECK: `app_maintenance_state.login_gate` existe (pré-requisito da
161), além das asserções internas já embutidas em cada migration do lote.

**Lote F — sessão canônica + hardening final (161–162)**
161 (begin/commit próprio, enviar sozinha — tem PRECHECK/POSTCHECK
internos que abortam a própria migration em caso de divergência), depois
162 (**correção 09-F, herdada**: também tem `begin`/`commit` próprio —
enviar sozinha, na sequência, nunca concatenada com a 161). 162 nunca foi
executada em nenhum ambiente conhecido por esta sessão (memória: "migration
162 unexecuted") — tratar como não testada, não como "igual às demais".
**163 e 164 ficam FORA deste lote** (ver seção HOLD acima) — não há Lote G
neste plano; qualquer replay de 163/164 é decisão humana separada,
posterior e condicionada à decisão sobre a própria 162.
PRECHECK: Lote E PASS; `tab_user_sessions` existe (legado preservado,
161 verifica isso e aborta se não existir).
POSTCHECK: queries internas da 161 e da 162 (já abortam em caso de
divergência).

## Critérios PASS/BLOCKED transversais
- PASS: todos os postchecks do lote sem exceção, nenhum DML fora das
  RPCs esperadas, nenhum GRANT residual a anon/authenticated fora do
  desenho documentado no próprio arquivo.
- BLOCKED: qualquer `RAISE EXCEPTION` de precheck/postcheck interno,
  qualquer colisão de objeto já existente, qualquer divergência de
  hash entre o arquivo aplicado e o hash de proveniência, ou qualquer
  dependência não satisfeita (ex.: tentar 164 sem 162 decidida, ou 112
  sem 113 na mesma janela).

## Rollback
Por lote: descartar o container/clone do ensaio e recriar do snapshot
pós-067 (ou do lote anterior já validado, se o clone intermediário tiver
sido preservado para esse fim). Nenhuma migration deste intervalo tem
rollback script dedicado (ao contrário da 049 para a 048) — o rollback é
sempre "descartar o clone", nunca "reverter em produção" nem "reverter em
HML".

## Preservações obrigatórias (reafirmadas)
- Migration 064 original: **nunca executada neste ambiente local** — usar
  SOMENTE o artefato de ensaio neutralizado e já validado
  (`064_push_notificacoes.ensaio.sql`, sem pg_net/Vault/HTTP); o arquivo
  original de produção nunca deve ser executado em nenhum clone deste
  plano.
- `supabase_db_pedido-prime-dev-local` (DEV definitivo) e o ensaio
  `pp-f11-b2-b6-ensaio-db` preservados — nenhum lote acima foi executado
  neste microgate (nem no 09-D, nem nesta revisão 09-F). Todo replay roda
  em clones descartáveis, nunca nesses dois.
- Nenhuma migration deste plano foi aplicada em HML ou PROD. HML não é e
  nunca foi origem deste replay (ver seção "Origem do replay" acima).
- RLS: qualquer correção aos achados da `proposta-rls-cenario-c-
  NAO-EXECUTAR.sql` (tab_usuarios REQUIRES_REVIEW; tab_pagamentos CRÍTICO
  — INSERT irrestrito com check(true), proposta de fechar a tabela e abrir
  RPC dedicada) só pode ser escrita como migration numerada depois de
  ensaio isolado confirmando os grants reais e aprovação técnica explícita
  — nenhuma dessas correções está incluída nos lotes A–F.
- Overload: qualquer correção ao achado de `proposta-overload-
  pub_validar_pedido_mesa-NAO-EXECUTAR.sql` (overload de 2 args
  `(bigint, integer)` ainda exposto a anon/authenticated, código morto
  mas acessível via PostgREST) fica limitada, nesta etapa, a planejamento
  — **nenhum REVOKE e nenhum DROP são executados por este plano**; a
  proposta de revogar EXECUTE do overload de 2 args permanece rascunho
  até ensaio isolado + aprovação humana.
- Não executar migrations, não criar clones, não alterar o DEV definitivo
  e não iniciar a Etapa 05 (ou qualquer execução) a partir da finalização
  desta documentação.
