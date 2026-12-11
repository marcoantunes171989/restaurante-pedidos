# Número do pedido — resumo final, regra única e auditoria por tela

Branch `feat/numero-pedido-sequencial` (worktree `pp-numero-pedido`). Tudo abaixo está em **HML** (branch `homologacao`, último commit desta frente `281daa75`) e validado em tela. **Nada em PROD.**

## Resumo final (11/12/2026)

**Problema:** o mesmo pedido aparecia com identificadores diferentes (`#1` no caixa, `PED-020792925` em cupons, `#2925` no cardápio, comanda `EXT-992216` na cozinha).
O banco já numerava certo (por loja e por dia, sem buracos/repetição); faltava o cliente receber o número e as telas usarem uma regra só.

**Entregue (em ordem):**
1. Regra única `#N`/"Pedido Nº N", com dia nas listas históricas (`Pedido Nº 12 · 11/12`) — `src/lib/numeroPedido.js`.
2. Rótulos explícitos **Pedido Nº · Mesa Nº · Comanda Nº** em cozinha, TV, pedidos, cardápio, tablet, PDV, cupons, comandas e impressões.
3. Pedido externo **não mostra a chave técnica `EXT-…`** como comanda; a equipe vê `Tel. ****-2216` (mascarado).
4. Painel TV: senha com letra do canal (`R3`, `D12`, `M5`, `L4`, `B7`) no quadrado grande.
5. **Busca completa de pedidos** (`src/lib/buscaPedido.js`, uma regra só): número (`Pedido Nº 4`, `#4`, `4`, `R5`), tipo (externo, interno, whatsapp, entrega, retirada, mesa, balcão, no local), pagamento (pix, cartão, dinheiro, convênio, pago/em aberto), situação, cliente, telefone, itens, valor, entregador e situação da entrega. Vale em cupons/relatórios, gestão de comandas, PDV, central de Pedidos, Cozinha e Bar (mobile), quadro da cozinha do admin e tela Entregadores. Botões de atalho (Externo, Interno, WhatsApp, Pix, Cartão, Dinheiro, Pago, Em aberto) e busca lembrada ao trocar de tela (mesma aba).
6. Histórico renumerado (392 pedidos no HML) e coluna `grupo_cliente` para a chave do pedido externo.
7. Tickets impressos (cozinha automática e cupons térmicos) deixaram de imprimir o id longo como "Pedido".

**Migrations (todas aplicadas só em HML — em PROD pelo "Atualizar Produção", nesta ordem):**
| # | O que faz | Conferência esperada |
|---|---|---|
| 316 | `pub_acompanhar_pedidos` devolve `numero`/`numero_dia` (cliente vê o mesmo número do caixa) | `true \| true` |
| 317 | coluna `grupo_cliente` + gatilho (comanda não muda) | `true \| true \| true` |
| 318 | numera o histórico sem mexer em `atualizado_em` nem notificações (backup em `bkp_318_pedidos_renumerados`) | `0 \| 0 \| true` |

**Validado no HML (navegador do Claude Code, 11/12):** busca completa (Pedidos, PDV, cupons, quadro da cozinha, Entregadores), chips e busca lembrada; cardápio externo (confirmação, consulta, "Consulta de pedidos"), cozinha, painel TV, PDV (cabeçalho e busca), relatório de cupons (lista, detalhe, busca), central de Pedidos (busca).
**Achados corrigidos na validação:** PED- no cabeçalho do PDV; cartão da cozinha sobreposto; comanda quebrada no meio; índice de busca do PDV sem os pedidos; `#4` casando dígitos do id (e, na busca completa, `4` casando dígitos do id).
**Não validado ao vivo (só testes):** tablet, impressões, cartões/lista/menu de Pedidos com comanda real, gestão de comandas.
**Testes:** 6732 passando (vitest), build OK.

