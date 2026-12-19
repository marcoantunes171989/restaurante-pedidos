import { useEffect } from "react";

// Chama `onFora` ao clicar fora de TODOS os refs informados: o painel E o botão
// que o abre. O botão precisa estar na lista porque, com o painel renderizado por
// Portal em document.body, ele deixa de ser descendente do botão no DOM. Sem checar
// o botão, o mousedown do clique que abre seria tratado como "fora" e fecharia o
// painel antes do onClick do botão rodar (abriria e fecharia no mesmo clique).
export function useOutsideClick(refs, ativo, onFora) {
  useEffect(() => {
    if (!ativo) return undefined;
    const alvoDentro = (alvo) => refs.some(({ current }) => current && current.contains(alvo));
    const aoPressionar = ({ target }) => {
      if (alvoDentro(target) === false) onFora();
    };
    document.addEventListener("mousedown", aoPressionar);
    return () => document.removeEventListener("mousedown", aoPressionar);
  }, [ativo, refs, onFora]);
}
