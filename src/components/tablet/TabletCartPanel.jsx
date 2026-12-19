import { useRef } from "react";
import { ShoppingCart, X, QrCode, Minus, Plus, Loader2, CheckCircle2, Receipt, RefreshCcw, Check, Star, ChevronRight } from "lucide-react";
import { formatCurrency } from "../../App";
import { textoDoPercentual } from "../../lib/parametrosCaixa";
import { useFocusTrap } from "../../lib/useFocusTrap";

// Etapas de preparo do pedido: o cliente acompanha o avanço sem sair da tela.
const ETAPAS_DO_PEDIDO = ["Recebido", "Em preparo", "Pronto", "Entregue"];

const TOM_DO_STATUS = {
  success: "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success)]",
  warning: "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)]",
  info: "border-[var(--client-info-border)] bg-[var(--client-info-soft)] text-[var(--client-info)]",
};

// Botão principal laranja (enviar/escanear).
const CLASSE_BOTAO_PRINCIPAL =
  "flex h-12 w-full items-center justify-center gap-2 rounded-xl btn-laranja bg-[var(--client-primary-hover)] text-sm font-semibold text-[var(--client-info)] transition active:scale-[0.98] hover:bg-[var(--client-primary)] disabled:cursor-not-allowed disabled:bg-[var(--client-disabled-background)] disabled:text-[var(--client-disabled-text)]";
const CLASSE_ROTULO_CAMPO = "text-[11px] font-semibold uppercase tracking-widest text-[var(--client-text-muted)]";

// Nome da mesa exibido no cabeçalho do carrinho.
function textoDaMesa({ mesaSelecionada, dadosCompletos, tableNumber }) {
  if (mesaSelecionada) {
    const numero = String(mesaSelecionada.numero).padStart(2, "0");
    return `Mesa Nº ${numero}${mesaSelecionada.nome ? ` — ${mesaSelecionada.nome}` : ""}`;
  }
  return dadosCompletos ? `Mesa ${String(tableNumber).padStart(2, "0")}` : "Mesa não definida";
}

// ── Cabeçalho e identificação ─────────────────────────────────
function CabecalhoDoCarrinho({ aoFechar }) {
  return (
    <div className="flex shrink-0 items-center justify-between border-b border-[var(--client-border)] px-4 py-3.5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--client-primary-soft)] text-[var(--client-primary-active)]">
          <ShoppingCart size={17} />
        </span>
        <div>
          <p className="text-sm font-semibold text-[var(--client-text-primary)]">Seu pedido</p>
          <p className="text-[11px] text-[var(--client-text-muted)]">Personalize e envie para a cozinha</p>
        </div>
      </div>
      {aoFechar && (
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar carrinho"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--client-border)] text-[var(--client-text-secondary)] transition hover:bg-[var(--client-background-soft)]"
        >
          <X aria-hidden="true" size={16} />
        </button>
      )}
    </div>
  );
}

