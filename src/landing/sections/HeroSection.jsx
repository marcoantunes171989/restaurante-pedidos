import { BarChart3, Cloud, Globe2, HeartHandshake, MessageCircle, Play, Receipt, ShieldCheck, Wallet } from "lucide-react";
import { NOME_SISTEMA, HERO } from "../content";
import { Botao, Picture, Reveal } from "../ui";
import { goTo } from "../utils.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

// Ícone de cada destaque numérico; chave desconhecida cai no gráfico de barras.
const ICONE_POR_DESTAQUE = { wallet: Wallet, barChart: BarChart3 };

// Ícone de cada selo da base do topo; chave desconhecida cai na nuvem.
const ICONE_POR_SELO = {
  receipt: Receipt,
  heartHandshake: HeartHandshake,
  messageCircle: MessageCircle,
  shield: ShieldCheck,
  globe: Globe2,
  cloud: Cloud,
};

const DEGRADE_PETROLEO =
  "linear-gradient(105deg, rgba(1,46,70,0.95) 0%, rgba(1,46,70,0.90) 42%, rgba(1,46,70,0.68) 72%, rgba(1,46,70,0.52) 100%)";

const CLASSES_DOS_BOTOES = "!whitespace-nowrap !rounded-lg !px-6 !uppercase !tracking-[0.08em]";
const CLASSES_DO_QUADRO_DE_ICONE =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F38525]/15 text-[#F38525] ring-1 ring-[#F38525]/35";
const CLASSES_DO_QUADRO_DE_SELO =
  "flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-white";
const CLASSES_DA_LINHA_DE_ACOES = "mt-8 flex flex-col gap-3 sm:flex-row sm:items-center";
const CLASSES_DO_TEXTO_JUNTO_AO_ICONE = "leading-tight";

// Foto de ambiente (não é tela do sistema), coberta pelo degradê petróleo.
const PROPS_DA_FOTO = {
  alt: "",
  src: HERO.bg,
  fallback: HERO.bg,
  loading: "eager",
  fetchPriority: "high",
  className: "block h-full w-full",
  imgClassName: "pp-hero-mockup h-full w-full object-cover object-center",
};

const FundoDoTopo = () => (
  <>
    <div className="absolute inset-0 -z-20">
      <Picture {...PROPS_DA_FOTO} />
    </div>
    <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: DEGRADE_PETROLEO }} />
  </>
);

function DestaqueDoTopo({ icon, valor, label, indice }) {
  const IconeDoItem = ICONE_POR_DESTAQUE[icon] || BarChart3;
  const separador = indice > 0 && (
    <span aria-hidden="true" className="hidden h-10 w-px shrink-0 bg-[#F38525]/70 sm:block" />
  );
  const item = (
    <li className="flex min-w-[10.5rem] items-center gap-3">
      {separador}
      <span className={CLASSES_DO_QUADRO_DE_ICONE}>
        <IconeDoItem className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className={CLASSES_DO_TEXTO_JUNTO_AO_ICONE}>
        <span className="block text-sm font-bold text-white sm:text-base">{valor}</span>
        <span className="block text-[11px] font-medium text-white/75 sm:text-xs">{label}</span>
      </span>
    </li>
  );
  return item;
}

function BeneficiosDoTopo() {
  return (
    <ul className="mt-7 flex flex-wrap items-stretch gap-4 sm:gap-5">
      {HERO.kpis.map((destaque, indice) => (
        <DestaqueDoTopo key={destaque.label} {...destaque} indice={indice} />
      ))}
    </ul>
  );
}

function AcoesDoTopo() {
  const { ctaPrimario, ctaSecundario } = HERO;
  const linkDaDemonstracao = linkWhatsappConsultor(`Olá! Gostaria de ver uma demonstração do ${NOME_SISTEMA}.`);
  const irParaSolucoes = () => goTo("solucoes");
  const iconePlay = <Play className="h-4 w-4 fill-current" aria-hidden />;
  return (
    <div className={CLASSES_DA_LINHA_DE_ACOES}>
      <Botao variant="primary" showArrow onClick={irParaSolucoes} className={CLASSES_DOS_BOTOES}>
        {ctaPrimario}
      </Botao>
      <Botao variant="outline" href={linkDaDemonstracao} className={CLASSES_DOS_BOTOES}>
        {iconePlay}
        {ctaSecundario}
      </Botao>
    </div>
  );
}

function SeloDoTopo({ icon, label }) {
  const IconeDoSelo = ICONE_POR_SELO[icon] || Cloud;
  const selo = (
    <li className="flex flex-col gap-2">
      <span className={CLASSES_DO_QUADRO_DE_SELO}>
        <IconeDoSelo className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
      </span>
      <span className="text-[11px] font-semibold leading-snug text-white/88">{label}</span>
    </li>
  );
  return selo;
}

function SelosDoTopo() {
  return (
    <ul className="mt-10 grid grid-cols-2 gap-4 border-t border-white/15 pt-6 sm:grid-cols-4">
      {HERO.indicadores.map((selo) => (
        <SeloDoTopo key={selo.label} {...selo} />
      ))}
    </ul>
  );
}

function TituloDoTopo() {
  const { destaqueLaranja, destaqueBranco } = HERO;
  const titulo = (
    <h1 className="pp-landing-display text-[clamp(2.25rem,1.35rem+4vw,4.5rem)] leading-[1.05] tracking-[0.01em]">
      <span className="block text-[#F38525]">{destaqueLaranja}</span>
      <span className="mt-1 block text-white">{destaqueBranco}</span>
    </h1>
  );
  return titulo;
}

const SubtituloDoTopo = () => (
  <p className="mt-5 max-w-xl text-base leading-7 text-white/90 sm:text-lg lg:text-xl">{HERO.subtitulo}</p>
);

const ApoioDoTopo = () => <p className="mt-6 max-w-xl text-sm leading-6 text-white/70">{HERO.apoio}</p>;

// Ordem de entrada do topo: cada bloco aparece um pouco depois do anterior.
const SEQUENCIA_DE_ENTRADA = [
  [0, TituloDoTopo],
  [90, SubtituloDoTopo],
  [130, BeneficiosDoTopo],
  [170, ApoioDoTopo],
  [210, AcoesDoTopo],
  [250, SelosDoTopo],
];

// Abertura da página: a promessa "Gestão em tempo real" sobre a foto em
// tela cheia. A marca fica só no cabeçalho e não é repetida aqui.
const HeroSection = () => {
  const blocos = SEQUENCIA_DE_ENTRADA.map(([espera, Bloco]) => (
    <Reveal key={espera} delay={espera}>
      <Bloco />
    </Reveal>
  ));

  const secao = (
    <section id="topo" className="relative isolate min-h-[100svh] overflow-hidden bg-[#012E46] text-white">
      <FundoDoTopo />

      <div className="mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-center px-5 pb-16 pt-28 sm:pt-32 lg:px-8 lg:pb-20">
        <div className="relative z-10 max-w-3xl">{blocos}</div>
      </div>
    </section>
  );
  return secao;
};

export default HeroSection;
