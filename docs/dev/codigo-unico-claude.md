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

## O que ficou e por quê

- **PDB / release** (`server/db-*`, `release-core`, `api/releases*`, telas de Manutenção/Ambientes/Versões):
  PDB congelado em 72,5%; o que não é usado por nada já estava pendente de decisão (ver
  `pp-remover-codigo-de-fora`).
- **`src/App.jsx` (1.322 linhas Cursor), `src/lib/supabase.js` (663), `src/index.css` (631)**: arquivos
  enormes, com linhas do Cursor espalhadas. Exigem partes próprias.
- **Servidor de login/acessos** (`api/gerenciar-usuario-auth`, `access-event`, `login-banco`,
  função Supabase `gerenciar-usuario-auth`) e `server/session-admission-contract`: sensíveis (login);
  só com teste e autorização à parte.
- **Testes** (11.924 linhas Cursor): testam o código reescrito; serão reescritos junto com cada arquivo.
- **Dados puros** (`constants.js`, `landing/content.js`, textos): não há o que reescrever.

## Achados preservados (não corrigidos — comportamento igual ao anterior)

- `surfaceFromPathname`: `/admin/cardapioqr` e `/admin/cardapioext` caem em `CARDAPIO_AUTH`.
- `useAccessPageTracking`: permanência órfã se a tela desmonta com `iniciarPageStay` pendente.
- `ImpressoesCozinhaAdmin`: classes Tailwind com espaço dentro (`rgba(1, 46, 70,…)`) não valem; card "Impressas"
  soma `reimpresso` mas o filtro não; `erroMsg` não é limpo após reimprimir; `reimprimir` sem `catch`.
- `ControleAcessosAdmin`: Excel/PDF da aba "Bloqueados" exportam o histórico de sessões.
- `CardapioBoasVindas`: `{mesa && …}` mostra "0" se a mesa for 0.
