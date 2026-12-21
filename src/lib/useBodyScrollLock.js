import { useEffect } from "react";

// Trava a rolagem do body enquanto `ativo` e devolve a posição exata ao desligar.
//
// Usa position: fixed (e não só overflow: hidden) porque overflow hidden sozinho
// não impede o bounce nem a rolagem do fundo no Safari iOS. Só os painéis em modo
// "sheet" (celular) usam isto; no desktop o popover não trava a rolagem da página
// (ver FloatingPanel.jsx).
const PROPRIEDADES_TRAVADAS = ["position", "top", "left", "right", "width"];

export function useBodyScrollLock(travar) {
  useEffect(() => {
    if (!travar) return undefined;
    const rolagemAtual = window.scrollY;
    const { style: estiloDoBody } = document.body;

    // Valores que o body já tinha, para restaurar tudo no fim.
    const originais = PROPRIEDADES_TRAVADAS.map((nome) => [nome, estiloDoBody[nome]]);

    Object.assign(estiloDoBody, { position: "fixed", top: `-${rolagemAtual}px`, left: "0", right: "0", width: "100%" });

    const destravar = () => {
      for (const [nome, valor] of originais) estiloDoBody[nome] = valor;
      window.scrollTo(0, rolagemAtual);
    };
    return destravar;
  }, [travar]);
}
