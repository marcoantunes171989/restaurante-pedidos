# Contrato técnico — exclusão administrativa de usuário (modo legado)

Status: **contrato técnico + decisão, sem nova implementação de servidor**
(R23-B6M1N, microgate M3).
Não executar SQL/migration a partir deste documento sem autorização humana
explícita e sem passar por `docs/dev/RELEASE_CHECKLIST.md`.

## Estado atual (confirmado nesta sessão)

Há dois caminhos em `removerUsuario` (`src/App.jsx:3753`):

1. **Fluxo Supabase Auth** (`dbReady && usandoSupabaseAuth() && alvo?.email`):
   chama `gerenciarUsuarioAuth({ acao: 'excluir', ... })` →
   `api/gerenciar-usuario-auth.js:607-619`. Esse caminho **já**:
   - autentica o operador por JWT (`operadorDoToken`, linha 185: valida o
     token no GoTrue, exige `tab_usuarios.ativo = true`);
   - autoriza por perfil admin (`super_admin` OU `ids_acesso: 'admin'` OU
     perfil administrativo, linha 212);
   - isola por empresa (`podeGerenciarLoja(operador, rowApp.loja_id) ||
     operador.superAdmin`, linha 609);
   - exclui em `auth.users` via Admin API (linha 612-615) **e** em
     `tab_usuarios` (linha 616-617) na mesma requisição — sem deixar as duas
     bases dessincronizadas por um caminho que só apaga uma das duas.
2. **Fluxo legado** (`dbReady` sem o `if` acima ser verdadeiro — `AUTH_MODE`
   diferente de `supabase` OU usuário-alvo sem `email`): chama
   `excluirUsuario(uid)` (`src/lib/supabase.js:3811-3814`), que faz
   `DELETE FROM tab_usuarios WHERE id = ...` **direto**, sem nenhuma RPC —
   mesma classe de fallback administrativo já removida de
   `persistirUsuarioCampos`/`criarUsuarioNoBanco` no M1.

## Decisão

**Reutilizar a API existente (`gerenciar-usuario-auth.js`, ação `excluir`)
em vez de criar uma RPC SQL isolada — mas ela só cobre o caso com e-mail.**

Motivo: a ação `excluir` já centraliza autenticação (JWT + `ativo`),
autorização (admin + isolamento de empresa) e sincronização com Supabase Auth
na MESMA chamada. Uma RPC SQL que apagasse só `tab_usuarios` reproduziria
exatamente o problema que essa API já resolve — deixar `auth.users` e
`tab_usuarios` fora de sincronia quando uma das duas escritas falha e a
outra não. **Não** criar `app_admin_excluir_usuario` como RPC SQL pura.

### Gap real: o fluxo legado não tem para onde ir

O fluxo legado dispara quando `AUTH_MODE !== 'supabase'` ou quando o
usuário-alvo não tem `email` cadastrado. A API `gerenciar-usuario-auth.js`
**exige** e-mail (`if (acao !== "perfil" && (!email || !email.includes("@")))`
— linha 341) e busca o usuário Auth por e-mail (`encontrarAuthPorEmail`).
Ou seja:

- Usuário-alvo **sem e-mail**: a API não tem como localizar (ou nem precisa
  localizar) um registro em `auth.users` — não há usuário Auth associado.
  Nesse caso específico, o `DELETE` direto em `tab_usuarios` não tem uma
  contraparte em `auth.users` para dessincronizar; o risco de
  auth.users/tab_usuarios divergentes **não existe** para essa linha (nunca
  houve linha em `auth.users`). O risco real aqui é só de autorização
  (sem servidor validando quem pode apagar) e de integridade referencial
  local (ids_acesso/vínculos/auditoria apontando para um id que sumiu).
- App em `AUTH_MODE` legado (não-`supabase`): não fica claro, sem acesso ao
  código de `usandoSupabaseAuth()`/definição de `AUTH_MODE` além do que foi
  lido nesta sessão, se esse modo ainda tem uso ativo em DEV/HML/PROD ou é
  vestigial. Não há evidência suficiente nesta sessão para decidir isso com
  segurança — **registrado como pendência**, não assumido.

### O que falta para fechar a lacuna com segurança

Uma operação de API server-side (não uma RPC SQL isolada) que:

1. Reuse a MESMA validação de operador de `operadorDoToken` (JWT válido,
   `tab_usuarios.ativo = true`, admin, isolamento por `podeGerenciarLoja`).
2. Para usuário-alvo COM e-mail: delegue para a ação `excluir` já existente
   (não duplicar lógica) — ou seja, o fluxo legado deveria, na prática,
   convergir para a mesma API sempre que o alvo tiver e-mail, independente
   do `AUTH_MODE` do app. Isso reduziria o "modo legado" real ao único caso
   que sobra: usuário-alvo sem e-mail.
