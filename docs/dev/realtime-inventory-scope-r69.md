# Pedido Prime — Inventario Realtime R69

## 1. Finalidade

Este documento reconcilia, por inspecao AST independente, o inventario de
registros de funcoes `escutar*` em `src/App.jsx`, confirmando a separacao
entre o bootstrap principal (44 registros) e um registro adicional isolado
em `VersoesAdmin` (1 registro), totalizando 45 registros no arquivo — numero
ja reportado pelo microgate 10D-R68 e agora confirmado por auditoria propria
do microgate 10D-R69.

Este documento e **documental**. Nenhum arquivo de codigo, teste ou
manifesto foi alterado para produzi-lo.

## 2. Escopo da auditoria

- Ambiente: DEV local.
- Diretorio: `C:\PedidoPrime\Codigo\restaurante-pedidos-central-vercel`.
- Branch: `feat/pp-local-dev-foundation`.
- HEAD: `b56aeccfcba63e87c4f214d3db49095c8d6dd54f`.
- Arquivos de referencia: `src/App.jsx`, `src/lib/supabase.js`.
- Manifesto historico consultado (somente leitura):
  `docs/dev/realtime-integrity-baseline-r57b.json`.
- Nenhuma alteracao de codigo, teste, manifesto ou banco foi realizada.

## 3. Metodologia AST

A auditoria usou `@babel/parser` (`sourceType: "module"`, plugins `jsx`,
`classProperties`, `optionalChaining`, `nullishCoalescingOperator`) e
`@babel/traverse` para visitar todos os nos `CallExpression` de
`src/App.jsx` cujo identificador de chamada (direto ou `MemberExpression`)
corresponde ao padrao `^escutar`. Para cada ocorrencia foram registrados:
nome da funcao chamada, linha real (`loc.start.line`) e nome do escopo de
funcao/componente envolvente (`FunctionDeclaration` nomeada, ou
`ArrowFunctionExpression`/`FunctionExpression` atribuida a um
`VariableDeclarator`).

Esta e uma auditoria AST real (nao inspecao visual), do mesmo tipo descrito
pelo manifesto R57B (`verificationMethod: "@babel/parser + @babel/traverse
(actual AST, not visual inspection)"`).

## 4. Inventario do bootstrap

A auditoria AST confirmou **44 registros** de chamadas `escutar*` dentro da
funcao `iniciar` (closure assincrona do `useEffect` de bootstrap principal),
nas linhas **892 a 1078** de `src/App.jsx`.

Os 44 nomes confirmados (ordem de aparicao):
`escutarProdutos, escutarUsuarios, escutarAcessos, escutarPedidos,
escutarFormasPagamento, escutarCategorias, escutarLojas, escutarCargos,
escutarClientes, escutarDispositivos, escutarComandas, escutarAssinaturas,
escutarPromocoes, escutarGruposOpcoes, escutarOpcoes, escutarFiscalIcms,
escutarFiscalNcm, escutarFiscalCfop, escutarFiscalPis, escutarFiscalCofins,
escutarFiscalIpi, escutarFiscalCest, escutarFiscalLoteLog, escutarCatNcm,
escutarCatCest, escutarCatCfop, escutarCatCstIcms, escutarCatCsosn,
escutarCatCstPis, escutarCatCstCofins, escutarFiscalRegras,
escutarFiscalRegraVersoes, escutarLojaFiscalRegras, escutarFiscalTemplates,
escutarFiscalTemplateRegras, escutarSetoresCozinha, escutarImpressoras,
escutarImpressoesCozinha, escutarCaixas, escutarFidelidadeTransacoes,
escutarFidelidadeRegras, escutarPesquisas, escutarChamados,
escutarAuditoria`.

Cleanup do bootstrap confirmado por leitura direta do codigo (linhas
1092-1097):

```js
iniciar();
return () => {
  acessosCancelado = true;
  unsubs.forEach((fn) => fn && fn());
};
```

A maioria dos 44 registros empurra sua funcao de cancelamento para o array
`unsubs`, protegida por `if (!acessosCancelado) { try { ... } catch {} }`
(Guard A = checagem de `acessosCancelado` antes do registro; Guard B =
chamada de cancelamento no cleanup via `unsubs.forEach`). As primeiras
quatro chamadas (`escutarProdutos`, `escutarUsuarios`, `escutarAcessos`,
`escutarPedidos`, linhas 892-895) sao atribuidas diretamente ao array
`unsubs` sem o guard condicional `if (!acessosCancelado)` individual nessa
linha especifica — este documento nao reclassifica essas quatro; a
classificacao fina de guardas por listener e a reportada nas fontes
historicas citadas na secao 7, nao re-derivada aqui.

