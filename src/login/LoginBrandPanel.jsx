import { BarChart3, MessageCircle, Store } from "lucide-react";
import { LogoPP } from "../components/BrandLogo";
import { INSTITUCIONAL } from "./content";

const RECURSOS = [
  { Icone: Store, titulo: "Salão, delivery e balcão" },
  { Icone: MessageCircle, titulo: "Atendente IA no WhatsApp" },
  { Icone: BarChart3, titulo: "Indicadores em tempo real" },
];

// Cinza bem claro do painel (inline: o tema claro troca fundos por classe).
const FUNDO = "#F7F8FA";

function Marca({ tamanho = 44 }) {
  return (
    <div className="flex items-center gap-3">
      <LogoPP size={tamanho} />
      <span className="text-[14px] font-semibold uppercase tracking-[0.2em] text-[#012E46]">Pedido Prime</span>
    </div>
  );
}

function Headline({ className = "" }) {
  return (
    <h2 className={`font-semibold tracking-[-0.03em] text-[#012E46] ${className}`}>
      Gestão que acompanha o <span className="text-[#F38525]">ritmo</span> da sua operação.
    </h2>
  );
}

// ════════════════════════════════════════════════════════════
//  Marca da tela de login, visual limpo (14/12/2026), em três formas:
//   • celular (< 768px): logo + título da etapa, direto no branco;
//   • tablet (768–1023px): faixa no topo com logo + headline menor;
//   • desktop (≥ 1024px): coluna cinza clara com headline, recursos e rodapé.
//  Fundo claro e texto petróleo #012E46; o laranja #F38525 fica só no logo e
//  numa palavra da headline.
// ════════════════════════════════════════════════════════════
export default function LoginBrandPanel({ eyebrowCelular, tituloCelular, sistemaOk = false }) {
  const ano = new Date().getFullYear();
  return (
    <>
      {/* Celular */}
      <header className="pp-login-header-celular shrink-0 bg-white px-6 pb-2 md:hidden"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 1.5rem)" }}>
        <div className="mx-auto max-w-[448px]">
          <Marca tamanho={38} />
          {eyebrowCelular && <p className="mt-6 text-[13px] font-medium text-[#6B7A8B]">{eyebrowCelular}</p>}
          {tituloCelular && <h1 className="mt-1 text-[1.6rem] font-semibold leading-[1.15] tracking-[-0.025em] text-[#012E46]">{tituloCelular}</h1>}
        </div>
      </header>

      {/* Tablet */}
      <header className="pp-login-header-tablet hidden shrink-0 border-b border-[#E8EBF0] px-10 py-6 md:block lg:hidden" style={{ backgroundColor: FUNDO }}>
        <div className="mx-auto max-w-[560px]">
          <Marca tamanho={40} />
          <Headline className="mt-4 text-[1.75rem] leading-[1.15]" />
        </div>
      </header>

      {/* Desktop */}
      <aside className="pp-login-brand pp-anim-left hidden shrink-0 self-stretch overflow-hidden border-r border-[#E8EBF0] lg:flex lg:w-[46%] lg:flex-col"
        style={{ backgroundColor: FUNDO, padding: "clamp(2rem,5vh,3.5rem) clamp(2.5rem,5vw,5.5rem)" }}>
        <div className="flex h-full min-h-0 flex-col">
          <Marca />

          <div className="my-auto max-w-[520px] py-8">
            <Headline className="text-[clamp(2.25rem,1.4rem+2vw,3rem)] leading-[1.1]" />
            <p className="mt-5 max-w-[440px] text-[15.5px] leading-7 text-[#5B6B7C]">{INSTITUCIONAL.descricao}</p>

            <ul className="pp-login-cartoes mt-9 flex flex-col gap-4">
              {RECURSOS.map(({ Icone, titulo }) => (
                <li key={titulo} className="flex items-center gap-3 text-[14.5px] font-medium text-[#3D4B5A]">
                  <Icone className="h-[18px] w-[18px] shrink-0 text-[#8A97A6]" aria-hidden="true" />
                  {titulo}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between text-[13px] text-[#6B7A8B]">
            <span>© {ano} Pedido Prime</span>
            {sistemaOk && (
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#34C77B]" aria-hidden="true" />
                Sistema operacional
              </span>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
