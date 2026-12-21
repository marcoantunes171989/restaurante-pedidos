import { useRef } from "react";
import { Loader2, QrCode, Star } from "lucide-react";
import { useFocusTrap } from "../../lib/useFocusTrap.js";
import { FaixaDoAndamento, LinhaDoTempoDoPreparo } from "./carrinho/AndamentoDoPreparo";
import { CLASSE_ACAO_PRINCIPAL } from "./carrinho/estiloCarrinho";
import { IdentificacaoDoPedido, TopoDoCarrinho } from "./carrinho/IdentificacaoDoPedido";
import {
  AvisoDoCarrinho,
  BotaoDeConta,
  CarrinhoSemItens,
  LinhaDoCarrinho,
  ResumoDeValores,
} from "./carrinho/ItensEFechamento";

// O que ocupa a área de rolagem quando o carrinho está vazio.
function ConteudoSemItens({ pedidoEmAndamento, orderStage, aoAbrirAcompanhamento }) {
  if (!pedidoEmAndamento) return <CarrinhoSemItens />;
  return <LinhaDoTempoDoPreparo orderStage={orderStage} aoAbrir={aoAbrirAcompanhamento} />;
}

function AcaoDeEnvio({ comandaValida, podeEscanear, onAbrirScanner, onEnviar, semItens, enviando }) {
  if (!comandaValida) {
    return (
      <button type="button" onClick={onAbrirScanner} disabled={!podeEscanear} className={CLASSE_ACAO_PRINCIPAL}>
        <QrCode
          aria-hidden="true"
          size={17}
        /> Escanear comanda e enviar pedido
      </button>
    );
  }
  return (
    <button type="button" onClick={onEnviar} disabled={semItens || enviando} aria-busy={enviando} className={CLASSE_ACAO_PRINCIPAL}>
      {enviando
        ? <><Loader2 aria-hidden="true" size={17} className="animate-spin" /> Enviando pedido...</>
        : "Enviar pedido para a cozinha"}
    </button>
  );
}

// Conteúdo do carrinho: usado no painel lateral permanente (desktop/tablet em
// paisagem) e no corpo da gaveta/bottom-sheet (tablet em retrato/celular).
// Cálculos, validação da comanda e envio chegam prontos por props; aqui só se
// monta a apresentação.
export default function TabletCartPanel({
  cart, subtotal, serviceFee, total, message, taxaPercentual = 10, economiaCart = 0,
  tableNumber, mesaSelecionada, dadosCompletos, onTrocarMesa,
  setCustomerName, customerName,
  commandCode, comandaValida, podeEscanear, onAbrirScanner,
  removeFromCart, addToCart, onRemoverComboItem,
  onEnviar, enviando,
  contaSolicitada, podeFecharConta, onFecharConta, temPedidoNaMesa,
  lojaInfo,
  pontosGanhar = 0, orderStage = -1, hasActiveOrder = false, statusConta = null, tomConta = "info", onAbrirAcompanhamento = () => {},
  onFechar, // só existe na variante "sheet" (mobile ou retrato)
}) {
  const raizRef = useRef(null);
  useFocusTrap(raizRef, Boolean(onFechar));

  const temItens = cart.length > 0;
  const pedidoEmAndamento = hasActiveOrder && orderStage >= 0;

  return (
    <div ref={raizRef} className="flex h-full flex-col bg-[var(--client-surface)]">
      <TopoDoCarrinho aoFechar={onFechar} />

      <IdentificacaoDoPedido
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

      <div
        className="scrollbar-none flex-1 space-y-2.5 overflow-y-auto px-4 py-3.5"
      >
        {temItens && pedidoEmAndamento && (
          <FaixaDoAndamento orderStage={orderStage} statusConta={statusConta} tomConta={tomConta} aoAbrir={onAbrirAcompanhamento} />
        )}
        {temItens
          ? cart.map((item) => (
            <LinhaDoCarrinho
              key={item._uid || item.id}
              item={item}
              addToCart={addToCart}
              removeFromCart={removeFromCart}
              onRemoverComboItem={onRemoverComboItem}
            />
          ))
          : <ConteudoSemItens pedidoEmAndamento={pedidoEmAndamento} orderStage={orderStage} aoAbrirAcompanhamento={onAbrirAcompanhamento} />}
      </div>

      <div
        className="shrink-0 space-y-3 border-t border-[var(--client-border)] bg-[var(--client-background-soft)] px-4 py-3.5"
      >
        <ResumoDeValores subtotal={subtotal} taxaPercentual={taxaPercentual} serviceFee={serviceFee} economiaCart={economiaCart} total={total} />

        {/* Fidelidade: pontos que esta compra rende (mesma regra do caixa/celular). */}
        {pontosGanhar > 0 && (
          <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--client-primary-hover)]">
            <Star aria-hidden="true" size={13} className="shrink-0" /> Você ganhará {pontosGanhar.toLocaleString("pt-BR")} pontos com esta compra
          </div>
        )}

        {message.text && <AvisoDoCarrinho message={message} />}

        {temItens && !dadosCompletos && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] p-3 text-xs font-semibold text-[var(--client-warning)]"
          >
            Informe a mesa e leia o QR Code da comanda para enviar o pedido.
          </div>
        )}

        <AcaoDeEnvio
          comandaValida={comandaValida}
          podeEscanear={podeEscanear}
          onAbrirScanner={onAbrirScanner}
          onEnviar={onEnviar}
          semItens={!temItens}
          enviando={enviando}
        />

        <BotaoDeConta podeFecharConta={podeFecharConta} contaSolicitada={contaSolicitada} onFecharConta={onFecharConta} />
        {contaSolicitada ? <p className="text-center text-xs font-semibold text-[var(--client-warning)]">Conta já enviada ao caixa — reenvie se necessário</p> : null}
        {!podeFecharConta && temPedidoNaMesa ? <p className="text-center text-xs text-[var(--client-text-muted)]">Aguardando entrega dos pedidos para fechar a conta</p> : null}
      </div>
    </div>
  );
}