function BlocoMesaClienteComanda({
  mesaSelecionada, tableNumber, dadosCompletos, onTrocarMesa, customerName, setCustomerName,
  commandCode, comandaValida, onAbrirScanner, podeEscanear, lojaInfo,
}) {
  return (
    <div className="shrink-0 space-y-3 border-b border-[var(--client-border)] px-4 py-3.5">
      <div>
        <span className={`mb-1.5 block ${CLASSE_ROTULO_CAMPO}`}>Mesa deste tablet</span>
        <div className="flex items-center justify-between rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3.5 py-2.5">
          <span className="text-sm font-semibold text-[var(--client-text-primary)]">
            {textoDaMesa({ mesaSelecionada, dadosCompletos, tableNumber })}
          </span>
          <button
            type="button"
            onClick={onTrocarMesa}
            className="shrink-0 rounded-lg border border-[var(--client-border)] bg-[var(--client-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--client-text-primary)] transition hover:bg-[var(--client-background-soft)]"
          >
            Trocar
          </button>
        </div>
      </div>
      <label className="block">
        <span className={`mb-1 block ${CLASSE_ROTULO_CAMPO}`}>Cliente (opcional)</span>
        <input
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="Nome do cliente"
          className="w-full rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)] px-3 py-2.5 text-sm text-[var(--client-text-primary)] outline-none transition placeholder:text-[var(--client-text-muted)] focus:border-[var(--client-primary)] focus:ring-2 focus:ring-[var(--client-focus-primary)]"
        />
      </label>
      <div>
        <span className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-[var(--client-warning-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--client-warning)]">Comanda obrigatória — leia o QR Code</span>
        <div className="mt-2 flex items-center gap-2">
          <input
            value={commandCode}
            readOnly
            placeholder={`Escaneie o QR (${lojaInfo?.prefixo || "CMD"}-000001)`}
            className={`flex-1 rounded-xl border bg-[var(--client-background-soft)] px-3 py-2.5 font-mono text-sm text-[var(--client-text-primary)] outline-none transition cursor-default placeholder:text-[var(--client-text-muted)] ${comandaValida ? "border-[var(--client-success-border)]" : "border-[var(--client-border)]"}`}
          />
          <button
            type="button"
            onClick={onAbrirScanner}
            disabled={!podeEscanear}
            title={!podeEscanear ? "Informe a mesa e adicione itens" : "Escanear QR Code da comanda"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] text-[var(--client-primary-active)] transition hover:bg-[var(--client-primary-border)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <QrCode aria-hidden="true" size={18} />
          </button>
        </div>
        {comandaValida && (
          <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[var(--client-success)]">
            <CheckCircle2 aria-hidden="true" size={13} /> Comanda válida: {commandCode}
          </p>
        )}
      </div>
    </div>
  );
}

// ── Acompanhamento do preparo ─────────────────────────────────
// Faixa minimizada no topo, quando há itens no carrinho e um pedido ativo na mesa.
function AcompanhamentoMinimizado({ orderStage, statusConta, tomConta, aoAbrir }) {
  const status = statusConta || ETAPAS_DO_PEDIDO[orderStage];
  return (
    <button
      type="button"
      onClick={aoAbrir}
      aria-label={`Acompanhar pedido — ${status}`}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99] hover:brightness-95 ${TOM_DO_STATUS[tomConta] || TOM_DO_STATUS.info}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="flex shrink-0 gap-0.5">
          {ETAPAS_DO_PEDIDO.map((_, i) => (
            <span key={i} className={`h-1.5 w-3.5 rounded-full bg-current ${i <= orderStage ? "" : "opacity-25"}`} />
          ))}
        </span>
        <span className="truncate text-xs font-semibold">{status}</span>
      </span>
      <ChevronRight aria-hidden="true" size={15} className="shrink-0" />
    </button>
  );
}

