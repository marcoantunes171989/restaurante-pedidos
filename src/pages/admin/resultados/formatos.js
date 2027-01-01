// Os tipos de coluna das tabelas de Resultados: como aparecem na tela, no PDF e no Excel.
import { SEM_VALOR, duracao, inteiro, pct, quantidade, reais } from "../dashboard/formatos.js";

const comCasas = (n) => (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: n, maximumFractionDigits: n });
const ou = (formatar) => (v) => (v == null ? SEM_VALOR : formatar(v));

export const nota = ou(comCasas(1));
export const kg = ou((v) => `${comCasas(2)(v)} kg`);
export const gramas = ou((v) => `${inteiro(v)} g`);
export const dias = ou((v) => (v < 1 ? "menos de 1 dia" : `${inteiro(Math.floor(v))} ${Math.floor(v) === 1 ? "dia" : "dias"}`));
const mudanca = ou((v) => (Math.abs(v) < 0.05 ? "Igual" : `${pct(Math.abs(v))} a ${v > 0 ? "mais" : "menos"}`));
const comSinal = ou((v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${quantidade(Math.abs(v))}`);

/** `z`: formato do número no Excel. Coluna com `z` é número: fica à direita e pode ser somada na planilha. */
export const TIPOS = Object.freeze({
  texto: { texto: (v) => (v == null || v === "" ? SEM_VALOR : String(v)) },
  reais: { texto: reais, z: "#,##0.00" },
  inteiro: { texto: inteiro, z: "#,##0" },
  quantidade: { texto: quantidade, z: "#,##0.###" },
  pct: { texto: pct, z: "0.0" },
  mudanca: { texto: mudanca, z: "0.0", tom: (v) => (v == null || Math.abs(v) < 0.05 ? "" : v > 0 ? "dp-bom" : "dp-ruim") },
  minutos: { texto: duracao, z: "0" },
  dias: { texto: dias, z: "0.0" },
  nota: { texto: nota, z: "0.0" },
  kg: { texto: kg, z: "0.000" },
  gramas: { texto: gramas, z: "0" },
  sinal: { texto: comSinal, z: "0.###" },
});

export const tipoDe = (coluna) => TIPOS[coluna.tipo || "texto"];
export const valorDe = (coluna, linha) => (coluna.de ? coluna.de(linha) : linha[coluna.id]);
export const textoDe = (coluna, linha) => tipoDe(coluna).texto(valorDe(coluna, linha));
export const plural = (n, [um, varios]) => `${inteiro(n)} ${n === 1 ? um : varios}`;
