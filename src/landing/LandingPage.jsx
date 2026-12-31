import { useCallback, useState } from "react";
import { LeadForm } from "./components/LeadForm.jsx";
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
  const [formularioAberto, setFormularioAberto] = useState(false);
  const agendar = () => setFormularioAberto(true);
  const fechar = useCallback(() => setFormularioAberto(false), []);
  useLandingAnalytics();

  return (
    <div className="pp-landing lp">
      <Topo navigate={navigate} onAgendar={agendar} />
      <main>
        <ComoFunciona />
        <Recursos />
        <Novidades />
        <NotaFiscal />
        <Negocios />
        <Planos />
        <Comeco />
        <Duvidas />
        <Contato onAgendar={agendar} />
      </main>
      <Rodape navigate={navigate} />
      <BarraDoCelular onAgendar={agendar} />
      <LeadForm aberto={formularioAberto} onFechar={fechar} />
    </div>
  );
}
