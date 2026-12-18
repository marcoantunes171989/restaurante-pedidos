# Código único do Claude Code — levantamento e reescrita (16/12/2026)

Base: `homologacao` = `main` = `f2277727`. Branch: `chore/codigo-unico-claude` (só local).

## Como foi medido

`git blame -w -M -C` linha a linha (linhas em branco e fechamentos não contam), classificando cada
commit por autoria/co-autoria:

- **Claude**: autor "Claude" ou `Co-Authored-By: Claude …`.
- **Cursor**: autor "Cursor Agent" (111 commits) ou `Co-authored-by: Cursor` (34 commits). **Prova de que é de fora.**
- **Sem marca**: commits do usuário sem rodapé (maio–set/2026, parte de nov/dez). Não dá para provar de que
  ferramenta vieram; ficaram como estão.

Antes desta tarefa (src, api, server, scripts, testes): Claude 133.367 linhas, Cursor 26.035, sem marca 21.667.
Cursor fora de testes: telas/app 7.951, servidor 5.697. Testes: 11.924.

## Reescrito nesta tarefa (comportamento igual, comparado antigo × novo)

- **Controle de acessos (bibliotecas)**: `accessControl/{api,deviceInfo,export,screens,sessionDuration,sessionSurfaces}`,
  `historicoNavegacao`, `lojaContextoStorage`, hooks `useUserSessionHeartbeat` e `useAccessPageTracking`.
- **Telas**: Controle de Acessos, Detalhe da sessão, Impressões Setores, Setor Impressoras,
  `impressaoCozinha`, `EstacaoImpressaoAuto`, `adminCozinhaNav`.
- **Página de apresentação (landing)**: cabeçalho, Hero, rodapé, planos, etc., e `CardapioBoasVindas`
  (HTML renderizado idêntico antes e depois).
- Correção pequena: `accessControl/export.js` agora escapa o nome da empresa nas impressões (XSS).
- Lint: `ControleAcessosAdmin` e `impressaoCozinha` sem os erros antigos (135 → 130 no repositório).

## Estado final (partes 1 a 13) e o que ficou por quê

Linhas do Cursor segundo `git blame -w -M -C`: ~26.000 no início → ~9.250 no fim (~210 arquivos).
Tudo o que tinha lógica própria foi reescrito, inclusive o código do release/manutenção (parte 12) e os testes
do PDB (partes 11–12), sempre com comparação antigo × novo (centenas de milhares de casos) e testes verdes.

O que sobra são linhas **idênticas ao original** dentro de arquivos já reescritos, e não dá para trocá-las sem
mudar o contrato:

- assinaturas e exportações (nomes de função, parâmetros, props e valores padrão do `CashierPdv`);
- constantes e tabelas de dados (listas de gates/fases/eventos, regex literais do SQL, textos e mensagens);
- seletores e declarações do `src/index.css` (a ordem decide a cascata);
- `import`s, chaves e títulos de `it(...)` nos testes;
- exceções de propósito: `*.comparacao.*`, `*.saida.test.js`, golden e snapshots guardam o código antigo.

Reescrever mais seria só trocar nomes para o `git blame` mudar, sem ganho e com risco.

Fora do repositório (a apagar à mão): `src/__antigoA/` (não rastreada) e a pasta vazia `C:\dev`.

## Achados preservados (não corrigidos — comportamento igual ao anterior)

- `surfaceFromPathname`: `/admin/cardapioqr` e `/admin/cardapioext` caem em `CARDAPIO_AUTH`.
- `useAccessPageTracking`: permanência órfã se a tela desmonta com `iniciarPageStay` pendente.
- `ImpressoesCozinhaAdmin`: classes Tailwind com espaço dentro (`rgba(1, 46, 70,…)`) não valem; card "Impressas"
  soma `reimpresso` mas o filtro não; `erroMsg` não é limpo após reimprimir; `reimprimir` sem `catch`.
