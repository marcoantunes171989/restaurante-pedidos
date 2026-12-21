import { Store, Receipt, Activity, Headset } from "lucide-react";
import { METRICAS, SEGMENTOS, TELAS } from "../content";
import { CardTitle, LegendaTelaReal, MolduraCelular, Reveal, SectionHeading } from "../ui";

const ICONES = { store: Store, receipt: Receipt, activity: Activity, headset: Headset };

// As duas telas de celular; a segunda fica um pouco mais alta.
const CELULARES = [
  { tela: TELAS.cardapioCelular, className: "w-[46%]" },
  { tela: TELAS.produtoCelular, className: "w-[46%] -translate-y-8" },
];

function CartaoDeRecurso({ icon, titulo, desc, atraso }) {
  const Icone = ICONES[icon] ?? Store;
  const classeDoCartao = "rounded-2xl border border-[#012E46]/10 bg-white px-4 py-4";
  return (
    <Reveal as="li" delay={atraso} className={classeDoCartao}>
      <span className="inline-flex text-[#F38525]">
        <Icone className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <CardTitle className="mt-2.5 !text-base leading-snug">{titulo}</CardTitle>
      <p className="mt-1 text-xs leading-5 text-[#012E46]/65">{desc}</p>
    </Reveal>
  );
}

function TextoDosSegmentos() {
  const { badge, titulo, desc, tituloAccent } = SEGMENTOS;
  return (
    <div>
      <SectionHeading align="left" badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />

      <ul className="mt-10 grid gap-3 sm:grid-cols-2">
        {METRICAS.itens.map((recurso, indice) => (
          <CartaoDeRecurso key={recurso.titulo} {...recurso} atraso={indice * 55} />
        ))}
      </ul>
    </div>
  );
}

function CelularesDoCardapio() {
  return (
    <Reveal delay={90} className="mx-auto w-full max-w-md">
      <div className="flex items-end justify-center gap-5 pt-8">
        {CELULARES.map(({ tela, className }) => (
          <MolduraCelular key={tela.src} src={tela.src} alt={tela.alt} className={className} />
        ))}
      </div>
      <LegendaTelaReal className="mt-4 text-center" />
    </Reveal>
  );
}

/** Seção com os tipos de negócio atendidos, o que o sistema faz hoje e o cardápio no celular. */
const CLASSE_DA_SECAO = "section scroll-mt-24 overflow-hidden bg-[#EEEEEE]";

export default function SegmentsSection() {
  return (
    <section id="segmentos" className={CLASSE_DA_SECAO}>
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-2 lg:gap-14 lg:px-8">
        <TextoDosSegmentos />
        <CelularesDoCardapio />
      </div>
    </section>
  );
}
