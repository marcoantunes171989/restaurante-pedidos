import { Receipt, ShoppingCart } from "lucide-react";

// Botão "Pedidos": linha de processo agrupada (mini-stepper + status geral).
// Cor por tom no lg e só um ponto no layout compacto; o detalhe por pedido
// abre no drawer.
const TONS_DO_BOTAO_PEDIDOS = {
  info: { btn: "border-[var(--client-info-border)] bg-[var(--client-info-soft)] text-[var(--client-info)]", dot: "bg-[var(--client-info)]" },
  warning: { btn: "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)]", dot: "bg-[var(--client-warning)]" },
  success: { btn: "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success)]", dot: "bg-[var(--client-success)]" },
};

// Etapa atual do mini-stepper (Recebido, Preparo, Pronto, Entregue) pelo texto do status.
const ETAPA_POR_STATUS = {
  "Pedido recebido": 0,
  "Em preparação": 1,
  "Pedido pronto": 2,
  "Pedidos entregues": 3,
  "Pagamento confirmado": 3,
  "Fechamento solicitado": 3,
};
const ETAPAS_DO_STEPPER = [0, 1, 2, 3];

function MarcaDaLoja({ logoUrl, nome }) {
  if (!logoUrl) return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--client-primary-soft)] text-sm font-semibold text-[var(--client-primary-active)]">
      {nome.trim().charAt(0).toUpperCase() || "P"}
    </span>
  );
  return (
    <img
      src={logoUrl}
      alt={`Logo ${nome}`}
      className="h-9 w-9 shrink-0 rounded-xl border border-[var(--client-border)] object-cover"
      onError={(e) => { e.currentTarget.style.display = "none"; }}
    />
  );
}

function IdentidadeDaLoja({ lojaInfo, nomeLoja: nomeExibido }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 max-[359px]:basis-full">
      <MarcaDaLoja logoUrl={lojaInfo?.logoUrl} nome={nomeExibido} />
      <div
        className="min-w-0"
      >
        <p className="pp-cabe text-sm font-semibold leading-tight text-[var(--client-text-primary)]">{nomeExibido}</p>
        <p className="mt-1 pp-cabe text-[9px] font-semibold uppercase tracking-[0.22em] text-[var(--client-text-muted)]">Pedido Prime</p>
      </div>
    </div>
  );
}

// Só mostra "lugares" quando a mesa tem capacidade cadastrada: nunca inventa
// uma contagem de pessoas.
function MesaEmDestaque({ mesaAtual, tableNumber, dadosCompletos }) {
  return (
    <div
      className="shrink-0 rounded-2xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3.5 py-1.5 text-center leading-none sm:px-4"
    >
      <p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-[var(--client-primary-active)]">Mesa</p>
      <p className="text-xl font-semibold tabular-nums text-[var(--client-text-primary)]">{dadosCompletos ? String(tableNumber).padStart(2, "0") : "--"}</p>
      {mesaAtual?.capacidade ? <p className="mt-0.5 whitespace-nowrap text-[9px] font-semibold text-[var(--client-primary-active)]">{mesaAtual.capacidade} lugares</p> : null}
    </div>
  );
}

function BotaoPedidos({ temConta, statusConta, tomConta, onAbrirConta }) {
  const tom = (statusConta && TONS_DO_BOTAO_PEDIDOS[tomConta]) || null;
  const etapa = ETAPA_POR_STATUS[statusConta] ?? 0;
  return (
    <button
      type="button"
      onClick={onAbrirConta}
      disabled={!temConta}
      title={statusConta ? `Acompanhar pedidos · ${statusConta}` : "Acompanhar pedidos e conta"}
      aria-label={statusConta ? `Acompanhar pedidos, ${statusConta}` : "Acompanhar pedidos e conta"}
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border transition disabled:cursor-not-allowed disabled:opacity-40 lg:w-auto lg:px-3 ${tom ? tom.btn : "border-[var(--client-border)] text-[var(--client-text-secondary)] hover:bg-[var(--client-background-soft)]"}`}
    >
      <Receipt aria-hidden="true" size={17} />
      <span className="hidden items-center gap-1.5 text-xs font-semibold lg:inline-flex">
        {tom && (
          <span aria-hidden="true" className="flex gap-0.5">
            {ETAPAS_DO_STEPPER.map((i) => <span key={i} className={`h-1 w-2 rounded-full bg-current ${i <= etapa ? "" : "opacity-25"}`} />)}
          </span>
        )}
        {statusConta || "Pedidos"}
      </span>
      {tom && <span aria-hidden="true" className={`absolute right-1 top-1 h-2 w-2 rounded-full ring-2 ring-[var(--client-surface)] lg:hidden ${tom.dot}`} />}
    </button>
  );
}

function BotaoCarrinho({ totalCartItems, onAbrirCarrinhoMobile }) {
  const unidade = totalCartItems === 1 ? "item" : "itens";
  return (
    <button
      type="button"
      onClick={onAbrirCarrinhoMobile}
      aria-label={`Ver carrinho, ${totalCartItems} ${unidade}`}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl btn-laranja bg-[var(--client-primary-hover)] text-[var(--client-info)] transition hover:bg-[var(--client-primary)] lg:hidden"
    >
      <ShoppingCart aria-hidden="true" size={18} />
      {(totalCartItems > 0) && (
        <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--client-error)] px-1 text-[10px] font-semibold text-white">{totalCartItems}</span>
      )}
    </button>
  );
}

// Cabeçalho da tela de pedidos do tablet: identidade do estabelecimento, mesa
// em destaque e acesso a pedidos/carrinho. Os ícones têm aria-label; o texto
// aparece a partir do breakpoint lg e abaixo dele os botões mantêm 44px de
// toque. Sem busca nem ação de "Garçom" (removidas a pedido; o acompanhamento
// fica em TabletOrderTrackingDrawer).
export default function TabletMenuHeader({
  mesaAtual, lojaInfo, dadosCompletos, tableNumber,
  statusConta = null, tomConta = null, temConta, onAbrirConta,
  onAbrirCarrinhoMobile, totalCartItems,
}) {
  const nomeExibido = lojaInfo?.nome || "Pedido Prime";
  return (
    <header
      className="shrink-0 border-b border-[var(--client-border)] bg-[var(--client-surface)] px-4 py-2.5 sm:px-5"
    >
      <div
        className="flex items-center gap-2.5 max-[359px]:flex-wrap max-[359px]:justify-between sm:gap-3"
      >
        <IdentidadeDaLoja lojaInfo={lojaInfo} nomeLoja={nomeExibido} />
        <MesaEmDestaque mesaAtual={mesaAtual} tableNumber={tableNumber} dadosCompletos={dadosCompletos} />
        <div
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
        >
          <BotaoPedidos temConta={temConta} statusConta={statusConta} tomConta={tomConta} onAbrirConta={onAbrirConta} />
          <BotaoCarrinho totalCartItems={totalCartItems} onAbrirCarrinhoMobile={onAbrirCarrinhoMobile} />
        </div>
      </div>
    </header>
  );
}