**Pendências / próximas sugestões:**
- Trocar o agrupamento do PDV/baixa/despacho de `comanda` para `grupo_cliente` (passo arriscado, fora desta entrega).
- Busca completa também em satisfação, permanência, clientes, busca global (Ctrl K) e na lista de despacho do PDV.
- Quadro da cozinha em tela estreita: título do cartão quebra ("Retirad/a"); ajustar largura mínima da coluna.
- Estender a letra do canal (`R3`) às demais telas, se desejado.
- Robô do WhatsApp (`supabase/functions/whatsapp-evolution/robo.js`): pedido antigo sem número ainda sai `PED-…` (arquivo da sessão do CRM).
- Login: sessão velha no navegador (`JWT expired`) aparece como "Sistema offline" — o app deveria descartá-la e mostrar o login normal.
- PROD: rodar 316 → 317 → 318 no "Atualizar Produção" e só então validar a tela.

## Regra (vale para todas as telas)

| Item | Regra |
|---|---|
| Quem numera | Banco: trigger `trg_pedido_numero_curto` (migration 247), antes de inserir em `tab_pedidos`. |
| Escopo | **Por loja**. |
| Reinício | **Recomeça em #1 a cada dia** (fuso da loja, `funcionamento.timezone`; padrão America/Sao_Paulo). |
| Atomicidade | `pg_advisory_xact_lock(loja+dia)` + índice único `(loja_id, numero_dia, numero)`. Duas vendas ao mesmo tempo nunca repetem. |
| Buracos | Não há: próximo = maior do dia + 1 (cancelado continua ocupando o número). |
| Formato | `#12`. Telas que misturam dias (financeiro, cupons, comandas): `#12 · 11/12`. |
| Pedido antigo (sem número, anterior à 247) | `#` + 4 últimos dígitos do id (`PED-392856282` → `#6282`). Nunca mostra o `PED-…` inteiro nem a comanda como se fosse o número. |
| Código | `src/lib/numeroPedido.js`: `numeroPedido`, `numeroPedidoDia`, `numeroPedidoDigitos`, `diaDoPedido`. |

**Por que reinicia por dia (recomendação):** é o padrão de cozinha/balcão (número pequeno, fácil de gritar e de
digitar). Contínuo viraria #4.812 em poucos meses. O custo (mesmo número em dias diferentes) é resolvido
mostrando o dia nas telas históricas. Alternativa, se preferir: número contínuo por loja (muda só a trigger).

### Auditoria do banco (HML, 11/12)
- Por loja/dia, `count = count(distinct numero) = max`: **sem buracos e sem repetição** em 30 dias.
- Pedidos sem número: só os anteriores à 247 (até 01/12). Não foram renumerados (mexeria em `atualizado_em`, usado nos relatórios).
- O pedido `PED-020792925` ser `#1` estava **correto** (primeiro do dia 11/12 na loja 9). O problema era as outras
  telas mostrarem `PED-…`, comanda `EXT-…` ou "últimos 4 dígitos do id" (cardápio).
- **Lacuna real encontrada:** `pub_acompanhar_pedidos` (cardápio externo, tablet, Meus pedidos) **não devolvia `numero`**,
  então o cliente via `#2925` enquanto o caixa via `#1`. Corrigido na **migration 316**.

## Tela → o que mostrava → o que mostra agora

| Tela | Antes | Depois |
|---|---|---|
| Pedidos (admin) — card/lista/detalhe | `#N` (ou posição do dia nos antigos) + `PED-…` embaixo | `#N` (antigos: `#`+4 dígitos); `PED-…` só em "Código interno" no detalhe |
| Contas (AccountCard) | `Pedido #N` + `PED-…` | `Pedido #N` |
| Cozinha (KDS) / Bar | `#N` / comanda | igual (já usava), fallback unificado |
| TV / painel de espera (App.jsx ~6633) | `#N` ou `PED-…` | `#N` (antigos `#`+4 dígitos) |
| Tablet — acompanhar pedidos | `PED-…` | `#N` (via 316) |
| Tablet — cancelar pedido | `PED-…` na mensagem | `#N` |
| Cardápio externo — confirmação do pedido | `#`+4 dígitos do id | `#N` real (lido da lista do cliente, via 316) |
| Cardápio — Meus pedidos / barra "Pedido #…" / cancelar | `#`+4 dígitos do id | `#N` |
| Cardápio — link de acompanhamento | `#N` ou 4 dígitos | `#N` (helper único) |
| PDV — faixa de delivery, pedidos da conta, barra de estatísticas | `#EXT-992216` / `#HAM-000002` (comanda) | `#N` |
| PDV — conta (cabeçalho do grupo) | `#comanda · Pedido PED-…` | `comanda · Pedido #N` |
| Despacho (PDV) | `#N` | igual |
| Financeiro → Cupons (lista, detalhe, impressão, exportação) | `Cupom PED-…` | `Cupom #N · dd/mm` |
| Financeiro → cards "Maior/Menor venda", "Maior lucro" | `Cupom PED-…` | `Cupom #N · dd/mm` |
| Financeiro → cupom não fiscal / NF (HTML e texto) | `PED-…` | `#N · dd/mm` |
| Comandas (QR) — pedidos vinculados | `PED-…` | `#N · dd/mm` |
| Comanda (admin) — pedidos e itens | `PED-…` | `#N · dd/mm` |
| Ticket de produção (cozinha/bar) | `#N` | igual |
| WhatsApp (avisos do robô) | `#N`; antigos `PED-…` | `#N` (antigos continuam `PED-…`: função edge fica com a sessão do CRM) |
| Painel WhatsApp (Atendimento) | `Pedido #N` | igual |

