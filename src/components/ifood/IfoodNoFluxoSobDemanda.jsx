// Baixa o bloco do iFood só quando a tela o usa, sem aviso de espera (ele só aparece se houver pedido).
import { Suspense, lazy } from "react";

const IfoodNoFluxo = lazy(() => import("./IfoodNoFluxo.jsx"));

export default function IfoodNoFluxoSobDemanda(props) {
  return (
    <Suspense fallback={null}>
      <IfoodNoFluxo {...props} />
    </Suspense>
  );
}
