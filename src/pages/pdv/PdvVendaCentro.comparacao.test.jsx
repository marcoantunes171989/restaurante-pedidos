// @vitest-environment jsdom
// Compara a coluna central da venda nova com a versão antiga (cópia textual no fim deste arquivo).
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Nova from "./PdvVendaCentro.jsx";
import { limpar, montarPar } from "../../lib/testing/compararAntigoNovo.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { ArrowLeftRight, Ban, Bike, Combine, HandCoins, Minus, Pencil, Plus, Scale, Search, Trash2, UserRound } from "lucide-react";
import { mascaraTelefone } from "../../lib/masks";
import { rotuloNumeroPedido, rotuloComanda } from "../../lib/numeroPedido";
import { formatCurrency, itemPorPeso, rotuloQuantidade, tempoAbertoISO } from "./pdvHelpers";

afterEach(limpar);

const agora = new Date("2026-12-16T15:00:00");
const aberturaISO = "2026-12-16T13:55:00";
const pedido = (id, extra = {}) => ({
  id, number: id, table: "Mesa 03", command: "HAM-000002", customer: "Ana", clienteTelefone: "11999998888",
  items: [
    { name: "X-Burger", quantity: 2, price: 34.9, observation: "sem sal", removedIngredients: ["Cebola"], extraIngredients: ["Bacon", "Ovo"] },
    { name: "Prato kg", quantity: 0.642, price: 79.9, unidade: "kg" }, { name: "Suco", quantity: 1, price: 8 }, { name: "Água", quantity: "3", price: "4.5" },
  ], ...extra,
});
const contas = [
  { mesa: "Mesa 03", cliente: "Ana", telefone: "11999998888", aberturaISO, garcom: "Zé", pessoas: 3, solicitada: true, comandas: ["HAM-000002"] },
  { mesa: "Balcão", aberturaISO: undefined }, { multiPagamento: true, aberturaISO }, { mesa: "Externo · Entrega", cliente: "Bia", telefone: "11888" }, {},
];
const casos = [];
for (const conta of contas) {
  for (const pedidos of [[], [pedido("p1")], [pedido("p1"), pedido("p2", { table: "", customer: "", command: "", items: [] }), pedido("p3", { customer: "Outro" })]]) {
    casos.push({ conta, pedidos, agora });
  }
}
const extras = [
  {}, { enderecoEntrega: "Rua A, 10" }, { produtosBloqueados: true }, { itensCancelados: [{ name: "Burger", quantity: 2, price: 29.9, autorizadoPor: "Sup" }, { name: "Batata" }] },
  { ultimoItemLancado: { orderId: "p1", index: 2 } }, { itemFocoKey: "p1-0" }, { itemFocoKey: "p1-1", ultimoItemLancado: { orderId: "p1", index: 1 } },
  { despacho: { entregadorNome: "Beto", saiuEm: "14:10", codigo: "123" } }, { despacho: [{ numero: "5", entregadorNome: "Beto" }, { numero: "6", entregadorNome: "" }, { entregadorNome: "Cris", saiuEm: "10:00" }] },
  { rotuloDespachar: "Despachar (2)" }, { className: "x" },
];
const handlers = { onEditarCliente() {}, onIncluirProduto() {}, onPesar() {}, onAlterarQtd() {}, onRemoverItem() {}, onTransferir() {}, onJuntarMesas() {}, onCancelarConta() {}, onDespachar() {} };

