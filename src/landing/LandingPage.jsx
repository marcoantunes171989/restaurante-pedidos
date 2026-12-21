import { MessageCircle as IconeWhatsapp } from "lucide-react";
import { linkWhatsappConsultor } from "../config/contato.js";
import { LINK_EM_NOVA_ABA } from "./atributosDeLink.js";
import { NOME_SISTEMA } from "./content.js";
import { useLandingAnalytics as useMedicaoDaVisita } from "./useLandingAnalytics";
import AnuncioDeNovidades from "./components/PopupNovidades";

import Beneficios from "./sections/BenefitsSection";
import Recursos from "./sections/CapabilitiesSection";
import DevicesSection from "./sections/DevicesSection.jsx";
import ExperienceByRoleSection from "./sections/ExperienceByRoleSection.jsx";
import FAQSection from "./sections/FAQSection.jsx";
import FinalCTA from "./sections/FinalCTA.jsx";
import FiscalSection from "./sections/FiscalSection";
import GettingStartedSection from "./sections/GettingStartedSection";
import HeroSection from "./sections/HeroSection.jsx";
import RodapeDaLanding from "./sections/LandingFooter.jsx";
import LandingHeader from "./sections/LandingHeader.jsx";
import OperationOverviewSection from "./sections/OperationOverviewSection.jsx";
import PlanosSection from "./sections/PlanosSection.jsx";
import FluxoDoProduto from "./sections/ProductFlowSection";
import SegmentsSection from "./sections/SegmentsSection.jsx";
import SolutionsSection from "./sections/SolutionsSection.jsx";

// Seções na ordem em que aparecem, do topo ao fim (lista fixa, sem propriedades).
const SECOES_EM_ORDEM = [
  HeroSection,
  SolutionsSection,
  FiscalSection,
  OperationOverviewSection,
  FluxoDoProduto,
  Beneficios,
  ExperienceByRoleSection,
  Recursos,
  DevicesSection,
  SegmentsSection,
  GettingStartedSection,
  PlanosSection,
  FAQSection,
  FinalCTA,
];

const TEXTO_DO_ATALHO_WHATSAPP = `Olá! Tenho interesse no ${NOME_SISTEMA} e gostaria de uma demonstração.`;

const CLASSES_DO_ATALHO =
  "group fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-full bg-[#10B981] px-4 py-3.5 font-bold text-white shadow-2xl shadow-[#10B981]/30 transition hover:bg-[#0D9668] active:scale-95";
const CLASSES_DO_ANEL = "pp-pulse-ring absolute inline-flex h-full w-full rounded-full bg-[#10B981]";
const ROTULO_DO_ATALHO = "Fale no WhatsApp";

// Atalho fixo no canto da tela, com um anel pulsando por trás.
function WhatsappFlutuante() {
  const linkDaDemonstracao = linkWhatsappConsultor(TEXTO_DO_ATALHO_WHATSAPP);
  const atalho = (
    <a href={linkDaDemonstracao} {...LINK_EM_NOVA_ABA} aria-label="Falar no WhatsApp" className={CLASSES_DO_ATALHO}>
      <span className={CLASSES_DO_ANEL} />
      <IconeWhatsapp className="relative h-6 w-6 fill-white stroke-white" />
      <span className="relative hidden pr-1 text-sm sm:inline">{ROTULO_DO_ATALHO}</span>
    </a>
  );
  return atalho;
}

// Leva ao login pela rota da SPA quando existe; sem ela, recarrega a página.
function irParaLogin(navigate) {
  if (!navigate) {
    window.location.href = "/login";
    return;
  }
  navigate("/login");
}

// Conteúdo principal: as seções em sequência, conforme SECOES_EM_ORDEM.
function CorpoDaPagina() {
  const secoes = SECOES_EM_ORDEM.map((Secao, indice) => <Secao key={indice} />);
  return <main>{secoes}</main>;
}

// Elementos fixos acima do conteúdo: aviso de novidades e atalho do WhatsApp.
function CamadaFlutuante() {
  return (
    <>
      <AnuncioDeNovidades />
      <WhatsappFlutuante />
    </>
  );
}

const CLASSES_DA_PAGINA = "pp-landing min-h-screen overflow-x-hidden bg-white font-sans text-[#012E46] antialiased";

/** Página institucional do Pedido Prime, servida na raiz do site. */
export default function LandingPage({ navigate }) {
  const entrar = () => irParaLogin(navigate);
  useMedicaoDaVisita();

  return (
    <div className={CLASSES_DA_PAGINA}>
      <LandingHeader transparente onEntrar={entrar} />
      <CorpoDaPagina />
      <RodapeDaLanding onEntrar={entrar} />
      <CamadaFlutuante />
    </div>
  );
}
