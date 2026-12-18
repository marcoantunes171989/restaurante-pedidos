import { BarChart3, MessageCircle, Store } from "lucide-react";
import { LogoPP as LogoDaMarca } from "../components/BrandLogo";
import { INSTITUCIONAL as TEXTO_INSTITUCIONAL } from "./content";

// Destaques mostrados na coluna de marca (desktop).
const DESTAQUES = [
  { Icone: Store, titulo: "Salão, delivery e balcão" },
  { Icone: MessageCircle, titulo: "Atendente IA no WhatsApp" },
  { Icone: BarChart3, titulo: "Indicadores em tempo real" },
];

// Cinza bem claro do painel; vai inline porque o tema claro troca fundos por classe.
const COR_FUNDO = "#F7F8FA";

const CLASSE_LINHA_MARCA = "flex items-center gap-3";
const CLASSE_NOME_MARCA = "text-[14px] font-semibold uppercase tracking-[0.2em] text-[#012E46]";

/** Logo + nome do produto. */
function Marca({ tamanho = 44 }) {
  return (
    <div className={CLASSE_LINHA_MARCA}>
      <LogoDaMarca size={tamanho} />
      <span className={CLASSE_NOME_MARCA}>Pedido Prime</span>
    </div>
  );
}

/** Frase principal; só a palavra "ritmo" leva o laranja da marca. */
function Headline({ className = "" }) {
  return (
    <h2 className={`font-semibold tracking-[-0.03em] text-[#012E46] ${className}`}>
      Gestão que acompanha o <span className="text-[#F38525]">ritmo</span> da sua operação.
    </h2>
  );
}

/** Cabeçalho do celular (< 768px): logo e título da etapa direto no branco. */
function CabecalhoCelular({ eyebrow, titulo }) {
  return (
    <header
      className="pp-login-header-celular shrink-0 bg-white px-6 pb-2 md:hidden"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 1.5rem)" }}
    >
      <div className="mx-auto max-w-[448px]">
        <Marca tamanho={38} />
        {eyebrow && <p className="mt-6 text-[13px] font-medium text-[#6B7A8B]">{eyebrow}</p>}
        {titulo && (
          <h1 className="mt-1 text-[1.6rem] font-semibold leading-[1.15] tracking-[-0.025em] text-[#012E46]">{titulo}</h1>
        )}
      </div>
    </header>
  );
}

/** Faixa de topo do tablet (768–1023px): logo e headline menor. */
function FaixaTablet() {
  return (
    <header
      className="pp-login-header-tablet hidden shrink-0 border-b border-[#E8EBF0] px-10 py-6 md:block lg:hidden"
      style={{ backgroundColor: COR_FUNDO }}
    >
      <div className="mx-auto max-w-[560px]">
        <Marca tamanho={40} />
        <Headline className="mt-4 text-[1.75rem] leading-[1.15]" />
      </div>
    </header>
  );
}

/** Coluna lateral do desktop (≥ 1024px): headline, destaques e rodapé. */
function ColunaDesktop({ sistemaOk }) {
  const ano = new Date().getFullYear();
  return (
    <aside
      className="pp-login-brand pp-anim-left hidden shrink-0 self-stretch overflow-hidden border-r border-[#E8EBF0] lg:flex lg:w-[46%] lg:flex-col"
      style={{ backgroundColor: COR_FUNDO, padding: "clamp(2rem,5vh,3.5rem) clamp(2.5rem,5vw,5.5rem)" }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <Marca />

        <div className="my-auto max-w-[520px] py-8">
          <Headline className="text-[clamp(2.25rem,1.4rem+2vw,3rem)] leading-[1.1]" />
          <p className="mt-5 max-w-[440px] text-[15.5px] leading-7 text-[#5B6B7C]">{TEXTO_INSTITUCIONAL.descricao}</p>

          <ul className="pp-login-cartoes mt-9 flex flex-col gap-4">
            {DESTAQUES.map(({ Icone, titulo }) => (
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
  );
}

// ════════════════════════════════════════════════════════════
//  Marca da tela de login em três formatos conforme a largura:
//   • celular: logo + título da etapa;
//   • tablet: faixa no topo com logo + headline;
//   • desktop: coluna lateral clara com headline e destaques.
//  Texto petróleo #012E46; o laranja #F38525 fica só no logo e em "ritmo".
// ════════════════════════════════════════════════════════════
export default function LoginBrandPanel({ eyebrowCelular, tituloCelular, sistemaOk = false }) {
  return (
    <>
      <CabecalhoCelular eyebrow={eyebrowCelular} titulo={tituloCelular} />
      <FaixaTablet />
      <ColunaDesktop sistemaOk={sistemaOk} />
    </>
  );
}