## Ainda com identificador longo (de propósito)
- Detalhe do pedido: "Código interno" (suporte) e botão "Copiar código".
- Chaves/URLs/logs/auditoria: o `id` continua sendo a chave.
- Robô WhatsApp (`supabase/functions/whatsapp-evolution/robo.js`): pedidos antigos sem número ainda saem `PED-…` — fora do escopo (outra sessão).

## Como aplicar
1. SQL Editor do **HML** (`zzixvyspwszewhxzusot`): rodar `supabase/migrations/316_pedido_numero_no_acompanhamento.sql`
   (bundle: `supabase/_migrations-bundle.sql`). Esperado na conferência: `true | true`.
2. Sem a 316, o cardápio cai no fallback `#`+4 dígitos (não quebra).

## Rótulos explícitos (Pedido Nº · Mesa Nº · Comanda Nº)

Cada informação aparece com o nome por extenso, igual para cliente e estabelecimento.
Código: `src/lib/numeroPedido.js` (`rotuloNumeroPedido`, `rotuloNumeroPedidoDia`, `rotuloMesa`, `rotuloComanda`, `identificacaoPedido`).

| Informação | Formato | Observação |
|---|---|---|
| Pedido | `Pedido Nº 12` (históricos: `Pedido Nº 12 · 11/12`) | antigos sem número: 4 últimos dígitos do id |
| Mesa | `Mesa Nº 05` | só quando é mesa; `Externo · Retirada`, `Balcão`, `Delivery` ficam como estão |
| Comanda | `Comanda Nº HAM-000002` | some quando não há comanda |
| Linha completa | `Pedido Nº 12 · Mesa Nº 05 · Comanda Nº HAM-000002` | |

Telas ajustadas: cozinha/bar (KDS), painel TV, pedidos/contas (cards, lista, detalhe, menu), cardápio do cliente
(confirmação, Meus pedidos, consulta da comanda, acompanhamento, cancelamento, mesa), tablet (acompanhar, carrinho,
acesso à mesa), PDV (faixa de delivery, pedidos da conta, estatísticas, cabeçalho da conta), cupons/financeiro/relatórios,
comandas (QR e gestão), ticket de cozinha (impressão automática e manual), cupons térmicos, WhatsApp (painel).
O ticket automático da cozinha imprimia o id longo como "Pedido"; agora imprime `Pedido Nº N`.
Dados gravados no banco não mudam (`table` continua `Mesa 05`); só a exibição.

## Histórico renumerado (migration 318)
Pedidos anteriores à 247 ficavam sem número (a tela usava os 4 últimos dígitos do id). A 318 dá a eles o número do dia
na loja (1, 2, 3… na ordem de criação; em dias já numerados continua depois do maior). Gatilhos de atualizado_em e de
notificação ficam desligados só durante o ajuste, em bloco único; ids ajustados em bkp_318_pedidos_renumerados
para desfazer. Em HML: 392 pedidos renumerados, 0 repetidos, atualizado_em intacto. Em PROD só pelo Atualizar Produção.

