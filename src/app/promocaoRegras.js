import { Banknote, Clock, Package, Percent, Star } from "lucide-react";
import { formatCurrency } from "../lib/formatCurrency.js";
import { TIMEZONE_PADRAO } from "../lib/horarioFuncionamentoService.js";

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

const formatadores = new Map();
function formatadorDo(fuso) {
  if (!formatadores.has(fuso)) {
    const criar = (timeZone) => new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    let formatador;
    try { formatador = criar(fuso); } catch { formatador = criar(TIMEZONE_PADRAO); } // fuso inválido: o padrão, como no banco
    formatadores.set(fuso, formatador);
  }
  return formatadores.get(fuso);
}

// Data (AAAA-MM-DD), hora (HH:MM) e dia da semana (0 = domingo) no fuso da loja.
export function relogioDaLoja(agora, fuso) {
  const p = Object.fromEntries(formatadorDo(String(fuso || "").trim() || TIMEZONE_PADRAO).formatToParts(agora).map((x) => [x.type, x.value]));
  const data = `${p.year}-${p.month}-${p.day}`;
  return { data, horaMinuto: `${p.hour}:${p.minute}`, diaDaSemana: new Date(`${data}T00:00:00Z`).getUTCDay() };
}

// A promoção está vigente agora? Confere data, horário e dia da semana no fuso da loja
// (`funcionamento.timezone`), o mesmo do banco, e não no do aparelho.
export function promocaoVigente(p, agora = new Date(), fuso = TIMEZONE_PADRAO) {
  if (!p || p.ativo === false) return false;
  const { data: hoje, horaMinuto, diaDaSemana } = relogioDaLoja(agora, fuso);
  if (p.dataInicio && hoje < p.dataInicio) return false;
  if (p.dataFim && hoje > p.dataFim) return false;
  const dias = p.diasSemana;
  if (Array.isArray(dias) && dias.length > 0 && !dias.includes(diaDaSemana)) return false;
  if (p.horaInicio || p.horaFim) {
    if (p.horaInicio && horaMinuto < p.horaInicio.slice(0, 5)) return false;
    if (p.horaFim && horaMinuto > p.horaFim.slice(0, 5)) return false;
  }
  return true;
}

