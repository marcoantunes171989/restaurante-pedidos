import { UserRound, Tablet, ChefHat, ChartNoAxesCombined, BadgeDollarSign } from "lucide-react";
import { CardTitle, Reveal, SectionHeading } from "../ui";
import { EXPERIENCIA_POR_PERFIL } from "../content.js";

const ICONES_DOS_PERFIS = {
  userRound: UserRound,
  tablet: Tablet,
  chefHat: ChefHat,
  badgeDollarSign: BadgeDollarSign,
  chartNoAxesCombined: ChartNoAxesCombined,
};

const CARTAO_DO_PERFIL =
  "group relative overflow-hidden rounded-3xl border border-[#012E46]/10 bg-[#EEEEEE] p-5 transition hover:-translate-y-1 hover:border-[#F38525]/50 hover:bg-white hover:shadow-[0_20px_45px_-32px_rgba(1,46,70,.55)]";

const FRASE_DO_DIFERENCIAL =
  "O diferencial está na continuidade: o pedido nasce no atendimento, segue para produção, passa pelo caixa e se transforma em informação para a gestão.";

function CartaoDoPerfil({ perfil, posicao }) {
  const Icone = ICONES_DOS_PERFIS[perfil.icon] || UserRound;
  return (
    <Reveal as="article" delay={posicao * 55} className={CARTAO_DO_PERFIL}>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#012E46] text-[#F38525]">
        <Icone className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.22em] text-[#F38525]">
        {String(posicao + 1).padStart(2, "0")}
      </p>
      <CardTitle className="mt-1">{perfil.titulo}</CardTitle>
      <p className="mt-2 text-sm leading-6 text-[#012E46]/70">{perfil.desc}</p>
    </Reveal>
  );
}

const CLASSE_DA_SECAO = "section scroll-mt-24 bg-white";

/** Cinco cartões numerados mostram como cada papel da operação usa o sistema. */
export default function ExperienceByRoleSection() {
  const { badge, titulo, tituloAccent, desc, itens } = EXPERIENCIA_POR_PERFIL;
  return (
    <section id="diferenciais" className={CLASSE_DA_SECAO}>
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} desc={desc} />

        <div className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {itens.map((perfil, posicao) => (
            <CartaoDoPerfil key={perfil.titulo} perfil={perfil} posicao={posicao} />
          ))}
        </div>

        <div className="mt-7 rounded-2xl border border-[#F38525]/25 bg-[#FCEFE1] px-5 py-4 text-center text-sm font-semibold leading-6 text-[#012E46]">
          {FRASE_DO_DIFERENCIAL}
        </div>
      </div>
    </section>
  );
}
