# Plano — completar o inventário do Write Fence (2 testes pendentes)

Status: **EXECUTADO** (migration 240, `240_write_fence_inventario_completo.sql`
— HML-only). Os 2 testes pré-existentes voltaram a passar; a suíte completa
está em 0 falhas. Durante a execução apareceram mais 2 problemas do mesmo
tipo, não descritos abaixo (texto original do plano, mantido como registro):
nove entradas (não só `app_alternar_loja_usuarios/2`) tinham md5/origin
desatualizados por causa da `212_travas_nas_funcoes.sql`, e um bug de
parsing estático em `tests/server/helpers/migration-sql.js` (casava o nome
de uma função dentro de um `execute replace($funcao$...)` — templating
dinâmico das migrations 216/224 — com o corpo de outra função, bem mais
adiante no arquivo); ambos corrigidos junto com o resto deste plano.

**Risco hoje: zero.** O mecanismo inteiro do Maintenance Write Fence
(`app_assert_business_write_allowed`) ainda **não existe em PROD** (migrations
139-170 são `Escopo-release: hml`, ainda não promovidas). Os 2 testes só
checam a consistência interna de um inventário/manifesto de uma feature
dormente — não protegem nada que já esteja rodando.

## Os 2 problemas

### 1. `RPC:app_alternar_loja_usuarios/2` com md5/origin desatualizados

`server/db-release-write-fence-manifest.js` tem essa entrada com
`"md5": "effed869a569e7d76ea0fec1e66385b1"` e `"origin": "163"` — mas
`163_app_alternar_loja_usuarios.sql` é uma proposta **nunca aplicada**
("PROPOSTA, NÃO EXECUTADA"). A função foi implementada de verdade depois,
pela `212_travas_nas_funcoes.sql` (27/11), e **já está viva em HML**
(confirmado: `select proname from pg_proc where proname =
'app_alternar_loja_usuarios'` retorna linha). O guard está presente e
correto nessa versão (`guardOf()` → `ok: true`).

Valor correto a usar:
```json
{ "md5": "2900ac2e5e3c3623faf9c22376f700b5", "origin": "212" }
```
(Conferido com `node -e` usando `tests/server/helpers/migration-sql.js` →
`parseFunctionDefs(listMigrations())`, pegando a última definição por
nome+nargs.)

### 2. 41 escritores de negócio nunca classificados

O teste "nenhum escritor de negócio sem classificação" descobre 41
funções (migrations 173-234) que escrevem em tabelas de negócio e nunca
passaram pela revisão do write fence. Nenhuma tem o guard no corpo hoje —
isso só documenta a realidade atual, não implica em adicionar o guard de
verdade agora (decisão de domínio, fora deste plano).

Classificação já definida (usar `excludedWriters`, que **não** afeta
`WRITE_FENCE_MANIFEST_HASH` — ver seção "Por que é seguro" abaixo):

**Controle do próprio mecanismo de release/manutenção** (razão
`RELEASE_CONTROL_PLANE_SELF_REFERENCIAL` — dependeriam do guard que elas
mesmas gerenciam):
- `app_sistema_manutencao_ligar`, `app_sistema_manutencao_desligar`
- `app_release_migration_apply`, `app_release_migration_rollback`
- `app_release_manutencao_ligar`, `app_release_manutencao_desligar`

**Emissão fiscal** (razão `FISCAL_EMISSAO_FORA_DO_ESCOPO_PDB_I2D1` — módulo
inteiro ainda fora do rollout):
`app_fiscal_salvar_config_venda`, `app_fiscal_salvar_serie`,
`app_fiscal_reservar_documento`, `app_fiscal_descartar_documento`,
`app_fiscal_credencial_registrar`, `app_fiscal_credencial_revogar`,
`app_fiscal_documento_registrar_resultado`, `app_fiscal_evento_registrar`,
`app_fiscal_contingencia_salvar_xml`, `app_fiscal_contingencia_abrir`,
`app_fiscal_contingencia_registrar_epec`, `app_fiscal_documento_salvar_dados`,
`app_fiscal_documento_refazer`, `app_fiscal_ibpt_importar`,
`app_fiscal_documento_renovar_dh_emissao`,
`app_fiscal_documento_manutencao_salvar`, `app_fiscal_inutilizacao_registrar`,
`app_fiscal_conferencia_registrar`, `app_fiscal_lancamento_da_nota`,
`app_fiscal_lancar_financeiro`, `app_fiscal_salvar_ibscbs_sn`,
`app_fiscal_salvar_entrega_nfce`

**Caixa / venda / estoque** (razão `CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1`):
`app_venda_caixa_registrar`, `app_salvar_parametros_caixa`,
`app_fechar_conta`, `app_pp_baixar_estoque_da_venda`,
`app_pp_registrar_venda`, `app_pp_estoque_registrar_alteracao`,
`app_estoque_ajustar`, `app_venda_estornar`

**Fidelidade** (razão `FIDELIDADE_FORA_DO_ESCOPO_PDB_I2D1`):
`app_pontos_lancar`, `app_pp_expirar_cliente`, `app_pp_pontos_depois`

**Outros** (razões próprias):
`pub_criar_pedido_entrega` → `PEDIDO_ENTREGA_FORA_DO_ESCOPO_PDB_I2D1`;
`app_limite_publico` → `RATE_LIMIT_INTERNO_FORA_DO_ESCOPO_PDB_I2D1`

