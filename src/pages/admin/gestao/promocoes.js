// Situação da promoção e o que impede de salvar. Funções puras.
import { dataLocal } from "../../../lib/periodos.js";
import { promocaoVigente, relogioDaLoja } from "../../../app/promocaoRegras.js";

export const data = (iso) => dataLocal(iso).toLocaleDateString("pt-BR");

/** agora: valendo. depois: ligada, mas fora do dia ou da hora. fim: terminou. pausada: desligada. */
export function situacaoDaPromocao(p, agora, fuso) {
  if (!p.ativo) return "pausada";
  if (p.dataFim && relogioDaLoja(agora, fuso).data > p.dataFim) return "fim";
  return promocaoVigente(p, agora, fuso) ? "agora" : "depois";
}
/** O que impede de salvar. Ao editar, o início original vale mesmo que já tenha passado: não trava promoção em andamento. */
export function erroDaPromocao(f, promocao, hoje, horaAgora) {
  if (!f.nome.trim()) return "Informe o nome da promoção.";
  const percentual = Number(String(f.descontoPercent).replace(",", ".")), valor = Number(String(f.descontoValor).replace(",", "."));
  if (f.tipo === "percentual" && !(percentual > 0 && percentual <= 100)) return "Informe um desconto entre 1% e 100%.";
  if (f.tipo === "valor" && !(valor > 0)) return "Informe um desconto maior que zero.";
  if (f.tipo === "combo" && !(valor > 0)) return "Informe um preço de combo maior que zero.";
  if (f.dataInicio && f.dataInicio < hoje && f.dataInicio !== (promocao?.dataInicio || "")) return `O início não pode ser antes de hoje, ${data(hoje)}.`;
  if (f.dataInicio === hoje && f.horaInicio && f.horaInicio < horaAgora && f.horaInicio !== (promocao?.horaInicio || "")) return `Como começa hoje, a hora de início não pode ser antes de agora, ${horaAgora}.`;
  if (f.dataInicio && f.dataFim && f.dataFim < f.dataInicio) return "O fim está antes do início.";
  if (f.horaInicio && f.horaFim && f.horaFim < f.horaInicio) return "A hora do fim está antes da hora do início. Se vira a madrugada, deixe a hora do fim em branco.";
  return "";
}
