import { Zap, TrendingDown, TrendingUp, LineChart } from "lucide-react";
import { BENEFICIOS, TELAS } from "../content";
import { CardTitle, LegendaTelaReal, MolduraComputador, Reveal, SectionHeading } from "../ui";

const ICONES = { zap: Zap, trendingDown: TrendingDown, trendingUp: TrendingUp, lineChart: LineChart };

function Beneficio({ icon, titulo, desc, atraso }) {
  const Icone = ICONES[icon] ?? Zap;
  return (
    <Reveal as="li" delay={atraso} className="flex gap-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#F38525] text-[#012E46] shadow-[0_8px_22px_-8px_rgba(243,133,37,0.65)]">
        <Icone className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="pt-0.5">
        <CardTitle claro>{titulo}</CardTitle>
        <p className="mt-1 text-sm leading-6 text-white/75">{desc}</p>
      </div>
    </Reveal>
  );
}

function CapturaDoPainel() {
  const { src, alt } = TELAS.dashboard;
  return (
    <Reveal className="order-2 lg:order-1">
      <MolduraComputador src={src} alt={alt} />
      <LegendaTelaReal claro className="mt-4 text-center" />
    </Reveal>
  );
}

function TextoDosBeneficios() {
  const { eyebrow, titulo, tituloAccent, desc, itens } = BENEFICIOS;
  return (
    <div className="order-1 lg:order-2">
      <SectionHeading align="left" claro badge={eyebrow} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />
      <ul className="mt-10 space-y-6">
        {itens.map((item, indice) => (
          <Beneficio key={item.titulo} {...item} atraso={indice * 70} />
        ))}
      </ul>
    </div>
  );
}

// No computador a tela fica à esquerda; no celular o texto vem primeiro.
export default function BenefitsSection() {
  return (
    <section className="bg-[#012E46] scroll-mt-24 section text-white" id="beneficios">
      <div className="gap-10 grid items-center lg:gap-14 lg:grid-cols-2 lg:px-8 max-w-7xl mx-auto px-5">
        <CapturaDoPainel />
        <TextoDosBeneficios />
      </div>
    </section>
  );
}
