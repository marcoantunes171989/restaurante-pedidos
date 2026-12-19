import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Bike, MessageCircle, Sparkles, X } from "lucide-react";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";
import { useFocusTrap } from "../../lib/useFocusTrap";
import { linkWhatsappConsultor } from "../../config/contato";
import { EM_BREVE, NOME_SISTEMA, POPUP_NOVIDADES } from "../content";
import { ehPaginaInicial } from "../utils";

const ICONES_DAS_NOVIDADES = { bike: Bike, messageCircle: MessageCircle };

const ESPERA_ENTRE_TENTATIVAS_MS = 1000;
const SELETOR_DE_DIALOGOS = '[role="dialog"][aria-modal="true"]';

const PAINEL =
  "pp-popup-painel pointer-events-auto relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] bg-white shadow-[0_30px_80px_-20px_rgba(1,46,70,0.55)] sm:w-[560px] sm:max-w-[calc(100vw-48px)] sm:rounded-[24px]";
const BOTAO_FECHAR =
  "absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-white/85 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525]";
const BRILHO = { background: "radial-gradient(closest-side, rgba(243,133,37,0.55), transparent)" };

// Algum outro diálogo modal (ex.: formulário de contato) já está na tela?
function outroDialogoAberto(painel) {
  return [...document.querySelectorAll(SELETOR_DE_DIALOGOS)].some((dialogo) => dialogo !== painel);
}

/**
 * Decide quando o anúncio aparece: `atrasoMs` depois de a página inicial
 * carregar, e uma única vez por carregamento (o estado vive só em memória;
 * fechar não reabre, atualizar a página mostra de novo). Se houver outro
 * modal aberto, espera ele fechar.
 */
function useAberturaUnica(painelRef, atrasoMs) {
  const [aberto, setAberto] = useState(false);
  const jaAbriu = useRef(false);

  useEffect(() => {
    // Só a página inicial mostra o anúncio.
    if (!ehPaginaInicial(window.location.pathname)) return undefined;

    let espera;
    const tentarAbrir = () => {
      if (jaAbriu.current) return;
      // Outro modal na tela: tenta de novo daqui a pouco, sem abrir por cima.
      if (outroDialogoAberto(painelRef.current)) {
        espera = setTimeout(tentarAbrir, ESPERA_ENTRE_TENTATIVAS_MS);
        return;
      }
      jaAbriu.current = true;
      setAberto(true);
    };
    espera = setTimeout(tentarAbrir, atrasoMs);
    return () => clearTimeout(espera);
  }, [atrasoMs, painelRef]);

  const fechar = useCallback(() => setAberto(false), []);
  return { aberto, fechar };
}

// Com o anúncio aberto: foco no botão de fechar, Esc fecha e, ao sair, o foco
// volta para o elemento que o tinha antes.
function useTecladoEFoco(aberto, fechar, botaoFecharRef) {
  const focoAnterior = useRef(null);

  useEffect(() => {
    if (!aberto) return undefined;
    focoAnterior.current = document.activeElement;
    const focar = setTimeout(() => botaoFecharRef.current?.focus(), 0);
    const aoTeclar = (evento) => {
      if (evento.key === "Escape") fechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      clearTimeout(focar);
      document.removeEventListener("keydown", aoTeclar);
      if (focoAnterior.current instanceof HTMLElement) focoAnterior.current.focus();
    };
  }, [aberto, fechar, botaoFecharRef]);
}

function CabecalhoDoAnuncio({ botaoFecharRef, onFechar }) {
  return (
    <div className="relative overflow-hidden bg-[#012E46] px-6 pb-6 pt-6 text-white sm:px-7">
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-50 blur-3xl" style={BRILHO} />
      <button ref={botaoFecharRef} type="button" onClick={onFechar} aria-label="Fechar anúncio" className={BOTAO_FECHAR}>
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
      <p className="relative inline-flex items-center gap-1.5 rounded-full bg-[#F38525] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#012E46]">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        {POPUP_NOVIDADES.selo}
      </p>
      <h2
        id="popup-novidades-titulo"
        className="pp-landing-display relative mt-3 pr-10 text-[clamp(1.6rem,1.2rem+1.6vw,2.1rem)] leading-[1.05] tracking-[0.02em]"
      >
        {POPUP_NOVIDADES.titulo} <span className="text-[#F38525]">{POPUP_NOVIDADES.tituloAccent}</span>
      </h2>
      <p id="popup-novidades-desc" className="relative mt-2 text-sm leading-6 text-white/80">
        {POPUP_NOVIDADES.desc}
      </p>
    </div>
  );
}

