# Pedido Prime — Classificacao Guard A/B R70

## 1. Objetivo

Este documento reconcilia formalmente, por auditoria AST independente, os
criterios de **Guard A** e **Guard B** usados nas fontes historicas do
projeto (manifesto R57B, auditorias R65/R66/R67/R68, inventario R69) sobre
os registros de funcoes `escutar*` em `src/App.jsx`, e classifica os 44
registros do bootstrap principal segundo criterios reproduziveis e
explicitos, em dois niveis: App.jsx-level e funcional completa.

Este documento e **documental**. Nenhum arquivo de codigo, teste ou
manifesto foi alterado para produzi-lo.

## 2. Fontes e limites

- `docs/dev/realtime-integrity-baseline-r57b.json` — manifesto de
  integridade (33 arquivos protegidos + hashes), com um bloco agregado
  `realtimeAst` contendo apenas **contagens totais** (total, array,
  unsubsPush, guardAB, guardAOnly, guardBOnly, unguarded) e dois exemplos
  nominais (`escutarImpressoras`, `escutarImpressoesCozinha`). **O
  manifesto nao contem um classificador por listener** — nao ha, dentro do
  JSON, uma lista linha-a-linha atribuindo Guard A/B a cada um dos 44
  nomes. Por isso, a reconciliacao linha-a-linha entre R57B e as demais
  fontes **nao e possivel** a partir do proprio manifesto; qualquer
  tentativa de atribuir retroativamente quais listeners compoem os
  `guardAOnly: 7` ou os `unguarded: 8` de R57B seria inferencia, nao
  evidencia, e por isso nao foi feita aqui.
- `docs/dev/realtime-inventory-scope-r69.md` — inventario de 45 chamadas
  `escutar*` em `src/App.jsx` (44 bootstrap + 1 `VersoesAdmin`), confirmado
  por AST propria. Cita, sem rederivar, os numeros de R57B e R68.
- Auditoria R65/R66/R67/R68: numeros reportados no historico do projeto
  (nao ha arquivo de documento correspondente no repositorio local para
  R65/R66/R67 — apenas a sintese citada na autorizacao deste microgate e
  em R69). Tratados como **historico citado**, nao rederivado.
- Este documento (R70): auditoria AST **propria e independente**, executada
  sobre o HEAD atual (`b56aeccfcba63e87c4f214d3db49095c8d6dd54f`), com
  evidencia por listener (linha, forma de registro, trecho de guarda) e
  inspecao direta de `src/lib/supabase.js` para os casos de protecao
  interna.

## 3. Metodologia AST

Ferramentas: `@babel/parser` (`sourceType: "module"`, plugin `jsx`,
`errorRecovery: true`) e varredura de arvore (`@babel/traverse` para o
nivel superior do arquivo; caminhada manual de nodes para o corpo dos
callbacks, evitando dependencia de escopo do Babel em sub-arvores
desconectadas do `File` original).

Passos executados nesta auditoria:

1. Percorrer todos os `CallExpression` cujo `callee` e
   `unsubs.push` (MemberExpression `unsubs.push`) — **40 registros**
   confirmados.
2. Percorrer todos os `ConditionalExpression` cujo teste referencia
   `acessosCancelado` e cujo consequente/alternativo e uma chamada
   `escutarX(...)` com o outro ramo `null` — **4 registros** confirmados
   (linhas 892-895, atribuidos diretamente ao array `unsubs = [...]`).
3. Para cada um dos 44 registros, subir na arvore ate o `IfStatement` ou
   `ConditionalExpression` mais proximo cujo teste referencia
   `acessosCancelado` — isso define **Guard A** (bloqueia o *registro* do
   listener quando o ciclo de vida ja foi cancelado).
4. Para cada registro, inspecionar o primeiro argumento de tipo
   `ArrowFunctionExpression`/`FunctionExpression` passado a `escutarX` (o
   callback inline) e buscar, dentro do corpo desse callback, um
   `IfStatement`/`ConditionalExpression`/`LogicalExpression (&&)` cujo
   teste referencia `acessosCancelado` ou `vivo` — isso define **Guard B
   local** (bloqueia o *efeito* do callback — tipicamente um `setState` —
   apos cancelamento, dentro do proprio `App.jsx`).