describe("PdvVendaCentro: novo × antigo", () => {
  it("HTML estático igual em todas as combinações", () => {
    for (const c of casos) for (const e of extras) for (const h of [{}, handlers]) {
      const p = { ...c, ...e, ...h };
      expect(renderToStaticMarkup(<Nova {...p} />)).toBe(renderToStaticMarkup(<Antiga {...p} />));
    }
  }, 60000);

  it("cliques chamam as mesmas props", async () => {
    const fabrica = () => {
      const chamadas = [];
      const reg = (n) => (...a) => { chamadas.push([n, ...a.map((x) => (x && x.nativeEvent ? "evento" : x))]); };
      return { log: () => chamadas, props: { conta: contas[0], pedidos: [pedido("p1"), pedido("p2")], agora, ...Object.fromEntries(Object.keys(handlers).map((k) => [k, reg(k)])), despacho: { entregadorNome: "Beto" } } };
    };
    const par = await montarPar(Antiga, Nova, fabrica);
    const nomes = [...par.a.el.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim());
    for (let i = 0; i < nomes.length; i++) {
      await par.passo(`botão ${i}`, (el) => { const n = el.querySelectorAll("button")[i]; if (n && !n.disabled) n.click(); });
    }
    expect(par.b.ctx.log().length).toBeGreaterThan(5);
  });
});

// ---- Cópia textual do código antigo (HEAD antes da reescrita), usada só para comparação ----

/**
 * Coluna central "venda selecionada" (mockup enviado pelo usuário, 04/12/2026):
 * título grande da conta, linha de ações (Transferir/Juntar mesas),
 * campo de adicionar item e a grade de itens como TABELA (QTD/ITEM/PESSOA/
 * UNIT/TOTAL) — separada da coluna de resumo/pagamento (ver PdvVendaResumo).
 *
 * "Adicionar item" abre o mesmo ModalIncluirProduto já testado (busca por
 * código/nome/QTD*código) — não duplica essa lógica, só estiliza a entrada
 * como uma barra de busca, igual ao mockup, em vez de só um botão genérico.
 *
 * "Pessoa" (quem consumiu o item, para o rateio por item — seção 4.1, modos
 * 2/3/7): o projeto não guarda pagante por item ainda, só a divisão por
 * pessoas/igual. Mostra "Mesa" (ticket único) como valor real hoje, não um
 * dado inventado (ver docs/dev/pdv-premium-v3-comparativo-e-plano.md).
 *
 * "Juntar mesas" (Ctrl+J) está no mapa de atalhos (pdvAtalhos.js) desde antes
 * desta rodada, mas nunca teve uma ação implementada — o botão avisa que a
 * função ainda não existe, em vez de fingir um comportamento.
 */
