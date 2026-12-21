import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";

// ════════════════════════════════════════════════════════════
//  Peças visuais que as seções da landing reaproveitam.
//  Cores da marca: petróleo #012E46 e laranja #F38525; a marca é só
//  texto (sem logotipo).
//
//  Tipografia: tamanho e peso saem daqui, não de cada seção.
//    título do topo (h1)      Anton, definido na HeroSection
//    título de seção (h2)     SectionHeading, Anton
//    título de card (h3)      CardTitle, Inter 18px/700
//    subtítulo do topo        Inter 16-20px/400
//    texto de seção e card    Inter 16px/400
//    texto de apoio           Inter 14px/400
//    selo acima do título     SectionEyebrow, Inter 11px/700 maiúsculo
//    botão                    Botao, Inter 16px/700
// ════════════════════════════════════════════════════════════

const juntar = (...partes) => partes.join(" ");

// ── Aparecer ao rolar ──────────────────────────────────────

const OPCOES_REVELAR = { threshold: 0.12, rootMargin: "0px 0px -8% 0px" };

// Marca o elemento com pp-in na primeira vez que ele aparece na tela.
function useRevelarAoAparecer(alvoRef) {
  useEffect(() => {
    const alvo = alvoRef.current;
    if (!alvo) return undefined;
    const observador = new IntersectionObserver((entradas) => {
      for (const { isIntersecting } of entradas) {
        if (!isIntersecting) continue;
        alvo.classList.add("pp-in");
        observador.unobserve(alvo);
      }
    }, OPCOES_REVELAR);
    observador.observe(alvo);
    return () => observador.disconnect();
  }, [alvoRef]);
}

const estiloDeAtraso = (ms) => (ms ? { transitionDelay: `${ms}ms` } : undefined);

export function Reveal({ children, className = "", delay = 0, as: Tag = "div" }) {
  const elementoRef = useRef(null);
  useRevelarAoAparecer(elementoRef);
  return (
    <Tag ref={elementoRef} style={estiloDeAtraso(delay)} className={juntar("pp-reveal", className)}>
      {children}
    </Tag>
  );
}

// ── Botão ──────────────────────────────────────────────────

const BOTAO_BASE =
  "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-bold tracking-wide transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525] focus-visible:ring-offset-2";

const ESTILOS_DE_BOTAO = {
  primary:
    "btn-laranja !rounded-xl !px-6 !py-3.5 !text-base !font-bold !shadow-lg !shadow-[#F38525]/25",
  outline:
    "border border-white/70 bg-transparent text-white hover:bg-white/10",
  outlineDark:
    "border border-[#012E46]/25 bg-white text-[#012E46] hover:bg-[#EEEEEE]",
  ghost: "text-white/90 hover:bg-white/10",
  navy: "bg-[#012E46] text-white hover:opacity-92 shadow-lg shadow-[#012E46]/25",
};

export function Botao({ children, variant, href, showArrow = false, className = "", ...resto }) {
  const { onClick, type = "button", ...demais } = resto;
  const classes = juntar(BOTAO_BASE, ESTILOS_DE_BOTAO[variant] || ESTILOS_DE_BOTAO.primary, className);
  const conteudo = (
    <>
      {children}
      {showArrow && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
    </>
  );

  // Com endereço vira link em nova aba; sem endereço, botão comum.
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes} onClick={onClick} {...demais}>
        {conteudo}
      </a>
    );
  }
  return (
    <button type={type} onClick={onClick} className={classes} {...demais}>
      {conteudo}
    </button>
  );
}

// ── Marca e títulos ────────────────────────────────────────

/** Marca tipográfica: PEDIDO (branco/petróleo) seguido de PRIME (laranja). */
const CLASSE_DA_MARCA = "pp-landing-display inline-flex items-baseline gap-2 text-[1.35rem] leading-none tracking-[0.04em]";

export function Wordmark({ escuro = false, className = "" }) {
  const corDoPedido = escuro ? "text-white" : "text-[#012E46]";
  return (
    <span className={juntar(CLASSE_DA_MARCA, className)}>
      <span className={corDoPedido}>PEDIDO</span>
      <span className="text-[#F38525]">PRIME</span>
    </span>
  );
}

const COR_DO_SELO = { laranja: "text-[#F38525]", branco: "text-white/80" };

export function SectionEyebrow({ children, tom = "laranja" }) {
  const cor = COR_DO_SELO[tom] ?? COR_DO_SELO.laranja;
  return <p className={juntar("text-[11px] font-bold uppercase tracking-[0.22em]", cor)}>{children}</p>;
}

// Cores do cabeçalho de seção, por fundo.
const CABECALHO_CLARO = { titulo: "text-[#012E46]", desc: "text-[#012E46]/70" };
const CABECALHO_ESCURO = { titulo: "text-white", desc: "text-white/80" };

const TITULO_DE_SECAO = "pp-landing-display mt-3 text-[clamp(1.85rem,1.2rem+2.2vw,2.75rem)] leading-[1.05] tracking-[0.02em]";

