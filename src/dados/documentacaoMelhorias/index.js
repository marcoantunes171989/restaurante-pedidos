import { MODULOS_DOCUMENTACAO, STATUS_MELHORIA } from "./modulos.js";
import { MELHORIAS_CAIXA_PDV } from "./caixa-pdv.js";
import { MELHORIAS_CADASTROS } from "./cadastros.js";
import { MELHORIAS_CONFIGURACOES } from "./configuracoes.js";
import { MELHORIAS_CRM_WHATSAPP } from "./crm-whatsapp.js";
import { MELHORIAS_GERENCIAL } from "./gerencial.js";
import { MELHORIAS_OPERACAO } from "./operacao.js";
import { MELHORIAS_FISCAL } from "./fiscal.js";

export { MODULOS_DOCUMENTACAO, STATUS_MELHORIA };

// Uma lista por módulo (id do módulo → melhorias). Módulo sem arquivo ainda fica com lista vazia.
// Ao criar o arquivo de um módulo novo, registre-o aqui.
export const MELHORIAS_POR_MODULO = Object.freeze({
  "caixa-pdv": MELHORIAS_CAIXA_PDV,
  cadastros: MELHORIAS_CADASTROS,
  configuracoes: MELHORIAS_CONFIGURACOES,
  "crm-whatsapp": MELHORIAS_CRM_WHATSAPP,
  fiscal: MELHORIAS_FISCAL,
  gerencial: MELHORIAS_GERENCIAL,
  operacao: MELHORIAS_OPERACAO,
});

/** Melhorias de um módulo, da mais recente para a mais antiga (empate: ordem do arquivo). */
export function melhoriasDoModulo(moduloId) {
  const lista = MELHORIAS_POR_MODULO[moduloId] || [];
  return lista
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.data < b.m.data ? 1 : a.m.data > b.m.data ? -1 : a.i - b.i))
    .map(({ m }) => m);
}

/** Quantas melhorias cada módulo tem (para o contador dos filtros). */
export function contagemPorModulo() {
  return Object.fromEntries(MODULOS_DOCUMENTACAO.map((m) => [m.id, (MELHORIAS_POR_MODULO[m.id] || []).length]));
}

/** 2026-12-20 → 20/12/2026 (sem passar por Date, para não deslocar o dia por fuso). */
export function dataBR(iso = "") {
  const [a, m, d] = String(iso).split("-");
  return a && m && d ? `${d}/${m}/${a}` : "";
}
