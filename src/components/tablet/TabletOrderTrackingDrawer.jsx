import { useRef } from "react";
import { X, Receipt, RefreshCcw, Ban, Check, Star } from "lucide-react";
import { formatCurrency, statusMap, STATUS_TABLET_LABEL } from "../../App.jsx";
import { useFocusTrap } from "../../lib/useFocusTrap.js";
import { rotuloNumeroPedido, rotuloComanda } from "../../lib/numeroPedido";
import { textoDoPercentual } from "../../lib/parametrosCaixa";

// Etapas do preparo: o mesmo stepper do painel do carrinho, em visão geral da mesa.
const ETAPAS_DO_PEDIDO = ["Recebido", "Em preparo", "Pronto", "Entregue"];

const TOM_DO_STATUS = {
  success: "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success-text)]",
  warning: "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)]",
  info: "border-[var(--client-info-border)] bg-[var(--client-info-soft)] text-[var(--client-info)]",
};

const CLASSE_LINHA_RESUMO = "flex justify-between text-sm text-[var(--client-text-secondary)]";
const CLASSE_TEXTO_AVISO = "text-center text-xs text-[var(--client-text-muted)]";

function SeloDeStatus({ status }) {
  const estilo = statusMap[status];
  return (
    <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${estilo.chip}`}>
      {STATUS_TABLET_LABEL[status] ?? estilo.label}
    </span>
  );
}

function EstadoSemPedidos() {
  return (
    <div
      className="flex h-48 flex-col items-center justify-center gap-2 text-center"
    >
      <Receipt
        aria-hidden="true"
        size={36}
        className="text-[var(--client-text-muted)]"
      />
      <p className="font-semibold text-[var(--client-text-primary)]">Nenhum pedido na mesa ainda</p>
      <p
        className="text-xs text-[var(--client-text-muted)]"
      >Envie um pedido para que a conta seja exibida aqui.</p>
    </div>
  );
}

function EtapaDoAndamento({ etapa, indice, orderStage }) {
  const ultima = indice === ETAPAS_DO_PEDIDO.length - 1;
  const concluida = indice < orderStage || (ultima && indice === orderStage);
  const atual = indice === orderStage && !concluida;
  const marcador = atual
    ? "bg-[var(--pp-destaque)] text-[var(--client-info)] ring-4 ring-[var(--client-primary-soft)]"
    : concluida
      ? "bg-[var(--client-success)] text-white"
      : "border border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-muted)]";
  const corRotulo = atual
    ? "text-[var(--client-primary-hover)]"
    : concluida
      ? "text-[var(--client-text-primary)]"
      : "text-[var(--client-text-muted)]";
  const linhaAntes = indice === 0 ? "opacity-0" : (indice <= orderStage ? "bg-[var(--client-success)]" : "bg-[var(--client-border)]");
  const linhaDepois = ultima ? "opacity-0" : (indice < orderStage ? "bg-[var(--client-success)]" : "bg-[var(--client-border)]");
  return (
    <li className="flex flex-1 flex-col items-center text-center">
      <div className="flex w-full items-center">
        <span className={`h-0.5 flex-1 ${linhaAntes}`} />
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${marcador}`}>
          {concluida ? <Check aria-hidden="true" size={14} /> : indice + 1}
        </span>
        <span className={`h-0.5 flex-1 ${linhaDepois}`} />
      </div>
      <span className={`mt-1.5 text-xs font-semibold leading-tight ${corRotulo}`}>{etapa}</span>
    </li>
  );
}

