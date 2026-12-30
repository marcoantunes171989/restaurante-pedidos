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
          size={18}
        /> Ler comanda e enviar pedido
      </button>
    );
  }
  return (
    <button type="button" onClick={onEnviar} disabled={semItens || enviando} aria-busy={enviando} className={CLASSE_ACAO_PRINCIPAL}>
      {enviando
        ? <><Loader2 aria-hidden="true" size={17} className="animate-spin" /> Enviando pedido...</>
        : "Enviar pedido"}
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
  temPedidoNaMesa, contaSolicitada, podeFecharConta, onFecharConta,
  pontosGanhar = 0, orderStage = -1, hasActiveOrder = false, statusConta = null, tomConta = "info", onAbrirAcompanhamento = () => {},
  onFechar, // só existe na variante "sheet" (mobile ou retrato)
}) {
  const raizRef = useRef(null);
  useFocusTrap(raizRef, Boolean(onFechar));

  const temItens = cart.length > 0;
  // Sem itens e sem pedido na mesa não há o que somar, enviar nem fechar: o
  // rodapé some em vez de mostrar valores zerados e botões desligados.
  const temContaAberta = temPedidoNaMesa || podeFecharConta || contaSolicitada;
  const temRodape = temItens || temContaAberta || Boolean(message.text);
  const pedidoEmAndamento = hasActiveOrder && orderStage >= 0;

  return (
    <div ref={raizRef} className="flex h-full flex-col bg-[var(--client-surface)]">
      <TopoDoCarrinho
        mesaSelecionada={mesaSelecionada}
        tableNumber={tableNumber}
        dadosCompletos={dadosCompletos}
        onTrocarMesa={onTrocarMesa}
        aoFechar={onFechar}
      />

      <div
        className="scrollbar-none flex-1 space-y-2.5 overflow-y-auto px-4 py-3"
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
        {temItens && (
          <IdentificacaoDoPedido
            customerName={customerName}
            setCustomerName={setCustomerName}
            commandCode={commandCode}
            comandaValida={comandaValida}
            onAbrirScanner={onAbrirScanner}
            podeEscanear={podeEscanear}
          />
        )}
      </div>

      {temRodape && (
        <div className="shrink-0 space-y-2.5 border-t border-[var(--client-border)] bg-[var(--client-surface)] px-4 py-3">
          {temItens && (
            <ResumoDeValores subtotal={subtotal} taxaPercentual={taxaPercentual} serviceFee={serviceFee} economiaCart={economiaCart} total={total} />
          )}

          {/* Fidelidade: pontos que esta compra rende (mesma regra do caixa/celular). */}
          {pontosGanhar > 0 && (
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--client-text-secondary)]">
              <Star aria-hidden="true" size={14} className="shrink-0 text-[var(--pp-destaque)]" /> Você ganhará {pontosGanhar.toLocaleString("pt-BR")} pontos com esta compra
            </p>
          )}

          {message.text && <AvisoDoCarrinho message={message} />}

          {temItens && !dadosCompletos && (
            <div role="alert" className="rounded-xl border border-[var(--client-warning-border)] bg-[var(--client-warning-soft)] p-3 text-[13px] font-semibold text-[var(--client-warning)]">
              Escolha a mesa para poder enviar o pedido.
            </div>
          )}

          {temItens && (
            <AcaoDeEnvio
              comandaValida={comandaValida}
              podeEscanear={podeEscanear}
              onAbrirScanner={onAbrirScanner}
              onEnviar={onEnviar}
              semItens={!temItens}
              enviando={enviando}
            />
          )}

          {temContaAberta && <BotaoDeConta podeFecharConta={podeFecharConta} contaSolicitada={contaSolicitada} onFecharConta={onFecharConta} principal={!temItens} />}
          {contaSolicitada ? <p className="text-center text-[13px] font-semibold text-[var(--client-warning)]">Conta já enviada ao caixa — reenvie se necessário</p> : null}
          {!podeFecharConta && temPedidoNaMesa ? <p className="text-center text-[13px] text-[var(--client-text-secondary)]">A conta libera quando tudo for entregue</p> : null}
        </div>
      )}
    </div>
  );
}