function EtapaDoPreparo({ etapa, indice, orderStage }) {
  const concluida = indice < orderStage;
  const atual = indice === orderStage;
  const marcador = atual
    ? "btn-laranja bg-[var(--client-primary-hover)] text-[var(--client-info)] ring-4 ring-[var(--client-primary-soft)]"
    : concluida
      ? "bg-[var(--client-success)] text-white"
      : "bg-[var(--client-background-soft)] text-[var(--client-text-muted)]";
  const corTexto = atual
    ? "text-[var(--client-primary-hover)]"
    : concluida
      ? "text-[var(--client-text-primary)]"
      : "text-[var(--client-text-muted)]";
  return (
    <li className="flex items-stretch gap-3">
      <div className="flex flex-col items-center">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${marcador}`}>
          {concluida ? <Check aria-hidden="true" size={14} /> : indice + 1}
        </span>
        {indice < ETAPAS_DO_PEDIDO.length - 1 && (
          <span className={`w-0.5 flex-1 ${indice < orderStage ? "bg-[var(--client-success)]" : "bg-[var(--client-border)]"}`} />
        )}
      </div>
      <span className={`pb-5 pt-1.5 text-sm font-semibold ${corTexto}`}>
        {etapa}
        {atual && <span className="ml-1.5 rounded-full bg-[var(--client-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--client-primary-hover)]">agora</span>}
      </span>
    </li>
  );
}

// Carrinho vazio com pedido ativo: o espaço vira o acompanhamento completo do
// preparo. justify-start evita cortar a 1ª etapa em telas curtas.
function AcompanhamentoCompleto({ orderStage, aoAbrir }) {
  return (
    <div className="flex h-full flex-col items-center justify-start gap-3 px-2 py-4">
      <div className="text-center">
        <p className="text-sm font-semibold text-[var(--client-text-primary)]">Acompanhe seu pedido</p>
        <p className="mt-0.5 text-xs text-[var(--client-text-muted)]">O preparo avança em tempo real aqui.</p>
      </div>
      <ol className="w-full max-w-[240px]">
        {ETAPAS_DO_PEDIDO.map((etapa, i) => (
          <EtapaDoPreparo key={etapa} etapa={etapa} indice={i} orderStage={orderStage} />
        ))}
      </ol>
      <button type="button" onClick={aoAbrir} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--client-primary-hover)] underline-offset-2 hover:underline">
        Ver detalhes do pedido <ChevronRight aria-hidden="true" size={13} />
      </button>
      <p className="max-w-[240px] text-center text-[11px] text-[var(--client-text-muted)]">Quer pedir mais? Toque num produto do cardápio para adicionar.</p>
    </div>
  );
}

function CarrinhoVazio() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center opacity-80">
      <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--client-background-soft)] text-[var(--client-text-muted)]">
        <ShoppingCart size={24} />
      </span>
      <p className="text-sm font-semibold text-[var(--client-text-primary)]">Seu pedido começa aqui</p>
      <p className="max-w-[220px] text-xs text-[var(--client-text-muted)]">Adicione produtos do cardápio para montar seu pedido.</p>
    </div>
  );
}

// ── Itens ─────────────────────────────────────────────────────
function ControleDeQuantidade({ item, addToCart, removeFromCart }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-[var(--client-border)] bg-[var(--client-background-soft)] p-0.5">
      <button
        type="button"
        onClick={() => removeFromCart(item.id)}
        aria-label={`Remover uma unidade de ${item.name}`}
        className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--client-text-primary)] transition hover:bg-[var(--client-surface)]"
      >
        <Minus aria-hidden="true" size={13} />
      </button>
      <span className="w-5 text-center text-sm font-semibold text-[var(--client-text-primary)]">{item.quantity}</span>
      <button
        type="button"
        onClick={() => addToCart(item)}
        aria-label={`Adicionar mais uma unidade de ${item.name}`}
        className="flex h-7 w-7 items-center justify-center rounded-md btn-laranja bg-[var(--client-primary-hover)] text-[var(--client-info)] transition hover:bg-[var(--client-primary)]"
      >
        <Plus aria-hidden="true" size={13} />
      </button>
    </div>
  );
}

function ItemDoCarrinho({ item, addToCart, removeFromCart, onRemoverComboItem }) {
  const bordaDoCard = item.comboId ? "border-[var(--client-success-border)]" : "border-[var(--client-border)]";
  const opcoes = item.selectedOptions || [];
  return (
    <div className={`rounded-xl border bg-[var(--client-surface)] p-3 shadow-[var(--client-shadow-sm)] ${bordaDoCard}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold leading-tight text-[var(--client-text-primary)]">{item.name}</p>
        {item.comboId ? (
          <button
            type="button"
            onClick={() => onRemoverComboItem(item)}
            title="Sair do combo"
            aria-label={`Remover ${item.name} do combo`}
            className="shrink-0 rounded-lg border border-[var(--client-error-border)] bg-[var(--client-error-soft)] px-2 py-1 text-xs font-semibold text-[var(--client-error)] transition hover:brightness-95"
          >
            <X aria-hidden="true" size={13} />
          </button>
        ) : (
          <ControleDeQuantidade item={item} addToCart={addToCart} removeFromCart={removeFromCart} />
        )}
      </div>
      {item.comboId && <p className="mt-0.5 text-[11px] font-semibold text-[var(--client-success)]">Combo: {item.comboNome}</p>}
      <p className="mt-0.5 text-xs text-[var(--client-text-muted)]">
        {formatCurrency(item.price)} cada • <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(item.price * item.quantity)}</span>
      </p>
      {opcoes.length > 0 && <p className="mt-1 text-xs text-[var(--client-text-secondary)]">{item.selectedOptions.map((o) => o.nome).join(", ")}</p>}
      {item.removedIngredients.length > 0 && <p className="mt-1 text-xs text-[var(--client-error)]">Sem: {item.removedIngredients.join(", ")}</p>}
      {item.extraIngredients.length > 0 && <p className="mt-1 text-xs text-[var(--client-text-secondary)]">Adicionais: {item.extraIngredients.join(", ")}</p>}
      {item.observation && <p className="mt-1 text-xs italic text-[var(--client-text-muted)]">"{item.observation}"</p>}
    </div>
  );
}

