import { MODULOS_DOCUMENTACAO, STATUS_MELHORIA } from "./modulos.js";
import { MELHORIAS_CAIXA_PDV } from "./caixa-pdv.js";
import { MELHORIAS_CADASTROS } from "./cadastros.js";
import { MELHORIAS_CONFIGURACOES } from "./configuracoes.js";
import { MELHORIAS_CRM_WHATSAPP } from "./crm-whatsapp.js";
import { MELHORIAS_FINANCEIRO } from "./financeiro.js";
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
  financeiro: MELHORIAS_FINANCEIRO,
  fiscal: MELHORIAS_FISCAL,
  gerencial: MELHORIAS_GERENCIAL,
  operacao: MELHORIAS_OPERACAO,
});

// "Recentes": o que foi feito ou liberado a partir desta data. Mude aqui para mover a janela.
export const RECENTES_DESDE = "2026-12-19";
export const MODULO_RECENTES = Object.freeze({ id: "recentes", nome: "Recentes", descricao: `Melhorias feitas ou liberadas em produção desde ${dataBR(RECENTES_DESDE)}, da liberação mais nova para a mais antiga.` });

const quando = (m) => m.liberadoEm || m.data;
const maisNovaPrimeiro = (a, b) => (quando(a.m) < quando(b.m) ? 1 : quando(a.m) > quando(b.m) ? -1 : a.i - b.i);

/** Melhorias de um módulo, da liberação mais recente para a mais antiga (empate: ordem do arquivo). */
export function melhoriasDoModulo(moduloId) {
  const lista = MELHORIAS_POR_MODULO[moduloId] || [];
  return lista.map((m, i) => ({ m, i })).sort(maisNovaPrimeiro).map(({ m }) => m);
}

/** Melhorias recentes de todos os módulos, cada uma com o id do seu módulo. */
export function melhoriasRecentes(desde = RECENTES_DESDE) {
  return Object.entries(MELHORIAS_POR_MODULO)
    .flatMap(([moduloId, lista]) => lista.map((m) => ({ ...m, moduloId })))
    .filter((m) => m.data >= desde || (m.liberadoEm || "").slice(0, 10) >= desde)
    .map((m, i) => ({ m, i }))
    .sort(maisNovaPrimeiro)
    .map(({ m }) => m);
}

/** Quantas melhorias cada módulo tem (para o contador dos filtros). */
export function contagemPorModulo() {
  return Object.fromEntries(MODULOS_DOCUMENTACAO.map((m) => [m.id, (MELHORIAS_POR_MODULO[m.id] || []).length]));
}

/** 2026-12-20 → 20/12/2026 (sem passar por Date, para não deslocar o dia por fuso). */
export function dataBR(iso = "") {
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : "";
}

/** "2026-12-20 20:30" → "20/12/2026 20:30" (só a data se não houver hora). */
export function dataHoraBR(iso = "") {
  const hora = String(iso).slice(11, 16);
  return hora ? `${dataBR(iso)} ${hora}` : dataBR(iso);
}
