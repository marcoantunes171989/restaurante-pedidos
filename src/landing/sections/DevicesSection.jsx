import { ChefHat, Laptop, Smartphone, Tablet } from "lucide-react";
import { LegendaTelaReal, MolduraCelular, MolduraTablet, Reveal, SectionHeading } from "../ui";
import { DISPOSITIVOS, TELAS } from "../content";

const ICONS = {
  smartphone: Smartphone,
  tablet: Tablet,
  laptop: Laptop,
  chefHat: ChefHat,
};

/**
 * Dispositivos — capturas REAIS das telas atuais (dados de demonstração)
 * em molduras de computador, tablet e celular.
 */
export default function DevicesSection() {
  return (
    <section id="dispositivos" className="section scroll-mt-24 bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:px-8">
        <div>
          <SectionHeading
            align="left"
            badge={DISPOSITIVOS.badge}
            titulo={DISPOSITIVOS.titulo}
            tituloAccent={DISPOSITIVOS.tituloAccent}
            desc={DISPOSITIVOS.desc}
          />
          <Reveal delay={100}>
            <ul className="mt-9 grid gap-3 sm:grid-cols-2">
              {DISPOSITIVOS.itens.map((item) => {
                const Icon = ICONS[item.icon] || Smartphone;
                return (
                  <li
                    key={item.label}
                    className="flex items-center gap-3 rounded-2xl border border-[#012E46]/10 bg-white px-4 py-3.5 shadow-[0_8px_24px_-18px_rgba(1,46,70,0.35)]"
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.06] text-[#012E46]">
                      <Icon className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />
                    </span>
                    <span className="leading-tight">
                      <span className="block text-sm font-bold text-[#012E46]">{item.label}</span>
                      <span className="mt-0.5 block text-xs text-[#012E46]/65">{item.detalhe}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </div>

        <Reveal delay={120} className="min-w-0">
          {/* Celular: carrossel deslizante (uma tela grande por vez). A partir de sm: as três lado a lado. */}
          <ul
            aria-label="Telas reais em tablet e celular"
            className="-mx-5 flex snap-x snap-mandatory items-end gap-4 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:gap-[3%] sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden"
          >
            <li className="w-[72%] shrink-0 snap-center sm:w-[38%]">
              <MolduraTablet src={TELAS.cardapioTablet.src} alt={TELAS.cardapioTablet.alt} />
              <p className="mt-3 text-center text-xs font-semibold text-[#012E46]/75">Cardápio na mesa</p>
            </li>
            <li className="w-[72%] shrink-0 snap-center sm:w-[38%]">
              <MolduraTablet src={TELAS.cozinha.src} alt={TELAS.cozinha.alt} />
              <p className="mt-3 text-center text-xs font-semibold text-[#012E46]/75">Cozinha</p>
            </li>
            <li className="w-[44%] shrink-0 snap-center sm:w-[20%]">
              <MolduraCelular src={TELAS.central.src} alt={TELAS.central.alt} />
              <p className="mt-3 text-center text-xs font-semibold text-[#012E46]/75">Central no celular</p>
            </li>
          </ul>
          <p className="mt-1 text-center text-xs font-semibold text-[#F38525] sm:hidden" aria-hidden="true">Deslize para ver as telas →</p>
          <LegendaTelaReal className="mt-3 text-center lg:text-right" />
        </Reveal>
      </div>
    </section>
  );
}