// ── Totais e ações ────────────────────────────────────────────
function QuadroDeTotais({ subtotal, taxaPercentual, serviceFee, economiaCart, total }) {
  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--client-border)] bg-[var(--client-surface)] px-3.5 py-3 text-sm">
      <div className="flex justify-between text-[var(--client-text-secondary)]">
        <span>Subtotal</span>
        <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(subtotal)}</span>
      </div>
      {taxaPercentual > 0 && (
        <div className="flex justify-between text-[var(--client-text-secondary)]">
          <span>Taxa de serviço ({textoDoPercentual(taxaPercentual)}%)</span>
          <span className="font-semibold text-[var(--client-text-primary)]">{formatCurrency(serviceFee)}</span>
        </div>
      )}
      {economiaCart > 0 && (
        <div className="flex justify-between text-[var(--client-success)]">
          <span>Economia (promoções)</span>
          <span className="font-semibold">− {formatCurrency(economiaCart)}</span>
        </div>
      )}
      <div className="h-px bg-[var(--client-border)]" />
      <div className="flex items-center justify-between">
        <span className="text-base font-semibold text-[var(--client-text-primary)]">Total</span>
        <span className="text-lg font-semibold text-[var(--client-text-primary)]">{formatCurrency(total)}</span>
      </div>
    </div>
  );
}

function MensagemDoCarrinho({ message }) {
  const ehErro = message.type === "error";
  const cores = ehErro
    ? "border-[var(--client-error-border)] bg-[var(--client-error-soft)] text-[var(--client-error)]"
    : "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success)]";
  return (
    <div role={ehErro ? "alert" : "status"} className={`rounded-xl border p-3 text-xs font-semibold ${cores}`}>
      {message.text}
    </div>
  );
}

function BotaoFecharConta({ podeFecharConta, contaSolicitada, onFecharConta }) {
  const titulo = !podeFecharConta
    ? "Disponível quando os pedidos forem entregues"
    : (contaSolicitada ? "Reenviar a conta ao caixa" : "Solicitar fechamento ao caixa");
  const cores = contaSolicitada
    ? "border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] text-[var(--client-warning)] hover:brightness-95"
    : "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] hover:bg-[var(--client-background-soft)]";
  return (
    <button
      type="button"
      onClick={onFecharConta}
      disabled={!podeFecharConta}
      title={titulo}
      className={`flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${cores}`}
    >
      {contaSolicitada
        ? <><RefreshCcw aria-hidden="true" size={14} /> Reenviar conta ao caixa</>
        : <><Receipt aria-hidden="true" size={14} /> Fechar conta da mesa</>}
    </button>
  );
}

