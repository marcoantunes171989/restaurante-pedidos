// Pacotes externos
import {
  cloneElement,
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Plus,
  Printer,
  Search,
  X,
  Scale,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { pedidoCombinaBusca } from "../../lib/numeroPedido";
import {
  ehBuscaPorNumero,
  pedidoCombinaBuscaCompleta,
} from "../../lib/buscaPedido";
import { mascaraTelefone } from "../../lib/masks";
import { parciaisDaConta } from "../../lib/contaParcial";

// Módulos do PDV
import {
  categoriaDaConta,
  combinaBusca,
  contaCombinaNumero,
  formatCurrency,
  tempoAbertoISO,
  textoBuscaConta,
} from "./pdvHelpers";

/**
 * Coluna esquerda reescrita (mockup enviado pelo usuário): uma LISTA ÚNICA de
 * todos os pedidos/mesas/comandas/delivery em aberto, com busca e filtros por
 * origem — substitui a central de atendimento em abas (Mesas/Delivery/
 * Comandas/Em aberto/Clientes) das etapas anteriores. A aba "Clientes" (busca
 * por nome/telefone/CPF e histórico) não tinha equivalente no mockup e fica
 * registrada como pendência em docs/dev/pdv-premium-v3-comparativo-e-plano.md.
 *
 * Categoria de cada conta: Mesas (`!externo` com mesa numerada), Comandas
 * (`!externo` com comanda, sem mesa numerada — ex. venda avulsa por comanda),
 * Balcão (`!externo`, sem comanda), Delivery (`externo`). O mockup também
 * mostra um chip "Pedidos por link" separado de "Delivery" — o projeto não
 * distingue hoje a origem externa (link/WhatsApp/marketplace) por pedido, só
 * "pedido externo" de forma genérica; os dois foram agrupados em "Delivery",
 * registrado como simplificação consciente (não um dado inventado).
 */
const FILTROS = [
  { id: "todos", label: "Todos" },
  { id: "mesa", label: "Mesas" },
  { id: "comanda", label: "Comandas" },
  { id: "balcao", label: "Balcão" },
  { id: "delivery", label: "Delivery" },
];

/** Uma linha do card da conta: texto à esquerda e valor/etiqueta à direita. */
function LinhaDoCard({ children }) {
  return <div className="flex items-center justify-between gap-2">{children}</div>;
}

/**
 * Ponte imperativa para os atalhos Alt+M/D/C/A/L (seção 6 — CashierPdv.jsx):
 * o filtro é estado interno deste componente (não tinha prop pra ser
 * controlado de fora), então os atalhos globais ficaram sem efeito até esse
 * `ref` existir — achado testando os 5 atalhos um por um em homologação.
 */
const PdvListaUnica = forwardRef(function PdvListaUnica({
  contas = [],
  busca = "",
  onBuscaChange,
  onBuscar,
  selecionadaKey,
  onSelecionar,
  onNovaVendaBalcao,
  onPesagemComanda,
  agora,
  deliveryMultiAtivo = false,
  deliveryIdsSel = [],
  onToggleDeliveryMulti,
  onSelecionarDelivery,
  parciais = [],
  onPreConta,
  blocoIfood,
}, ref) {
  const [filtro, setFiltro] = useState("todos");
  const buscaInputRef = useRef(null);
  useImperativeHandle(ref, () => ({
    irParaFiltro: (id) => setFiltro(id),
    focarBusca: () => buscaInputRef.current?.focus(),
  }), []);
  const categorizadas = contas.map((c) => ({ conta: c, categoria: categoriaDaConta(c) }));
  const contagens = FILTROS.reduce((acc, f) => {
    acc[f.id] = f.id === "todos" ? categorizadas.length : categorizadas.filter((x) => x.categoria === f.id).length;
    return acc;
  }, {});
  function aoClicarConta(c, categoria) {
    if (categoria === "delivery" && deliveryMultiAtivo && typeof onSelecionarDelivery === "function") {
      onSelecionarDelivery(c.pedidos?.[0] || { id: c.pedidosIds?.[0], command: c.comandas?.[0] });
      return;
    }
    onSelecionar?.(c);
  }
  // Campo de busca (seção 5 da V3, "Localizar pedido") — achado testando em
  // homologação: a lista nunca filtrava pelo texto digitado, só os chips de
  // categoria funcionavam (o campo era puramente visual, sem lógica ligada).
  const porCategoria = filtro === "todos" ? categorizadas : categorizadas.filter((x) => x.categoria === filtro);
  const buscaNormalizada = busca.trim();
  // "Pedido Nº 5", "#5", "Nº 5" ou a senha "R5": só acha pelo número do pedido (sem casar dígitos de telefone/id).
  const buscaPorNumero = ehBuscaPorNumero(buscaNormalizada);
  const visiveis = buscaNormalizada
    ? porCategoria.filter((x) => {
        const pedidos = x.conta?.pedidos || [];
        // Só dígitos ("2", "02", "mesa 5", "comanda 2", "HAM-2"): acha pelo NÚMERO do pedido, da mesa ou da comanda.
        const porNumeroDaConta = contaCombinaNumero(x.conta, pedidos, buscaNormalizada);
        if (porNumeroDaConta !== null) return porNumeroDaConta;
        if (buscaPorNumero) return pedidos.some((o) => pedidoCombinaBusca(o, buscaNormalizada));
        return combinaBusca(textoBuscaConta(x.conta, pedidos), buscaNormalizada) || pedidos.some((o) => pedidoCombinaBuscaCompleta(o, buscaNormalizada));
      })
    : porCategoria;

  return (
    <section data-testid="lista-unica" className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <h2 className="sr-only">Localizar pedido</h2>
      <form
        className="flex shrink-0 items-center"
        onSubmit={(evento) => {
          evento.preventDefault();
          onBuscar?.();
        }}
      >
        <label htmlFor="pdv-busca-global" className="sr-only">Localizar pedido</label>
        <div className="relative w-full">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            id="pdv-busca-global"
            ref={buscaInputRef}
            value={busca}
            onChange={(evento) => onBuscaChange?.(evento.target.value)}
            placeholder="Pedido Nº, mesa, comanda ou cliente…"
            title="Localizar pedido (F2)"
            className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-8 text-[12px] font-semibold text-[var(--pp-text)] outline-none transition placeholder:font-normal placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
          />
          {busca && (
            <button type="button" onClick={() => onBuscaChange?.("")} aria-label="Limpar busca" className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">
              <X size={13} />
            </button>
          )}
        </div>
      </form>

      <div className="flex shrink-0 flex-nowrap gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filtrar pedidos por origem">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filtro === f.id}
            data-testid={`lista-filtro-${f.id}`}
            onClick={() => setFiltro(f.id)}
            className={`min-h-8 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${filtro === f.id ? "btn-laranja text-[#012E46]" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`}
          >
            {f.label} <span className="tabular-nums">{contagens[f.id]}</span>
          </button>
        ))}
        {filtro === "delivery" && typeof onToggleDeliveryMulti === "function" && (
          <button
            type="button"
            data-testid="btn-pagar-varios"
            onClick={() => onToggleDeliveryMulti(!deliveryMultiAtivo)}
            className={`ml-auto min-h-8 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${deliveryMultiAtivo ? "btn-laranja text-[#012E46]" : "border border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`}
          >
            {deliveryMultiAtivo ? `Pagar vários (${deliveryIdsSel.length})` : "Pagar vários"}
          </button>
        )}
      </div>

      <div className="group min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
        {/* Pedidos do iFood: ficam fora das contas (não se cobra de novo). Montado sempre, para avisar pedido novo. */}
        {blocoIfood && cloneElement(blocoIfood, { busca, oculto: filtro !== "todos" && filtro !== "delivery" })}
        {visiveis.length === 0 ? (
          <div className="group-has-[[data-testid=ifood-fluxo]]:hidden grid h-full min-h-[120px] place-items-center rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-surface)] px-4 py-6 text-center">
            <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">Nenhum pedido em aberto nesse filtro.</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {visiveis.map(({ conta: c, categoria }) => {
              const emMultiDelivery = categoria === "delivery" && deliveryMultiAtivo;
              const marcada = emMultiDelivery && c.pedidos?.[0] && deliveryIdsSel.includes(c.pedidos[0].id);
              const selecionada = emMultiDelivery ? marcada : selecionadaKey === c.key;
              const titulo = c.externo ? (c.mesa || "Delivery") : (c.comandas?.[0] && !/^mesa\b/i.test(c.mesa || "") ? (c.comandas[0].length <= 6 && /^\d+$/.test(c.comandas[0]) ? `Comanda ${c.comandas[0]}` : c.comandas[0]) : (c.mesa || "Balcão"));
              // Linha de detalhe do card (mockup, 04/12/2026): pedido + garçom (campo real,
              // quando existe) + tempo aberto; delivery mostra cliente/telefone + situação
              // de pagamento. "Nº de pessoas" seguiria aqui (seção 3.2 do mockup), mas o
              // projeto não guarda quantas pessoas estão na mesa — pendência real, não
              // inventada (ver docs/dev/pdv-premium-v3-comparativo-e-plano.md).
              // Card selecionado: cliente/telefone já estão no cabeçalho da venda — só a situação.
              const situacaoEntrega = c.solicitada ? null : "em rota"; // "a receber" já aparece no selo "Pediu a conta"
              const detalhe = c.externo
                ? (selecionada && !emMultiDelivery
                  ? [situacaoEntrega]
                  : [c.cliente || "Cliente", c.telefone ? mascaraTelefone(c.telefone) : null, situacaoEntrega]).filter(Boolean).join(" · ")
                : [
                    c.pedidosIds?.length ? `#${String(c.pedidosIds[0]).slice(-4)}` : null,
                    c.garcom ? `Garçom ${c.garcom}` : null,
                    tempoAbertoISO(c.aberturaISO, agora),
                  ].filter(Boolean).join(" · ");
              const pago = parciaisDaConta(parciais, c.pedidosIds).reduce((s, p) => s + (Number(p.valor) || 0), 0);
              return (
                <li key={c.key} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    title={`${titulo} · ${c.solicitada ? "Pediu a conta" : "Em consumo"}`}
                                        onClick={() => aoClicarConta(c, categoria)}
                    data-testid="lista-unica-card"
                    className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition ${
                      selecionada ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-[var(--pp-surface)] hover:border-[var(--pp-primary)]/40"
                    }`}
                  >
                    <LinhaDoCard>
                      <span className="truncate text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</span>
                      <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(c.total || 0)}</span>
                    </LinhaDoCard>
                    <LinhaDoCard>
                      <span className="truncate text-[10px] font-semibold text-[var(--pp-text-muted)]">{detalhe}</span>
                      {c.solicitada && (
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#012E46]" style={{ background: "#FBEFC4" }}>Pediu a conta</span>
                      )}
                    </LinhaDoCard>
                    {pago > 0 && (
                      <span data-testid="lista-unica-parcial" className="block text-[10px] font-semibold text-[#1F7A3D]">Pago {formatCurrency(pago)} · parte em aberto</span>
                    )}
                  </button>
                  {typeof onPreConta === "function" && !emMultiDelivery && (
                    <button
                      type="button"
                      onClick={() => onPreConta(c)}
                      aria-label={`Imprimir pré-conta · ${titulo}`}
                      title="Imprimir pré-conta"
                      data-testid="lista-unica-preconta"
                      className="grid w-11 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[#012E46] hover:border-[#012E46]"
                    >
                      <Printer size={17} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* "Nova comanda" (mockup, 04/12/2026): o mockup só tem este botão de venda
          avulsa no rodapé — "Nova comanda" continua disponível pela paleta de
          funções (Ctrl+K → código 07), sem duplicar espaço com dois botões aqui. */}
      {typeof onNovaVendaBalcao === "function" && (
        <button
          type="button"
          onClick={onNovaVendaBalcao}
          title="Nova venda balcão (F4)"
          data-testid="btn-nova-venda-balcao"
          className="flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
        >
          <Plus size={14} aria-hidden="true" /> Nova venda balcão
        </button>
      )}
      {/* Loja com comida por quilo: atalho para a tela própria de pesagem por comanda. */}
      {typeof onPesagemComanda === "function" && (
        <button
          type="button"
          onClick={onPesagemComanda}
          title="Pesagem por comanda (Ctrl+K → 09)"
          data-testid="btn-pesagem-comanda"
          className="flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#012E46] text-[12px] font-semibold text-white transition hover:opacity-95"
        >
          <Scale size={14} aria-hidden="true" /> Pesagem por comanda
        </button>
      )}
    </section>
  );
});

export default PdvListaUnica;
