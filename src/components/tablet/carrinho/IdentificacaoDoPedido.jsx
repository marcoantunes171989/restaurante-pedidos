import { CheckCircle2, QrCode, ShoppingCart, X } from "lucide-react";
import { CLASSE_TITULO_DE_CAMPO, rotuloDaMesa } from "./estiloCarrinho";

export function TopoDoCarrinho({ aoFechar }) {
  return (
    <div
      className="flex shrink-0 items-center justify-between border-b border-[var(--client-border)] px-4 py-3.5"
    >
      <div
        className="flex items-center gap-2.5"
      >
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--client-primary-soft)] text-[var(--client-primary-active)]">
          <ShoppingCart size={17} strokeWidth={2} />
        </span>
        <div>
          <p className="text-sm font-semibold text-[var(--client-text-primary)]">Seu pedido</p>
          <p
            className="text-[11px] text-[var(--client-text-muted)]"
          >Personalize e envie para a cozinha</p>
        </div>
      </div>
      {aoFechar && (
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar carrinho"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--client-border)] text-[var(--client-text-secondary)] transition hover:bg-[var(--client-background-soft)]">
          <X
            aria-hidden="true"
            size={16}
          />
        </button>
      )}
    </div>
  );
}

function CampoDaMesa({ rotulo, onTrocarMesa }) {
  return (
    <div>
      <span className={`mb-1.5 block ${CLASSE_TITULO_DE_CAMPO}`}>Mesa deste tablet</span>
      <div
        className="flex items-center justify-between rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] px-3.5 py-2.5"
      >
        <span className="text-sm font-semibold text-[var(--client-text-primary)]">{rotulo}</span>
        <button
          type="button"
          onClick={onTrocarMesa}
          className="shrink-0 rounded-lg border border-[var(--client-border)] bg-[var(--client-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--client-text-primary)] transition hover:bg-[var(--client-background-soft)]">
          Trocar
        </button>
      </div>
    </div>
  );
}

function CampoDoCliente({ valor, aoMudar }) {
  return (
    <label className="block">
      <span className={`mb-1 block ${CLASSE_TITULO_DE_CAMPO}`}>Cliente (opcional)</span>
      <input
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        placeholder="Nome do cliente"
        className="w-full rounded-xl border border-[var(--client-border)] bg-[var(--client-background-soft)] px-3 py-2.5 text-sm text-[var(--client-text-primary)] outline-none transition placeholder:text-[var(--client-text-muted)] focus:border-[var(--client-primary)] focus:ring-2 focus:ring-[var(--client-focus-primary)]"
      />
    </label>
  );
}

function CampoDaComanda({ codigo, valida, prefixo, podeEscanear, aoEscanear }) {
  const bordaDoCampo = valida ? "border-[var(--client-success-border)]" : "border-[var(--client-border)]";
  return (
    <div>
      <span className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-[var(--client-warning-soft)] px-3 py-1.5 text-[11px] font-semibold text-[var(--client-warning)]">Comanda obrigatória — leia o QR Code</span>
      <div
        className="mt-2 flex items-center gap-2"
      >
        <input
          aria-label="Comanda"
          value={codigo}
          readOnly
          placeholder={`Escaneie o QR (${prefixo || "CMD"}-000001)`}
          className={`flex-1 rounded-xl border bg-[var(--client-background-soft)] px-3 py-2.5 font-mono text-sm text-[var(--client-text-primary)] outline-none transition cursor-default placeholder:text-[var(--client-text-muted)] ${bordaDoCampo}`}
        />
        <button
          type="button"
          onClick={aoEscanear}
          disabled={!podeEscanear}
          title={podeEscanear ? "Escanear QR Code da comanda" : "Informe a mesa e adicione itens"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] text-[var(--client-primary-active)] transition hover:bg-[var(--client-primary-border)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <QrCode
            aria-hidden="true"
            size={18}
          />
        </button>
      </div>
      {valida && (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[var(--client-success)]">
          <CheckCircle2 aria-hidden="true" size={13} /> Comanda válida: {codigo}
        </p>
      )}
    </div>
  );
}

export function IdentificacaoDoPedido({
  mesaSelecionada, tableNumber, dadosCompletos, onTrocarMesa, customerName, setCustomerName,
  commandCode, comandaValida, onAbrirScanner, podeEscanear, lojaInfo,
}) {
  return (
    <div
      className="shrink-0 space-y-3 border-b border-[var(--client-border)] px-4 py-3.5"
    >
      <CampoDaMesa rotulo={rotuloDaMesa({ mesaSelecionada, dadosCompletos, tableNumber })} onTrocarMesa={onTrocarMesa} />
      <CampoDoCliente valor={customerName} aoMudar={setCustomerName} />
      <CampoDaComanda
        codigo={commandCode}
        valida={comandaValida}
        prefixo={lojaInfo?.prefixo}
        podeEscanear={podeEscanear}
        aoEscanear={onAbrirScanner}
      />
    </div>
  );
}
