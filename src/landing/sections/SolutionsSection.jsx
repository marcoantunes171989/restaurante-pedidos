import { BarChart3, ClipboardList, Package, Settings, ShoppingCart, Users } from "lucide-react";
import { SOLUCOES } from "../content.js";
import { CardTitle, Reveal, SectionHeading } from "../ui";

const ICONE_POR_CHAVE = {
  settings: Settings, package: Package,
  barChart3: BarChart3, users: Users,
  clipboardList: ClipboardList, shoppingCart: ShoppingCart,
};

const CLASSES_DO_ICONE = "inline-flex text-[#012E46] transition duration-300 group-hover:text-[#F38525]";
const CLASSES_DA_SECAO = "section scroll-mt-24 bg-white";
const CLASSES_DO_MIOLO = "mx-auto max-w-7xl px-5 lg:px-8";

// Um módulo da plataforma; o ícone vira laranja quando o mouse passa sobre o bloco.
function Modulo({ icon, titulo, desc, atraso }) {
  const IconeDoModulo = ICONE_POR_CHAVE[icon] ?? Package;
  return (
    <Reveal as="article" delay={atraso} className="group">
      <span className={CLASSES_DO_ICONE}>
        <IconeDoModulo className="h-8 w-8" strokeWidth={1.45} aria-hidden="true" />
      </span>
      <CardTitle className="mt-5 tracking-tight">{titulo}</CardTitle>
      <p className="mt-2 max-w-sm text-sm leading-6 text-[#012E46]/68">{desc}</p>
    </Reveal>
  );
}

function GradeDeModulos({ modulos }) {
  const blocos = modulos.map((modulo, indice) => <Modulo key={modulo.titulo} {...modulo} atraso={indice * 55} />);
  return <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{blocos}</div>;
}

const SolutionsSection = () => {
  const { badge, titulo, tituloAccent, itens } = SOLUCOES;
  const secao = (
    <section id="solucoes" className={CLASSES_DA_SECAO}>
      <div className={CLASSES_DO_MIOLO}>
        <SectionHeading badge={badge} titulo={titulo} tituloAccent={tituloAccent} />
        <GradeDeModulos modulos={itens} />
      </div>
    </section>
  );
  return secao;
};

export default SolutionsSection;
