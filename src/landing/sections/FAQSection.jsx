import { ChevronDown as SetaParaBaixo, MessageCircle as IconeMensagem } from "lucide-react";
import { useState as useEstado } from "react";
import { Botao, Reveal, SectionHeading } from "../ui.jsx";
import { FAQ, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const CLASSES_DA_SECAO = "section scroll-mt-24 bg-white";
const CLASSES_DA_GRADE = "mx-auto grid max-w-7xl gap-10 px-5 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-8";
const CLASSES_DA_LISTA = "divide-y divide-[#012E46]/10 border-y border-[#012E46]/10";
const CLASSES_DO_BOTAO_DA_PERGUNTA =
  "flex w-full items-center justify-between gap-5 py-5 text-left text-base font-bold text-[#012E46]";

// Só uma pergunta fica aberta por vez; clicar na que está aberta fecha todas.
function Pergunta({ item, posicao, aberta, onAlternar }) {
  const { pergunta, resposta } = item;
  const idDoPainel = `faq-resposta-${posicao}`;
  const giroDaSeta = aberta ? "rotate-180" : "";
  return (
    <div>
      <button
        type="button"
        onClick={onAlternar}
        aria-expanded={aberta}
        aria-controls={idDoPainel}
        className={CLASSES_DO_BOTAO_DA_PERGUNTA}
      >
        <span>{pergunta}</span>
        <SetaParaBaixo className={`h-5 w-5 shrink-0 text-[#F38525] transition-transform ${giroDaSeta}`} aria-hidden="true" />
      </button>
      <div id={idDoPainel} hidden={!aberta} className="pb-5 pr-10 text-sm leading-6 text-[#012E46]/70">
        {resposta}
      </div>
    </div>
  );
}

function ChamadaParaConsultor() {
  const linkDaDuvida = linkWhatsappConsultor(`Olá! Tenho uma dúvida sobre o ${NOME_SISTEMA}.`);
  const chamada = (
    <Reveal delay={80} className="mt-7">
      <Botao variant="navy" href={linkDaDuvida}>
        <IconeMensagem className="h-4 w-4" aria-hidden="true" /> Falar com um consultor
      </Botao>
    </Reveal>
  );
  return chamada;
}

const FAQSection = () => {
  const [indiceAberto, setIndiceAberto] = useEstado(0);
  const alternar = (posicao) => setIndiceAberto(indiceAberto === posicao ? -1 : posicao);

  const perguntas = FAQ.itens.map((item, posicao) => (
    <Pergunta
      key={item.pergunta}
      item={item}
      posicao={posicao}
      aberta={indiceAberto === posicao}
      onAlternar={() => alternar(posicao)}
    />
  ));

  const colunaDoCabecalho = <div>
    <SectionHeading align="left" badge={FAQ.badge} titulo={FAQ.titulo} tituloAccent={FAQ.tituloAccent} desc={FAQ.desc} />
    <ChamadaParaConsultor />
  </div>;
  const secao = (
    <section id="faq" className={CLASSES_DA_SECAO}>
      <div className={CLASSES_DA_GRADE}>
        {colunaDoCabecalho}
        <Reveal className={CLASSES_DA_LISTA} as="div">{perguntas}</Reveal>
      </div>
    </section>
  );
  return secao;
};

export default FAQSection;
