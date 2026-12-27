---
name: finalizar-tarefa-local
description: Use ao FINALIZAR qualquer tarefa neste projeto (restaurante-pedidos) no fluxo LOCAL FIRST atual — sempre faz commit local descritivo (lint + build + testes antes), mas NUNCA faz push/deploy sozinho. Gatilhos para finalizar localmente — "finalizei", "terminei a tarefa", "pode commitar", "fecha a tarefa", ou sempre que concluir uma alteração de código no repositório. Gatilhos separados para sincronizar com homologação (só com autorização explícita, de preferência juntando vários commits) — "sincroniza pra homologação", "sobe pra HML", "libera o deploy", "pode empurrar pro Vercel", "atualiza a homologação". Substitui, no dia a dia, a skill histórica `finalizar-tarefa` (que fazia push automático) — ver precedência no CLAUDE.md.
---

# Finalizar tarefa — local first (commit sempre, deploy só sob autorização)

Este projeto roda em modo **LOCAL FIRST** (ver `CLAUDE.md`): o desenvolvimento
acontece em feature branches, local, e **nenhum push/deploy acontece sem
autorização humana explícita**. Esta skill tem duas fases bem separadas —
nunca junte as duas sem o pedido claro do usuário para a segunda.

## Por que isso existe (incidente de 2026-11-30)

Numa única sessão, várias correções pequenas foram commitadas e **empurradas
para `homologacao` uma a uma**, cada push disparando um build de produção na
Vercel (plano Hobby). Em poucas horas o projeto bateu no **rate limit de
builds da Vercel** ("Deployment rate limited — retry in 24 hours"), travando
qualquer deploy novo — inclusive um fix urgente — por 24h. Esta skill existe
para isso não se repetir: commitar é barato e deve ser sempre feito; sincronizar
com a Vercel (push em `homologacao`) consome uma cota finita e deve ser feito
em lote, só quando fizer sentido testar de verdade no ambiente.

## Fase 1 — Finalizar localmente (padrão, toda tarefa)

Execute na ordem. Se algum passo falhar, pare e corrija antes de seguir.

1. **Conferir o que mudou**
   ```bash
   git status
   git diff --stat
   ```
   Sem nada a commitar, não há o que fazer — apenas confirme e encerre.

2. **Verificar qualidade localmente** (não deixa commit quebrado na branch)
   ```bash
   npm run lint
   npm run build
   npx vitest run   # ou só os arquivos/pastas afetados pela tarefa, quando a suíte completa for longa
   ```
   Corrija o código e repita se lint, build ou testes falharem.

3. **Commit descritivo (PT-BR, conventional commits)**, na branch local atual
   (feature branch do worktree — nunca mude para `main`/`homologacao` para
   commitar):
   ```bash
   git add caminho/do/arquivo1 caminho/do/arquivo2   # arquivo por arquivo; nunca `git add .` nem `-A`
   git diff --cached --stat   # confere o que entra; nunca inclua segredos
   git commit -m "tipo(escopo): resumo curto da tarefa em pt-br"
   ```
   Siga o padrão do repositório (`feat`, `fix`, `style`, `ui`, `chore`, `docs`).
   Não inclua identificadores de modelo/sessão/ferramenta no texto do commit.

4. **PARE AQUI.** Não rode `git push` para `homologacao` nem para `main`. O
   commit fica só local (ou, no máximo, numa branch remota de trabalho que o
   usuário já tenha pedido para manter sincronizada — nunca em `homologacao`
   ou `main`).

5. **Reportar**, de forma curta:
   - Hash e mensagem do commit.
   - Que lint/build/testes passaram.
   - Que o commit está **só local** — nada foi sincronizado com HML/Vercel.

## Fase 2 — Sincronizar com homologação (só com autorização explícita)

Só execute esta fase quando o usuário pedir claramente para sincronizar/subir
para homologação/Vercel — nunca como consequência automática da Fase 1.

