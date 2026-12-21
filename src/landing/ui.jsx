import { ArrowRight as SetaParaDireita } from "lucide-react";
import { useEffect, useRef } from "react";
import { LINK_EM_NOVA_ABA } from "./atributosDeLink.js";

// ────────────────────────────────────────────────────────────
//  Componentes visuais compartilhados pelas seções da landing.
//  Cores da marca: petróleo #012E46 e laranja #F38525. A marca é
//  apenas texto, sem logotipo.
//
//  Tipografia: o tamanho e o peso vêm deste arquivo, não das seções.
//    h1 do topo               Anton, definido na HeroSection
//    h2 de seção              SectionHeading, Anton
//    h3 de card               CardTitle, Inter 18px/700
//    subtítulo do topo        Inter 16-20px/400
//    corpo de seção e de card Inter 16px/400
//    texto de apoio           Inter 14px/400
//    selo acima do título     SectionEyebrow, Inter 11px/700 em maiúsculas
//    botão                    Botao, Inter 16px/700
// ────────────────────────────────────────────────────────────

const unirClasses = (...partes) => partes.join(" ");

// ── Aparecer ao rolar ──────────────────────────────────────

const LIMITES_DA_REVELACAO = { threshold: 0.12, rootMargin: "0px 0px -8% 0px" };

// Adiciona pp-in ao elemento na primeira vez em que ele entra na tela.
function useRevelarAoAparecer(alvoRef) {
  const observarAteAparecer = () => {
    const elementoAlvo = alvoRef.current;
    if (!elementoAlvo) return undefined;
    const vigia = new IntersectionObserver((registros) => {
      for (const { isIntersecting: visivel } of registros) {
        if (!visivel) continue;
        elementoAlvo.classList.add("pp-in");
        vigia.unobserve(elementoAlvo);
      }
    }, LIMITES_DA_REVELACAO);
    vigia.observe(elementoAlvo);
    return () => vigia.disconnect();
  };
  useEffect(observarAteAparecer, [alvoRef]);
}

const atrasoDaTransicao = (ms) => (ms ? { transitionDelay: `${ms}ms` } : undefined);

export function Reveal({ as: Tag = "div", className = "", delay = 0, children }) {
  const referencia = useRef(null);
  useRevelarAoAparecer(referencia);
  const classes = unirClasses("pp-reveal", className);
  return <Tag ref={referencia} style={atrasoDaTransicao(delay)} className={classes}>{children}</Tag>;
}

// ── Botão ──────────────────────────────────────────────────

const CLASSES_BASE_DO_BOTAO =
  "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-bold tracking-wide transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525] focus-visible:ring-offset-2";

const VARIANTES_DO_BOTAO = {
  primary: "btn-laranja !rounded-xl !px-6 !py-3.5 !text-base !font-bold !shadow-lg !shadow-[#F38525]/25",
  outline: "border border-white/70 bg-transparent text-white hover:bg-white/10",
  outlineDark: "border border-[#012E46]/25 bg-white text-[#012E46] hover:bg-[#EEEEEE]",
  ghost:
    "text-white/90 hover:bg-white/10",
  navy:
    "bg-[#012E46] text-white hover:opacity-92 shadow-lg shadow-[#012E46]/25",
};

