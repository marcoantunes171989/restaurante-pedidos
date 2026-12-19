# Controle de Acessos em produção: causa, caminhos e plano (19/12/2026)

**Estado (19/12/2026):** levantamento feito só em leitura; nenhum banco foi alterado.
**Caminho A implementado em commit local** (`src/lib/accessControl/api.js` + `api.canonicaAusente.test.js`, 17 testes).
Ainda **não** foi enviado à homologação nem à produção; seções 4.3 a 4.5 seguem valendo para quando for.

## 1. O que está acontecendo

Em **produção**, desde **30/11/2026 18:42 (UTC)** nenhuma sessão de acesso é gravada.

| Banco | `tab_user_sessions` (último registro) | Registros desde 1º/12 |
|---|---|---|
| Produção | 30/11/2026 18:42 | **0** (324 no total) |
| Homologação | 19/12/2026 | 536 |

Causa (confirmada por código e por consulta ao banco):

1. O login chama `iniciarSessaoAcesso` (`src/lib/accessControl/api.js`).
2. Ela primeiro pede a **admissão canônica**: RPC `app_canonical_session_start`.
3. Em produção essa função **não existe** (404). O banco de produção não tem nenhum objeto da cadeia PDB:
   `app_active_sessions`, `app_maintenance_state`, `app_db_release_plans`, `app_canonical_session_ttl_seconds`.
4. A admissão volta como recusada (`SESSION_FORBIDDEN`). Como não é bloqueio de aparelho nem manutenção,
   a função devolve `null` **sem chamar** `app_sessao_iniciar` (a sessão antiga).
5. Resultado: o login funciona, mas nenhuma sessão é registrada, e o pulso (a cada 45 s) tenta a canônica,
   leva 404, e cai em `app_sessao_heartbeat` de uma sessão que nunca foi aberta.

Por que começou em 30/11: o código da admissão canônica é de setembro (`42ee262f`), mas só chegou à `main`
(e à produção) na mesclagem `dfe0b5ad` de 30/11/2026. Antes disso a produção rodava o código sem essa trava.
**Não é regressão das ondas de reescrita**: o comportamento era idêntico antes delas (conferido em `afba7e36`).

As migrations dessa cadeia (138 a 164, 169, 170, 284) trazem a marca `Escopo-release: hml` de propósito (57 arquivos):
o fluxo de release nunca as aplica em produção. O código foi publicado sem a proteção que faria o app
tolerar essa ausência.

## 2. Impacto provável (verificar antes de afirmar ao cliente)

- **Controle de Acessos em produção está cego desde 30/11:** "Online agora", "Sessões hoje", tempo médio,
  aparelhos e permanência ficam em zero ou desatualizados.
- **Bloqueio de aparelho:** a recusa por `device_blocked` vem de `app_sessao_iniciar` (linha ~317 de `api.js`).
  Sem essa chamada, um aparelho bloqueado **pode continuar entrando** em produção. Não testei isso.
- **Revogação remota pela tela** (`escutarSessaoPropria`) depende de um `sessionId` que não existe: não funciona.
- **Ruído e custo:** 2 chamadas por pulso por aba aberta (uma dá 404). Relevante para a cota (ver `EGRESS_SUPABASE.md`).
- `tab_access_events` ainda recebe registros (17 desde 1º/12, o último em 16/12): esse caminho é outro.
- **Não recuperável:** os 19 dias sem sessão não voltam. Só dá para passar a gravar daqui para a frente.

## 3. Caminhos

| | A. Tolerar a ausência no código (recomendado) | B. Levar a cadeia PDB para produção | C. Só o mínimo da cadeia |
|---|---|---|---|
| O que muda | só `api.js` (+ testes) | ~60 migrations no banco de produção | 140, 161, 284 e o que elas exigem |
| Banco de produção | **não toca** | toca, com janela de manutenção | toca |
| Risco | baixo | **alto** (travas de escrita em todas as funções) | médio, não avaliado a fundo |
| Esforço | pequeno (1 release normal) | grande (projeto à parte) | médio |
| Resolve a cegueira | sim, volta ao comportamento de antes de 30/11 | sim, e liga a admissão canônica | sim, e liga a admissão canônica |
| Reversível | sim (reverter a release) | difícil | difícil |

Recomendação: **A agora.** B e C só se você quiser a admissão canônica em produção, como decisão de produto
(ver seção 6).

## 4. Plano do caminho A

Princípio: **só falha aberta quando a função canônica não existe**. Qualquer outro erro continua recusando.

### 4.1 Mudança de código (`src/lib/accessControl/api.js`)

1. Detectar "função canônica ausente". **Implementado de forma mais estrita que o previsto:** só vale
   `error.code === "PGRST202"` **e** a mensagem/detalhe citando `app_canonical_session`. Um 404 genérico ou um
   `42883` vindo de dentro de uma função que existe **não** falha aberto. Formato confirmado em produção
   (HTTP 404): `{"code":"PGRST202","message":"Could not find the function public.app_canonical_session_heartbeat(p_client_instance_id) in the schema cache"}`.