3. Para usuário-alvo SEM e-mail: nova ação (ex.: `acao: 'excluir-sem-auth'`)
   na mesma API, que pula a etapa de `auth.users` (não há o que sincronizar)
   mas preserva autenticação/autorização/isolamento/proteção de
   super_admin/auto-exclusão/integridade referencial abaixo.

**Esta sessão não implementa essa ação nova** — falta confirmar com o
responsável do projeto se o `AUTH_MODE` legado ainda está em uso e qual o
volume real de usuários sem e-mail em produção antes de desenhar o contrato
exato (evita construir para um caso que pode já estar morto). Fica como
pendência explícita do M3, não como código pronto para aplicar.

## Cobertura exigida (documentada, não implementada no gap acima)

| Requisito | Fluxo Auth (`excluir`, já existe) | Fluxo legado sem e-mail (gap) |
|---|---|---|
| Autenticação do administrador | JWT via `operadorDoToken` | **Pendente** — precisa da mesma validação |
| Autorização (admin) | `super_admin`/`ids_acesso`/perfil, linha 212 | **Pendente** |
| Isolamento por empresa | `podeGerenciarLoja`, linha 609 | **Pendente** |
| Proteção de super admin (alvo) | **Não verificado explicitamente** — ver observação abaixo | **Pendente** |
| Exclusão do próprio operador | **Não verificado explicitamente** — ver observação abaixo | **Pendente** |
| Integridade referencial | Delega ao Admin API + `deleteTabUsuarioPorEmail`; FKs/vínculos (ids_acesso, auditoria, dispositivos) não auditados nesta sessão | **Pendente** |
| Sincronização com Supabase Auth | Sim (linha 612-615) | N/A (alvo nunca teve linha em `auth.users`) |
| Falhas parciais | Se o `DELETE` em `auth.users` (linha 614) suceder e `deleteTabUsuarioPorEmail` (linha 617) falhar depois, a API não reverte a exclusão em Auth — **não há compensação/rollback nessa ordem hoje**. Registrado como observação, não corrigido nesta sessão (fora do escopo autorizado: só preparação, e mexer nessa ordem é mudança de comportamento de um endpoint já em produção). | N/A |
| Auditoria/rollback | Não há registro de auditoria da exclusão nesta rota (não visto no trecho lido) | **Pendente** |

### Observações de segurança encontradas (não corrigidas — fora do escopo de preparação sem autorização adicional)

1. **Alvo `super_admin`**: a ação `excluir` da API checa isolamento de
   empresa do OPERADOR (`podeGerenciarLoja`/`operador.superAdmin`), mas não
   foi encontrada, no trecho lido (`api/gerenciar-usuario-auth.js:607-619`),
   uma checagem explícita de que o usuário-ALVO não seja `super_admin`. Um
   admin de empresa com `podeGerenciarLoja` verdadeiro sobre a `loja_id` do
   alvo poderia, em tese, excluir um usuário marcado `super_admin` da mesma
   loja. Não confirmado como exploração real sem reler o arquivo completo;
   registrado como item a auditar, não como bug corrigido.
2. **Auto-exclusão**: não foi encontrada checagem de `email !== operador.email`
   no trecho lido. Mesma ressalva do item acima.

Essas duas observações **não foram corrigidas nesta sessão** — a instrução
de M3 pede para preparar contratos e documentar pendências quando a
evidência é insuficiente para uma implementação segura, em vez de presumir
comportamento correto ou de alterar um endpoint em produção sem autorização
explícita adicional. Fica registrado como item a auditar em conjunto com o
responsável do projeto antes de qualquer mudança em
`api/gerenciar-usuario-auth.js`.

## Resumo da decisão

- **Fluxo Auth (com e-mail)**: nenhuma mudança de servidor necessária agora
  — já usa a API autorizada existente. As duas observações de segurança
  acima (alvo `super_admin`, auto-exclusão) ficam como pendência a auditar,
  não como implementação nova deste microgate.
- **Fluxo legado (sem e-mail)**: gap real confirmado; requer decisão do
  responsável do projeto (uso real do `AUTH_MODE` legado, volume de
  usuários sem e-mail) antes de desenhar a ação de API que fecharia esse
  caso. Nenhuma migration nova foi criada para este gap.
- **Não foi criada nenhuma RPC SQL de exclusão** (`app_admin_excluir_usuario`
  ou equivalente) — decisão deliberada, para não reproduzir o risco de
  dessincronia com `auth.users` que a API já evita.
