# Número do pedido — regra única e auditoria por tela

Branch `feat/numero-pedido-sequencial` (worktree `pp-numero-pedido`, base `origin/homologacao` 2ad515ae).
Migration nova: **316** (só HML por enquanto; nada aplicado, nada em PROD).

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
