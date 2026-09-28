# Contrato técnico — futura RPC `app_alternar_loja_usuarios`

Status: **proposta, não implementada** (R23-B6M1N, microgate M2).
Não executar SQL/migration a partir deste documento sem autorização humana
explícita e sem passar por `docs/dev/RELEASE_CHECKLIST.md`.

## Problema atual

`atualizarUsuariosPorLoja(lojaId, campos)` (`src/lib/supabase.js:3226`) faz um
`UPDATE` direto em `tab_usuarios` filtrado só por `loja_id`, chamado por
`toggleLoja` (`src/App.jsx:2661`) em duas escritas separadas e não
transacionais (`atualizarLoja` + `atualizarUsuariosPorLoja`). A única
verificação de autorização é no cliente (`canAccess(currentUser, "admin")`),
não no servidor. Não existe hoje nenhuma RPC equivalente já instalada.

## Contrato proposto

- **Identificação do operador**: a RPC recebe o e-mail/JWT do operador (mesmo
  padrão de `app_admin_salvar_usuario`/`app_salvar_usuario`) e resolve a
  identidade no servidor — nunca confia em um `id`/`role` vindo do cliente.
- **Verificação de superadministrador**: exigir `super_admin = true` (ou
  papel equivalente) para alternar todos os usuários de uma empresa;
  operador comum só pode alternar usuários da própria `loja_id`.
- **Empresa-alvo**: `p_loja_id` explícito; a RPC deve confirmar que a loja
  existe antes de tocar em `tab_usuarios`.
- **Campos permitidos**: apenas `ativo` (boolean). Não aceitar um objeto
  `campos` arbitrário como hoje — isso evita que a função vire um canal
  genérico de escrita em massa.
- **Tratamento de erros**: na implementação de `supabase/migrations/163_app_
  alternar_loja_usuarios.sql`, o caminho de sucesso retorna `jsonb`
  (`{ok:true, loja_id, loja_ativo, usuarios_afetados}`); os cenários de erro
  (`not_authenticated`, `invalid_input`, `forbidden`, `loja_nao_encontrada`)
  são exceções PostgreSQL (`raise exception '<code>'`), incluindo o bloco
  `exception when others then raise;`, que apenas repropaga a exceção
  original — não há retorno estruturado `{ok:false, code, error}` nesta RPC.
  Um wrapper JS (`supabase.rpc('app_alternar_loja_usuarios', ...)`), quando
  existir, deve seguir o mesmo padrão já usado pelas demais RPCs deste
  arquivo (ex.: `atualizarLoja`/`app_atualizar_loja`, `src/lib/supabase.js:
  2624-2627`): `if (error) throw error`, propagando ao chamador o
  `PostgrestError` que o Supabase client monta a partir da exceção Postgres
  — não um objeto `{ok:false, code, error}` construído pela RPC.
- **Comportamento transacional**: `UPDATE tab_lojas` + `UPDATE tab_usuarios`
  dentro da MESMA function `security definer` (uma transação implícita do
  Postgres), para eliminar o estado hoje possível de "loja inativada mas
  usuários ainda ativos" se a segunda chamada falhar.
- **Preservar exceção de super admin**: usuários com `super_admin = true`
  nunca devem ser desativados em cascata (o front já filtra isso em
  `src/App.jsx:2667`; a RPC precisa repetir a mesma regra no servidor).
- **Testes de isolamento entre empresas**: cobrir explicitamente que alternar
  a loja A não afeta nenhum usuário com `loja_id` de outra loja B, inclusive
  quando IDs de loja são adjacentes/sequenciais.
- **Estratégia de rollback**: como a operação passa a ser atômica dentro da
  RPC, uma falha no meio do `UPDATE` de usuários desfaz também o `UPDATE` da
  loja (rollback automático da transação); não há necessidade de rollback
  manual do lado do app. Reverter a migration em si segue o padrão já usado
  (nova migration que restaura o estado anterior da function).

## Fora de escopo deste documento

- Criação da migration/RPC em si (próximo microgate, com autorização
  explícita e execução via skill `migrations-supabase`).
- Qualquer mudança em `atualizarUsuariosPorLoja`/`toggleLoja` — o código atual
  permanece como está até a RPC existir e ser validada em HML.

## Pendência equivalente para exclusão de usuário (legado)

`excluirUsuario` (`src/lib/supabase.js:3811`) continua com `DELETE` direto em
`tab_usuarios` para o fluxo legado (quando o app não está em
`AUTH_MODE=supabase` ou o usuário-alvo não tem e-mail). O fluxo Supabase Auth
(`removerUsuario` em `src/App.jsx:3753`) já usa a API autorizada
(`gerenciarUsuarioAuth({acao:'excluir'})`) e não precisa de mudança. Fechar a
lacuna do fluxo legado exige uma RPC equivalente a
`app_admin_salvar_usuario`/`app_admin_criar_usuario` para exclusão
autenticada por credenciais de admin (ex.: `app_admin_excluir_usuario`),
ainda não existente — mesmo tratamento: próximo microgate, não implementar
agora.