## 5. Registro adicional VersoesAdmin

Localizado em `src/App.jsx`, componente `function VersoesAdmin({ lojas = [],
lojaFiltro = null })` (declaracao em torno da linha 15544). A chamada
`escutarDispositivos` ocorre na linha **15558**, dentro de um `useEffect`
proprio (linhas 15555-15560):

```js
useEffect(() => {
  let vivo = true;
  fetchDispositivos().then((d) => { if (vivo) { setDispositivos(d); setCarregando(false); } }).catch(() => setCarregando(false));
  const off = escutarDispositivos((d) => { if (vivo) setDispositivos(d); });
  return () => { vivo = false; off && off(); };
}, []);
```

Confirmado diretamente no codigo (nao assumido a partir do R68):

- `let vivo = true` local ao `useEffect`.
- Callback de `escutarDispositivos` so aplica `setDispositivos` se `vivo`
  for verdadeiro.
- Cleanup define `vivo = false` e chama `off && off()`.
- Dependencias do `useEffect`: `[]` (executa uma vez por montagem do
  componente).

### Contrato de `escutarDispositivos` (src/lib/supabase.js:2876-2882)

```js
export function escutarDispositivos(onMudanca) {
  let vivo = true
  const reload = async () => { try { const d = await fetchDispositivos(); if (vivo) onMudanca(d) } catch {} }
  reload()
  const iv = setInterval(reload, 30000)
  return () => { vivo = false; clearInterval(iv) }
}
```

Constatacao relevante: `escutarDispositivos` **nao e uma assinatura de
canal Supabase Realtime** — e um polling por `setInterval` (30s) com um
flag `vivo` interno proprio da propria funcao, independente do flag `vivo`
local do chamador em `VersoesAdmin`. Cada chamada a `escutarDispositivos`
cria uma closure inteiramente nova: seu proprio `vivo`, seu proprio `iv`
(`setInterval`) e sua propria funcao de cancelamento. Os dois call-sites
(bootstrap, linha 904; `VersoesAdmin`, linha 15558) sao duas invocacoes
independentes dessa mesma funcao exportada — nao duplicidade defeituosa, e
nao um unico listener compartilhado.

## 6. Reconciliacao 44 + 1 = 45

| Escopo | Quantidade | Linhas | Funcao(oes) |
|---|---|---|---|
| Bootstrap principal (`iniciar`) | 44 | 892-1078 | lista completa na secao 4 |
| `VersoesAdmin` | 1 | 15558 | `escutarDispositivos` |
| **Total em `src/App.jsx`** | **45** | — | — |

A auditoria AST independente deste microgate (10D-R69) reproduziu
exatamente a contagem reportada pelo microgate 10D-R68: 45 registros
`escutar*` no arquivo, 44 no bootstrap e 1 em `VersoesAdmin`. Nenhuma
divergencia foi encontrada.

## 7. Classificacao de protecoes

Duas fontes historicas registram classificacoes de guarda para os 44
registros do bootstrap, com metodologias e escopos possivelmente distintos.
Este microgate **nao re-derivou** essas classificacoes linha-a-linha; elas
sao citadas como reportadas, sem presumir equivalencia entre si.

**Manifesto R57B** (`docs/dev/realtime-integrity-baseline-r57b.json`,
campo `realtimeAst`, baseline historico, 44 registros):

- Total: 44.
- Guard A+B: 29.
- Somente Guard A: 7.
- Somente Guard B: 0.
- Sem guarda: 8.

**Auditoria R68** (reportada no historico do microgate, duas visoes
distintas do mesmo escopo de 44 registros do bootstrap):

- Classificacao App.jsx-level: 37 Guard A+B, 7 somente Guard A, 0 somente
  Guard B, 0 sem guarda.
- Classificacao funcional completa: 39 Guard A+B, 5 somente Guard A, 0
  somente Guard B, 0 sem guarda.

As tres contagens (R57B, R68 App.jsx-level, R68 funcional completa) nao
somam de forma identica entre si. Isso e esperado quando os criterios de
classificacao (ex.: o que conta como "Guard B" — presenca no array
`unsubs` vs. chamada efetiva de cancelamento vs. protecao funcional
adicional) diferem entre auditorias feitas em momentos e com escopos de
analise distintos. Este documento registra os tres conjuntos de numeros
sem reconciliar as diferencas de criterio, e sem declarar que qualquer um
dos conjuntos esta errado.

**Para o registro adicional (`VersoesAdmin`, `escutarDispositivos`,
linha 15558):** protecoes confirmadas diretamente por AST e pela leitura
do contrato (secao 5):

- Guard de montagem: `let vivo = true` / `vivo = false` no cleanup —
  confirmado.
