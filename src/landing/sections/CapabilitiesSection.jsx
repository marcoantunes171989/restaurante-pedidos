import {
  BarChart3,
  Bike,
  Bot,
  Boxes,
  CheckCircle2,
  HeartHandshake,
  LayoutDashboard,
  MessageCircle,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Utensils,
  Wallet,
} from "lucide-react";
import { CardTitle, Reveal, SectionHeading } from "../ui";
import { EM_BREVE, RECURSOS_PRODUTO } from "../content";

const ICONES_DOS_RECURSOS = {
  layoutDashboard: LayoutDashboard,
  utensils: Utensils,
  scanLine: ScanLine,
  boxes: Boxes,
  heartHandshake: HeartHandshake,
  barChart3: BarChart3,
  receiptText: ReceiptText,
  shieldCheck: ShieldCheck,
  wallet: Wallet,
  bot: Bot,
};
const ICONES_PROXIMOS_RECURSOS = { bike: Bike, messageCircle: MessageCircle };

const CARTAO_DO_RECURSO =
  "group rounded-2xl border border-[#012E46]/10 bg-white p-5 shadow-[0_12px_32px_-26px_rgba(1,46,70,0.45)] transition hover:-translate-y-1 hover:border-[#F38525]/45";
const ICONE_DO_RECURSO =
  "flex h-11 w-11 items-center justify-center rounded-xl bg-[#012E46]/[0.06] text-[#012E46] transition group-hover:bg-[#F38525] group-hover:text-[#012E46]";
const SELO_DO_RECURSO =
  "mt-3 inline-flex rounded-full bg-[#FCEFE1] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#012E46]";

const CARTAO_EM_BREVE =
  "flex flex-col items-start gap-4 rounded-2xl border border-[#F38525]/40 bg-white p-5 sm:flex-row sm:items-start";
const ICONE_EM_BREVE = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]";
const SELO_EM_BREVE =
  "inline-flex rounded-full bg-[#012E46] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-white";

function CartaoDeRecurso({ recurso, posicao }) {
  const Icone = ICONES_DOS_RECURSOS[recurso.icon] || LayoutDashboard;
  return (
    <Reveal as="article" delay={(posicao % 5) * 55} className={CARTAO_DO_RECURSO}>
      <span className={ICONE_DO_RECURSO}>
        <Icone className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <CardTitle className="mt-4">{recurso.titulo}</CardTitle>
      <p className="mt-2 text-sm leading-6 text-[#012E46]/68">{recurso.desc}</p>
      {recurso.selo ? <p className={SELO_DO_RECURSO}>{recurso.selo}</p> : null}
    </Reveal>
  );
}

function PontosDoLancamento({ pontos }) {
  return (
    <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {pontos.map((ponto) => (
        <li key={ponto} className="flex items-start gap-2 text-sm leading-6 text-[#012E46]/85">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F38525]" strokeWidth={2} aria-hidden="true" />
          {ponto}
        </li>
      ))}
    </ul>
  );
}

function CartaoEmBreve({ novidade, posicao }) {
  const Icone = ICONES_PROXIMOS_RECURSOS[novidade.icon] || Bike;
  return (
    <Reveal delay={posicao * 60} className={CARTAO_EM_BREVE}>
      <span className={ICONE_EM_BREVE}>
        <Icone className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="flex-1">
        <p className={SELO_EM_BREVE}>{EM_BREVE.selo}</p>
        <CardTitle className="mt-2">{novidade.titulo}</CardTitle>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[#012E46]/68">{novidade.desc}</p>
        {novidade.pontos ? <PontosDoLancamento pontos={novidade.pontos} /> : null}
      </div>
    </Reveal>
  );
}

/** Recursos do produto em cartões e, abaixo, os lançamentos "em breve". */
export default function CapabilitiesSection() {
  const { badge, titulo, tituloAccent, desc, grupos } = RECURSOS_PRODUTO;
  return (
    <section id="recursos" className="section scroll-mt-24 bg-[#EEEEEE]">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {grupos.map((recurso, posicao) => (
            <CartaoDeRecurso key={recurso.titulo} recurso={recurso} posicao={posicao} />
          ))}
        </div>

        <div className="mt-6 space-y-4">
          {EM_BREVE.itens.map((novidade, posicao) => (
            <CartaoEmBreve key={novidade.titulo} novidade={novidade} posicao={posicao} />
          ))}
        </div>
      </div>
    </section>
  );
}