5. Quando o callback passado e uma referencia direta a um setter
   (`setProducts`, `setDispositivos`, etc.) ou a uma funcao nomeada externa
   (`handleAcessosRemoto`) em vez de uma arrow/function inline, Guard B
   local e classificado como **ausente**, pois nao ha checagem de
   cancelamento visivel nessa linha — qualquer protecao, se existir, esta
   dentro da funcao `escutarX` em `src/lib/supabase.js` (nivel funcional,
   secao 9).
6. Para os registros sem Guard B local, `src/lib/supabase.js` foi lido
   diretamente (nao inferido) para verificar se a propria funcao `escutarX`
   implementa uma guarda de cancelamento interna — isso define **Guard B
   funcional**.

Nenhuma etapa usou regex como prova unica; toda classificacao final cita a
linha e o trecho de codigo-fonte correspondente (secao 6).

## 4. Definicao Guard A

Guard A = impedir o **registro** do listener quando o ciclo de vida
(`acessosCancelado`) ja foi marcado como cancelado antes da chamada a
`escutarX(...)` ocorrer.

Aceito nesta auditoria:

- `IfStatement` cujo teste e `!acessosCancelado` envolvendo a chamada
  `unsubs.push(escutarX(...))` (40 registros, linhas 897-1078).
- `ConditionalExpression` `acessosCancelado ? null : escutarX(...)` (4
  registros, linhas 892-895).

Nao aceito (e nao encontrado nos 44 registros): comentario, nome de
variavel sugestivo sem checagem real, flag nao usada no proprio registro.

Resultado: **44 de 44 registros possuem Guard A local**, confirmado por
AST (ver tabela, secao 6).

## 5. Definicao Guard B

Guard B = impedir que um callback tardio (resultado de uma assinatura ou
`await` em voo no momento do cancelamento) produza `setState` ou outro
efeito relevante apos o cleanup.

Aceito nesta auditoria:

- Checagem de `acessosCancelado`/`vivo` dentro do corpo do callback
  passado a `escutarX`, imediatamente antes do `setState` (Guard B local,
  nivel App.jsx).
- Protecao interna comprovada por leitura direta de `src/lib/supabase.js`:
  flag de cancelamento (`cancelado`) ou flag de vida (`vivo`) verificada
  antes de invocar `onMudanca(...)`, dentro da propria funcao `escutarX`
  (Guard B funcional).

Nao aceito automaticamente (e nenhum desses foi usado para atribuir Guard
B nesta auditoria): `removeChannel` isolado sem flag, `clearInterval`
isolado sem flag, controle de sequencia (`seq`)/`try-catch` sem checagem de
cancelamento, comentarios. Especificamente, `escutarPedidos` usa `seq` e
`pedidosRealtimeGuard` para resolver **ordem** de respostas concorrentes
(ver secao 9) — isso nao bloqueia um callback tardio pos-cancelamento, e
por isso **nao foi classificado como Guard B** nesta auditoria, em linha
com a instrucao de nao atribuir Guard B a controle de sequencia sem
cancelamento comprovado.

## 6. Inventario de 44 registros

A auditoria AST confirmou **44 registros** (4 em `array`/`ConditionalExpression`
+ 40 em `unsubs.push`), nas linhas 892-1078 de `src/App.jsx`, dentro da
closure assincrona `iniciar` do `useEffect` de bootstrap principal. A
tabela abaixo cobre os 44 registros, com classificacao dupla (App.jsx-level
e funcional completa):

