import CancelamentoNota from "./CancelamentoNota";
import { REGRAS_NFCE } from "./regrasCancelamentoNfce";

/** Cancelamento de NFC-e: reaproveita a tela comum de cancelamento, com as regras da NFC-e. */
export default function CancelamentoNfce({ supabase, lojaInfo }) {
  return <CancelamentoNota supabase={supabase} lojaInfo={lojaInfo} regras={REGRAS_NFCE} />;
}