// Conteúdo do carrinho: usado no painel lateral permanente (desktop/tablet em
// paisagem) e no corpo da gaveta/bottom-sheet (tablet em retrato/celular).
// Cálculos, validação da comanda e envio chegam prontos por props; aqui só se
// monta a apresentação.
export default function TabletCartPanel({
  cart, subtotal, serviceFee, total, taxaPercentual = 10, economiaCart = 0, message,
  mesaSelecionada, tableNumber, dadosCompletos, onTrocarMesa,
  customerName, setCustomerName,
  commandCode, comandaValida, onAbrirScanner, podeEscanear,
  addToCart, removeFromCart, onRemoverComboItem,
  onEnviar, enviando,
  podeFecharConta, contaSolicitada, onFecharConta, temPedidoNaMesa,
  lojaInfo,
  pontosGanhar = 0, orderStage = -1, hasActiveOrder = false, statusConta = null, tomConta = "info", onAbrirAcompanhamento = () => {},
  onFechar, // presente só na variante "sheet" (mobile/retrato)
}) {
  const containerRef = useRef(null);
  useFocusTrap(containerRef, Boolean(onFechar));

  const pedidoEmAndamento = hasActiveOrder && orderStage >= 0;

  let conteudoDosItens;
  if (cart.length > 0) {
    conteudoDosItens = cart.map((item) => (
      <ItemDoCarrinho
        key={item._uid || item.id}
        item={item}
        addToCart={addToCart}
        removeFromCart={removeFromCart}
        onRemoverComboItem={onRemoverComboItem}
      />
    ));
  } else if (pedidoEmAndamento) {
    conteudoDosItens = <AcompanhamentoCompleto orderStage={orderStage} aoAbrir={onAbrirAcompanhamento} />;
  } else {
    conteudoDosItens = <CarrinhoVazio />;
  }

  return (
    <div ref={containerRef} className="flex h-full flex-col bg-[var(--client-surface)]">
      <CabecalhoDoCarrinho aoFechar={onFechar} />

      <BlocoMesaClienteComanda
        mesaSelecionada={mesaSelecionada}
        tableNumber={tableNumber}
        dadosCompletos={dadosCompletos}
        onTrocarMesa={onTrocarMesa}
        customerName={customerName}
        setCustomerName={setCustomerName}
        commandCode={commandCode}
        comandaValida={comandaValida}
        onAbrirScanner={onAbrirScanner}
        podeEscanear={podeEscanear}
        lojaInfo={lojaInfo}
      />

      <div className="scrollbar-none flex-1 space-y-2.5 overflow-y-auto px-4 py-3.5">
        {cart.length > 0 && pedidoEmAndamento && (
          <AcompanhamentoMinimizado orderStage={orderStage} statusConta={statusConta} tomConta={tomConta} aoAbrir={onAbrirAcompanhamento} />
        )}
        {conteudoDosItens}
      </div>

      <div className="shrink-0 space-y-3 border-t border-[var(--client-border)] bg-[var(--client-background-soft)] px-4 py-3.5">
        <QuadroDeTotais subtotal={subtotal} taxaPercentual={taxaPercentual} serviceFee={serviceFee} economiaCart={economiaCart} total={total} />

        {/* Fidelidade: pontos que esta compra rende (mesma regra do caixa/celular). */}
        {pontosGanhar > 0 && (
          <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--client-primary-hover)]">
            <Star aria-hidden="true" size={13} className="shrink-0" /> Você ganhará {pontosGanhar.toLocaleString("pt-BR")} pontos com esta compra
          </div>
        )}

        {message.text && <MensagemDoCarrinho message={message} />}

        {cart.length > 0 && !dadosCompletos && (
          <div role="alert" className="rounded-xl border border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] p-3 text-xs font-semibold text-[var(--client-warning)]">
            Informe a mesa e leia o QR Code da comanda para enviar o pedido.
          </div>
        )}

        {!comandaValida ? (
          <button type="button" onClick={onAbrirScanner} disabled={!podeEscanear} className={CLASSE_BOTAO_PRINCIPAL}>
            <QrCode aria-hidden="true" size={17} /> Escanear comanda e enviar pedido
          </button>
        ) : (
          <button type="button" onClick={onEnviar} disabled={cart.length === 0 || enviando} aria-busy={enviando} className={CLASSE_BOTAO_PRINCIPAL}>
            {enviando ? (<><Loader2 aria-hidden="true" size={17} className="animate-spin" /> Enviando pedido...</>) : "Enviar pedido para a cozinha"}
          </button>
        )}

        <BotaoFecharConta podeFecharConta={podeFecharConta} contaSolicitada={contaSolicitada} onFecharConta={onFecharConta} />
        {contaSolicitada && <p className="text-center text-xs font-semibold text-[var(--client-warning)]">Conta já enviada ao caixa — reenvie se necessário</p>}
        {temPedidoNaMesa && !podeFecharConta && <p className="text-center text-xs text-[var(--client-text-muted)]">Aguardando entrega dos pedidos para fechar a conta</p>}
      </div>
    </div>
  );
}
