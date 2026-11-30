import { Activity, Headset, Receipt, Store } from "lucide-react";
import { CardTitle, LegendaTelaReal, MolduraCelular, Reveal, SectionHeading } from "../ui";
import { METRICAS, SEGMENTOS, TELAS } from "../content";

const METRIC_ICONS = {
  store: Store,
  receipt: Receipt,
  activity: Activity,
  headset: Headset,
};

/** Segmentos atendidos + itens comprovados no código + tela real do cardápio. */
export default function SegmentsSection() {

  return (
    <section id="segmentos" className="section scroll-mt-24 overflow-hidden bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-2 lg:gap-14 lg:px-8">
        <div>
          <SectionHeading
            align="left"
            badge={SEGMENTOS.badge}
            titulo={SEGMENTOS.titulo}
            tituloAccent={SEGMENTOS.tituloAccent}
            desc={SEGMENTOS.desc}
          />

          <ul className="mt-10 grid gap-3 sm:grid-cols-2">
            {METRICAS.itens.map((item, i) => {
              const Icon = METRIC_ICONS[item.icon] || Store;
              return (
                <Reveal
                  as="li"
                  key={item.titulo}
                  delay={i * 55}
                  className="rounded-2xl border border-[#012E46]/10 bg-[#EEEEEE]/60 px-4 py-4"
                >
                  <span className="inline-flex text-[#F38525]">
                    <Icon className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <CardTitle className="mt-2.5 !text-base leading-snug">{item.titulo}</CardTitle>
                  <p className="mt-1 text-xs leading-5 text-[#012E46]/65">{item.desc}</p>
                </Reveal>
              );
            })}
          </ul>
        </div>

        <Reveal delay={90} className="mx-auto w-full max-w-md">
          <div className="flex items-end justify-center gap-5 pt-8">
            <MolduraCelular src={TELAS.cardapioCelular.src} alt={TELAS.cardapioCelular.alt} className="w-[46%]" />
            <MolduraCelular src={TELAS.produtoCelular.src} alt={TELAS.produtoCelular.alt} className="w-[46%] -translate-y-8" />
          </div>
          <LegendaTelaReal className="mt-4 text-center" />
        </Reveal>
      </div>
    </section>
  );
}