- `ControleAcessosAdmin`: Excel/PDF da aba "Bloqueados" exportam o histórico de sessões.
- `CardapioBoasVindas`: `{mesa && …}` mostra "0" se a mesa for 0.
- Validador de migrations: `ADD CONSTRAINT/PRIMARY KEY/UNIQUE/FOREIGN KEY/CHECK` saíam como coluna comum (SAFE_AUTO). **Corrigido** na parte 12 (agora REVIEW_REQUIRED, achado `ADD_CONSTRAINT`); nenhuma das 345 migrations muda de classificação.
- Painel de Manutenção: quebra se `/api/maintenance?scope=admin` responder 200 sem `state`; `findActiveRelease` não devolve `diagnostic` na falha. Preservados.
- Sem teste algum: `SCHEDULE_WITH_MIGRATIONS` (`api/releases.js`), `ACTOR_ID_REQUIRED` na aprovação do plano, desligar a manutenção quando o registro da release falha.

## Grupo 2 (18/12/2026): servidor de usuário e manutenção

- `api/maintenance.js`, `server/maintenance-store.js` e os testes que só cobriam esse endpoint
  (`tests/api/maintenance`, `db-readiness`, `db-release-plan`) foram **removidos**: nada no app,
  no `vercel.json` ou em outro arquivo de `api/` chamava `/api/maintenance` depois da limpeza do PDB.
  Voltam com `git revert` se o PDB for retomado. `api/` passa de 12 para 11 funções (limite Hobby: 12).
  Os dois achados sobre o Painel de Manutenção acima deixam de valer com a remoção.
- `gerenciar-usuario-auth` (rota Vercel e Edge Function): reescritas só as funções com lógica própria
  (leitura do cabeçalho/`operadorDoToken`, `podeGerenciarLoja`, `validarSenha`, `montarRowApp`). Chamadas ao
  Supabase Auth, nomes de colunas e códigos de erro ficaram como estavam (são contrato).

## Grupo 3 (18/12/2026): caminho vivo do "Atualizar Produção"

- Mapa: só `api/releases.js`, `api/releases-executor.js`, `server/release-core.js`, `server/release-store.js`,
  `release-prod-*`, `migration-sql-prod` e `db-metrics` são alcançados por uma função de `api/`. Os ~34 arquivos
  `server/db-*` (pipeline do PDB, ~13 mil linhas, 2.009 do Cursor) só aparecem em testes e em
  `scripts/dev/gerar-migration-*` e `checar-rollback-migration`. Seguem congelados (decisão do dono); não foram tocados.
- Reescritos por inteiro, com os mesmos exports e o mesmo comportamento: `server/release-store.js`,
  `server/release-core.js` e `api/releases.js` (estrutura, nomes internos e comentários próprios).
- Verificação: cada arquivo foi comparado com o antigo, com fetch/GitHub/banco simulados e sorteio de cenários
  (store 1.800; core 18.000; handler 16.000), com zero diferença em respostas, cabeçalhos e chamadas feitas.
  Os testes de comparação eram temporários e foram apagados. O `api/releases-executor.js` (11 linhas) não foi mexido.
- Antes de usar o botão em PROD: ensaiar em HML (preflight e histórico pela tela).
- Em HML (`a5e7bc60`) conferido logado: preflight, histórico e botões carregam. Publicar, agendar e cancelar
  de verdade só foram comparados com dependências simuladas.

## Remoção do PDB (18/12/2026)

Medição em `a5e7bc60`: 8.171 linhas do Cursor (5.691 em produção); o PDB respondia por 2.009 de produção e 456 de
teste. Como nada em produção o usa e o caminho real de release é independente, o código JS do PDB foi removido
(recuperável pelo commit `a5e7bc60`). Detalhes, lista e como voltar: `pdb-arquivado.md`.

## Cinco arquivos restantes (18/12/2026)

Pedido: reescrever `lojaContextoStorage.js`, `useRotasDoApp.js`, `pdvCuponsTermicos.js`, `SetorImpressorasAdmin.jsx` e
`ImpressoesCozinhaAdmin.jsx` (os que mais tinham linhas do Cursor fora do contrato).

