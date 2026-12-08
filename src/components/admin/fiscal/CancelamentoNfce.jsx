import CancelamentoNota from "./CancelamentoNota";
import { REGRAS_NFCE } from "./regrasCancelamentoNfce";

export default function CancelamentoNfce({ supabase, lojaInfo }) {
  return <CancelamentoNota supabase={supabase} lojaInfo={lojaInfo} regras={REGRAS_NFCE} />;
}
