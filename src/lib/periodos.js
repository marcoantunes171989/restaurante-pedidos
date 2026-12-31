/** Períodos oferecidos por todos os filtros de data do sistema. */
export const PERIODOS = Object.freeze([
  { id: "hoje", rotulo: "Hoje" },
  { id: "ontem", rotulo: "Ontem" },
  { id: "7", rotulo: "7 dias" },
  { id: "15", rotulo: "15 dias" },
  { id: "30", rotulo: "30 dias" },
  { id: "mes", rotulo: "Este mês" },
  { id: "periodo", rotulo: "Datas" },
]);

const dataBR = (s) => (s ? s.split("-").reverse().join("/") : "");

export function rotuloPeriodoSelecionado(id, ini = "", fim = "", opcoes = PERIODOS) {
  if (id === "periodo") return ini || fim ? `${dataBR(ini) || "início"} a ${dataBR(fim) || (opcoes === PERIODOS ? "hoje" : "fim")}` : "Datas";
  return opcoes.find((p) => p.id === id)?.rotulo || "Período";
}

/**
 * [de, até] com que o modo "Datas" abre, para nunca ficar sem período: os últimos 30 dias ou,
 * onde as datas são para a frente (vencimentos), o mês atual inteiro.
 */
export function datasIniciais(futuro = false, agora = new Date()) {
  const dia = (mes, d) => hojeISO(new Date(agora.getFullYear(), agora.getMonth() + mes, d));
  return futuro ? [dia(0, 1), dia(1, 0)] : [dia(0, agora.getDate() - 29), hojeISO(agora)];
}

/** Data de hoje (AAAA-MM-DD) no horário local, para os campos de data. */
export function hojeISO(agora = new Date()) {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}

/**
 * Lê uma data gravada no banco. Só com dia (AAAA-MM-DD) vale o calendário local: new Date()
 * a leria em UTC e, no Brasil, cairia no dia anterior. Data com hora passa direto.
 */
export function dataLocal(valor) {
  const soDia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  return soDia ? new Date(Number(soDia[1]), Number(soDia[2]) - 1, Number(soDia[3])) : new Date(valor);
}

/** O dia `n` dias depois de `dia` (AAAA-MM-DD). */
export function emDias(dia, n) {
  const d = dataLocal(dia);
  d.setDate(d.getDate() + n);
  return hojeISO(d);
}

/** Dias de calendário de hoje até a data (0 = é hoje; negativo = já passou). */
export function diasAte(valor, agora = new Date()) {
  const hoje = new Date(agora); hoje.setHours(0, 0, 0, 0);
  const alvo = dataLocal(valor); alvo.setHours(0, 0, 0, 0);
  return Math.round((alvo - hoje) / 86400000);
}

/** Horário gravado no banco ("19:00:00") sem os segundos ("19:00"). Vazio continua vazio. */
export function horaCurta(valor) {
  return String(valor || "").slice(0, 5);
}
