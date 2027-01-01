// O que os gráficos de barras têm em comum: a escolha fixa, a consulta do mouse, o balão e o eixo.
import { useState } from "react";

const TECLAS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

/** O balão acompanha a barra e não sai do quadro nas pontas. */
export function posicaoDoBalao(i, n, altura) {
  const meio = ((i + 0.5) / n) * 100;
  const bottom = `calc(${altura}% + 8px)`;
  if (meio < 22) return { left: 0, bottom };
  return meio > 78 ? { right: 0, bottom } : { left: `${meio}%`, bottom, transform: "translateX(-50%)" };
}

/** De quantas em quantas barras o eixo mostra o rótulo: data comprida não cabe embaixo de todas. */
export const passoDoEixo = (pontos) => (pontos.length <= 7 || pontos.every((p) => p.rotulo.length <= 3) ? 1 : Math.ceil(pontos.length / 4));

export const minuscula = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Clique, toque ou setas fixam a barra; o mouse só consulta. O gráfico inteiro é um controle (slider):
 * `controles` vai no elemento que envolve as barras. `inicial`: índice em destaque até a pessoa escolher.
 */
export function useEscolhaDeBarra(pontos, inicial) {
  const [fixo, setFixo] = useState(null);
  const [consulta, setConsulta] = useState(null);
  const n = pontos.length;
  const achado = pontos.findIndex((p) => p.id === fixo);
  const escolhida = achado < 0 ? inicial : achado;
  const noLimite = (i) => Math.min(n - 1, Math.max(0, i));
  const barraEm = (e) => {
    const area = e.currentTarget.getBoundingClientRect();
    return noLimite(Math.floor(((e.clientX - area.left) / area.width) * n));
  };
  const controles = {
    role: "slider", tabIndex: 0, "aria-valuemin": 1, "aria-valuemax": n, "aria-valuenow": escolhida + 1,
    onPointerMove: (e) => { if (e.pointerType === "mouse") setConsulta(barraEm(e)); },
    onPointerLeave: () => setConsulta(null),
    onClick: (e) => setFixo(pontos[barraEm(e)].id),
    onKeyDown: (e) => {
      const alvo = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : TECLAS[e.key] ? escolhida + TECLAS[e.key] : null;
      if (alvo == null) return;
      e.preventDefault();
      setFixo(pontos[noLimite(alvo)].id);
    },
  };
  return { escolhida, consulta, controles };
}