## Painel TV
O número grande de cada cartão agora é o Pedido Nº (antes era a posição na fila). A ordem das colunas continua cronológica.

O painel TV mostra letra do canal + número no quadrado grande: R retirada, D entrega, M mesa, L no local, B balcão (ex.: R3, D12). Só no painel TV; as demais telas seguem com Pedido Nº N.

## Busca pelo número
Cupons (financeiro/relatórios) e a lista única do PDV acham o pedido por 27, #27, Nº 27, Pedido Nº 27 e pela senha com letra (R27); o trecho do PED- continua valendo.

A central de Pedidos ganhou campo de busca: Pedido Nº N, #N, N (até 4 dígitos) e senha com letra (R5) acham pelo número; outro texto acha por cliente, mesa, comanda real ou telefone (5+ dígitos).

## Busca completa de pedidos (lib/buscaPedido.js)
Uma regra só para toda tela que pesquisa pedidos. O índice de cada pedido junta: número (Pedido Nº, #N, senha R3), tipo (externo, interno,
whatsapp, entrega, retirada, mesa, balcão, no local), pagamento (forma, momento, pago/em aberto), situação (novo, preparo, pronto, entregue,
cancelado), cliente, telefone, mesa, comanda real, itens e observações, garçom/entregador, valor (subtotal e total) e data/hora.
Várias palavras = todas precisam casar, sem acento e sem diferença de maiúsculas. Número (`Pedido Nº 4`, `#4`, `4` até 4 dígitos, `R5`) casa só pelo número;
trecho do `PED-` só digitando "ped" ou 5+ dígitos; a chave `EXT-…` não é pesquisável (escondida).
Telas: Cupons/relatórios, gestão de Comandas, lista única e cabeçalho do PDV, central de Pedidos, Cozinha e Bar (campo novo `OrdersBusca`).
Quadro de cozinha do admin (`/admin/cozinha`) também tem o campo (busca junto com o filtro de setor). Fora: satisfação, permanência, clientes (outro tipo de dado).

Atalhos (chips) abaixo do campo de busca de Pedidos, Cozinha, Bar e quadro da cozinha: Externo, Interno, WhatsApp, Pix, Cartão, Dinheiro, Pago, Em aberto. Cada chip liga/desliga a palavra na busca; vários chips = todos precisam casar.

A busca de Pedidos, Cozinha, Bar e quadro da cozinha é lembrada ao trocar de tela (sessionStorage da aba, chave pp_busca:<tela>); fechar a aba esquece. O botão X limpa e esquece.

Tela Entregadores (admin): campo de busca no "Em rota agora" e no "Desempenho por entregador" (vale para números, lista, gráficos e CSV). Também acha por entregador e situação da entrega (em rota, despachado, confirmada). O código de entrega do cliente nunca entra na busca.

**Exemplos de busca:** `Pedido Nº 4` · `#4` · `R5` (retirada nº 5) · `externo pix` · `interno preparo` · `whatsapp pago` · `cartao debito` · `marco` · `81465499` (telefone) · `R$ 34,90` · `carlos em rota` (tela Entregadores).
**Limites conhecidos:** número solto só vale até 4 dígitos (mais que isso é telefone/id); valor precisa de `R$` ou vírgula (`R$ 50`, `34,90`); o código de entrega do cliente nunca é pesquisável.

## Busca completa — etapas A, B e C
- **A — Despacho no PDV:** faixa "Delivery em andamento" (campo com contador "N de M") e janela "Qual pedido vai sair?" (campo a partir de 4 pedidos).
- **B — Busca global (Ctrl K) do admin:** além de telas e ações, acha pedidos (até 6, mais recentes) por número, tipo, pagamento, cliente, telefone, item… e abre um resumo somente leitura (`PedidoRapido`: situação, pago/em aberto, entrega, telefone mascarado, itens, total; nunca a chave `EXT-`).
- **C — Satisfação, Permanência e Clientes (CRM e relatório):** `itemCombinaBusca` — palavras valem no texto do item (nome, telefone, comentário, mesa…) ou em algum pedido dele ("marco pix"); Pedido Nº/#N/R5 casam só pelo número.
