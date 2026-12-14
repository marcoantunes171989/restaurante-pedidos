# Meu Plano — módulos e telas por estabelecimento

Branch `feat/meu-plano-modulos` (a partir de `origin/homologacao` 2ddafbda). Só local: nada publicado.

## Como funciona
- Catálogo de módulos e telas: `src/lib/modulos.js` (o banco repete em `app_catalogo_telas()`; o teste confere).
- Precedência: **tela > módulo > plano**. Sem ajuste, o acesso é exatamente o de antes.
- Ações do administrador geral (Meu Plano → Gerenciar): ativar como adicional, incluir sem cobrança,
  demonstração de 30 dias (só para o que está fora do plano), remover, voltar ao padrão.
- Demonstração vencida é ignorada por data (fuso de São Paulo); não há rotina agendada. Nada é apagado.
- Histórico: `tab_loja_liberacoes_historico`, visível só ao administrador geral.

## Bloqueio no servidor (migration 326)
`app_api_pre_request()` via `pgrst.db_pre_request` recusa (403) as chamadas listadas em
`app_rota_telas()` para telas **removidas ou com demonstração vencida**. Falha interna libera a chamada.
Atenção: a função precisa continuar executável por `anon`, `authenticated` e `service_role`.

### O que o servidor NÃO cobre
- Telas só de consulta sobre dados da operação (Dashboard, Relatórios, Cozinha, Painel, Tablet, CRM): só na tela.
- Cardápio público (`pub_*`, anônimo) e funções de borda (WhatsApp, `service_role`).
- APIs Vercel (copiloto, emissão fiscal) fora do PostgREST.
- Bloqueio que vem só do plano (sem ajuste) continua só na tela, como antes.

## Achado
Em planos Start/Profissional/Prime, telas fora de `tab_plano_modulos` já aparecem bloqueadas hoje
(ex.: Comandas, Setores, Chamados, Cupons, Financeiro, Fiscal). O padrão não foi alterado.

## Publicação (pendente de autorização)
1. HML: rodar 326 e depois 327 (327 é `Escopo-release: hml`, classifica a função na cerca de escrita).
2. Publicar o front em HML e conferir logado: ajustar uma empresa de teste e tentar gravar na tela removida.
3. PROD: pela tela "Atualizar Produção" (326). Conferir antes o ensaio: a 326 tem `alter role authenticator`.

## Ensaio feito
326 num Postgres descartável (PGlite), com tabelas e papéis simulados: aplicação 2x, 29 cenários, rollback e
reaplicação. A 327 não foi ensaiada (depende da cadeia de probes da HML).
