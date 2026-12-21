import { useState as useEstado } from "react";
import { linkWhatsappConsultor } from "../../config/contato.js";
import { NOME_SISTEMA, CTA_FINAL } from "../content";
import { LINK_EM_NOVA_ABA } from "../atributosDeLink.js";
import { Botao, Reveal } from "../ui";
import { LeadForm } from "../components/LeadForm.jsx";

const { ctaPrimario: TEXTO_DO_BOTAO, ctaSecundario: TEXTO_DO_LINK } = CTA_FINAL;

const ESTILO_DO_BRILHO = { background: "radial-gradient(closest-side, rgba(243,133,37,0.35), transparent)" };
const CLASSES_DO_BRILHO = "pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-full opacity-30 blur-3xl";
const CLASSES_DO_LINK_DO_WHATSAPP =
  "inline-flex min-h-[44px] items-center text-sm font-semibold text-white/85 underline decoration-white/35 underline-offset-4 transition hover:text-white hover:decoration-white";
const CLASSES_DA_SECAO = "section relative scroll-mt-24 overflow-hidden bg-[#012E46] text-white";

// Mancha laranja desfocada no canto, apenas decorativa.
const BrilhoDeFundo = () => <div aria-hidden="true" className={CLASSES_DO_BRILHO} style={ESTILO_DO_BRILHO} />;

// Dois caminhos: abrir o formulário ou ir direto ao WhatsApp.
function Convites({ onAgendar }) {
  const linkDoWhatsapp = linkWhatsappConsultor(`Olá! Gostaria de agendar uma demonstração do ${NOME_SISTEMA}.`);
  return (
    <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
      <Botao variant="primary" showArrow onClick={onAgendar} className="!uppercase !tracking-[0.08em]">
        {TEXTO_DO_BOTAO}
      </Botao>
      <a href={linkDoWhatsapp} {...LINK_EM_NOVA_ABA} className={CLASSES_DO_LINK_DO_WHATSAPP}>
        {TEXTO_DO_LINK}
      </a>
    </div>
  );
}

function ChamadaFinal({ onAgendar }) {
  const { titulo, tituloAccent, desc } = CTA_FINAL;
  return (
    <div className="relative mx-auto max-w-3xl px-5 text-center lg:px-8">
      <Reveal as="div">
        <h2 className="pp-landing-display text-[clamp(1.85rem,1.2rem+2.2vw,2.75rem)] leading-[1.05] tracking-[0.02em]">
          {titulo} <span className="text-[#F38525]">{tituloAccent}</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-white/80">{desc}</p>
        <Convites onAgendar={onAgendar} />
      </Reveal>
    </div>
  );
}

export default function FinalCTA() {
  const [aberto, setAberto] = useEstado(false);
  const abrirFormulario = () => setAberto(true);
  const fecharFormulario = () => setAberto(false);

  const secao = (
    <section id="contato" className={CLASSES_DA_SECAO}>
      <BrilhoDeFundo />
      <ChamadaFinal onAgendar={abrirFormulario} />
      <LeadForm aberto={aberto} onFechar={fecharFormulario} />
    </section>
  );
  return secao;
}
