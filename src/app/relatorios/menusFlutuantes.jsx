// Menus que flutuam sobre a página (renderizados em document.body com
// position:fixed): o menu "⋯" do cartão de cupom e o seletor de filtro que
// substitui o <select> nativo. Ambos calculam a posição a partir do botão
// âncora, abrem para baixo (ou para cima quando falta espaço), fecham ao
// clicar fora, com Esc ou ao rolar a página, e nunca deslocam o layout.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const CAMADA_DO_MENU = 9999;
const FOLGA_DA_BORDA = 8;
const DISTANCIA_DA_ANCORA = 6;

// Escolhe a próxima opção ao usar as setas, dando a volta nas pontas.
function irParaVizinho(focaveis, tecla) {
  const idx = focaveis.indexOf(document.activeElement);
  return tecla === "ArrowDown"
    ? focaveis[idx + 1] || focaveis[0]
    : focaveis[idx - 1] || focaveis[focaveis.length - 1];
}

// Posição fixa do menu em relação ao retângulo da âncora.
function posicaoDoMenu({ ret, largura, altura, esquerda, folgaVertical }) {
  const espacoAbaixo = window.innerHeight - ret.bottom;
  const subir = espacoAbaixo < altura + folgaVertical && ret.top > altura;
  const left = Math.max(FOLGA_DA_BORDA, Math.min(esquerda, window.innerWidth - largura - FOLGA_DA_BORDA));
  const top = subir ? ret.top - altura - DISTANCIA_DA_ANCORA : ret.bottom + DISTANCIA_DA_ANCORA;
  return { top, left, largura };
}

function estiloFixo(pos) {
  return { position: "fixed", top: pos.top, left: pos.left, width: pos.largura, zIndex: CAMADA_DO_MENU };
}