- `src/lib/lojaContextoStorage.js`: reescrito por inteiro. Comparado com o antigo, com `localStorage` simulado
  (inclusive com falhas de leitura/gravação/remoção): 180.000 cenários, zero diferença.
- `src/hooks/useRotasDoApp.js`: reescrito por inteiro, mesma ordem de efeitos. O teste de caracterização que já existia
  (hook x referência do App) passa, e uma comparação temporária antigo x novo com 6.000 roteiros também (zero diferença).
  Três testes que liam o texto-fonte do hook (`App.deviceIntegrity`, `App.relatoriosNavigation`, `historicoNavegacao`)
  tiveram só as âncoras de nome atualizadas (`onPop`→`aoVoltar`, `onNav`→`aoNavegar`, `pathDaTelaAtual`→`caminhoDaTelaAtual`,
  `relatorioSubRef.current,`→`tela.relatorioSub,`); a intenção deles (popstate não faz logout nem push, passa o caminho
  da tela) continua checada.
- `src/pages/pdv/pdvCuponsTermicos.js`: só `achatarItens`, `agruparItensPorSetor` e `imprimirFilaProducao` foram
  reescritos. O resto das linhas do Cursor são assinaturas de funções exportadas, chaves do contexto dos cupons e
  CSS de impressão (contrato). Comparação com o antigo: 12.000 comparações (incluindo o HTML impresso), zero diferença.
- `SetorImpressorasAdmin.jsx` e `ImpressoesCozinhaAdmin.jsx`: **não alterados**. O que resta do Cursor é marcação JSX
  (classes, props, textos), isto é, o contrato visual; os handlers já são do Claude. Mexer só trocaria a autoria no
  `git blame` e traria risco visual sem ganho.

## Edge Function `gerenciar-usuario-auth`: PUBLICADA em HML (18/12/2026)

**Atualização:** repetido o deploy depois que o npm corrigiu o `ws@8.23.4` (tarball voltou a responder 200).
Saída da CLI: "Deployed Functions on project zzixvyspwszewhxzusot: gerenciar-usuario-auth"; a chamada sem login
passou de 404 para 401. Produção (`rwnzggjxhxnfrhstbxkm`) continua sem a função, só pelo usuário. O histórico abaixo
registra a primeira tentativa, que falhou.

### Primeira tentativa (falhou)

- Em HML a função **não existe** (a chamada devolve 404; `whatsapp-evolution`, publicada antes, devolve 401). É só o
  plano B do app: o caminho principal é a rota da Vercel `/api/gerenciar-usuario-auth`, testada logada em HML.
- A publicação em HML foi tentada e falhou no empacotamento do Supabase: `Failed caching npm package 'ws@8.23.4'`
  (o npm lista 8.23.4 como a mais recente, mas o arquivo devolve 404; a 8.23.3 funciona). Problema do registro, não do
  código. Conferido de novo logo depois: continua 404.
- Para tentar de novo (terminal do usuário, logado na CLI do Supabase), quando o npm corrigir:
  `npx supabase functions deploy gerenciar-usuario-auth --project-ref zzixvyspwszewhxzusot`
  (conferir no painel se a verificação de JWT da função deve ficar ligada ou desligada).
  Se o npm demorar, a saída é fixar uma versão do `ws` na função, o que muda o que é publicado e precisa de teste.
- Produção (`rwnzggjxhxnfrhstbxkm`): só depois, e só pelo usuário.

## Janela do Cursor (05/08 a 30/09): código "sem marca" de produção (18/12/2026)

Medição em `4f092f2d`: 20.137 linhas sem marca de autoria, todas em commits com a identidade do dono. O Cursor só
aparece no histórico entre 05/08 e setembro; só nessa janela o "sem marca" pode ter vindo dele (8.462 linhas: 3.017 de
produção e 5.445 de teste). Fora dela (11.675 linhas) é Claude Code ou do dono. O trabalho foi reescrever, com estrutura
própria e comportamento igual, o código de produção dessa janela, começando pelos arquivos isolados:

