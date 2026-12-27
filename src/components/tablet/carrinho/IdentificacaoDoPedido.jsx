import { CheckCircle2, QrCode, X } from "lucide-react";
import { CLASSE_ROTULO_DE_CAMPO, rotuloDaMesa } from "./estiloCarrinho";

const CLASSE_BOTAO_DE_APOIO =
  "flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--client-border)] bg-[var(--client-surface)] px-3 text-sm font-semibold text-[var(--client-text-primary)] transition hover:bg-[var(--client-background-soft)]";

// Título e mesa na mesma linha: sobra altura para o que importa, os itens.
export function TopoDoCarrinho({ mesaSelecionada, tableNumber, dadosCompletos, onTrocarMesa, aoFechar }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-[var(--client-border)] px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-[var(--client-text-primary)]">Seu pedido</p>
        <p className="pp-cabe text-[13px] text-[var(--client-text-secondary)]">{rotuloDaMesa({ mesaSelecionada, dadosCompletos, tableNumber })}</p>
      </div>
      <button type="button" onClick={onTrocarMesa} className={CLASSE_BOTAO_DE_APOIO}>Trocar mesa</button>
      {aoFechar && (
        <button type="button" onClick={aoFechar} aria-label="Fechar carrinho" className={`${CLASSE_BOTAO_DE_APOIO} w-11 !px-0`}>
          <X aria-hidden="true" size={18} />
        </button>
      )}
    </div>
  );
}

function CampoDoCliente({ valor, aoMudar }) {
  return (
    <label className="block">
      <span className={CLASSE_ROTULO_DE_CAMPO}>Seu nome (opcional)</span>
      <input
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        placeholder="Como devemos chamar você?"
        className="min-h-11 w-full rounded-xl border border-[var(--client-border)] bg-[var(--client-surface)] px-3 text-sm text-[var(--client-text-primary)] outline-none transition placeholder:text-[var(--client-text-muted)] focus:border-[var(--client-primary)] focus:ring-2 focus:ring-[var(--client-focus-primary)]"
      />
    </label>
  );
}

// Só aparece com a comanda já lida: antes disso, quem lê é o botão principal
// ("Escanear comanda e enviar pedido"), sem repetir a mesma ação em dois lugares.
function ComandaLida({ codigo, podeEscanear, aoEscanear }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--client-success-border)] bg-[var(--client-success-soft)] py-1.5 pl-3 pr-1.5">
      <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--client-success)]">
        <CheckCircle2 aria-hidden="true" size={16} className="shrink-0" /> <span className="pp-cabe">Comanda {codigo}</span>
      </p>
      <button type="button" onClick={aoEscanear} disabled={!podeEscanear} aria-label="Ler outra comanda" className={`${CLASSE_BOTAO_DE_APOIO} disabled:cursor-not-allowed disabled:opacity-50`}>
        <QrCode aria-hidden="true" size={16} /> Trocar
      </button>
    </div>
  );
}

export function IdentificacaoDoPedido({ customerName, setCustomerName, commandCode, comandaValida, onAbrirScanner, podeEscanear }) {
  return (
    <div className="space-y-2.5 pt-1">
      <CampoDoCliente valor={customerName} aoMudar={setCustomerName} />
      {comandaValida && <ComandaLida codigo={commandCode} podeEscanear={podeEscanear} aoEscanear={onAbrirScanner} />}
    </div>
  );
}
