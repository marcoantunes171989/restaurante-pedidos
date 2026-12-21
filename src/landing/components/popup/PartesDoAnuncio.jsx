import { ArrowRight as SetaParaDireita, Bike, MessageCircle, Sparkles, X } from "lucide-react";
import { linkWhatsappConsultor } from "../../../config/contato";
import { EM_BREVE, NOME_SISTEMA, POPUP_NOVIDADES } from "../../content";
import { LINK_EM_NOVA_ABA } from "../../atributosDeLink.js";

const { cta: TEXTO_DO_CONVITE, fechar: TEXTO_DE_DISPENSA } = POPUP_NOVIDADES;

// Ícone de cada novidade; chave desconhecida usa o brilho.
const ICONE_DA_NOVIDADE = { messageCircle: MessageCircle, bike: Bike };

const CLASSES_DO_PAINEL =
  "pp-popup-painel pointer-events-auto relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_30px_80px_-20px_rgba(1,46,70,0.55)] sm:w-[560px] sm:max-w-[calc(100vw-48px)] sm:rounded-[24px]";
const CLASSES_DO_BOTAO_X =
  "absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-white/85 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525]";
const CLASSES_DO_SELO =
  "relative inline-flex items-center gap-1.5 rounded-full bg-[#F38525] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#012E46]";
const CLASSES_DO_QUADRO_DO_ICONE =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]";
const CLASSES_DO_BOTAO_DISPENSAR =
  "min-h-[44px] rounded-xl px-4 text-sm font-semibold text-[#012E46]/75 transition hover:bg-[#EEEEEE] hover:text-[#012E46]";
const CLASSES_DO_LINK_DO_CONVITE =
  "btn-laranja inline-flex min-h-[48px] items-center justify-center gap-2 !rounded-xl !px-6 !text-base !font-bold";
const CLASSES_DA_FAIXA_DE_ACOES =
  "flex flex-col-reverse gap-2 border-t border-[#012E46]/10 px-6 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-7";
const ESTILO_DO_HALO = { background: "radial-gradient(closest-side, rgba(243,133,37,0.55), transparent)" };
const ESTILO_DA_CAIXA = { paddingBottom: "env(safe-area-inset-bottom)" };

// Atributos de acessibilidade e de teste da caixa de diálogo.
const ATRIBUTOS_DO_DIALOGO = {
  role: "dialog",
  "aria-modal": "true",
  "aria-labelledby": "popup-novidades-titulo",
  "aria-describedby": "popup-novidades-desc",
  "data-testid": "popup-novidades",
};

// Estrutura do anúncio: um fundo escuro que fecha ao clicar e, acima dele, a
// caixa de diálogo centralizada (no celular ela fica colada embaixo, como gaveta).
export function CamadasDoAnuncio({ painelRef, onFechar, children }) {
  const fundoEscuro = (
    <div
      className="pp-popup-fundo fixed inset-0 z-[140] bg-[#012E46]/60 backdrop-blur-[2px]"
      onClick={onFechar}
      aria-hidden="true"
    />
  );
  const caixaDeDialogo = (
    <div ref={painelRef} {...ATRIBUTOS_DO_DIALOGO} className={CLASSES_DO_PAINEL} style={ESTILO_DA_CAIXA}>
      {children}
    </div>
  );

  return (
    <>
      {fundoEscuro}
      <div className="pointer-events-none fixed inset-0 z-[141] flex items-end justify-center sm:items-center sm:p-6">
        {caixaDeDialogo}
      </div>
    </>
  );
}

function BotaoFecharAnuncio({ botaoRef, onFechar }) {
  return (
    <button ref={botaoRef} type="button" onClick={onFechar} aria-label="Fechar anúncio" className={CLASSES_DO_BOTAO_X}>
      <X className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

function SeloDoAnuncio({ children }) {
  return (
    <p className={CLASSES_DO_SELO}>
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      {children}
    </p>
  );
}

function TituloDoAnuncio({ titulo, destaque }) {
  return (
    <h2
      id="popup-novidades-titulo"
      className="pp-landing-display relative mt-3 pr-10 text-[clamp(1.6rem,1.2rem+1.6vw,2.1rem)] leading-[1.05] tracking-[0.02em]"
    >
      {titulo} <span className="text-[#F38525]">{destaque}</span>
    </h2>
  );
}

export function TopoDoAnuncio({ botaoFecharRef, onFechar }) {
  const { selo, titulo, tituloAccent, desc } = POPUP_NOVIDADES;
  return (
    <div className="relative overflow-hidden bg-[#012E46] px-6 pb-6 pt-6 text-white sm:px-7">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-50 blur-3xl"
        style={ESTILO_DO_HALO}
      />
      <BotaoFecharAnuncio botaoRef={botaoFecharRef} onFechar={onFechar} />
      <SeloDoAnuncio>{selo}</SeloDoAnuncio>
      <TituloDoAnuncio titulo={titulo} destaque={tituloAccent} />
      <p id="popup-novidades-desc" className="relative mt-2 text-sm leading-6 text-white/80">
        {desc}
      </p>
    </div>
  );
}

function CartaoDeNovidade({ novidade }) {
  const { icon, titulo, desc } = novidade;
  const IconeDaNovidade = ICONE_DA_NOVIDADE[icon] || Sparkles;
  const textoDoResumo = POPUP_NOVIDADES.resumos[titulo] || desc;
  const textos = (
    <>
      <p className="text-base font-bold text-[#012E46]">{titulo}</p>
      <p className="mt-1 text-sm leading-6 text-[#012E46]/75">{textoDoResumo}</p>
    </>
  );
  const cartao = (
    <li className="flex gap-4 rounded-2xl border border-[#012E46]/10 bg-[#EEEEEE]/60 p-4">
      <span className={CLASSES_DO_QUADRO_DO_ICONE}>
        <IconeDaNovidade className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div>{textos}</div>
    </li>
  );
  return cartao;
}

export function NovidadesEmBreve() {
  const cartoes = EM_BREVE.itens.map((novidade) => <CartaoDeNovidade key={novidade.titulo} novidade={novidade} />);
  return <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5 sm:px-7">{cartoes}</ul>;
}

const TEXTO_PARA_O_CONSULTOR = `Olá! Quero saber mais sobre as novidades do ${NOME_SISTEMA}: integração com iFood e 99Food e atendente com IA no WhatsApp.`;

function BotaoAgoraNao({ onFechar }) {
  return (
    <button type="button" onClick={onFechar} className={CLASSES_DO_BOTAO_DISPENSAR}>
      {TEXTO_DE_DISPENSA}
    </button>
  );
}

function LinkFalarComConsultor({ onFechar }) {
  const destino = linkWhatsappConsultor(TEXTO_PARA_O_CONSULTOR);
  return (
    <a href={destino} {...LINK_EM_NOVA_ABA} onClick={onFechar} className={CLASSES_DO_LINK_DO_CONVITE}>
      {TEXTO_DO_CONVITE}
      <SetaParaDireita className="h-4 w-4" aria-hidden />
    </a>
  );
}

export function RodapeDoAnuncio({ onFechar }) {
  return (
    <div className={CLASSES_DA_FAIXA_DE_ACOES}>
      <BotaoAgoraNao onFechar={onFechar} />
      <LinkFalarComConsultor onFechar={onFechar} />
    </div>
  );
}
