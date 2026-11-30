import { BarChart3, Bike, Bot, Boxes, CheckCircle2, HeartHandshake, LayoutDashboard, MessageCircle, ReceiptText, ScanLine, ShieldCheck, Utensils, Wallet } from "lucide-react";
import { CardTitle, Reveal, SectionHeading } from "../ui";
import { EM_BREVE, RECURSOS_PRODUTO } from "../content";

const ICONS = { layoutDashboard: LayoutDashboard, utensils: Utensils, scanLine: ScanLine, boxes: Boxes, heartHandshake: HeartHandshake, barChart3: BarChart3, receiptText: ReceiptText, shieldCheck: ShieldCheck, wallet: Wallet, bot: Bot };
const ICONES_EM_BREVE = { bike: Bike, messageCircle: MessageCircle };

export default function CapabilitiesSection() {
  return (
    <section id="recursos" className="section scroll-mt-24 bg-[#EEEEEE]">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading badge={RECURSOS_PRODUTO.badge} titulo={RECURSOS_PRODUTO.titulo} tituloAccent={RECURSOS_PRODUTO.tituloAccent} desc={RECURSOS_PRODUTO.desc} />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {RECURSOS_PRODUTO.grupos.map((item, i) => {
            const Icon = ICONS[item.icon] || LayoutDashboard;
            return (
              <Reveal as="article" key={item.titulo} delay={(i % 5) * 55} className="group rounded-2xl border border-[#012E46]/10 bg-white p-5 shadow-[0_12px_32px_-26px_rgba(1,46,70,0.45)] transition hover:-translate-y-1 hover:border-[#F38525]/45">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#012E46]/[0.06] text-[#012E46] transition group-hover:bg-[#F38525] group-hover:text-[#012E46]"><Icon className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" /></span>
                <CardTitle className="mt-4">{item.titulo}</CardTitle>
                <p className="mt-2 text-sm leading-6 text-[#012E46]/68">{item.desc}</p>
                {item.selo ? (
                  <p className="mt-3 inline-flex rounded-full bg-[#FCEFE1] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#012E46]">
                    {item.selo}
                  </p>
                ) : null}
              </Reveal>
            );
          })}
        </div>

        <div className="mt-6 space-y-4">
          {EM_BREVE.itens.map((item, i) => {
            const Icon = ICONES_EM_BREVE[item.icon] || Bike;
            return (
              <Reveal key={item.titulo} delay={i * 60} className="flex flex-col items-start gap-4 rounded-2xl border border-[#F38525]/40 bg-white p-5 sm:flex-row sm:items-start">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]"><Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" /></span>
                <div className="flex-1">
                  <p className="inline-flex rounded-full bg-[#012E46] px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-white">{EM_BREVE.selo}</p>
                  <CardTitle className="mt-2">{item.titulo}</CardTitle>
                  <p className="mt-1 max-w-3xl text-sm leading-6 text-[#012E46]/68">{item.desc}</p>
                  {item.pontos ? (
                    <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                      {item.pontos.map((ponto) => (
                        <li key={ponto} className="flex items-start gap-2 text-sm leading-6 text-[#012E46]/85">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#F38525]" strokeWidth={2} aria-hidden="true" />
                          {ponto}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
