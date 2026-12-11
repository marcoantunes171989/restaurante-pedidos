import { useCallback, useState } from "react";

const PREFIXO = "pp_busca:";

export function lerBuscaPersistida(chave) {
  try { return sessionStorage.getItem(PREFIXO + chave) || ""; } catch { return ""; }
}

export function gravarBuscaPersistida(chave, valor) {
  try {
    if (valor) sessionStorage.setItem(PREFIXO + chave, valor);
    else sessionStorage.removeItem(PREFIXO + chave);
  } catch { /* navegador sem sessionStorage: a busca só não é lembrada */ }
}

/**
 * Texto de busca que sobrevive à troca de tela (e ao recarregar a página) na MESMA aba do navegador.
 * Cada tela usa a sua chave ("pedidos", "cozinha", "bar", "kds"); fechar a aba esquece tudo.
 */
export function useBuscaPersistida(chave) {
  const [valor, setValor] = useState(() => lerBuscaPersistida(chave));
  const definir = useCallback((novo) => { setValor(novo); gravarBuscaPersistida(chave, novo); }, [chave]);
  return [valor, definir];
}