// anchorsRef/anchorId (em vez de um elemento já resolvido): o valor de um ref
// só pode ser lido dentro de efeitos e handlers, nunca durante o render.
export function MenuAcoesCupom({ anchorsRef, anchorId, aberto, onFechar, itens }) {
  const menuRef = useRef(null);
  const [pos, setPos] = useState(null);

  useEffect(() => {
    const elAncora = anchorsRef.current[anchorId];
    if (!aberto || !elAncora) { setPos(null); return; }
    const largura = 240;
    const altura = itens.length * 36 + 16;
    const reposicionar = () => {
      const ret = elAncora.getBoundingClientRect();
      setPos(posicaoDoMenu({ ret, largura, altura, esquerda: ret.right - largura, folgaVertical: 12 }));
    };
    reposicionar();
    window.addEventListener("resize", reposicionar);
    // Rolar a página fecha o menu em vez de reposicioná-lo.
    window.addEventListener("scroll", onFechar, true);
    return () => {
      window.removeEventListener("resize", reposicionar);
      window.removeEventListener("scroll", onFechar, true);
    };
  }, [aberto, anchorsRef, anchorId, itens.length, onFechar]);

  useEffect(() => {
    if (!aberto) return;
    const botoesAtivos = () => Array.from(menuRef.current.querySelectorAll("button:not(:disabled)"));
    menuRef.current?.querySelector("button:not(:disabled)")?.focus();
    const aoTeclar = (e) => {
      if (e.key === "Escape") { onFechar(); anchorsRef.current[anchorId]?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (!menuRef.current) return;
      e.preventDefault();
      irParaVizinho(botoesAtivos(), e.key)?.focus();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto, onFechar, anchorsRef, anchorId]);

  useEffect(() => {
    if (!aberto) return;
    const aoPressionar = (e) => {
      const dentro = menuRef.current?.contains(e.target) || anchorsRef.current[anchorId]?.contains(e.target);
      if (!dentro) onFechar();
    };
    document.addEventListener("mousedown", aoPressionar);
    return () => document.removeEventListener("mousedown", aoPressionar);
  }, [aberto, onFechar, anchorsRef, anchorId]);

  if (!aberto || !pos) return null;

  const classeDoItem = (it) => {
    const cor = it.disabled
      ? "cursor-not-allowed text-[var(--pp-text-muted)]"
      : it.perigo
        ? "text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)]"
        : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]";
    return `flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${cor}`;
  };
  const escolher = (it) => {
    if (it.disabled) return;
    onFechar();
    it.onClick();
  };

  return createPortal(
    <div ref={menuRef} role="menu" aria-label="Mais ações do cupom" style={estiloFixo(pos)}
      className="pp-anim-fade rounded-xl border border-[var(--pp-border)] bg-white p-1.5 shadow-[0_12px_32px_rgba(13,27,42,0.16)]">
      {itens.map((it, i) => (
        <button key={i} type="button" role="menuitem" disabled={it.disabled} title={it.disabled ? it.motivo : undefined}
          onClick={() => escolher(it)} className={classeDoItem(it)}>
          <span className="text-[var(--pp-text-muted)]" aria-hidden="true">{it.icone}</span>{it.label}
        </button>
      ))}
    </div>,
    document.body
  );
}

// A lista abre num Portal: não ocupa espaço no fluxo, não altera o botão
// âncora e o foco programático usa preventScroll para a página não "pular".
export function DropdownSelect({ valor, opcoes, onSelecionar, ariaLabel, className = "" }) {
  const [aberto, setAberto] = useState(false);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const [pos, setPos] = useState(null);
  const atual = opcoes.find((o) => o.valor === valor);
  const focarSemRolar = (el) => el?.focus({ preventScroll: true });

  useEffect(() => {
    if (!aberto) { setPos(null); return; }
    const reposicionar = () => {
      const el = btnRef.current;
      if (!el) return;
      const ret = el.getBoundingClientRect();
      const altura = Math.min(opcoes.length * 34 + 10, 260);
      setPos(posicaoDoMenu({ ret, largura: ret.width, altura, esquerda: ret.left, folgaVertical: 8 }));
    };
    const fechar = () => setAberto(false);
    reposicionar();
    window.addEventListener("resize", reposicionar);
    window.addEventListener("scroll", fechar, true);
    return () => {
      window.removeEventListener("resize", reposicionar);
      window.removeEventListener("scroll", fechar, true);
    };
  }, [aberto, opcoes.length]);

  // Ao abrir, foca a opção selecionada (ou a primeira).
  useEffect(() => {
    if (!aberto || !pos || !menuRef.current) return;
    focarSemRolar(menuRef.current.querySelector('[data-selecionado="true"]') || menuRef.current.querySelector("button"));
  }, [aberto, pos]);

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e) => {
      if (e.key === "Escape") { setAberto(false); focarSemRolar(btnRef.current); return; }
      if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !menuRef.current) return;
      e.preventDefault();
      focarSemRolar(irParaVizinho(Array.from(menuRef.current.querySelectorAll("button")), e.key));
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const aoPressionar = (e) => {
      if (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setAberto(false);
    };
    document.addEventListener("mousedown", aoPressionar);
    return () => document.removeEventListener("mousedown", aoPressionar);
  }, [aberto]);

  const escolher = (o) => {
    setAberto(false);
    onSelecionar(o.valor);
    focarSemRolar(btnRef.current);
  };

  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setAberto((v) => !v)}
        aria-haspopup="listbox" aria-expanded={aberto} aria-label={ariaLabel} className={className}>
        <span className="truncate">{atual?.rotulo || ""}</span>
        <span aria-hidden="true" className="ml-1.5 shrink-0 text-[9px] text-[var(--pp-text-muted)]">▾</span>
      </button>
      {aberto && pos && createPortal(
        <div ref={menuRef} role="listbox" aria-label={ariaLabel} style={estiloFixo(pos)}
          className="pp-anim-fade max-h-64 overflow-auto rounded-[10px] border border-[var(--pp-border)] bg-white p-1 shadow-[0_12px_32px_rgba(13,27,42,0.16)]">
          {opcoes.map((o) => {
            const selecionada = o.valor === valor;
            return (
              <button key={o.valor} type="button" role="option" aria-selected={selecionada} data-selecionado={selecionada}
                onClick={() => escolher(o)}
                className={`block w-full truncate rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                  selecionada ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"
                }`}>
                {o.rotulo}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
