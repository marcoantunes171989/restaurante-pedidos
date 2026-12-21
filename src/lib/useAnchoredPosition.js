import { useCallback, useEffect, useState } from "react";

// Popover ancorado ao botão que o abre (desktop e tablet, a partir de 640px,
// o mesmo breakpoint `sm:` do resto do projeto).
//
// A posição sai de getBoundingClientRect() e é refeita em resize,
// orientationchange e scroll (de qualquer ancestral rolável, não só da página:
// o listener de scroll usa capture). Há tratamento de colisão: a borda direita
// do popover acompanha a do botão e, se não couber, ele é deslocado para dentro
// da tela; sem espaço suficiente abaixo, ele abre para cima.
//
// Abaixo de 640px o hook devolve `pos: null`: quem o usa decide renderizar em
// modo "sheet" (celular) nesse caso.

const CONSULTA_DESKTOP = "(min-width: 640px)";
// Altura mínima/máxima do popover e espaço abaixo que já justifica abrir para baixo.
const ALTURA_MINIMA_PX = 200;
const ALTURA_MAXIMA_PX = 600;
const ESPACO_CONFORTAVEL_ABAIXO_PX = 240;

const limitarAltura = (espaco) => Math.max(ALTURA_MINIMA_PX, Math.min(ALTURA_MAXIMA_PX, espaco));

// Calcula { top, left, width, maxHeight } para o retângulo do gatilho.
function posicionarPopover(gatilho, medidas) {
  const { gap, margin, width } = medidas;
  const { innerWidth: larguraTela, innerHeight: alturaTela } = window;
  const largura = Math.min(width, larguraTela - margin * 2);

  // Alinha a borda direita ao gatilho e, se sair da tela, empurra para dentro.
  const esquerdaIdeal = Math.max(gatilho.right - largura, margin);
  const left = esquerdaIdeal + largura > larguraTela - margin ? larguraTela - margin - largura : esquerdaIdeal;

  const espacoAbaixo = alturaTela - gatilho.bottom - gap - margin;
  const espacoAcima = gatilho.top - gap - margin;
  if (espacoAbaixo >= ESPACO_CONFORTAVEL_ABAIXO_PX || espacoAbaixo >= espacoAcima) {
    return { top: gatilho.bottom + gap, left, width: largura, maxHeight: limitarAltura(espacoAbaixo) };
  }
  const maxHeight = limitarAltura(espacoAcima);
  return { top: Math.max(margin, gatilho.top - gap - maxHeight), left, width: largura, maxHeight };
}

const telaDeDesktop = () => typeof window !== "undefined" && window.matchMedia(CONSULTA_DESKTOP).matches;

export function useAnchoredPosition(anchorRef, ativo, opcoes = {}) {
  const { gap = 8, margin = 16, width = 384 } = opcoes;
  const [ehDesktop, setEhDesktop] = useState(telaDeDesktop);
  const [posicaoPopover, definirPosicaoPopover] = useState(null);

  // Mantém `ehDesktop` em dia com o breakpoint desktop/celular.
  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_DESKTOP);
    const sincronizar = () => setEhDesktop(consulta.matches);
    sincronizar();
    consulta.addEventListener("change", sincronizar);
    return () => {
      consulta.removeEventListener("change", sincronizar);
    };
  }, []);

  const recalcularPosicao = useCallback(() => {
    if (!anchorRef.current) { return; }
    const caixaDoGatilho = anchorRef.current.getBoundingClientRect();
    definirPosicaoPopover(posicionarPopover(caixaDoGatilho, { gap, margin, width }));
  }, [anchorRef, gap, margin, width]);

  // Com o popover aberto no desktop, recalcula a posição a cada evento que possa mover o gatilho.
  useEffect(() => {
    // O queueMicrotask evita que este setPos(null) seja tratado como "síncrono
    // dentro do efeito" (mesmo idioma de NotificationSettings.jsx, em
    // recarregarStatus).
    if (!ativo || !ehDesktop) {
      queueMicrotask(() => definirPosicaoPopover(null));
      return;
    }
    recalcularPosicao();

    let quadro = 0;
    const recalcular = () => {
      if (quadro) return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        recalcularPosicao();
      });
    };
    const eventos = ["resize", "orientationchange"];
    eventos.forEach((nome) => window.addEventListener(nome, recalcular));
    const opcoesDoScroll = { passive: true, capture: true };
    window.addEventListener("scroll", recalcular, opcoesDoScroll);
    return () => {
      eventos.forEach((nome) => window.removeEventListener(nome, recalcular));
      window.removeEventListener("scroll", recalcular, { capture: true });
      if (quadro) cancelAnimationFrame(quadro);
    };
  }, [ativo, ehDesktop, recalcularPosicao]);

  return { pos: posicaoPopover, ehDesktop };
}
