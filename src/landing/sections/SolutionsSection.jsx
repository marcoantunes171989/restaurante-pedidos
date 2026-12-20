import { ShoppingCart, ClipboardList, Users, BarChart3, Package, Settings } from "lucide-react";
import { SOLUCOES } from "../content.js";
import { CardTitle, Reveal, SectionHeading } from "../ui";

const ICONES = {
  shoppingCart: ShoppingCart,
  clipboardList: ClipboardList,
  users: Users,
  barChart3: BarChart3,
  package: Package,
  settings: Settings,
};

// Um módulo da plataforma; o ícone acende em laranja ao passar o mouse.
function Modulo({ icon, titulo, desc, atraso }) {
  const Icone = ICONES[icon] ?? Package;
  return (
    <Reveal as="article" delay={atraso} className="group">
      <span className="inline-flex text-[#012E46] transition duration-300 group-hover:text-[#F38525]">
        <Icone className="h-8 w-8" strokeWidth={1.45} aria-hidden="true" />
      </span>
      <CardTitle className="mt-5 tracking-tight">{titulo}</CardTitle>
      <p className="mt-2 max-w-sm text-sm leading-6 text-[#012E46]/68">{desc}</p>
    </Reveal>
  );
}

function GradeDeModulos({ modulos }) {
  return (
    <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {modulos.map((modulo, indice) => (
        <Modulo key={modulo.titulo} {...modulo} atraso={indice * 55} />
      ))}
    </div>
  );
}

export default function SolutionsSection() {
  const { badge, titulo, tituloAccent, itens } = SOLUCOES;
  return (
    <section id="solucoes" className="section scroll-mt-24 bg-white">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} />
        <GradeDeModulos modulos={itens} />
      </div>
    </section>
  );
}