function Antiga({
  conta,
  pedidos = [],
  agora,
  onEditarCliente,
  onIncluirProduto,
  // Balança (produto vendido por peso): abre a pesagem do prato. Ausente = loja sem produto por peso.
  onPesar,
  onAlterarQtd,
  onRemoverItem,
  produtosBloqueados = false,
  enderecoEntrega = "",
  itensCancelados = [],
  ultimoItemLancado = null,
  itemFocoKey = null,
  onTransferir,
  onJuntarMesas,
  // Cancelar a conta inteira (motivo + PIN de supervisor).
  onCancelarConta,
  // Despacho da entrega (migration 289): { entregadorNome, saiuEm, codigo } e a ação de (re)despachar.
  // Conta com vários pedidos de entrega: lista de { numero, entregadorNome, saiuEm, codigo }, um por pedido.
  despacho = null,
  onDespachar,
  // Texto do botão quando a tela já sabe qual é (ex.: "Despachar (2)"); senão, Despachar/Trocar entregador.
  rotuloDespachar,
  className = "",
}) {
  const grupos = pedidos.map((o) => {
    const itens = (o.items || []).map((it, idx) => ({
      key: `${o.id}-${idx}`,
      orderId: o.id,
      index: idx,
      name: it.name,
      quantity: Number(it.quantity) || 0,
      porPeso: itemPorPeso(it),
      rotuloQtd: itemPorPeso(it) ? rotuloQuantidade(it) : String(Number(it.quantity) || 0),
      unit: Number(it.price) || 0,
      total: Math.round((Number(it.price) || 0) * (Number(it.quantity) || 0) * 100) / 100,
      observation: it.observation,
      removed: it.removedIngredients || [],
      extrasList: it.extraIngredients || [],
    }));
    return {
      orderId: o.id,
      numero: rotuloNumeroPedido(o),
      comanda: o.command || "—",
      mesa: o.table || conta.mesa || "Delivery",
      cliente: o.customer || conta.cliente || "Cliente",
      telefone: o.clienteTelefone || "",
      itens,
      subtotal: itens.reduce((s, it) => s + it.total, 0),
    };
  });
  const despachos = (Array.isArray(despacho) ? despacho : despacho ? [despacho] : []).filter((d) => d?.entregadorNome);
  const agrupar = !!(conta.multiPagamento || pedidos.length > 1);
  const titulo = (conta.multiPagamento ? (conta.mesa || `Delivery · ${pedidos.length} pedidos`) : (conta.mesa || "Conta")).toUpperCase();
  const tempo = tempoAbertoISO(conta.aberturaISO, agora);
  const aberturaHora = conta.aberturaISO
    ? new Date(conta.aberturaISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : null;
  const pedidoRef = (conta.multiPagamento || pedidos.length > 1) ? `${pedidos.length} pedidos` : (pedidos[0] ? rotuloNumeroPedido(pedidos[0]) : (rotuloComanda(conta.comandas?.[0]) || "—"));
  const edicaoAtiva = typeof onAlterarQtd === "function" && !produtosBloqueados;

  // Subtítulo único "Pedido #X · Garçom Y · aberta às HH:MM · N pessoas" (seção 3.4
  // do mockup) — garçom e pessoas só aparecem quando o pedido/mesa realmente tem
  // esse dado (campo real: capacidade cadastrada da mesa — não um número inventado).
  const subtitulo = [
    pedidoRef,
    conta.garcom ? `Garçom ${conta.garcom}` : null,
    aberturaHora ? `aberta às ${aberturaHora}` : (tempo ? `${tempo} aberta` : null),
    conta.pessoas ? `${conta.pessoas} pessoas` : null,
  ].filter(Boolean).join(" · ");

  return (
    <section aria-label="Venda selecionada" className={`flex w-full flex-col overflow-visible md:overflow-hidden bg-[var(--pp-surface)] ${className}`}>
      <div className="shrink-0 border-b border-[var(--pp-border)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-xl font-semibold uppercase leading-none tracking-tight text-[#012E46]">
            {titulo}
          </h2>
          {conta.solicitada && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#FBEFC4] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#012E46]">
              <HandCoins size={10} aria-hidden="true" /> Pediu a conta
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-[var(--pp-text-muted)]">{subtitulo}</p>

        {/* Cliente (mockup 04/12/2026 não tem linha fixa "Cliente: Não identificado"):
            identificado → nome em destaque discreto, ligado à fidelidade (seção 3.3
            Clientes); não identificado → sem linha fixa, a ação de identificar vive
            no botão "Cliente" da linha de ações abaixo, não ocupa espaço sozinha. */}
        {(conta.cliente || conta.telefone) && (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-[11px]">
            <UserRound size={11} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
            <span className="truncate font-semibold text-[var(--pp-text)]">{conta.cliente || "Cliente identificado"}</span>
            {conta.telefone && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]">· {mascaraTelefone(conta.telefone)}</span>}
            {typeof onEditarCliente === "function" && (
              <button type="button" onClick={onEditarCliente} className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md border border-[var(--pp-border)] bg-[var(--pp-surface)] px-1 text-[9px] font-semibold text-[var(--pp-text-body)]">
                <Pencil size={9} aria-hidden="true" /> Trocar
              </button>
            )}
          </p>
        )}
        {enderecoEntrega && (
          <p className="mt-0.5 break-words text-[11px] text-[var(--pp-text-body)]" data-testid="endereco-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Entregar em:</span> <span className="font-semibold text-[var(--pp-text)]">{enderecoEntrega}</span>
          </p>
        )}

        {despachos.map((d, i) => (
          <p key={d.pedidoId || d.numero || i} className="mt-0.5 text-[11px] text-[var(--pp-text-body)]" data-testid="despacho-do-pedido">
            <span className="font-semibold text-[var(--pp-text-muted)]">Saiu para entrega{despachos.length > 1 && d.numero ? ` (${d.numero})` : ""}:</span>{" "}
            <span className="font-semibold text-[var(--pp-text)]">{d.entregadorNome}{d.saiuEm ? ` às ${d.saiuEm}` : ""}</span>
            {d.codigo && <span className="font-semibold tabular-nums text-[var(--pp-text-muted)]"> · código {d.codigo}</span>}
          </p>
        ))}

        {/* Linha de ações (seção 3.4 do mockup): Transferir / Juntar mesas. A pré-conta fica na coluna do resumo.
            "Cliente" só aparece aqui quando ainda NÃO identificado — depois de
            identificado, o nome já aparece em destaque acima (não duplica o botão). */}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {/* Sem atalho de teclado: achado testando Ctrl+X em homologação — o botão
              mostrava "Ctrl T", mas essa tecla já é a taxa de serviço (alternarTaxa).
              Ctrl+X (seção 6: "transferir ITENS entre mesas/comandas") é uma função
              diferente desta (transferir a MESA inteira) e continua pendente. */}
          {typeof onTransferir === "function" && (
            <BotaoAcao Icon={ArrowLeftRight} rotulo="Transferir" onClick={onTransferir} />
          )}
          {/* Só aparece quando a ação existir (hoje não existe: o botão só mostrava um aviso de erro). */}
          {typeof onJuntarMesas === "function" && (
            <BotaoAcao Icon={Combine} rotulo="Juntar mesas" tecla="Ctrl J" onClick={onJuntarMesas} />
          )}
          {typeof onDespachar === "function" && (
            <BotaoAcao Icon={Bike} rotulo={rotuloDespachar || (despachos.length ? "Trocar entregador" : "Despachar")} onClick={onDespachar} />
          )}
          {typeof onEditarCliente === "function" && !conta.cliente && !conta.telefone && (
            <BotaoAcao Icon={UserRound} rotulo="Cliente" onClick={onEditarCliente} />
          )}
          {typeof onCancelarConta === "function" && (
            <button type="button" onClick={onCancelarConta} data-testid="botao-cancelar-conta"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] px-2.5 text-[11px] font-semibold text-[var(--pp-danger)] transition hover:border-[var(--pp-danger)]">
              <Ban size={13} aria-hidden="true" /> Cancelar conta
            </button>
          )}
        </div>
      </div>

      {/* Abaixo de md (telas empilhadas, seção "compatibilidade-dispositivos"): não
          força scroll/flex-1 próprios aqui — quem rola é o container "Conta" inteiro
          (CashierPdv.jsx), senão a grade de itens fica espremida a poucos px de altura
          enquanto PdvVendaResumo ocupa o resto. A partir de md (2 colunas lado a lado,
          cada uma com sua própria rolagem), o comportamento de sempre é mantido. */}
      <div className="md:min-h-0 md:flex-1 md:overflow-y-auto overscroll-contain">
        {typeof onIncluirProduto === "function" && !conta.multiPagamento && (
          <div className="flex items-center gap-1.5 border-b border-[var(--pp-border)] px-3 py-2">
            <button
              type="button"
              onClick={onIncluirProduto}
              title={produtosBloqueados ? "Comprovante emitido — informe a comanda para vincular nova venda" : "Adicionar item: código, nome ou leitor de código de barras"}
              data-testid="campo-adicionar-item"
              className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-left text-[12px] font-semibold text-[var(--pp-text-muted)] transition hover:border-[var(--pp-primary)]"
            >
              <Search size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate">Adicionar item: código, nome ou leitor de código de barras</span>
            </button>
            <span className="hidden h-10 shrink-0 items-center gap-1.5 rounded-lg border sm:flex border-[var(--pp-border)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
              Qtd <span className="font-semibold text-[var(--pp-text)]">1</span>
            </span>
            {typeof onPesar === "function" && (
              <button
                type="button"
                onClick={onPesar}
                data-testid="botao-pesar-prato"
                title="Pesar o prato na balança e lançar nesta conta (Ctrl+B)"
                className="btn-laranja inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold"
              >
                <Scale size={15} aria-hidden="true" /> Pesar prato
                <kbd className="hidden rounded border border-white/40 px-1 text-[9px] font-semibold sm:inline">Ctrl B</kbd>
              </button>
            )}
          </div>
        )}

        {produtosBloqueados && (
          <p className="mx-3 mt-1.5 rounded-md border border-[#F5DFA3] bg-[#FFFBEB] px-1.5 py-1 text-[9px] font-semibold text-[#012E46]">
            Comprovante emitido — para incluir produto, informe a comanda do cliente.
          </p>
        )}
        {conta.multiPagamento && (
          <p className="mx-3 mt-1.5 rounded-md border border-[var(--pp-primary)]/30 bg-[var(--pp-primary-soft)] px-1.5 py-1 text-[9px] font-semibold text-[var(--pp-primary-text)]">
            Pagamento combinado — produtos agrupados por comanda/pedido.
          </p>
        )}

        {/* Lista compacta (uma linha por item): [− qtd +] nome · total · lixeira.
            Sem coluna "Pessoa" (era sempre "Mesa") nem "Unit." separada: o valor
            unitário só aparece quando difere do total (qtd > 1 ou item por peso). */}
        <div role="list" aria-label="Itens da conta">
          {grupos.map((g) => {
            const clienteIgual = !g.cliente || g.cliente === "Cliente" || g.cliente === conta.cliente;
            const cab = [rotuloComanda(g.comanda), g.numero].filter(Boolean).join(" · ");
            return (
              <div key={g.orderId} role="group" aria-label={cab || "Pedido"}>
                {agrupar && (
                  <div className="flex items-center justify-between gap-2 bg-[var(--pp-bg)] px-3 py-1 text-[10px] font-semibold text-[var(--pp-text)]">
                    <span className="min-w-0 truncate">
                      {cab}
                      {!clienteIgual ? <span className="ml-1 text-[var(--pp-text-muted)]">· {g.cliente}</span> : null}
                    </span>
                    {g.itens.length > 1 && <span className="shrink-0 tabular-nums">{formatCurrency(g.subtotal)}</span>}
                  </div>
                )}
                {g.itens.map((it) => {
                  const destacado = ultimoItemLancado && it.orderId === ultimoItemLancado.orderId && it.index === ultimoItemLancado.index;
                  const emFoco = it.key === itemFocoKey;
                  const podeEditar = edicaoAtiva && !conta.multiPagamento;
                  const mostraUnit = it.porPeso || it.quantity !== 1;
                  return (
                    <div
                      key={it.key}
                      role="listitem"
                      data-testid={emFoco ? "linha-item-foco" : destacado ? "item-recem-lancado" : "linha-item"}
                      className={`flex items-start gap-2 border-b md:max-lg:flex-wrap md:max-lg:gap-y-0.5 border-[var(--pp-border)] px-3 py-1.5 transition-colors ${emFoco ? "bg-[var(--pp-primary-soft)] ring-1 ring-inset ring-[var(--pp-primary-text)]" : destacado ? "bg-[var(--pp-primary-soft)]" : ""}`}
                    >
                      {podeEditar && !it.porPeso ? (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={() => onAlterarQtd?.(it.orderId, it.index, it.quantity - 1)} aria-label="Diminuir quantidade"
                            className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-7 lg:w-7">
                            <Minus size={13} aria-hidden="true" />
                          </button>
                          <span className="min-w-6 text-center text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{it.quantity}</span>
                          <button type="button" onClick={() => onAlterarQtd?.(it.orderId, it.index, it.quantity + 1)} aria-label="Aumentar quantidade"
                            className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] lg:h-7 lg:w-7">
                            <Plus size={13} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="min-w-8 shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{it.rotuloQtd}</span>
                      )}
                      {/* No tablet a coluna é estreita: o nome ocupa a linha toda, acima dos controles. */}
                      <div className="min-w-0 flex-1 pt-0.5 md:max-lg:order-first md:max-lg:basis-full">
                        <p className="line-clamp-2 break-words text-[12px] font-semibold leading-snug text-[var(--pp-text)]" title={it.name}>{it.name}</p>
                        {mostraUnit && <p className="text-[10px] tabular-nums text-[var(--pp-text-muted)]">{formatCurrency(it.unit)} {it.porPeso ? "/kg" : "un."}</p>}
                        {it.observation && <p className="text-[10px] text-[var(--pp-text-muted)]">{it.observation}</p>}
                        {it.removed?.length > 0 && <p className="text-[10px] text-[var(--pp-text-muted)]">Sem: {it.removed.join(", ")}</p>}
                        {it.extrasList?.length > 0 && <p className="text-[10px] text-[var(--pp-text-muted)]">Extra: {it.extrasList.join(", ")}</p>}
                      </div>
                      <span className="shrink-0 pt-0.5 text-right text-[12px] font-semibold tabular-nums text-[var(--pp-text)] md:max-lg:ml-auto md:max-lg:self-center">{formatCurrency(it.total)}</span>
                      {podeEditar && (
                        <button type="button" onClick={() => onRemoverItem?.(it.orderId, it.index)} aria-label="Remover item"
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] text-[var(--pp-danger)] lg:h-7 lg:w-7">
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {g.itens.length === 0 && (
                  <p className="px-3 py-3 text-center text-[11px] text-[var(--pp-text-muted)]">Nenhum produto neste pedido.</p>
                )}
              </div>
            );
          })}
          {grupos.length === 0 && (
            <p className="px-3 py-5 text-center text-[11px] text-[var(--pp-text-muted)]">Nenhum produto nesta conta.</p>
          )}
        </div>

        {itensCancelados.length > 0 && (
          <ul className="space-y-1 px-3 py-2" data-testid="itens-cancelados">
            {itensCancelados.map((it, i) => (
              <li key={`${it.name}-${i}`} data-testid="item-cancelado" className="flex items-start gap-1.5 rounded-lg border border-dashed border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-1.5 opacity-70">
                <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-[var(--pp-border)] text-[10px] font-semibold text-[var(--pp-text-muted)] line-through">{it.quantity}x</span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-[12px] font-semibold leading-snug text-[var(--pp-text-muted)] line-through">{it.name}</p>
                  <p className="text-[9px] font-semibold text-[var(--pp-text-muted)]">Cancelado{it.autorizadoPor ? ` — autorizado por ${it.autorizadoPor}` : ""}</p>
                </div>
                <span className="shrink-0 text-right text-[11px] font-semibold tabular-nums text-[var(--pp-text-muted)] line-through">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hidden shrink-0 border-t border-[var(--pp-border)] px-3 py-1.5 md:block">
        <p className="truncate text-[10px] text-[var(--pp-text-muted)]">
          ↑↓ seleciona o item · +/− altera quantidade · Del cancela o item (pede senha do supervisor)
        </p>
      </div>
    </section>
  );
}

function BotaoAcao({ Icon, rotulo, tecla, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] px-2.5 text-[11px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
    >
      <Icon size={13} aria-hidden="true" /> {rotulo}
      {tecla && <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[9px] font-semibold text-[var(--pp-text-muted)]">{tecla}</kbd>}
    </button>
  );
}
