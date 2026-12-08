import { X } from "lucide-react";
import CancelamentoNota from "../../components/admin/fiscal/CancelamentoNota";
import { REGRAS_NFCE_CAIXA } from "../../components/admin/fiscal/regrasCancelamentoNfce";

// ════════════════════════════════════════════════════════════════════════
//  Cancelar NFC-e pelo próprio caixa (migration 304, decisão do usuário em
//  07/12/2026). Mesma tela e mesmas regras do administrador (só NFC-e normal,
//  autorizada há menos de 30 min, mercadoria não saiu, motivo de 15+ letras),
//  mais o PIN do supervisor / fiscal de caixa — conferido no servidor antes
//  de ir à SEFAZ. O administrador continua com a tela completa no painel.
// ════════════════════════════════════════════════════════════════════════
export default function PdvCancelarNfce({ supabase, lojaInfo, onCancelada, onFechar }) {
  return (
    <div className="fixed inset-0 z-[125] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onFechar}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <div role="dialog" aria-modal="true" aria-label="Cancelar NFC-e" data-testid="modal-cancelar-nfce" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="flex items-center justify-end border-b border-[var(--pp-border)] px-4 py-2">
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-9 w-9 place-items-center rounded-lg text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          <CancelamentoNota supabase={supabase} lojaInfo={lojaInfo} regras={REGRAS_NFCE_CAIXA} onCancelada={onCancelada} />
        </div>
      </div>
    </div>
  );
}