export function Botao({ children, variant, href, showArrow = false, className = "", ...resto }) {
  const { onClick, type = "button", ...demais } = resto;
  const classes = unirClasses(CLASSES_BASE_DO_BOTAO, VARIANTES_DO_BOTAO[variant] || VARIANTES_DO_BOTAO.primary, className);
  const conteudo = (
    <>
      {children}
      {showArrow && <SetaParaDireita className="h-4 w-4" aria-hidden="true" />}
    </>
  );

  // Com href o botão vira link em nova aba; sem href, é um botão comum.
  if (href) {
    return (
      <a href={href} {...LINK_EM_NOVA_ABA} className={classes} onClick={onClick} {...demais}>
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

/** Marca tipográfica: PEDIDO (branco ou petróleo) seguido de PRIME (laranja). */
const CLASSES_DA_MARCA = "pp-landing-display inline-flex items-baseline gap-2 text-[1.35rem] leading-none tracking-[0.04em]";

const COR_DA_SEGUNDA_PALAVRA = "text-[#F38525]";

export function Wordmark({ className = "", escuro = false }) {
  const corDaPrimeiraPalavra = escuro ? "text-white" : "text-[#012E46]";
  const marca = (
    <span className={unirClasses(CLASSES_DA_MARCA, className)}>
      <span className={corDaPrimeiraPalavra}>PEDIDO</span>
      <span className={COR_DA_SEGUNDA_PALAVRA}>PRIME</span>
    </span>
  );
  return marca;
}

const COR_POR_TOM = { laranja: "text-[#F38525]", branco: "text-white/80" };

export function SectionEyebrow({ tom = "laranja", children }) {
  const corDoTexto = COR_POR_TOM[tom] ?? COR_POR_TOM.laranja;
  return <p className={unirClasses("text-[11px] font-bold uppercase tracking-[0.22em]", corDoTexto)}>{children}</p>;
}

// Cores do cabeçalho de seção conforme o fundo.
const CORES_SOBRE_FUNDO_CLARO = { titulo: "text-[#012E46]", desc: "text-[#012E46]/70" };
const CORES_SOBRE_FUNDO_ESCURO = { titulo: "text-white", desc: "text-white/80" };

const CLASSES_DO_TITULO_DE_SECAO =
  "pp-landing-display mt-3 text-[clamp(1.85rem,1.2rem+2.2vw,2.75rem)] leading-[1.05] tracking-[0.02em]";

// Título cuja segunda parte, em laranja, vem separada por um espaço.
function TituloComDestaque({ titulo, destaque, classe }) {
  const trechoLaranja = destaque ? (
    <>
      {" "}
      <span className="text-[#F38525]">{destaque}</span>
    </>
  ) : (
    destaque
  );
  return (
    <h2 className={classe}>
      {titulo}
      {trechoLaranja}
    </h2>
  );
}

export function SectionHeading({ badge, titulo, tituloAccent, desc, align = "center", claro = false, className = "" }) {
  const paleta = claro ? CORES_SOBRE_FUNDO_ESCURO : CORES_SOBRE_FUNDO_CLARO;
  const posicaoDoBloco = align === "left" ? "text-left" : "mx-auto text-center";
  const margemDaDescricao = align === "center" ? "mx-auto" : "";
  return (
    <Reveal className={unirClasses("max-w-3xl", posicaoDoBloco, className)}>
      {badge && <SectionEyebrow tom="laranja">{badge}</SectionEyebrow>}
      <TituloComDestaque
        titulo={titulo}
        destaque={tituloAccent}
        classe={unirClasses(CLASSES_DO_TITULO_DE_SECAO, paleta.titulo)}
      />
      {desc && (
        <p className={unirClasses("mt-4 max-w-2xl text-base leading-7", margemDaDescricao, paleta.desc)}>{desc}</p>
      )}
    </Reveal>
  );
}

/** Título de card de funcionalidade, benefício ou etapa: Inter 18px/700, igual em toda a landing. */
export function CardTitle({ children, claro = false, className = "" }) {
  const cor = claro ? "text-white" : "text-[#012E46]";
  return <h3 className={unirClasses("text-lg font-bold", cor, className)}>{children}</h3>;
}

// ── Molduras de dispositivo (CSS puro) para as CAPTURAS REAIS do sistema ──
// As imagens de /img/landing/telas/ são capturas das telas atuais do
// Pedido Prime, com dados fictícios de demonstração. A moldura é só
// desenho; o conteúdo da tela nunca é ilustração.

const CLASSES_DA_CAPTURA = "h-full w-full object-cover object-top";

/** Notebook ou computador: tela 16:10 com base. */
export function MolduraComputador({ src, alt, className = "", loading = "lazy", fetchPriority }) {
  return (
    <figure className={unirClasses("pp-device", className)}>
      <div className="rounded-[14px] bg-[#012E46] p-1.5 sm:p-2 shadow-[0_30px_70px_-35px_rgba(1,46,70,0.65)] ring-1 ring-white/10">
        <div className="aspect-[16/10] overflow-hidden rounded-[8px] bg-white">
          <img
            src={src}
            alt={alt}
            loading={loading}
            decoding="async"
            fetchPriority={fetchPriority}
            className={CLASSES_DA_CAPTURA}
          />
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mx-auto h-[10px] w-[108%] -translate-x-[3.7%] rounded-b-[14px] bg-gradient-to-b from-[#EEEEEE] to-[#012E46]/35"
      />
    </figure>
  );
}

// Tablet e celular diferem só na proporção, no raio e na sombra.
function MolduraDeAparelho({ src, alt, className, loading, corpo, tela }) {
  return (
    <figure className={unirClasses("pp-device", corpo, className)}>
      <div className={tela}>
        <img src={src} alt={alt} loading={loading} decoding="async" className={CLASSES_DA_CAPTURA} />
      </div>
    </figure>
  );
}

/** Tablet em pé, proporção 3:4. */
export function MolduraTablet({ src, alt, className = "", loading = "lazy" }) {
  return (
    <MolduraDeAparelho
      {...{ src, alt, className, loading }}
      corpo="rounded-[20px] bg-[#012E46] p-2 sm:p-2.5 shadow-[0_30px_70px_-35px_rgba(1,46,70,0.65)] ring-1 ring-white/10"
      tela="aspect-[3/4] overflow-hidden rounded-[12px] bg-white"
    />
  );
}

/** Celular, proporção 9:19,5. */
export function MolduraCelular({ src, alt, className = "", loading = "lazy" }) {
  return (
    <MolduraDeAparelho
      {...{ src, alt, className, loading }}
      corpo="rounded-[22px] bg-[#012E46] p-1.5 sm:p-2 shadow-[0_30px_70px_-30px_rgba(1,46,70,0.7)] ring-1 ring-white/10"
      tela="aspect-[9/19.5] overflow-hidden rounded-[16px] bg-white"
    />
  );
}

/** Legenda padrão das capturas: informa que a tela é real e os dados são de demonstração. */
export function LegendaTelaReal({ claro = false, className = "" }) {
  const cor = claro ? "text-white/70" : "text-[#012E46]/60";
  return (
    <p className={unirClasses("text-xs", cor, className)}>Telas reais do Pedido Prime · dados de demonstração</p>
  );
}

// ── Imagem ─────────────────────────────────────────────────

export function Picture({ src, fallback, alt, className = "", imgClassName = "", loading = "lazy", fetchPriority }) {
  // Quem suporta WebP usa o <source>; os demais caem na <img>.
  const imagem = (
    <img
      src={fallback || src}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      className={imgClassName}
    />
  );
  const fonteWebp = <source srcSet={src} type="image/webp" />;
  const quadro = <picture className={className}>{fonteWebp}{imagem}</picture>;
  return quadro;
}