- `api/ambientes.js` (1.114 linhas): reescrito por inteiro; as quatro sondas de saúde viraram um ajudante só.
  Comparado com o antigo, com GitHub, Vercel, Supabase e `node:https` simulados, com e sem a memória curta e com o
  relógio andando: 10.000 cenários, zero diferença. O teste de 2.868 linhas que já existia passa.
- `api/landing-analytics.js`: reescrito por inteiro (inclui os casos em que o antigo lança erro por data inválida).
  8.000 cenários, zero diferença.
- `src/lib/pedidosRealtimeGuard.js`, `src/lib/relatoriosNav.js`, `src/lib/whatsappPedido.js`: 3.000 sequências, 297
  consultas e 24.000 mensagens, zero diferença.
- `src/landing/useLandingAnalytics.js`: 600 cenários em jsdom (início, heartbeat, pagehide, desmontagem, falhas de
  `sendBeacon` e do armazenamento), zero diferença.

Os testes de comparação eram temporários e foram apagados. Ficam para decisão (grandes e de maior risco):
`src/lib/supabase.js` (554 linhas na janela), `src/App.jsx` (491), `src/index.css` (166), `src/CardapioPublico.jsx` (144).

### supabase.js e App.jsx (18/12/2026): o que dá e o que não dá

- `src/lib/supabase.js` (4.517 linhas): das 709 linhas-alvo (Cursor + sem marca na janela do Cursor), 175 estão em funções
  já protegidas pelos testes de caracterização 7A/F4 e 534 em funções sem essa proteção, quase todas wrappers finos de RPC
  cujo texto (nome da RPC, parâmetros, colunas) é fixado por testes (`supabase.migration132/209…218` leem o texto-fonte) e
  pelo próprio banco. Reescrita só a `escutarPedidos` (a lógica de verdade, 40 linhas): comparada com a antiga em 400
  cenários sorteados (eventos do Realtime, alterações de pedido e respostas com atrasos), zero diferença; os 66 arquivos
  de teste do supabase passam, inclusive o golden F4.
- `src/App.jsx` (15.538 linhas): 554 linhas-alvo, 293 delas dentro de um único componente (`RestaurantePedidoApp`, ~6.700
  linhas), espalhadas entre estados e funções. Sem como comparar com o antigo de forma confiável; fica para uma
  quebra em módulos (como a que a auditoria já fez), não para reescrita linha a linha.

## Como medir e manter o padrão daqui para frente (18/12/2026)

- **Medir:** `npm run autoria` (só leitura, ~2 min) mostra, por `git blame` linha a linha, quanto do código é do
  Claude Code, do Cursor ou "sem marca", em produção e em testes, mais os arquivos com mais linhas de cada origem e o
  "sem marca" por mês. Opções: `-- --ref origin/homologacao`, `-- --topo 25`, `-- --json`. Reproduz a medição de
  18/12 (133.013 / 5.438 / 19.147 em `c9ea23fc`). As regras de classificação estão testadas em
  `tests/scripts/autoria.test.js`.
- **Aviso de commit sem assinatura:** `.githooks/commit-msg` só **avisa** quando a mensagem não tem `Co-Authored-By:` e
  nunca bloqueia (sai sempre com sucesso; merge, revert, fixup e squash são ignorados). Não vem ligado: cada pessoa ativa
  com `npm run autoria:ativar-aviso` (grava `core.hooksPath` na configuração do repositório, valendo para todos os
  worktrees dele) e desliga com `npm run autoria:desativar-aviso`.
- **Por que existe:** as 19.147 linhas "sem marca" vêm de commits sem assinatura de ferramenta. O Claude Code já assina
  os dele; o aviso cobre os commits feitos à mão, para não voltar a criar código sem rastro de autoria.
- **Regra para quem escreve código aqui:** todo commit leva a linha `Co-Authored-By:` de quem escreveu (Claude Code ou
  outra ferramenta). Código novo escrito por outra ferramenta deve ser assinado como tal, não escondido.
