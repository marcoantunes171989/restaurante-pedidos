import Canais from "./sections/Canais.jsx";
import ComoFunciona from "./sections/ComoFunciona.jsx";
import { BarraDoCelular, Contato, Rodape } from "./sections/Contato.jsx";
import Duvidas from "./sections/Duvidas.jsx";
import Negocios from "./sections/Negocios.jsx";
import NotaFiscal from "./sections/NotaFiscal.jsx";
import Novidades from "./sections/Novidades.jsx";
import { Comeco, Planos } from "./sections/Planos.jsx";
import Recursos from "./sections/Recursos.jsx";
import Topo from "./sections/Topo.jsx";
import { useLandingAnalytics } from "./useLandingAnalytics";
import "./landing.css";

/** Página institucional do Pedido Prime, servida na raiz do site (docs/dev/landing.md). */
export default function LandingPage({ navigate }) {
  useLandingAnalytics();

  return (
    <div className="pp-landing lp">
      <Topo navigate={navigate} />
      <main>
        <ComoFunciona />
        <Canais />
        <Recursos />
        <Negocios />
        <Novidades />
        <NotaFiscal />
        <Planos />
        <Comeco />
        <Duvidas />
        <Contato />
      </main>
      <Rodape navigate={navigate} />
      <BarraDoCelular />
    </div>
  );
}