// Título com a parte em destaque (laranja) separada por um espaço.
function TituloComDestaque({ titulo, destaque, classe }) {
  return (
    <h2 className={classe}>
      {titulo}
      {destaque && (
        <>
          {" "}
          <span className="text-[#F38525]">{destaque}</span>
        </>
      )}
    </h2>
  );
}

export function SectionHeading({ badge, titulo, tituloAccent, desc, align = "center", claro = false, className = "" }) {
  const cores = claro ? CABECALHO_ESCURO : CABECALHO_CLARO;
  const alinhamento = align === "left" ? "text-left" : "mx-auto text-center";
  const centralizaDescricao = align === "center" ? "mx-auto" : "";
  return (
    <Reveal className={juntar("max-w-3xl", alinhamento, className)}>
      {badge && <SectionEyebrow tom="laranja">{badge}</SectionEyebrow>}
      <TituloComDestaque titulo={titulo} destaque={tituloAccent} classe={juntar(TITULO_DE_SECAO, cores.titulo)} />
      {desc && (
        <p className={juntar("mt-4 max-w-2xl text-base leading-7", centralizaDescricao, cores.desc)}>{desc}</p>
      )}
    </Reveal>
  );
}

/** Título de card de funcionalidade/benefício/etapa — Inter 18px/700, único em toda a landing. */
export function CardTitle({ children, claro = false, className = "" }) {
  return <h3 className={juntar("text-lg font-bold", claro ? "text-white" : "text-[#012E46]", className)}>{children}</h3>;
}

// ── Molduras de dispositivo (CSS puro) para as CAPTURAS REAIS do sistema ──
// As imagens em /img/landing/telas/ são screenshots das telas atuais do
// Pedido Prime (dados fictícios de demonstração). A moldura é só desenho;
// o conteúdo da tela nunca é ilustração.

const CLASSE_DA_CAPTURA = "h-full w-full object-cover object-top";

/** Notebook/computador: tela 16:10 + base. */
export function MolduraComputador({ src, alt, className = "", loading = "lazy", fetchPriority }) {
  return (
    <figure className={juntar("pp-device", className)}>
      <div className="rounded-[14px] bg-[#012E46] p-1.5 sm:p-2 shadow-[0_30px_70px_-35px_rgba(1,46,70,0.65)] ring-1 ring-white/10">
        <div className="aspect-[16/10] overflow-hidden rounded-[8px] bg-white">
          <img src={src} alt={alt} loading={loading} decoding="async" fetchPriority={fetchPriority} className={CLASSE_DA_CAPTURA} />
        </div>
      </div>
      <div aria-hidden="true" className="mx-auto h-[10px] w-[108%] -translate-x-[3.7%] rounded-b-[14px] bg-gradient-to-b from-[#EEEEEE] to-[#012E46]/35" />
    </figure>
  );
}

// Tablet e celular mudam só a proporção, o raio e a sombra.
function MolduraDeAparelho({ src, alt, className, loading, corpo, tela }) {
  return (
    <figure className={juntar("pp-device", corpo, className)}>
      <div className={tela}>
        <img src={src} alt={alt} loading={loading} decoding="async" className={CLASSE_DA_CAPTURA} />
      </div>
    </figure>
  );
}

/** Tablet em pé (3:4). */
export function MolduraTablet({ src, alt, className = "", loading = "lazy" }) {
  return (
    <MolduraDeAparelho
      {...{ src, alt, className, loading }}
      corpo="rounded-[20px] bg-[#012E46] p-2 sm:p-2.5 shadow-[0_30px_70px_-35px_rgba(1,46,70,0.65)] ring-1 ring-white/10"
      tela="aspect-[3/4] overflow-hidden rounded-[12px] bg-white"
    />
  );
}

/** Celular (9:19,5). */
export function MolduraCelular({ src, alt, className = "", loading = "lazy" }) {
  return (
    <MolduraDeAparelho
      {...{ src, alt, className, loading }}
      corpo="rounded-[22px] bg-[#012E46] p-1.5 sm:p-2 shadow-[0_30px_70px_-30px_rgba(1,46,70,0.7)] ring-1 ring-white/10"
      tela="aspect-[9/19.5] overflow-hidden rounded-[16px] bg-white"
    />
  );
}

/** Legenda padrão das capturas — deixa claro que a tela é real e os dados são de demonstração. */
export function LegendaTelaReal({ claro = false, className = "" }) {
  return (
    <p className={juntar("text-xs", claro ? "text-white/70" : "text-[#012E46]/60", className)}>
      Telas reais do Pedido Prime · dados de demonstração
    </p>
  );
}

// ── Imagem ─────────────────────────────────────────────────

export function Picture({ src, fallback, alt, className = "", imgClassName = "", loading = "lazy", fetchPriority }) {
  // A fonte WebP vale para quem a suporta; a <img> cobre os demais.
  return (
    <picture className={className}>
      <source srcSet={src} type="image/webp" />
      <img src={fallback || src} alt={alt} loading={loading} decoding="async" fetchPriority={fetchPriority} className={imgClassName} />
    </picture>
  );
}
