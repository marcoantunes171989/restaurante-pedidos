import IfoodNoFluxo from "./IfoodNoFluxoSobDemanda.jsx";
import { supabase } from "../../lib/supabase";
import { ehDominioProducao } from "../../lib/ehDominioProducao.js";

// Bloco dos pedidos do iFood no Caixa ("caixa") e na Central de Pedidos ("pedidos"). Fora de produção
// enquanto a migration 345 for só de HML. A tela acrescenta a busca e o filtro dela.
export default function BlocoDoIfood({ lojaId, produtos = [], ...props }) {
  if (ehDominioProducao() || lojaId == null) return null;
  const daLoja = produtos.filter((p) => p.lojaId == null || p.lojaId === lojaId);
  return <IfoodNoFluxo key={lojaId} lojaId={lojaId} supabase={supabase} produtos={daLoja} {...props} />;
}
