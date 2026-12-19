import { useEffect } from "react";

// Trava a rolagem do body enquanto `ativo`, guardando a posição atual e
// devolvendo-a exatamente ao desligar.
//
// A técnica é position: fixed, e não só overflow: hidden, porque overflow
// hidden sozinho não impede o bounce nem a rolagem do fundo no Safari iOS. Só
// os painéis em modo "sheet" (celular) usam isto; no desktop o popover não trava
// a rolagem da página (ver FloatingPanel.jsx).
const PROPRIEDADES_TRAVADAS = ["position", "top", "left", "right", "width"];

export function useBodyScrollLock(ativo) {
  useEffect(() => {
    if (!ativo) return;
    const posicaoDaRolagem = window.scrollY;
    const { style } = document.body;

    // Estilos que o body já tinha, para restaurar sem perder nada.
    const anteriores = Object.fromEntries(PROPRIEDADES_TRAVADAS.map((nome) => [nome, style[nome]]));

    style.position = "fixed";
    style.top = `-${posicaoDaRolagem}px`;
    style.left = "0";
    style.right = "0";
    style.width = "100%";

    return () => {
      PROPRIEDADES_TRAVADAS.forEach((nome) => {
        style[nome] = anteriores[nome];
      });
      window.scrollTo(0, posicaoDaRolagem);
    };
  }, [ativo]);
}
