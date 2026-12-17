import {
  BarChart3,
  Wallet,
  Cloud,
  Globe2,
  ShieldCheck,
  HeartHandshake,
  MessageCircle,
  Receipt,
  Play,
} from "lucide-react";
import { HERO, NOME_SISTEMA } from "../content";
import { Botao, Picture, Reveal } from "../ui";
import { goTo } from "../utils";
import { linkWhatsappConsultor } from "../../config/contato";

const ICONES_DOS_BENEFICIOS = { barChart: BarChart3, wallet: Wallet };

const ICONES_DOS_SELOS = {
  cloud: Cloud,
  globe: Globe2,
  shield: ShieldCheck,
  heartHandshake: HeartHandshake,
  messageCircle: MessageCircle,
  receipt: Receipt,
};

const ESCURECIMENTO =
  "linear-gradient(105deg, rgba(1,46,70,0.95) 0%, rgba(1,46,70,0.90) 42%, rgba(1,46,70,0.68) 72%, rgba(1,46,70,0.52) 100%)";

const CLASSE_ACAO = "!whitespace-nowrap !rounded-lg !px-6 !uppercase !tracking-[0.08em]";

// Foto de ambiente (não é tela do sistema) coberta pelo degradê petróleo.
function FundoDoTopo() {
  return (
    <>
      <div className="absolute inset-0 -z-20">
        <Picture
          src={HERO.bg}
          fallback={HERO.bg}
          alt=""
          loading="eager"
          fetchPriority="high"
          className="block h-full w-full"
          imgClassName="pp-hero-mockup h-full w-full object-cover object-center"
        />
      </div>
      <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: ESCURECIMENTO }} />
    </>
  );
}

function BeneficiosDoTopo() {
  return (
    <ul className="mt-7 flex flex-wrap items-stretch gap-4 sm:gap-5">
      {HERO.kpis.map(({ icon, valor, label }, posicao) => {
        const Icone = ICONES_DOS_BENEFICIOS[icon] || BarChart3;
        return (
          <li key={label} className="flex min-w-[10.5rem] items-center gap-3">
            {posicao > 0 && <span aria-hidden="true" className="hidden h-10 w-px shrink-0 bg-[#F38525]/70 sm:block" />}
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F38525]/15 text-[#F38525] ring-1 ring-[#F38525]/35">
              <Icone className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-bold text-white sm:text-base">{valor}</span>
              <span className="block text-[11px] font-medium text-white/75 sm:text-xs">{label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function AcoesDoTopo() {
  const demonstracao = linkWhatsappConsultor(`Olá! Gostaria de ver uma demonstração do ${NOME_SISTEMA}.`);
  return (
    <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
      <Botao variant="primary" showArrow onClick={() => goTo("solucoes")} className={CLASSE_ACAO}>
        {HERO.ctaPrimario}
      </Botao>
      <Botao variant="outline" href={demonstracao} className={CLASSE_ACAO}>
        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        {HERO.ctaSecundario}
      </Botao>
    </div>
  );
}

function SelosDoTopo() {
  return (
    <ul className="mt-10 grid grid-cols-2 gap-4 border-t border-white/15 pt-6 sm:grid-cols-4">
      {HERO.indicadores.map(({ icon, label }) => {
        const Icone = ICONES_DOS_SELOS[icon] || Cloud;
        return (
          <li key={label} className="flex flex-col gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/30 text-white">
              <Icone className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-snug text-white/88">{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

function TituloDoTopo() {
  return (
    <h1 className="pp-landing-display text-[clamp(2.25rem,1.35rem+4vw,4.5rem)] leading-[1.05] tracking-[0.01em]">
      <span className="block text-[#F38525]">{HERO.destaqueLaranja}</span>
      <span className="mt-1 block text-white">{HERO.destaqueBranco}</span>
    </h1>
  );
}

// Blocos do topo, de cima para baixo; cada um entra um pouco depois do anterior.
const BLOCOS_DO_TOPO = [
  { atraso: 0, conteudo: <TituloDoTopo /> },
  {
    atraso: 90,
    conteudo: <p className="mt-5 max-w-xl text-base leading-7 text-white/90 sm:text-lg lg:text-xl">{HERO.subtitulo}</p>,
  },
  { atraso: 130, conteudo: <BeneficiosDoTopo /> },
  { atraso: 170, conteudo: <p className="mt-6 max-w-xl text-sm leading-6 text-white/70">{HERO.apoio}</p> },
  { atraso: 210, conteudo: <AcoesDoTopo /> },
  { atraso: 250, conteudo: <SelosDoTopo /> },
];

/**
 * Topo da página: a promessa "Gestão em tempo real" sobre a foto em tela
 * cheia. A marca aparece só no cabeçalho, não se repete aqui.
 */
export default function HeroSection() {
  return (
    <section id="topo" className="relative isolate min-h-[100svh] overflow-hidden bg-[#012E46] text-white">
      <FundoDoTopo />

      <div className="mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-center px-5 pb-16 pt-28 sm:pt-32 lg:px-8 lg:pb-20">
        <div className="relative z-10 max-w-3xl">
          {BLOCOS_DO_TOPO.map(({ atraso, conteudo }) => (
            <Reveal key={atraso} delay={atraso}>
              {conteudo}
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
