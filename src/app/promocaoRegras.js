import { Banknote, Clock, Package, Percent, Star } from "lucide-react";
import { formatCurrency } from "../lib/formatCurrency.js";
import { hojeISO as hojeLocal } from "../lib/periodos.js";

// Regras das promoções (tipos, resumo do desconto e vigência), sem tela.

export const TIPOS_PROMOCAO = [
  { id: "percentual", label: "Percentual", Icone: Percent },
  { id: "valor", label: "Valor fixo", Icone: Banknote },
  { id: "combo", label: "Combo", Icone: Package },
  { id: "destaque", label: "Destaque", Icone: Star },
  { id: "horario", label: "Por horário", Icone: Clock },
];
export const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function rotuloDoTipo(tipo) {
  return TIPOS_PROMOCAO.find((t) => t.id === tipo)?.label || tipo;
}

export function promoResumoDesconto(p) {
  if (p.tipo === "percentual" && p.descontoPercent) return `${p.descontoPercent}% OFF`;
  if (p.tipo === "valor" && p.descontoValor) return `− ${formatCurrency(p.descontoValor)}`;
  if (p.tipo === "combo" && p.descontoValor) return `Combo ${formatCurrency(p.descontoValor)}`;
  return rotuloDoTipo(p.tipo);
}

// A promoção está vigente agora? Confere data, horário e dia da semana.
export function promocaoVigente(p, agora = new Date()) {
  if (!p || p.ativo === false) return false;
  const hoje = hojeLocal(agora);
  if (p.dataInicio && hoje < p.dataInicio) return false;
  if (p.dataFim && hoje > p.dataFim) return false;
  const dias = p.diasSemana;
  if (Array.isArray(dias) && dias.length > 0 && !dias.includes(agora.getDay())) return false;
  if (p.horaInicio || p.horaFim) {
    const horaMinuto = agora.toTimeString().slice(0, 5);
    if (p.horaInicio && horaMinuto < p.horaInicio.slice(0, 5)) return false;
    if (p.horaFim && horaMinuto > p.horaFim.slice(0, 5)) return false;
  }
  return true;
}

