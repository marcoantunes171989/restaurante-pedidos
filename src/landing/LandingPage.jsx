import { MessageCircle } from "lucide-react";
import { NOME_SISTEMA } from "./content.js";
import { useLandingAnalytics } from "./useLandingAnalytics";
import { linkWhatsappConsultor } from "../config/contato.js";
import PopupNovidades from "./components/PopupNovidades";

import LandingHeader from "./sections/LandingHeader.jsx";
import HeroSection from "./sections/HeroSection.jsx";
import SolutionsSection from "./sections/SolutionsSection.jsx";
import FiscalSection from "./sections/FiscalSection";
import OperationOverviewSection from "./sections/OperationOverviewSection.jsx";
import ProductFlowSection from "./sections/ProductFlowSection";
import BenefitsSection from "./sections/BenefitsSection";
import ExperienceByRoleSection from "./sections/ExperienceByRoleSection.jsx";
import CapabilitiesSection from "./sections/CapabilitiesSection";
import DevicesSection from "./sections/DevicesSection.jsx";
import SegmentsSection from "./sections/SegmentsSection.jsx";
import GettingStartedSection from "./sections/GettingStartedSection";
import PlanosSection from "./sections/PlanosSection.jsx";
import FAQSection from "./sections/FAQSection.jsx";
import FinalCTA from "./sections/FinalCTA.jsx";
import LandingFooter from "./sections/LandingFooter.jsx";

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

const MENSAGEM_DO_BOTAO_FLUTUANTE = `Olá! Tenho interesse no ${NOME_SISTEMA} e gostaria de uma demonstração.`;

// Botão fixo no canto, com o anel pulsando atrás.
function WhatsappFlutuante() {
  const demonstracao = linkWhatsappConsultor(MENSAGEM_DO_BOTAO_FLUTUANTE);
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

// Ir para o login: pela rota da SPA quando houver, senão recarregando a página.
function irParaLogin(navigate) {
  if (navigate) navigate("/login");
  else window.location.href = "/login";
}

// Miolo da página: as seções na ordem de SECOES.
function CorpoDaPagina() {
  return (
    <main>
      {SECOES.map((Secao, posicao) => (
        <Secao key={posicao} />
      ))}
    </main>
  );
}

// Peças fixas por cima do conteúdo: aviso de novidades e atalho do WhatsApp.
function CamadaFlutuante() {
  return (
    <>
      <PopupNovidades />
      <WhatsappFlutuante />
    </>
  );
}

const CLASSE_DA_PAGINA = "pp-landing min-h-screen overflow-x-hidden bg-white font-sans text-[#012E46] antialiased";

/** Página institucional do Pedido Prime, aberta na raiz do site. */
export default function LandingPage({ navigate }) {
  useLandingAnalytics();
  const entrar = () => irParaLogin(navigate);

  return (
    <div className={CLASSE_DA_PAGINA}>
      <LandingHeader onEntrar={entrar} transparente />
      <CorpoDaPagina />
      <LandingFooter onEntrar={entrar} />
      <CamadaFlutuante />
    </div>
  );
}
