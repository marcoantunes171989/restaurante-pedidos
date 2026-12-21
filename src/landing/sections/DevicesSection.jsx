import { Smartphone, Tablet, Laptop, ChefHat } from "lucide-react";
import { DISPOSITIVOS, TELAS } from "../content";
import { LegendaTelaReal, MolduraCelular, MolduraTablet, Reveal, SectionHeading } from "../ui";

const ICONES = { smartphone: Smartphone, tablet: Tablet, laptop: Laptop, chefHat: ChefHat };

const LARGURA_TABLET = "w-[72%] shrink-0 snap-center sm:w-[38%]";
const LARGURA_CELULAR = "w-[44%] shrink-0 snap-center sm:w-[20%]";

// Capturas reais (dados de demonstração) exibidas lado a lado ou em carrossel.
const VITRINE = [
  { legenda: "Cardápio na mesa", tela: TELAS.cardapioTablet, Moldura: MolduraTablet, largura: LARGURA_TABLET },
  { legenda: "Cozinha", tela: TELAS.cozinha, Moldura: MolduraTablet, largura: LARGURA_TABLET },
  { legenda: "Central no celular", tela: TELAS.central, Moldura: MolduraCelular, largura: LARGURA_CELULAR },
];

function Dispositivo({ icon, label, detalhe }) {
  const Icone = ICONES[icon] ?? Smartphone;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-[#012E46]/10 bg-white px-4 py-3.5 shadow-[0_8px_24px_-18px_rgba(1,46,70,0.35)]">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.06] text-[#012E46]">
        <Icone className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-bold text-[#012E46]">{label}</span>
        <span className="mt-0.5 block text-xs text-[#012E46]/65">{detalhe}</span>
      </span>
    </li>
  );
}

// Celular: carrossel com uma tela grande por vez. A partir de sm: as três juntas.
function VitrineDeTelas() {
  return (
    <ul
      aria-label="Telas reais em tablet e celular"
      className="-mx-5 flex snap-x snap-mandatory items-end gap-4 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:gap-[3%] sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden"
    >
      {VITRINE.map(({ legenda, tela, Moldura, largura }) => (
        <li key={legenda} className={largura}>
          <Moldura src={tela.src} alt={tela.alt} />
          <p className="mt-3 text-center text-xs font-semibold text-[#012E46]/75">{legenda}</p>
        </li>
      ))}
    </ul>
  );
}

function TextoDosDispositivos() {
  const { badge, titulo, tituloAccent, desc, itens } = DISPOSITIVOS;
  return (
    <div>
      <SectionHeading align="left" badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />
      <Reveal
        delay={100}
      >
        <ul className="mt-9 grid gap-3 sm:grid-cols-2">
          {itens.map((dispositivo) => (
            <Dispositivo key={dispositivo.label} {...dispositivo} />
          ))}
        </ul>
      </Reveal>
    </div>
  );
}

function CapturasDosDispositivos() {
  return (
    <Reveal delay={120} className="min-w-0">
      <VitrineDeTelas />
      <p className="mt-1 text-center text-xs font-semibold text-[#F38525] sm:hidden" aria-hidden="true">Deslize para ver as telas →</p>
      <LegendaTelaReal className="mt-3 text-center lg:text-right" />
    </Reveal>
  );
}

export default function DevicesSection() {
  return (
    <section id="dispositivos" className="section scroll-mt-24 bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:px-8">
        <TextoDosDispositivos />
        <CapturasDosDispositivos />
      </div>
    </section>
  );
}
