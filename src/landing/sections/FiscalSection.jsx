import { CheckCircle2, FileCheck2, FileText, Receipt, ShoppingCart } from "lucide-react";
import { Reveal, SectionHeading } from "../ui";
import { FISCAL } from "../content";

const ICONES_ETAPA = { shoppingCart: ShoppingCart, receipt: Receipt, fileCheck: FileCheck2 };

/**
 * Destaque fiscal — emissão de NFC-e e NF-e a partir da venda, automática
 * conforme a configuração da loja (CashierPdv: a nota sai quando o
 * pagamento é gravado; contingência reenviada automaticamente).
 */
export default function FiscalSection() {
  return (
    <section id="nota-fiscal" className="section scroll-mt-24 bg-[#EEEEEE]">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 lg:grid-cols-2 lg:gap-16 lg:px-8">
        <div>
          <SectionHeading
            align="left"
            badge={FISCAL.badge}
            titulo={FISCAL.titulo}
            tituloAccent={FISCAL.tituloAccent}
            desc={FISCAL.desc}
          />
          <Reveal delay={80}>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {FISCAL.recursos.map((r) => (
                <li key={r} className="flex items-start gap-2.5 text-sm leading-6 text-[#012E46]/85">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#F38525]" strokeWidth={2} aria-hidden="true" />
                  {r}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs leading-5 text-[#012E46]/60">{FISCAL.observacao}</p>
          </Reveal>
        </div>

        <Reveal delay={120}>
          <div className="relative overflow-hidden rounded-[1.75rem] bg-[#012E46] p-6 text-white shadow-[0_30px_70px_-35px_rgba(1,46,70,0.65)] sm:p-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full opacity-40 blur-3xl"
              style={{ background: "radial-gradient(closest-side, rgba(243,133,37,0.45), transparent)" }}
            />
            <div className="relative flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]">
                <FileText className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <p className="pp-landing-display text-2xl leading-none tracking-[0.02em] sm:text-3xl">
                NFC-e <span className="text-[#F38525]">e</span> NF-e
              </p>
            </div>
            <ol className="relative mt-7 space-y-4">
              {FISCAL.etapas.map((etapa, i) => {
                const Icon = ICONES_ETAPA[etapa.icon] || Receipt;
                return (
                  <li key={etapa.titulo} className="flex gap-4 rounded-2xl border border-white/12 bg-white/[0.06] p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F38525]/50 text-[#F38525]">
                      <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">Passo {i + 1}</p>
                      <p className="mt-0.5 text-base font-bold">{etapa.titulo}</p>
                      <p className="mt-1 text-sm leading-6 text-white/75">{etapa.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