Pode haver **vários chats/sessões trabalhando em paralelo**, cada um na sua
própria tarefa, normalmente cada um no seu próprio worktree/branch. "Sincronizar"
não pode ser uma suposição sobre qual commit é "o certo" — precisa de
**100% de certeza** de que o que vai pro ar é exatamente o commit mais recente
pretendido, sem esquecer trabalho de outra sessão nem sobrescrever nada. Ver
[[feedback-push-worktree-divergente]] (memória do incidente de 2026-11-29: um
push cego de um worktree 133 commits atrás de `origin/homologacao` quase
apagou trabalho já publicado).

0. **Mapear o que existe em paralelo antes de mexer em qualquer branch:**
   ```bash
   git worktree list
   git fetch --all
   ```
   Para o worktree/branch **desta** sessão:
   ```bash
   git status                                            # nada não commitado sobrando?
   git rev-list --left-right --count origin/homologacao...HEAD   # quantos à frente / quantos atrás
   ```
   - Se houver **outros worktrees** listados, considerar que eles podem ter
     commits locais ainda não mesclados nesta branch. Esta skill só sincroniza
     a branch **desta sessão** — nunca mescla ou sobe branch de outro worktree
     sem o usuário pedir isso explicitamente, nomeando qual.
   - Se a branch desta sessão estiver **atrás** de `origin/homologacao` (outro
     chat já sincronizou algo nesse meio tempo): nunca force push. Avise o
     usuário e resolva com `git fetch` + rebase/merge antes de seguir — jamais
     sobrescrever o que já está publicado.
   - Se houver mudanças não commitadas em outro worktree que pareça ativo
     (dev server rodando, arquivos alterados sem commit): não mexer nele; se
     precisar isolar algo próprio antes de um merge, usar
     `git stash push -u -m "<tag única>"` (nunca `stash`/`pop` puro — a pilha é
     compartilhada entre worktrees) e `git stash apply <sha>` depois, nunca
     `pop`.

1. **Verificar quantos commits locais estão pendentes de sincronizar nesta
   branch:**
   ```bash
   git log origin/homologacao..HEAD --oneline
   ```
   Se for só 1 commit pequeno e o pedido do usuário não deixou claro que é
   urgente, pergunte se prefere esperar acumular mais commits antes de gastar
   um build da Vercel — mas siga em frente sem perguntar se o usuário já
   pediu explicitamente para sincronizar agora.

2. **Checar se a Vercel não está com rate limit** antes de empurrar (evita
   descobrir o bloqueio só depois do push):
   ```bash
   gh api repos/marcoantunes171989/restaurante-pedidos/commits/homologacao/status
   ```
   Se aparecer "Deployment rate limited" num status recente, avise o usuário
   e não insista em push — não adianta, o bloqueio é da conta inteira.

3. **Sincronizar** (fast-forward só, nunca force push), registrando o SHA
   exato que será enviado:
   ```bash
   git rev-parse HEAD   # anota o SHA — é esse que precisa aparecer no ar
   git push origin HEAD:homologacao
   ```
   Isso dispara o build da Vercel para o ambiente de homologação
   (`homologacao.pedidoprime.com.br`).

4. **Confirmar com 100% de certeza que o commit no ar é o mesmo que foi
   enviado** (nunca dar por certo que "o deploy passou" = "é o commit certo"):
   ```bash
   git ls-remote origin homologacao   # o SHA aqui tem que bater com o do passo 3
   gh api repos/marcoantunes171989/restaurante-pedidos/commits/homologacao/status
   ```
   O contexto "Vercel – pedido-prime-homologacao" precisa chegar a `success`
   **para esse SHA específico** — não para um deploy antigo que já estava
   `success` antes do push. Se o SHA do `ls-remote` não bater com o anotado no
   passo 3, algo mais foi empurrado por outra sessão entre os dois passos —
   pare e reavalie antes de reportar sucesso.

5. **Reportar**: hash enviado (confirmado, não suposto), estado do deploy, e
   que o teste em HML já pode ser feito.

## Produção

Não muda nada aqui — continua **manual pela tela "Atualizar Produção"** do
próprio sistema (ver `docs/dev/RELEASE_CHECKLIST.md`), nunca por push direto
em `main`. Esta skill não cobre esse passo.