| # | Nome | Linha | Forma | A local | B local | A funcional | B funcional | Evidencia |
|---|---|---|---|---|---|---|---|---|
| 1 | `escutarProdutos` | 892 | array (ConditionalExpression) | Sim | Nao | Sim | Nao | ConditionalExpression `acessosCancelado ? null : escutarProdutos(...)`; callback (`setProducts`) sem checagem inline de cancelamento; `src/lib/supabase.js` (linha 212) nao possui flag de cancelamento |
| 2 | `escutarUsuarios` | 893 | array (ConditionalExpression) | Sim | Nao | Sim | Nao | ConditionalExpression; callback (`setUsers`) sem checagem inline; `src/lib/supabase.js` (linha 3231) nao possui flag de cancelamento |
| 3 | `escutarAcessos` | 894 | array (ConditionalExpression) | Sim | Nao | Sim | Sim | ConditionalExpression; callback (`handleAcessosRemoto`) sem checagem inline em App.jsx; `src/lib/supabase.js:3270-3293` possui flag `cancelado` checada antes de `onMudanca` — protecao interna comprovada |
| 4 | `escutarPedidos` | 895 | array (ConditionalExpression) | Sim | Nao | Sim | Nao | ConditionalExpression; callback de dados (`setOrders`) sem checagem inline; `src/lib/supabase.js:3616-3699` usa `seq`/`pedidosRealtimeGuard` (ordenacao), sem flag de cancelamento antes de `onMudanca(lista)` na linha 3673 — risco residual real (secao 9) |
| 5 | `escutarFormasPagamento` | 897 | unsubs.push | Sim | Nao | Sim | Nao | IfStatement `if (!acessosCancelado)`; callback (`setFormasPagamento`) sem checagem inline; `src/lib/supabase.js:2426-2438` sem flag de cancelamento |
| 6 | `escutarCategorias` | 898 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline `if (!acessosCancelado) setCategoriasDb(dados)` |
| 7 | `escutarLojas` | 899 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 8 | `escutarCargos` | 900 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 9 | `escutarClientes` | 903 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 10 | `escutarDispositivos` | 904 | unsubs.push | Sim | Nao | Sim | Sim | IfStatement envolve registro; callback (`setDispositivos`) sem checagem inline em App.jsx; `src/lib/supabase.js:2876-2882` usa polling (`setInterval`) com flag `vivo` checada antes de `onMudanca` — protecao interna comprovada |
| 11 | `escutarComandas` | 905 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 12 | `escutarAssinaturas` | 906 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 13 | `escutarPromocoes` | 907 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 14 | `escutarGruposOpcoes` | 910 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 15 | `escutarOpcoes` | 911 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 16 | `escutarFiscalIcms` | 914 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 915) |
| 17 | `escutarFiscalNcm` | 921 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 922) |
| 18 | `escutarFiscalCfop` | 928 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 929) |
| 19 | `escutarFiscalPis` | 935 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 936) |
| 20 | `escutarFiscalCofins` | 942 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 943) |
| 21 | `escutarFiscalIpi` | 949 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 950) |
| 22 | `escutarFiscalCest` | 956 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 957) |
| 23 | `escutarFiscalLoteLog` | 963 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 964) |
| 24 | `escutarCatNcm` | 970 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 971) |
| 25 | `escutarCatCest` | 977 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 978) |
| 26 | `escutarCatCfop` | 984 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 985) |
| 27 | `escutarCatCstIcms` | 991 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 992) |
| 28 | `escutarCatCsosn` | 998 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 999) |
| 29 | `escutarCatCstPis` | 1005 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1006) |
| 30 | `escutarCatCstCofins` | 1012 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1013) |
| 31 | `escutarFiscalRegras` | 1019 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1020) |
| 32 | `escutarFiscalRegraVersoes` | 1026 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1027) |
| 33 | `escutarLojaFiscalRegras` | 1033 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1034) |
| 34 | `escutarFiscalTemplates` | 1040 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1041) |
| 35 | `escutarFiscalTemplateRegras` | 1047 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1048) |
| 36 | `escutarSetoresCozinha` | 1054 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1055) |
| 37 | `escutarImpressoras` | 1061 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1062) |
| 38 | `escutarImpressoesCozinha` | 1068 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (linha 1069) |
| 39 | `escutarCaixas` | 1073 | unsubs.push | Sim | Nao | Sim | Nao | IfStatement envolve registro; callback (`fetchCaixas(null)` direto, sem setter exposto a checagem) sem checagem inline; `src/lib/supabase.js:1392-1398` sem flag de cancelamento |
| 40 | `escutarFidelidadeTransacoes` | 1074 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 41 | `escutarFidelidadeRegras` | 1075 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 42 | `escutarPesquisas` | 1076 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` |
| 43 | `escutarChamados` | 1077 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (guard aplicado no microgate 10D-R66) |
| 44 | `escutarAuditoria` | 1078 | unsubs.push | Sim | Sim | Sim | Sim | IfStatement envolve registro; callback inline com checagem `!acessosCancelado` (guard aplicado no microgate 10D-R67) |

## 7. Classificacao App.jsx-level

Soma da coluna "A local" / "B local" da tabela da secao 6:

- Guard A+B: **37**.
- Somente Guard A: **7** (`escutarProdutos`, `escutarUsuarios`,
  `escutarAcessos`, `escutarPedidos`, `escutarFormasPagamento`,
  `escutarDispositivos`, `escutarCaixas`).
- Somente Guard B: **0**.
- Sem guarda: **0**.

Resultado **identico** ao esperado (37/7/0/0) e identico ao reportado por
R68 e citado em R69. Nenhuma divergencia encontrada nesta auditoria
independente.

## 8. Classificacao funcional completa

Soma da coluna "A funcional" / "B funcional" da tabela da secao 6, apos
inspecao de `src/lib/supabase.js` (secao 9):

- Guard A+B: **39** (os 37 anteriores + `escutarAcessos` +
  `escutarDispositivos`, que ganham Guard B por protecao interna
  comprovada).
- Somente Guard A: **5** (`escutarProdutos`, `escutarUsuarios`,
  `escutarPedidos`, `escutarFormasPagamento`, `escutarCaixas`).
- Somente Guard B: **0**.
- Sem guarda: **0**.

Resultado **identico** ao esperado (39/5/0/0) e identico ao reportado por
R68 e citado em R69. Nenhuma divergencia encontrada nesta auditoria
independente.

## 9. Protecoes internas

Confirmado por leitura direta de `src/lib/supabase.js` (nao inferido):

**`escutarAcessos` (linhas 3270-3293):**

```js
export function escutarAcessos(onMudanca) {
  let cancelado = false
  let removido = false
  const reload = async () => {
    const { data, error } = await supabase.from('tab_acessos').select('*')...
    if (cancelado) return
    if (!error && data) onMudanca(data.map(dbParaAcesso))
  }
  const canal = supabase.channel(...)...subscribe(...)
  return () => { if (removido) return; removido = true; cancelado = true; supabase.removeChannel(canal) }
}
```

- Cancelamento real: Sim (`cancelado = true` no cleanup).
- Bloqueio de callback tardio: Sim (`if (cancelado) return` antes de
  `onMudanca`).
- Cleanup idempotente: Sim (`removido` evita `removeChannel` duplo).
- Risco residual: nenhum identificado nesta auditoria.

**`escutarDispositivos` (linhas 2876-2882):**

```js
export function escutarDispositivos(onMudanca) {
  let vivo = true
  const reload = async () => { try { const d = await fetchDispositivos(); if (vivo) onMudanca(d) } catch {} }
  reload()
  const iv = setInterval(reload, 30000)
  return () => { vivo = false; clearInterval(iv) }
}
```

- Cancelamento real: Sim (`vivo = false` no cleanup).
- Bloqueio de callback tardio: Sim (`if (vivo) onMudanca(d)`).
- Controle de ordem: nao aplicavel (polling sequencial via
  `setInterval`, nao concorrencia de canal).
- Observacao: nao e assinatura de canal Realtime — e polling a cada 30s.
  Cada chamada (bootstrap, linha 904; `VersoesAdmin`, linha 15558) cria
  closure propria e independente (`vivo`, `iv`), conforme ja documentado
  em R69.
- Risco residual: nenhum identificado para o criterio de cancelamento;
  a adequacao do polling de 30s como estrategia (em vez de canal Realtime)
  esta fora do escopo deste documento.

**`escutarPedidos` (linhas 3616-3699):**

```js
export function escutarPedidos(onMudanca, onStatus) {
  let seq = 0
  let reloadPendente = false
  ...
  const reload = async () => {
    if (pedidosRealtimeGuard.emMutacao()) { reloadPendente = true; return }
    const snapshot = pedidosRealtimeGuard.snapshotLeitura()
    const minha = ++seq
    try {
      const lista = await fetchPedidos()
      if (minha !== seq) return
      if (!pedidosRealtimeGuard.podeAplicarLeitura(snapshot)) { ...; return }
      reloadPendente = false
      onMudanca(lista)
    } catch {}
  }
  ...
  return () => { removerFlush(); return supabase.removeChannel(canal) }
}
```

- Cancelamento real: **Nao confirmado**. A funcao de cleanup
  (`removerFlush(); removeChannel(canal)`) nao define nenhuma flag de
  cancelamento verificada dentro de `reload`. `seq` resolve apenas
  concorrencia entre `reload()`s simultaneos (ordem), e
  `pedidosRealtimeGuard` resolve apenas corrida com mutacoes RPC em
  andamento — nenhum dos dois bloqueia uma chamada a `onMudanca(lista)`
  que esteja em voo no exato momento do `unmount`/cleanup.
- Bloqueio de callback tardio: **Nao confirmado** — risco residual real
  (ver secao 11).
- Controle de ordem: Sim (`seq`, `pedidosRealtimeGuard`) — mas isso e
  sequenciamento, nao cancelamento, por isso nao foi contado como Guard B
  nesta auditoria (secao 5).

## 10. Registro adicional VersoesAdmin

Fora da tabela dos 44 (preservando a separacao documental de R69):

- Componente: `VersoesAdmin({ lojas = [], lojaFiltro = null })`, declaracao
  em torno da linha 15544 de `src/App.jsx`.
- Linha da chamada: **15558** (`const off = escutarDispositivos((d) => { if (vivo) setDispositivos(d); });`).
- Flag vivo: `let vivo = true` local ao `useEffect` (linha 15555), checado
  no callback antes de `setDispositivos` (linha 15558) e zerado no cleanup
  (`vivo = false`, linha 15559).
- Cleanup: `return () => { vivo = false; off && off(); }` (linha 15559).
- Polling interno: a propria `escutarDispositivos` roda `setInterval`
  interno de 30s com seu proprio `vivo` (secao 9) — duas camadas de
  guarda independentes (a do `useEffect` do `VersoesAdmin` e a interna da
  funcao).
- Relacao com bootstrap: nenhuma — closure (`vivo`, `iv`) inteiramente
  separada da chamada do bootstrap (linha 904). Nao compartilha estado.

Inventario global preservado: **45 chamadas** `escutar*` em `src/App.jsx`
(44 bootstrap + 1 `VersoesAdmin`), confirmado nesta auditoria.

## 11. Reconciliacao historica

| Fonte | Total | A+B (App.jsx) | A-only (App.jsx) | A+B (funcional) | A-only (funcional) | Classificador por listener disponivel? |
|---|---|---|---|---|---|---|
| R57B (manifesto) | 44 | — | — | 29 A+B / 7 A-only / 0 B-only / 8 sem guarda (agregado unico, sem distincao App.jsx/funcional) | — | **Nao** — apenas agregados |
| R65 (citado) | 44 | 35 | 7 | 37 | 5 | Nao verificavel localmente (sem arquivo de documento R65 no repositorio) |
| R66 (citado) | 44 | 36 (+1: `escutarChamados`) | 7 | 38 (+1) | 5 | Idem |
| R67 (citado) | 44 | 37 (+1: `escutarAuditoria`) | 7 | 39 (+1) | 5 | Idem |
| R68 (citado) | 44 | 37 | 7 | 39 | 5 | Idem |
| R69 (auditoria propria anterior) | 44 (+1 VersoesAdmin = 45) | cita R68 sem rederivar | cita R68 sem rederivar | cita R68 sem rederivar | cita R68 sem rederivar | Nao rederivado (fora de escopo de R69) |
| **R70 (este documento)** | **44** | **37** | **7** | **39** | **5** | **Sim — tabela completa na secao 6** |

**Progressao matematica R65 → R66 → R67 → R68** (conforme citado na
autorizacao deste microgate, nao rederivada por falta de documento local
de R65/R66/R67):

- R65: 2 listeners "sem guarda" tanto em App.jsx-level quanto funcional.
  Identificados pelo historico como `escutarChamados` e `escutarAuditoria`
  (unicos nomeados nas secoes de autorizacao de R66/R67).
- R66: Guard A+B implementado em `escutarChamados` → sem-guarda cai de 2
  para 1; A+B sobe de 35→36 (App.jsx) e 37→38 (funcional).
- R67: Guard A+B implementado em `escutarAuditoria` → sem-guarda cai de 1
  para 0; A+B sobe de 36→37 (App.jsx) e 38→39 (funcional).
- R68: auditoria independente confirma o resultado cumulativo de R66+R67:
  37/7/0/0 (App.jsx) e 39/5/0/0 (funcional).
- **R70 (esta auditoria) reproduz exatamente os numeros de R68**, por
  metodologia AST propria e independente, com evidencia por listener
  (tabela da secao 6) — algo que nenhuma fonte anterior forneceu em
  documento local.

**Por que R57B nao reconcilia numericamente com R65/R68/R70:** o manifesto
R57B registra apenas contagens agregadas (`guardAB: 29`, `guardAOnly: 7`,
`guardBOnly: 0`, `unguarded: 8`) sem informar **quais** dos 44 nomes
compoem cada grupo, nem se a contagem se refere a App.jsx-level ou a
funcional completa (o manifesto nao faz essa distincao). Como nao ha, no
JSON do manifesto, uma lista por listener, **nao e possivel** determinar
nesta auditoria se a diferenca entre `29` (R57B) e `37`/`39` (R65/R68/R70)
reflete (a) um criterio de Guard B mais estrito em R57B, (b) uma amostra
tirada antes dos guards de R66/R67 terem sido implementados, ou (c) um
escopo de contagem distinto. As tres hipoteses sao compativeis com os
numeros disponiveis; nenhuma pode ser confirmada ou descartada sem um
classificador por listener que R57B simplesmente nao armazenou. Este
documento registra essa lacuna como um limite de evidencia, nao a
preenche com suposicao.

## 12. Riscos residuais

- `escutarPedidos` (secao 9): nao possui Guard B confirmado, nem em
  App.jsx nem em `src/lib/supabase.js`. Um `reload()` em voo no momento do
  `unmount` do componente que executa o bootstrap pode, em teoria, ainda
  chamar `onMudanca(lista)` apos o cleanup — nao ha flag de cancelamento
  que bloqueie essa chamada. `seq` e `pedidosRealtimeGuard` resolvem
  ordem/corrida com mutacoes, nao cancelamento. Risco residual real,
  nao mitigado por este documento.
- `escutarProdutos`, `escutarUsuarios`, `escutarFormasPagamento`,
  `escutarCaixas`: mesma lacuna — nenhuma flag de cancelamento em
  `src/lib/supabase.js` nem em App.jsx. Risco residual real.
- `escutarAcessos` e `escutarDispositivos`: Guard B funcional confirmado
  por protecao interna; nenhum risco residual de cancelamento
  identificado nesta auditoria para esses dois.
- A reconciliacao numerica de R57B com as demais fontes permanece
  **impossivel por falta de classificador por listener no proprio
  manifesto** (secao 11) — nao e um risco de codigo, e uma lacuna
  documental historica que um microgate futuro nao pode preencher sem
  reinterpretar R57B (o que violaria a regra de nao presumir classificador
  inexistente).

## 13. Decisao documental

- Os criterios de Guard A e Guard B usados neste documento (secoes 4 e 5)
  sao explicitos, reproduziveis e aplicados identicamente aos 44
  registros, com evidencia de linha e trecho de codigo para cada um
  (tabela da secao 6).
- A classificacao App.jsx-level (37 A+B / 7 A-only / 0 B-only / 0 sem
  guarda) e a classificacao funcional completa (39 A+B / 5 A-only / 0
  B-only / 0 sem guarda) foram **reproduzidas de forma independente** por
  esta auditoria, confirmando os numeros citados de R68/R69 sem
  divergencia.
- Este documento **nao declara** 100% Guard A+B — 5 listeners permanecem
  somente Guard A no nivel funcional (`escutarProdutos`, `escutarUsuarios`,
  `escutarPedidos`, `escutarFormasPagamento`, `escutarCaixas`), com risco
  residual real documentado na secao 12.
- Este documento **nao inventa** um classificador por listener para R57B
  onde nenhum existe no manifesto; a divergencia numerica com R57B
  permanece registrada como limite de evidencia, nao como erro atribuivel
  a uma das fontes.
- O inventario global de 45 chamadas `escutar*` (44 bootstrap + 1
  `VersoesAdmin`) e a separacao documental entre os dois escopos (R69) sao
  preservados neste documento sem alteracao.
- Nenhum arquivo de codigo, teste ou manifesto foi alterado para produzir
  esta classificacao.

## 14. Proximos microgates

- Unico proximo microgate recomendado: avaliar, **apenas como decisao de
  design documentada (sem implementacao)**, se os 5 listeners funcionais
  somente-Guard-A (`escutarProdutos`, `escutarUsuarios`, `escutarPedidos`,
  `escutarFormasPagamento`, `escutarCaixas`) representam risco pratico
  suficiente para justificar Guard B (no padrao ja usado em
  `escutarAcessos`/`escutarDispositivos`, ou no padrao `cancelado`/`vivo`
  aplicado em `escutarChamados`/`escutarAuditoria` em R66/R67). Este
  microgate futuro **nao deve ser executado sem autorizacao humana
  explicita**, e nao deve alterar codigo sem essa autorizacao especifica
  para implementacao (este documento R70 e puramente classificatorio).
