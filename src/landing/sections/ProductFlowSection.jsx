import { QrCode, LineChart, CreditCard, ChefHat } from "lucide-react";
import { CardTitle, LegendaTelaReal, MolduraComputador, Reveal, SectionHeading } from "../ui";
import { FLUXO_PRODUTO, TELAS } from "../content";

const ICONES_DAS_ETAPAS = { qrCode: QrCode, chefHat: ChefHat, creditCard: CreditCard, lineChart: LineChart };

const CARTAO_DA_ETAPA =
  "relative rounded-2xl border border-[#012E46]/10 bg-white p-6 shadow-[0_12px_32px_-26px_rgba(1,46,70,0.45)]";

function EtapaDoFluxo({ etapa, posicao, ehUltima }) {
  const IconeDaEtapa = ICONES_DAS_ETAPAS[etapa.icon] || QrCode;
  return (
    <Reveal as="li" className={CARTAO_DA_ETAPA} delay={posicao * 70}>
      <div className="flex items-center justify-between">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]">
          <IconeDaEtapa className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="pp-landing-display text-3xl text-[#012E46]/15">{etapa.numero}</span>
      </div>
      <CardTitle className="mt-5">{etapa.titulo}</CardTitle>
      <p className="mt-2 text-sm leading-6 text-[#012E46]/70">{etapa.desc}</p>
      {ehUltima ? null : (
        <span aria-hidden="true" className="absolute -right-3 top-1/2 z-10 hidden h-px w-6 bg-[#F38525]/70 lg:block" />
      )}
    </Reveal>
  );
}

function CapturaDaVenda() {
  const { src, alt } = TELAS.pdv;
  return (
    <Reveal delay={120} className="mx-auto mt-14 max-w-4xl">
      <MolduraComputador src={src} alt={alt} />
      <p className="mt-5 text-center text-sm font-semibold text-[#012E46]">
        Venda PDV: mapa de mesas, conta aberta e pagamento na mesma tela.
      </p>
      <LegendaTelaReal className="mt-1 text-center" />
    </Reveal>
  );
}

// Seção do fluxo, do pedido à gestão, com a tela real da Venda PDV (dados de demonstração).
export default function ProductFlowSection() {
  const { titulo, tituloAccent, badge, desc, etapas } = FLUXO_PRODUTO;
  return (
    <section className="section scroll-mt-24 bg-white text-[#012E46]" id="fluxo">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />
        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {etapas.map((etapa, posicao) => (
            <EtapaDoFluxo key={etapa.numero} etapa={etapa} posicao={posicao} ehUltima={posicao === etapas.length - 1} />
          ))}
        </ol>
        <CapturaDaVenda />
      </div>
    </section>
  );
}
