// Exportar e mostrar aos poucos as listas de Operação.
import { useState } from "react";
import { abrirPdf, baixarExcel } from "../resultados/exportar.js";
import { plural } from "../resultados/formatos.js";

/** Leva para Excel ou PDF o que está na tela, com a busca usada. Devolve false se o navegador bloqueou a janela. */
export function exportarLista(formato, { titulo, unidade, colunas, linhas, loja = "Restaurante", busca = "" }) {
  const pares = [["Situação", "de agora"], ...(busca.trim() ? [["Busca", busca.trim()]] : []), ["Encontrados", plural(linhas.length, unidade)]];
  if (formato === "PDF") return abrirPdf({ titulo, loja, pares, colunas, linhas });
  return baixarExcel(titulo, [{ nome: titulo, colunas, linhas }], [["Empresa", loja], ...pares]);
}

/** As primeiras linhas e o que o rodapé precisa. Trocar a `chave` (filtro ou busca) volta ao começo. */
export function useAosPoucos(lista, chave, quantas = 20) {
  const [vista, setVista] = useState({ chave, ate: quantas });
  const ate = vista.chave === chave ? vista.ate : quantas;
  return [lista.slice(0, ate), { vistas: Math.min(ate, lista.length), total: lista.length, mais: () => setVista({ chave, ate: ate + quantas }) }];
}
