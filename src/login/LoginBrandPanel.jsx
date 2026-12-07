import { BarChart3, MessageCircle, Store } from "lucide-react";
import { LogoPP } from "../components/BrandLogo";
import { INSTITUCIONAL } from "./content";

const CARTOES = [
  { Icone: Store, titulo: "Salão, delivery e balcão", texto: "Todos os canais em uma única fila" },
  { Icone: MessageCircle, titulo: "Atendente IA no WhatsApp", texto: "Pedidos chegando direto na cozinha" },
  { Icone: BarChart3, titulo: "Indicadores em tempo real", texto: "Caixa, ticket médio e tempo de preparo" },
];

const TEXTURA = { backgroundImage: "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.07) 1px, transparent 0)", backgroundSize: "28px 28px" };

function Marca({ tamanho = 44 }) {
  return (
    <div className="flex items-center gap-3">
      <span className="rounded-full p-[2px]" style={{ boxShadow: "0 0 0 1.5px #F38525" }}><LogoPP size={tamanho} /></span>
      <span className="text-[14px] font-semibold uppercase tracking-[0.2em]" style={{ color: "#FFFFFF" }}>Pedido Prime</span>
    </div>
  );
}

function Circulos() {
  return (
    <>
      <div className="pointer-events-none absolute -right-40 -top-44 h-[30rem] w-[30rem] rounded-full border border-white/[0.07]" />
      <div className="pointer-events-none absolute -right-24 -top-56 h-[26rem] w-[26rem] rounded-full border border-[#F38525]/25" />
    </>
  );
}

function Headline({ className = "" }) {
  return (
    <h2 className={`font-extrabold tracking-[-0.035em] ${className}`} style={{ color: "#FFFFFF" }}>
      Gestão que acompanha o <span className="text-[#F38525]">ritmo</span> da sua operação.
    </h2>
  );
}

// ════════════════════════════════════════════════════════════
//  Marca da tela de login (Layout A · Premium Clara) em três formas:
//   • celular (< 768px): cabeçalho petróleo compacto com logo + saudação e
//     título da etapa (o formulário sobe por cima, ver LoginPage);
//   • tablet (768–1023px): faixa no topo com logo + headline menor;
//   • desktop (≥ 1024px): coluna inteira com headline, 3 cartões e rodapé.
//  Cores do projeto: petróleo #012E46 e laranja #F38525.
// ════════════════════════════════════════════════════════════
export default function LoginBrandPanel({ eyebrowCelular, tituloCelular, sistemaOk = false }) {
  const ano = new Date().getFullYear();
  return (
    <>
      {/* Celular */}
      <header className="pp-login-header-celular relative shrink-0 overflow-hidden bg-[#012E46] px-6 pb-12 md:hidden"
        style={{ ...TEXTURA, paddingTop: "calc(env(safe-area-inset-top) + 1.5rem)" }}>
        <Circulos />
        <div className="relative z-10">
          <Marca tamanho={38} />
          {eyebrowCelular && <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.24em] text-[var(--pp-laranja)]">{eyebrowCelular}</p>}
          {tituloCelular && <h1 className="mt-1.5 text-[1.7rem] font-extrabold leading-[1.12] tracking-[-0.03em]" style={{ color: "#FFFFFF" }}>{tituloCelular}</h1>}
        </div>
      </header>

      {/* Tablet */}
      <header className="pp-login-header-tablet relative hidden shrink-0 overflow-hidden bg-[#012E46] px-10 py-8 md:block lg:hidden" style={{ ...TEXTURA, paddingTop: "1.5rem", paddingBottom: "1.5rem" }}>
        <Circulos />
        <div className="relative z-10 mx-auto max-w-[560px]">
          <Marca tamanho={40} />
          <Headline className="mt-4 text-[2rem] leading-[1.08]" />
        </div>
      </header>

      {/* Desktop */}
      <aside className="pp-login-brand pp-anim-left relative hidden shrink-0 self-stretch overflow-hidden bg-[#012E46] lg:flex lg:w-[51%] lg:flex-col"
        style={{ ...TEXTURA, padding: "clamp(2rem,5vh,3.5rem) clamp(2.5rem,5vw,5.5rem)" }}>
        <Circulos />
        <div className="relative z-10 flex h-full min-h-0 flex-col">
          <Marca />

          <div className="my-auto max-w-[560px] py-8">
            <p className="flex items-center gap-3 text-[12px] font-bold uppercase tracking-[0.26em] text-[var(--pp-laranja)]">
              <span className="h-px w-8 bg-[#F38525]" aria-hidden="true" />
              {INSTITUCIONAL.selo}
            </p>
            <Headline className="mt-6 text-[clamp(2.5rem,1.4rem+2.6vw,3.6rem)] leading-[1.04]" />
            <p className="mt-6 max-w-[480px] text-[16px] leading-7" style={{ color: "rgba(255,255,255,0.72)" }}>{INSTITUCIONAL.descricao}</p>

            <ul className="pp-login-cartoes mt-9 flex max-w-[440px] flex-col gap-3">
              {CARTOES.map(({ Icone, titulo, texto }) => (
                // Cores inline: o tema claro do projeto (.tema-claro-area) troca
                // fundos brancos translúcidos por branco sólido.
                <li key={titulo} className="flex items-center gap-4 rounded-[14px] border px-4 py-3.5"
                  style={{ backgroundColor: "rgba(255,255,255,0.06)", borderColor: "rgba(255,255,255,0.10)" }}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
                    style={{ backgroundColor: "rgba(243,133,37,0.16)", color: "#F38525" }}>
                    <Icone className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-semibold" style={{ color: "#FFFFFF" }}>{titulo}</span>
                    <span className="block text-[13px]" style={{ color: "rgba(255,255,255,0.62)" }}>{texto}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between text-[13px]" style={{ color: "rgba(255,255,255,0.58)" }}>
            <span>© {ano} Pedido Prime</span>
            {sistemaOk && (
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#34C77B] shadow-[0_0_0_4px_rgba(52,199,123,0.15)]" aria-hidden="true" />
                Sistema operacional
              </span>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
