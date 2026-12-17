import { useState } from "react";
import { Botao, Reveal } from "../ui";
import { LeadForm } from "../components/LeadForm";
import { CTA_FINAL, NOME_SISTEMA } from "../content";
import { linkWhatsappConsultor } from "../../config/contato";

// Mancha laranja desfocada no canto, só enfeite.
function BrilhoDeFundo() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-full opacity-30 blur-3xl"
      style={{ background: "radial-gradient(closest-side, rgba(243,133,37,0.35), transparent)" }}
    />
  );
}

// Duas saídas: abrir o formulário ou ir direto para o WhatsApp.
function Convites({ onAgendar }) {
  const agendarPeloWhatsapp = linkWhatsappConsultor(`Olá! Gostaria de agendar uma demonstração do ${NOME_SISTEMA}.`);
  return (
    <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
      <Botao variant="primary" showArrow onClick={onAgendar} className="!uppercase !tracking-[0.08em]">
        {CTA_FINAL.ctaPrimario}
      </Botao>
      <a
        href={agendarPeloWhatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] items-center text-sm font-semibold text-white/85 underline decoration-white/35 underline-offset-4 transition hover:text-white hover:decoration-white"
      >
        {CTA_FINAL.ctaSecundario}
      </a>
    </div>
  );
}

export default function FinalCTA() {
  const [formularioAberto, setFormularioAberto] = useState(false);
  const abrirFormulario = () => setFormularioAberto(true);
  const fecharFormulario = () => setFormularioAberto(false);

  return (
    <section id="contato" className="section relative scroll-mt-24 overflow-hidden bg-[#012E46] text-white">
      <BrilhoDeFundo />

      <div className="relative mx-auto max-w-3xl px-5 text-center lg:px-8">
        <Reveal>
          <h2 className="pp-landing-display text-[clamp(1.85rem,1.2rem+2.2vw,2.75rem)] leading-[1.05] tracking-[0.02em]">
            {CTA_FINAL.titulo}{" "}
            <span className="text-[#F38525]">{CTA_FINAL.tituloAccent}</span>
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-white/80">{CTA_FINAL.desc}</p>
          <Convites onAgendar={abrirFormulario} />
        </Reveal>
      </div>

      <LeadForm aberto={formularioAberto} onFechar={fecharFormulario} />
    </section>
  );
}
