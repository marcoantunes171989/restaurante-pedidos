import CancelamentoNota from "./CancelamentoNota";
import { REGRAS_NFCE } from "./regrasCancelamentoNfce";

/** Tela de cancelamento da NFC-e: a tela comum com as regras da NFC-e. */
export default function CancelamentoNfce({ supabase, lojaInfo }) {
  return <CancelamentoNota supabase={supabase} lojaInfo={lojaInfo} regras={REGRAS_NFCE} />;
}
