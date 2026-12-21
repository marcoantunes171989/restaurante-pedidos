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

const ICONE_DO_RECURSO_POR_CHAVE = {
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
const ICONE_DO_LANCAMENTO_POR_CHAVE = { bike: Bike, messageCircle: MessageCircle };

const CLASSES_DO_PONTO = "flex items-start gap-2 text-sm leading-6 text-[#012E46]/85";
const CLASSES_DO_VISTO = "mt-0.5 h-4 w-4 shrink-0 text-[#F38525]";
const CLASSES_DA_SECAO = "section scroll-mt-24 bg-[#EEEEEE]";
const CLASSES_DO_MIOLO = "mx-auto max-w-7xl px-5 lg:px-8";
const CLASSES_DO_CARTAO_DE_RECURSO =
  "group rounded-2xl border border-[#012E46]/10 bg-white p-5 shadow-[0_12px_32px_-26px_rgba(1,46,70,0.45)] transition hover:-translate-y-1 hover:border-[#F38525]/45";
const CLASSES_DO_ICONE_DE_RECURSO =
  "flex h-11 w-11 items-center justify-center rounded-xl bg-[#012E46]/[0.06] text-[#012E46] transition group-hover:bg-[#F38525] group-hover:text-[#012E46]";
const CLASSES_DO_SELO_DE_RECURSO =
  "mt-3 inline-flex rounded-full bg-[#FCEFE1] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#012E46]";

const CLASSES_DO_CARTAO_DE_LANCAMENTO =
  "flex flex-col items-start gap-4 rounded-2xl border border-[#F38525]/40 bg-white p-5 sm:flex-row sm:items-start";
const CLASSES_DO_ICONE_DE_LANCAMENTO =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]";
const CLASSES_DO_SELO_DE_LANCAMENTO =
  "inline-flex rounded-full bg-[#012E46] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-white";

function CartaoDeRecurso({ recurso, posicao }) {
  const IconeDoRecurso = ICONE_DO_RECURSO_POR_CHAVE[recurso.icon] || LayoutDashboard;
  const selo = recurso.selo ? <p className={CLASSES_DO_SELO_DE_RECURSO}>{recurso.selo}</p> : null;
  const cartao = (
    <Reveal as="article" delay={(posicao % 5) * 55} className={CLASSES_DO_CARTAO_DE_RECURSO}>
      <span className={CLASSES_DO_ICONE_DE_RECURSO}>
        <IconeDoRecurso className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
      </span>
      <CardTitle className="mt-4">{recurso.titulo}</CardTitle>
      <p className="mt-2 text-sm leading-6 text-[#012E46]/68">{recurso.desc}</p>
      {selo}
    </Reveal>
  );
  return cartao;
}

function PontosDoLancamento({ pontos }) {
  const itens = pontos.map((frase) => (
    <li key={frase} className={CLASSES_DO_PONTO}>
      <CheckCircle2 className={CLASSES_DO_VISTO} strokeWidth={2} aria-hidden="true" />
      {frase}
    </li>
  ));
  return <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">{itens}</ul>;
}

function CartaoEmBreve({ novidade, posicao }) {
  const IconeDoLancamento = ICONE_DO_LANCAMENTO_POR_CHAVE[novidade.icon] || Bike;
  const pontos = novidade.pontos ? <PontosDoLancamento pontos={novidade.pontos} /> : null;
  return (
    <Reveal delay={posicao * 60} className={CLASSES_DO_CARTAO_DE_LANCAMENTO}>
      <span className={CLASSES_DO_ICONE_DE_LANCAMENTO}>
        <IconeDoLancamento className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="flex-1">
        <p className={CLASSES_DO_SELO_DE_LANCAMENTO}>{EM_BREVE.selo}</p>
        <CardTitle className="mt-2">{novidade.titulo}</CardTitle>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[#012E46]/68">{novidade.desc}</p>
        {pontos}
      </div>
    </Reveal>
  );
}

// Recursos do produto em cartões e, logo abaixo, os lançamentos "em breve".
const CapabilitiesSection = () => {
  const { badge, titulo, tituloAccent, desc, grupos } = RECURSOS_PRODUTO;
  const cartoesDeRecurso = grupos.map((recurso, posicao) => (
    <CartaoDeRecurso key={recurso.titulo} recurso={recurso} posicao={posicao} />
  ));
  const cartoesEmBreve = EM_BREVE.itens.map((novidade, posicao) => (
    <CartaoEmBreve key={novidade.titulo} novidade={novidade} posicao={posicao} />
  ));
  const secao = (
    <section id="recursos" className={CLASSES_DA_SECAO}>
      <div className={CLASSES_DO_MIOLO}>
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{cartoesDeRecurso}</div>

        <div className="mt-6 space-y-4">{cartoesEmBreve}</div>
      </div>
    </section>
  );
  return secao;
};

export default CapabilitiesSection;