Total: 6 + 22 + 8 + 3 + 2 = 41.

## Por que não é um ajuste simples (o que travou na tentativa de hoje)

`server/db-release-write-fence-manifest.js` não é um arquivo isolado: seu
conteúdo serializado (`WRITE_FENCE_ENTRIES` + `excludedWriters` + `registry`)
está **colado como literal JSONB dentro de `169_pub_criar_pedido_v2_write_fence_reaplicado.sql`**
(a migration que reaplica o guard sobre `pub_criar_pedido_v2` — a RPC mais
crítica do sistema). Um teste (`"literal do probe na 169 é IDÊNTICO ao
WRITE_FENCE_MANIFEST atual..."`) exige **igualdade total** entre os dois, não
só o hash. E esse mesmo teste compara (com um `strip()` que só ignora
md5/origin da entrada `pub_criar_pedido_v2`) contra um **terceiro** snapshot
congelado — o de `164_db_release_write_coverage_probe.sql`, salvo em
`tests/server/fixtures/manifest-wfc2-164-historical.json`.

Ou seja: `164 → 169 → manifest.js` é uma cadeia de 3 gerações que se
verificam entre si. Editar o meio (169) ou o fim (manifest.js) sem o começo
(164) quebra a cadeia — confirmado na prática (adicionar só `excludedWriters`
já quebrou o teste de igualdade com a 169, mesmo sem mudar
`WRITE_FENCE_MANIFEST_HASH`).

### O jeito certo: uma migration NOVA, não editar 164/169

Esse é o padrão que o próprio projeto já usa (169 fez exatamente isso sobre
164: _nunca_ voltou e editou a 164). A correção é **estender a cadeia**, não
reescrever o passado:

1. Nova migration, `Escopo-release: hml` (ainda não promovida — mesma cadeia
   139-170), próximo número livre: **`240`** (confirmar com
   `ls supabase/migrations/ | sed -E 's/^([0-9]+)_.*/\1/' | sort -n | tail -1`
   antes de criar — pode já ter mudado).
2. `create or replace function public.app_db_release_write_coverage_probe()`
   com o **mesmo corpo da 169**, só trocando o literal `$manifest$...$manifest$`
   pelo novo (gerado programaticamente a partir do
   `server/db-release-write-fence-manifest.js` já corrigido — nunca digitado
   à mão, para não arriscar erro de transcrição num JSONB de milhares de
   caracteres).
3. Precheck fail-closed no mesmo estilo da 169 (pré-imagens aceitas por
   md5(prosrc): a atual (169) + a nova, FAIL-CLOSED em qualquer outra).
4. Postcheck pinando o novo `computeManifestHash()` (calculado depois da
   correção do item 1 e das 41 exclusões do item 2).
5. Rollback: como é só `create or replace function` sobre uma função
   `STABLE`/read-only (o probe não muta nada), pode ser um rollback de
   verdade (`create or replace function ... as` com o corpo da 169) — não
   precisa do "sem rollback automático" que `pub_criar_pedido_v2` exige.

### Testes a espelhar

Em `tests/server/db-release-i2d1-write-fence.test.js`, duplicar o padrão dos
`describe` da migration 169 (seção "migration 169 — guard da 162
reaplicado...") para uma nova seção "migration 240 — inventário completo do
write fence", cobrindo:
- corpo do probe da 240 == corpo da 169 fora do literal (só o manifesto
  muda);
- literal da 240 é idêntico ao `WRITE_FENCE_MANIFEST` atual (igual ao teste
  que quebrou hoje, mas agora comparando com 240 em vez de 169);
- `strip()` da 240 contra a 169 (análogo ao `strip()` atual contra a 164),
  ignorando só os campos que mudaram de propósito (md5/origin de
  `app_alternar_loja_usuarios`, e os 41 `excludedWriters` novos);
- precheck pina as pré-imagens certas.

Depois de criar a 240 e os testes, os 2 `describe` que hoje comparam contra
**169** como "última palavra" (ex.: "as 9 RPCs de pedido... têm guard na
última definição") não precisam mudar — eles já leem o arquivo mais recente
dinamicamente (`.at(-1)`), então passam a enxergar a 240 automaticamente.

## Ordem de execução sugerida

1. Corrigir os 2 itens em `server/db-release-write-fence-manifest.js`
   (seções 1 e 2 acima).
2. Rodar `node -e` com `computeManifestHash()` para pegar o novo hash.
3. Gerar o literal JSONB novo programaticamente (serializar o objeto JS
   exportado, nunca copiar à mão).
4. Criar `240_...sql` com esse literal + precheck/postcheck, seguindo o
   template da 169.
5. Escrever os testes novos espelhando os da 169.
6. `npx vitest run` completo — confirmar 0 falhas (hoje são 2, as deste
   plano).
7. `npm run build`.
8. Commit + push em `feat/pp-local-dev-foundation` e `homologacao` — **não**
   promover para PROD neste commit (a 240 continua HML-only, igual às 139-170).

## Por que é seguro fazer isso numa sessão futura calma

- Migration 240 seria HML-only — zero efeito em PROD até alguém decidir
  promover a cadeia inteira.
- Nenhuma função de negócio ganha o guard de verdade neste plano — só o
  inventário fica honesto (documentar o que falta, não implementar).
- O literal deve ser gerado por código (round-trip: serializar, reparsear,
  comparar com a fonte) — nunca digitado, para eliminar erro de
  transcrição num blob desse tamanho.