function AndamentoDoPedido({ orderStage, statusConta, tomConta, pontosConta }) {
  return (
    <div className="rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--client-text-primary)]">Andamento do pedido</p>
        {statusConta && (
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${TOM_DO_STATUS[tomConta] || TOM_DO_STATUS.info}`}>{statusConta}</span>
        )}
      </div>
      <ol className="flex items-start">
        {ETAPAS_DO_PEDIDO.map((etapa, i) => (
          <EtapaDoAndamento key={etapa} etapa={etapa} indice={i} orderStage={orderStage} />
        ))}
      </ol>
      {pontosConta > 0 && (
        <p className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--client-primary-hover)]">
          <Star aria-hidden="true" size={13} className="shrink-0" /> Esta conta vai gerar {pontosConta.toLocaleString("pt-BR")} pontos
        </p>
      )}
    </div>
  );
}

// Linhas de itens de um pedido; `cancelado` aplica o estilo riscado.
function ItensDoPedido({ itens, cancelado = false }) {
  return itens.map((item, idx) => (
    <div
      key={idx}
      className="flex justify-between gap-3 py-0.5 text-sm"
    >
      {cancelado ? (
        <>
          <span className="break-words text-[var(--client-text-muted)] line-through"><span className="font-semibold">{item.quantity}×</span> {item.name}</span>
          <span className="shrink-0 font-semibold text-[var(--client-text-muted)] line-through">{formatCurrency(item.price * item.quantity)}</span>
        </>
      ) : (
        <>
          <span className="break-words text-[var(--client-text-secondary)]"><span className="font-semibold text-[var(--client-text-primary)]">{item.quantity}×</span> {item.name}</span>
          <span className="shrink-0 font-semibold text-[var(--client-text-primary)]">{formatCurrency(item.price * item.quantity)}</span>
        </>
      )}
    </div>
  ));
}

function PedidoDaComanda({ pedido, aoCancelar }) {
  const podeCancelar = pedido.status === "received" || pedido.status === "preparing";
  return (
    <div className="px-4 py-3">
      <div
        className="mb-1.5 flex flex-wrap items-center justify-between gap-2"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--client-text-muted)]">{rotuloNumeroPedido(pedido)} • {pedido.createdAt}</span>
        <SeloDeStatus status={pedido.status} />
      </div>
      <ItensDoPedido itens={pedido.items} />
      {podeCancelar && (
        <button
          type="button"
          onClick={() => aoCancelar(pedido)}
          className="mt-2 flex w-full items-center justify-center min-h-11 gap-1.5 rounded-xl border border-[var(--client-error-border)] bg-[var(--client-surface)] py-2 text-sm font-semibold text-[var(--client-error)] transition hover:brightness-95"
        >
          <Ban
            aria-hidden="true"
            size={16}
          /> Cancelar este pedido
        </button>
      )}
    </div>
  );
}

function CartaoDaComanda({ grupo, aoCancelar }) {
  const { comanda, pedidos, subtotal } = grupo;
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)]">
      <div
        className="flex items-center justify-between border-b border-[var(--client-border)] bg-[var(--client-surface)] px-4 py-3"
      >
        <div
          className="flex items-center gap-2"
        >
          <span className="rounded-lg border border-[var(--client-info-border)] bg-[var(--client-info-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--client-info)]">{comanda}</span>
          <span
            className="text-xs text-[var(--client-text-muted)]"
          >{pedidos.length} pedido(s)</span>
        </div>
        <span className="text-sm font-semibold text-[var(--client-text-primary)]">{formatCurrency(subtotal)}</span>
      </div>
      <div
        className="divide-y divide-[var(--client-border)]"
      >
        {pedidos.map((pedido) => (
          <PedidoDaComanda key={pedido.id} pedido={pedido} aoCancelar={aoCancelar} />
        ))}
      </div>
    </div>
  );
}

function PedidoCancelado({ pedido }) {
  const identificacao = [rotuloNumeroPedido(pedido), rotuloComanda(pedido.command), pedido.createdAt].filter(Boolean).join(" • ");
  return (
    <div className="px-4 py-3">
      <div
        className="mb-1.5 flex flex-wrap items-center justify-between gap-2"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--client-text-muted)]">
          {identificacao}
        </span>
        <SeloDeStatus status="cancelled" />
      </div>
      <ItensDoPedido itens={pedido.items} cancelado />
      {pedido.cancelReason && (
        <p className="mt-1.5 rounded-lg border border-[var(--client-error-border)] bg-[var(--client-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--client-error)]">
          Justificativa: <span className="font-semibold">{pedido.cancelReason}</span>
        </p>
      )}
    </div>
  );
}

function PedidosCancelados({ pedidos }) {
  return (
    <div
      className="overflow-hidden rounded-xl border border-[var(--client-error-border)] bg-[var(--client-error-soft)]"
    >
      <div
        className="flex items-center justify-between border-b border-[var(--client-error-border)] px-4 py-3"
      >
        <span className="text-sm font-semibold text-[var(--client-error)]">Pedidos cancelados</span>
        <span className="text-xs font-semibold text-[var(--client-error)]">{pedidos.length} pedido(s)</span>
      </div>
      <div
        className="divide-y divide-[var(--client-error-border)]"
      >
        {pedidos.map((pedido) => (
          <PedidoCancelado key={pedido.id} pedido={pedido} />
        ))}
      </div>
    </div>
  );
}

function RodapeDaConta({
  subtotal, total, taxaPercentual, quantidadeComandas, podeFecharConta, contaSolicitada, aoSolicitarFechamento,
}) {
  let corDoBotao = contaSolicitada
    ? "bg-[var(--client-warning-soft)] text-[var(--client-warning)] hover:brightness-95"
    : "btn-petroleo text-white";
  if (!podeFecharConta) corDoBotao = "border border-[var(--client-border)] bg-[var(--client-background-soft)] text-[var(--client-text-muted)]";
  return (
    <div
      className="shrink-0 space-y-2 border-t border-[var(--client-border)] bg-[var(--client-background-soft)] px-5 py-4"
    >
      <div className={CLASSE_LINHA_RESUMO}>
        <span>Subtotal</span>
        <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(subtotal)}</span>
      </div>
      {taxaPercentual > 0 && (
        <div className={CLASSE_LINHA_RESUMO}>
          <span>Taxa de serviço ({textoDoPercentual(taxaPercentual)}%)</span>
          <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(total - subtotal)}</span>
        </div>
      )}
      <div
        className="h-px bg-[var(--client-border)]"
      />
      <div className="flex justify-between text-lg font-semibold text-[var(--client-text-primary)]">
        <span>Total da mesa</span>
        <span className="text-[var(--client-text-primary)]">{formatCurrency(total)}</span>
      </div>
      {quantidadeComandas > 1 && (
        <p className={CLASSE_TEXTO_AVISO}>{quantidadeComandas} comandas na mesa • Total dividido: {formatCurrency(total / quantidadeComandas)} por comanda</p>
      )}
      <button
        type="button"
        onClick={aoSolicitarFechamento}
        disabled={!podeFecharConta}
        title={!podeFecharConta ? "Disponível somente quando todos os pedidos forem entregues pela cozinha" : ""}
        className={`mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed ${corDoBotao}`}
      >
        {contaSolicitada
          ? <><RefreshCcw aria-hidden="true" size={16} /> Reenviar conta ao caixa</>
          : <><Receipt aria-hidden="true" size={16} /> Solicitar fechamento ao caixa</>}
      </button>
      {!podeFecharConta && quantidadeComandas > 0 && (
        <p className={CLASSE_TEXTO_AVISO}>Aguardando a cozinha entregar todos os pedidos para liberar o fechamento.</p>
      )}
      {!(total > 0) && <p className={CLASSE_TEXTO_AVISO}>O fechamento é liberado quando a mesa tiver um total maior que zero.</p>}
    </div>
  );
}

function CabecalhoDoDrawer({ tableNumber, aoFechar }) {
  return (
    <div className="flex shrink-0 items-center justify-between border-b border-[var(--client-border)] px-5 py-4">
      <div>
        <h2 id="acompanhar-titulo" className="text-base font-semibold text-[var(--client-text-primary)]">Pedidos e conta · Mesa {String(tableNumber).padStart(2, "0")}</h2>
        <p
          className="mt-0.5 text-xs text-[var(--client-text-muted)]"
        >Veja o andamento e peça o fechamento quando terminar</p>
      </div>
      <button
        type="button"
        onClick={aoFechar}
        aria-label="Fechar"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] transition hover:bg-[var(--client-surface-secondary)]"
      >
        <X
          aria-hidden="true"
          size={16}
        />
      </button>
    </div>
  );
}

// Acompanhar pedidos e ver a conta da mesa (no lugar do antigo modal "verConta").
// Regras que continuam: só fecha depois da entrega, dá para reenviar ao caixa
// e só se cancela o que está na fila ou em preparo.
export default function TabletOrderTrackingDrawer({
  tableNumber, porComanda,
  currentTableSubtotal, currentTableTotal, taxaPercentual = 10,
  currentTableCancelled = [],
  contaSolicitada, podeFecharConta, onSolicitarFechamento,
  orderStage = -1, statusConta = null, tomConta = "info", pontosConta = 0,
  onFechar, onCancelarPedido,
}) {
  const recipienteRef = useRef(null);
  useFocusTrap(recipienteRef, true);
  const comandas = Object.values(porComanda);
  const semNada = comandas.length === 0 && currentTableCancelled.length === 0;

  return (
    <div onClick={onFechar} className="fixed inset-0 z-[100] flex items-end justify-center bg-[rgba(1,46,70,0.45)] sm:items-center sm:p-4">
      <div
        ref={recipienteRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="acompanhar-titulo"
        className="flex max-h-[90dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-xl border border-[var(--client-border)] bg-[var(--client-surface)] sm:rounded-xl"
        style={{ width: "calc(100% - 24px)" }}
      >
        <CabecalhoDoDrawer tableNumber={tableNumber} aoFechar={onFechar} />

        <div
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {semNada && <EstadoSemPedidos />}
          {comandas.length > 0 && orderStage >= 0 && (
            <AndamentoDoPedido orderStage={orderStage} statusConta={statusConta} tomConta={tomConta} pontosConta={pontosConta} />
          )}
          {comandas.map((grupo) => (
            <CartaoDaComanda key={grupo.comanda} grupo={grupo} aoCancelar={onCancelarPedido} />
          ))}
          {currentTableCancelled.length > 0 && <PedidosCancelados pedidos={currentTableCancelled} />}
        </div>

        <RodapeDaConta
          subtotal={currentTableSubtotal}
          total={currentTableTotal}
          taxaPercentual={taxaPercentual}
          quantidadeComandas={comandas.length}
          podeFecharConta={podeFecharConta}
          contaSolicitada={contaSolicitada}
          aoSolicitarFechamento={onSolicitarFechamento}
        />
      </div>
    </div>
  );
}