function ListaDeNovidades() {
  return (
    <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5 sm:px-7">
      {EM_BREVE.itens.map((novidade) => {
        const Icone = ICONES_DAS_NOVIDADES[novidade.icon] || Sparkles;
        const resumo = POPUP_NOVIDADES.resumos[novidade.titulo] || novidade.desc;
        return (
          <li key={novidade.titulo} className="flex gap-4 rounded-2xl border border-[#012E46]/10 bg-[#EEEEEE]/60 p-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F38525] text-[#012E46]">
              <Icone className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div>
              <p className="text-base font-bold text-[#012E46]">{novidade.titulo}</p>
              <p className="mt-1 text-sm leading-6 text-[#012E46]/75">{resumo}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AcoesDoAnuncio({ onFechar }) {
  const saberMais = linkWhatsappConsultor(
    `Olá! Quero saber mais sobre as novidades do ${NOME_SISTEMA}: integração com iFood e 99Food e atendente com IA no WhatsApp.`,
  );
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-[#012E46]/10 px-6 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-7">
      <button
        type="button"
        onClick={onFechar}
        className="min-h-[44px] rounded-xl px-4 text-sm font-semibold text-[#012E46]/75 transition hover:bg-[#EEEEEE] hover:text-[#012E46]"
      >
        {POPUP_NOVIDADES.fechar}
      </button>
      <a
        href={saberMais}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onFechar}
        className="btn-laranja inline-flex min-h-[48px] items-center justify-center gap-2 !rounded-xl !px-6 !text-base !font-bold"
      >
        {POPUP_NOVIDADES.cta}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}

// Camadas do anúncio: fundo escuro (clicar fecha) e, por cima, a caixa de
// diálogo centralizada (no celular, colada embaixo como uma "gaveta").
function MoldeDoAnuncio({ painelRef, onFechar, children }) {
  return (
    <>
      <div
        className="pp-popup-fundo fixed inset-0 z-[140] bg-[#012E46]/60 backdrop-blur-[2px]"
        onClick={onFechar}
        aria-hidden="true"
      />
      <div className="pointer-events-none fixed inset-0 z-[141] flex items-end justify-center sm:items-center sm:p-6">
        <div
          ref={painelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="popup-novidades-titulo"
          aria-describedby="popup-novidades-desc"
          data-testid="popup-novidades"
          className={PAINEL}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {children}
        </div>
      </div>
    </>
  );
}

/**
 * Anúncio "Em breve" da página inicial. Fecha no X, em "Agora não", no fundo
 * escuro, na tecla Esc ou ao clicar em "Quero saber mais".
 */
export default function PopupNovidades({ atrasoMs = POPUP_NOVIDADES.atrasoMs }) {
  const painelRef = useRef(null);
  const botaoFecharRef = useRef(null);
  const { aberto, fechar } = useAberturaUnica(painelRef, atrasoMs);

  useBodyScrollLock(aberto);
  useFocusTrap(painelRef, aberto);
  useTecladoEFoco(aberto, fechar, botaoFecharRef);

  if (!aberto) return null;

  return createPortal(
    <MoldeDoAnuncio painelRef={painelRef} onFechar={fechar}>
      <CabecalhoDoAnuncio botaoFecharRef={botaoFecharRef} onFechar={fechar} />
      <ListaDeNovidades />
      <AcoesDoAnuncio onFechar={fechar} />
    </MoldeDoAnuncio>,
    document.body,
  );
}