2. `admitirSessaoCanonica`: se ausente, devolver `{ ok: true, code: "CANONICAL_UNAVAILABLE" }`.
   `iniciarSessaoAcesso` então segue para `app_sessao_iniciar` (o caminho de antes de 30/11, que também
   aplica o bloqueio de aparelho).
3. `heartbeatSessaoCanonica` / `encerrarSessaoCanonica`: se ausente, devolver resultado "sem decisão"
   (o `desfechoDoHeartbeatCanonico` já devolve `null` e segue para o legado).
4. **Lembrar a ausência** em memória do módulo, com validade (sugestão 30 min): evita repetir o 404
   a cada pulso e a cada aba, e **volta a tentar sozinho** quando a produção ganhar a função.
5. Outros erros (rede, 500, `MAINTENANCE_LOGIN_LOCKED`, `DEVICE_BLOCKED`, `SESSION_FORBIDDEN` vindo da função)
   **continuam como hoje**.

### 4.2 Testes

- `api.sessao.test.js` e `sessionAdmission.test.js`: acrescentar
  (a) 404/PGRST202 na canônica segue para `app_sessao_iniciar`;
  (b) 500/rede continua recusando;
  (c) a ausência é lembrada e não repete o 404 dentro da validade;
  (d) após a validade tenta de novo;
  (e) heartbeat e encerramento seguem para o legado.
- Suíte completa em UTC (`TZ=UTC npx vitest run`), build e lint, como nas ondas.

### 4.3 Ensaio em homologação

A homologação **tem** a função canônica, então o caminho novo não aparece sozinho. Duas formas de provar:

- por teste (acima); e
- no navegador de homologação, interceptando `fetch` na página para devolver 404/PGRST202 só nessas duas
  RPCs, e conferindo que o pulso passa a chamar `app_sessao_heartbeat` e que o login grava em
  `tab_user_sessions`. (Intercepta só no navegador; não altera banco.)

### 4.4 Antes de publicar em produção

- Abrir **Controle de Acessos › Bloqueados** em produção e anotar quais aparelhos estão bloqueados.
  Bloqueios feitos desde 30/11 **não foram aplicados** e passarão a valer. Avisar quem for afetado.
- Combinar com o dono o horário (a Mesa 21 e o caixa não são tocados, mas a sessão de cada operador será
  registrada de novo ao abrir).

### 4.5 Publicar e conferir (como nas ondas)

1. Commit local, depois envio à homologação só com a sua autorização, e "Atualizar Produção" só com a sua ordem.
2. Verificar em produção, em leitura:

```sql
select count(*) as sessoes_desde_a_release, max(created_at) as ultima
from tab_user_sessions
where created_at >= '<hora da release>';
```

3. Conferir na tela: Controle de Acessos mostra a sua sessão em "Online agora", e o console **não** repete o 404
   a cada 45 s (no máximo 1 por validade).

### 4.6 Plano de volta

Sem mudança de banco. Reverter o commit e publicar de novo pelo mesmo fluxo. Os registros que já tiverem sido
gravados em `tab_user_sessions` ficam (são dados corretos).

## 5. Plano do caminho B (só se for decisão de produto)

Não recomendado agora. Pré-requisitos e riscos:

- O **código de automação do PDB foi arquivado** em 18/12 (`pdb-arquivado.md`). Para retomar é preciso
  restaurá-lo: `git checkout a5e7bc60 -- server tests/server src/lib scripts/dev` e redecidir o escopo.
- As anotações do projeto dizem que **162 a 169 entram na mesma janela** e que a 162 quebra o `search_path`
  (rodar a 297 depois). As migrations 240 a 346 (`write_fence`) colocam travas de escrita em funções que gravam
  pedidos, caixa e entrega. Erro aí pode travar a operação.
- Ensaio obrigatório numa **cópia da produção** (dump restaurado em projeto à parte), nunca direto na produção.
  A homologação não serve de ensaio, porque já tem a cadeia aplicada.
- Backup fresco antes (o semanal é domingo 03:00; conferir `ULTIMO-BACKUP.txt`), janela marcada, aviso de
  manutenção, e plano de volta testado (ver `dr-drill-20260929-registro.md`).
- Autorização explícita sua, por etapa.

O caminho C (só 140, 161 e 284) **não foi avaliado**: as migrations 138 a 141 têm dependências que precisam ser
lidas uma a uma. Não vale tentar sem esse estudo.

## 6. Decisões que são suas

1. Fazer o caminho A (código)? **Recomendado.**
2. Quer a admissão canônica em produção (B ou C)? Hoje ela só protege contra login durante manutenção de banco,
   que o PDB congelado nem usa. Minha leitura: **não compensa agora.**
3. Sobre aparelhos bloqueados desde 30/11: avisar antes de publicar?

## 7. O que não fazer

- Não aplicar `161`/`284` isoladas em produção: dependem da cadeia e têm `Escopo-release: hml`.
- Não aplicar migration em produção sem pedido seu, com o script e o ensaio prontos.
- Não "consertar" fazendo a admissão canônica falhar aberta para **qualquer** erro: só para função ausente.
- Não apagar nem editar os registros de `tab_user_sessions`/`tab_access_events` de produção.
