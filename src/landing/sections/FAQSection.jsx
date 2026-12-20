import { useState } from "react";
import { ChevronDown, MessageCircle } from "lucide-react";
import { Botao, Reveal, SectionHeading } from "../ui.jsx";
import { FAQ, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const BOTAO_DA_PERGUNTA =
  "flex w-full items-center justify-between gap-5 py-5 text-left text-base font-bold text-[#012E46]";

// Uma pergunta por vez fica aberta; clicar na aberta fecha todas.
function Pergunta({ item, posicao, aberta, onAlternar }) {
  const idDaResposta = `faq-resposta-${posicao}`;
  return (
    <div>
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={aberta}
        aria-controls={idDaResposta}
        className={BOTAO_DA_PERGUNTA}
      >
        <span>{item.pergunta}</span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#F38525] transition-transform ${aberta ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      <div id={idDaResposta} hidden={!aberta} className="pb-5 pr-10 text-sm leading-6 text-[#012E46]/70">
        {item.resposta}
      </div>
    </div>
  );
}

function ChamadaParaConsultor() {
  const duvida = linkWhatsappConsultor(`Olá! Tenho uma dúvida sobre o ${NOME_SISTEMA}.`);
  return (
    <Reveal delay={80} className="mt-7">
      <Botao variant="navy" href={duvida}>
        <MessageCircle className="h-4 w-4" aria-hidden="true" /> Falar com um consultor
      </Botao>
    </Reveal>
  );
}

export default function FAQSection() {
  const [perguntaAberta, setPerguntaAberta] = useState(0);
  const alternar = (posicao) => setPerguntaAberta(perguntaAberta === posicao ? -1 : posicao);

  return (
    <section id="faq" className="section scroll-mt-24 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-8">
        <div>
          <SectionHeading align="left" badge={FAQ.badge} titulo={FAQ.titulo} tituloAccent={FAQ.tituloAccent} desc={FAQ.desc} />
          <ChamadaParaConsultor />
        </div>
        <Reveal as="div" className="divide-y divide-[#012E46]/10 border-y border-[#012E46]/10">
          {FAQ.itens.map((item, posicao) => (
            <Pergunta
              key={item.pergunta}
              item={item}
              posicao={posicao}
              aberta={perguntaAberta === posicao}
              onAlternar={() => alternar(posicao)}
            />
          ))}
        </Reveal>
      </div>
    </section>
  );
}
