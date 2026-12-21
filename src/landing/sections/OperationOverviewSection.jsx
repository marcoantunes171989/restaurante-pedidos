import { Tablet, QrCode, MonitorSmartphone, LayoutDashboard } from "lucide-react";
import { CardTitle, Reveal, SectionHeading } from "../ui";
import { VISAO_OPERACAO } from "../content.js";

const ICONES_DOS_CONTEXTOS = {
  layoutDashboard: LayoutDashboard,
  tablet: Tablet,
  qrCode: QrCode,
  monitorSmartphone: MonitorSmartphone,
};

const CARTAO_DO_CONTEXTO =
  "group rounded-3xl border border-white/15 bg-white/[.07] p-5 backdrop-blur-sm transition hover:border-[#F38525]/60 hover:bg-white/[.1] sm:p-6";
const ICONE_DO_CONTEXTO =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F38525] text-[#012E46]";

function CartaoDoContexto({ contexto, posicao }) {
  const Icone = ICONES_DOS_CONTEXTOS[contexto.icon] || LayoutDashboard;
  const numeroDaEtapa = String(posicao + 1).padStart(2, "0");
  return (
    <Reveal as="article" delay={posicao * 60} className={CARTAO_DO_CONTEXTO}>
      <div className="flex items-start gap-4">
        <span className={ICONE_DO_CONTEXTO}>
          <Icone className="h-6 w-6" strokeWidth={1.7} />
        </span>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F38525]">Etapa {numeroDaEtapa}</p>
          <CardTitle claro className="mt-1">
            {contexto.titulo}
          </CardTitle>
        </div>
      </div>
      <p className="mt-4 text-sm leading-6 text-white/75">{contexto.desc}</p>
      <p className="mt-4 border-t border-white/10 pt-3 text-xs font-bold uppercase tracking-[.1em] text-[#F38525]">
        {contexto.destaque}
      </p>
    </Reveal>
  );
}

/** Os quatro contextos de uso da plataforma sobre fundo petróleo. */
function OperationOverviewSection() {
  const { badge, titulo, tituloAccent, desc, contextos, fechamento } = VISAO_OPERACAO;
  return (
    <section id="como-funciona" className="section scroll-mt-24 overflow-hidden bg-[#012E46] text-white">
      <div
        className="mx-auto max-w-7xl px-5 lg:px-8"
      >
        <SectionHeading claro badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {contextos.map((contexto, posicao) => (
            <CartaoDoContexto key={contexto.titulo} contexto={contexto} posicao={posicao} />
          ))}
        </div>

        <Reveal
          className="mt-6 rounded-3xl border border-[#F38525]/35 bg-[#F38525]/10 px-5 py-5 text-center sm:px-8"
          delay={120}
        >
          <p className="mx-auto max-w-4xl text-sm font-semibold leading-7 text-white sm:text-base">{fechamento}</p>
        </Reveal>
      </div>
    </section>
  );
}

export default OperationOverviewSection;
