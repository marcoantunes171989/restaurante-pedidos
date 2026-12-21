import { Zap, TrendingDown, TrendingUp, LineChart } from "lucide-react";
import { BENEFICIOS, TELAS } from "../content";
import { CardTitle, LegendaTelaReal, MolduraComputador, Reveal, SectionHeading } from "../ui";

const ICONES = { zap: Zap, trendingDown: TrendingDown, trendingUp: TrendingUp, lineChart: LineChart };

const CLASSE_DA_SECAO = "section scroll-mt-24 bg-[#012E46] text-white";

function Beneficio({ icon, titulo, desc, atraso }) {
  const Icone = ICONES[icon] ?? Zap;
  return (
    <Reveal as="li" className="flex gap-4" delay={atraso}>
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
  const captura = TELAS.dashboard;
  return (
    <Reveal className="order-2 lg:order-1">
      <MolduraComputador src={captura.src} alt={captura.alt} />
      <LegendaTelaReal claro className="mt-4 text-center" />
    </Reveal>
  );
}

function TextoDosBeneficios() {
  const { eyebrow, titulo, tituloAccent, desc, itens } = BENEFICIOS;
  return (
    <div className="order-1 lg:order-2">
      <SectionHeading badge={eyebrow} titulo={titulo} tituloAccent={tituloAccent} desc={desc} align="left" claro />
      <ul className="mt-10 space-y-6">
        {itens.map((item, indice) => (
          <Beneficio key={item.titulo} {...item} atraso={indice * 70} />
        ))}
      </ul>
    </div>
  );
}

// Computador: captura à esquerda e texto à direita. Celular: o texto aparece antes da captura.
export default function BenefitsSection() {
  return (
    <section id="beneficios" className={CLASSE_DA_SECAO}>
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 lg:grid-cols-2 lg:gap-14 lg:px-8">
        <CapturaDoPainel />
        <TextoDosBeneficios />
      </div>
    </section>
  );
}