- Cleanup efetivo: `off && off()` chamando a funcao de cancelamento
  retornada por `escutarDispositivos` — confirmado.
- Guard interno da propria funcao `escutarDispositivos`
  (`clearInterval(iv)` + flag `vivo` interno) — confirmado no contrato.

Nenhuma afirmacao e feita aqui sobre os 45 registros possuirem Guard A+B de
forma uniforme, nem sobre os listeners reportados com "somente Guard A"
estarem totalmente protegidos. Essa determinacao esta fora do escopo
documental deste microgate.

## 8. Contrato e lifecycle

- `escutarDispositivos` (src/lib/supabase.js:2876-2882) é polling via
  `setInterval(reload, 30000)`, nao um `channel().on()` do Supabase
  Realtime.
- Cada chamada retorna uma funcao de cancelamento independente
  (`() => { vivo = false; clearInterval(iv) }`), isolada por closure.
- O call-site do bootstrap (App.jsx:904) e do `VersoesAdmin` (App.jsx:15558)
  nao compartilham `iv`, `vivo` nem callback — sao duas assinaturas
  completamente independentes da mesma funcao exportada.
- O cancelamento de uma assinatura (ex.: desmontagem de `VersoesAdmin`) nao
  afeta a assinatura do bootstrap, e vice-versa, pois cada `setInterval` e
  cada flag `vivo` pertencem a closures distintas.

## 9. Riscos residuais

- O documento nao avalia se o polling de 30s de `escutarDispositivos` (em
  vez de um canal Realtime verdadeiro) e adequado ao caso de uso — essa
  avaliacao de design esta fora do escopo documental do R69.
- A divergencia de criterios de classificacao entre R57B e R68 (secao 7)
  permanece sem reconciliacao formal. Um microgate futuro, caso autorizado,
  pode normalizar os criterios de "Guard A" e "Guard B" entre as fontes
  antes de qualquer decisao de implementacao (ex.: Guard B em
  `escutarChamados`/`escutarAuditoria`, ja tratados em R66/R67).
- As quatro primeiras chamadas do bootstrap (linhas 892-895) nao possuem o
  guard condicional individual `if (!acessosCancelado)` na mesma linha dos
  demais 40 — a classificacao fina desse detalhe nao foi re-derivada neste
  microgate (ver nota ao final da secao 4).

## 10. Integridade e governanca

- Nenhum arquivo protegido (41 arquivos: `src/App.jsx`, `src/lib/supabase.js`
  e 39 arquivos de teste de ciclo de vida realtime) foi alterado.
- O manifesto `docs/dev/realtime-integrity-baseline-r57b.json` (33 entradas
  historicas) foi preservado como baseline imutavel e nao foi modificado.
- O unico arquivo criado por este microgate e o presente documento:
  `docs/dev/realtime-inventory-scope-r69.md`.
- Nenhum commit, push, pull, merge, checkout, reset, restore, clean ou
  stash foi executado.
- Nenhum deploy, alteracao de HML/PROD, migration ou alteracao de banco foi
  executada.
- Nenhuma instalacao de dependencia ou acesso a rede externa foi realizado;
  `@babel/parser` e `@babel/traverse` ja estavam disponiveis em
  `node_modules` do projeto.

## 11. Decisao documental

- O inventario historico de **44 registros** refere-se especificamente ao
  bootstrap principal (`useEffect`/`iniciar` em `src/App.jsx`, linhas
  892-1078).
- O inventario global do arquivo `src/App.jsx` contem **45 registros**
  `escutar*`, confirmados tanto pelo microgate 10D-R68 quanto pela auditoria
  AST independente deste microgate (10D-R69).
- `VersoesAdmin` possui **um registro adicional independente**
  (`escutarDispositivos`, linha 15558), com lifecycle proprio (`vivo`
  local + cleanup `off && off()`), nao compartilhando estado com o
  registro homonimo do bootstrap (linha 904) alem da propria funcao
  exportada em `src/lib/supabase.js`.
- O manifesto R57B (33 entradas) e preservado como baseline historico
  imutavel; este documento nao o substitui nem o atualiza.
- Este documento **nao e prova** de que todos os 45 registros possuem
  Guard A+B de forma uniforme.
- Este documento **nao declara** que os listeners reportados com "somente
  Guard A" (nas fontes citadas na secao 7) estao totalmente protegidos.

## 12. Proximos microgates

- Unico proximo microgate recomendado: reconciliacao formal dos criterios
  de classificacao de guarda (Guard A / Guard B) entre o manifesto R57B e
  a auditoria R68, como pre-requisito documental antes de qualquer
  implementacao adicional de Guard B no bootstrap. Este microgate nao deve
  ser executado sem autorizacao humana explicita, e nao deve alterar
  codigo.
