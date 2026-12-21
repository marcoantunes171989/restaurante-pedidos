import { Settings2, PlayCircle, Headphones } from "lucide-react";
import { CardTitle, Reveal, SectionHeading } from "../ui";

const ETAPAS_DA_IMPLANTACAO = [
  {
    Icone: PlayCircle,
    numero: "01",
    titulo: "Apresentação personalizada",
    texto: "Conhecemos sua rotina e mostramos, na prática, os recursos mais relevantes para o seu modelo de atendimento.",
  },
  {
    Icone: Settings2,
    numero: "02",
    titulo: "Configuração da operação",
    texto: "Mesas, comandas, setores, produtos, usuários e permissões são organizados conforme a estrutura do estabelecimento.",
  },
  {
    Icone: Headphones,
    numero: "03",
    titulo: "Acompanhamento humano",
    texto: "Sua equipe recebe orientação para começar com segurança e conta com suporte especializado durante a utilização.",
  },
];

const CARTAO_DA_ETAPA =
  "relative overflow-hidden rounded-3xl border border-[#012E46]/10 bg-white p-6 shadow-[0_16px_40px_-32px_rgba(1,46,70,.5)]";

function EtapaDaImplantacao({ etapa, posicao }) {
  const { Icone, numero, titulo, texto } = etapa;
  return (
    <Reveal as="li" delay={posicao * 70} className={CARTAO_DA_ETAPA}>
      <span className="absolute right-5 top-4 text-5xl font-bold text-[#012E46]/[.05]">{numero}</span>
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F38525] text-[#012E46]">
        <Icone className="h-6 w-6" />
      </span>
      <CardTitle className="mt-5">{titulo}</CardTitle>
      <p className="mt-2 text-sm leading-6 text-[#012E46]/70">{texto}</p>
    </Reveal>
  );
}

const CLASSE_DA_SECAO = "section bg-white";

/** Os três passos para começar a usar o sistema. */
export default function GettingStartedSection() {
  return (
    <section className={CLASSE_DA_SECAO}>
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading
          badge="Comece com segurança"
          titulo="Tecnologia completa,"
          tituloAccent="implantação próxima."
          desc="O Pedido Prime é apresentado e configurado a partir da realidade da sua operação — sem fórmulas genéricas."
        />
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {ETAPAS_DA_IMPLANTACAO.map((etapa, posicao) => (
            <EtapaDaImplantacao key={etapa.numero} etapa={etapa} posicao={posicao} />
          ))}
        </ol>
        <p className="mx-auto mt-7 max-w-3xl text-center text-sm font-semibold text-[#012E46]/70">
          Uma única plataforma para conectar atendimento, produção, caixa, estoque, clientes e gestão.
        </p>
      </div>
    </section>
  );
}
