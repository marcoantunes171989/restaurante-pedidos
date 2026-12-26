import { Janela } from "../../components/caixa/ui.jsx";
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
    <div className="contents" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela titulo="Cancelar NFC-e" testid="modal-cancelar-nfce" camada="z-[125]" tamanho="lg" rodape={null} onFechar={onFechar}>
        <CancelamentoNota supabase={supabase} lojaInfo={lojaInfo} regras={REGRAS_NFCE_CAIXA} onCancelada={onCancelada} />
      </Janela>
    </div>
  );
}
