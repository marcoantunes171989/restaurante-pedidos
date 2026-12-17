import { MessageCircle } from "lucide-react";
import { NOME_SISTEMA } from "./content";
import { linkWhatsappConsultor } from "../config/contato";

import LandingHeader from "./sections/LandingHeader";
import HeroSection from "./sections/HeroSection";
import SolutionsSection from "./sections/SolutionsSection";
import FiscalSection from "./sections/FiscalSection";
import ProductFlowSection from "./sections/ProductFlowSection";
import OperationOverviewSection from "./sections/OperationOverviewSection";
import CapabilitiesSection from "./sections/CapabilitiesSection";
import GettingStartedSection from "./sections/GettingStartedSection";
import ExperienceByRoleSection from "./sections/ExperienceByRoleSection";
import DevicesSection from "./sections/DevicesSection";
import BenefitsSection from "./sections/BenefitsSection";
import SegmentsSection from "./sections/SegmentsSection";
import PlanosSection from "./sections/PlanosSection";
import FAQSection from "./sections/FAQSection";
import FinalCTA from "./sections/FinalCTA";
import LandingFooter from "./sections/LandingFooter";
import { useLandingAnalytics } from "./useLandingAnalytics";
import PopupNovidades from "./components/PopupNovidades";

// Ordem das seções, de cima para baixo (lista fixa, sem propriedades).
const SECOES = [
  HeroSection,
  SolutionsSection,
  FiscalSection,
  OperationOverviewSection,
  ProductFlowSection,
  BenefitsSection,
  ExperienceByRoleSection,
  CapabilitiesSection,
  DevicesSection,
  SegmentsSection,
  GettingStartedSection,
  PlanosSection,
  FAQSection,
  FinalCTA,
];

// Botão fixo no canto, com o anel pulsando atrás.
function WhatsappFlutuante() {
  const demonstracao = linkWhatsappConsultor(`Olá! Tenho interesse no ${NOME_SISTEMA} e gostaria de uma demonstração.`);
  return (
    <a
      href={demonstracao}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Falar no WhatsApp"
      className="group fixed bottom-5 right-5 z-[60] flex items-center gap-2 rounded-full bg-[#10B981] px-4 py-3.5 font-bold text-white shadow-2xl shadow-[#10B981]/30 transition hover:bg-[#0D9668] active:scale-95"
    >
      <span className="pp-pulse-ring absolute inline-flex h-full w-full rounded-full bg-[#10B981]" />
      <MessageCircle className="relative h-6 w-6 fill-white stroke-white" />
      <span className="relative hidden pr-1 text-sm sm:inline">Fale no WhatsApp</span>
    </a>
  );
}

/** Página institucional do Pedido Prime, aberta na raiz do site. */
export default function LandingPage({ navigate }) {
  useLandingAnalytics();
  const entrar = () => (navigate ? navigate("/login") : (window.location.href = "/login"));

  return (
    <div className="pp-landing min-h-screen overflow-x-hidden bg-white font-sans text-[#012E46] antialiased">
      <LandingHeader onEntrar={entrar} transparente />
      <main>
        {SECOES.map((Secao, posicao) => (
          <Secao key={posicao} />
        ))}
      </main>
      <LandingFooter onEntrar={entrar} />
      <PopupNovidades />
      <WhatsappFlutuante />
    </div>
  );
}
