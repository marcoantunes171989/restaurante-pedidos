import { DIAS_ROTULO, gradeDoCanal } from "./horarioFuncionamentoService";

const ORDEM_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const faixasDoDia = (intervalos) => (intervalos || []).map((iv) => `${iv.abre} – ${iv.fecha}`).join(" · ");

// Agrupa dias seguidos com o MESMO horário numa linha só
// ("Segunda a quinta", "Sexta e sábado", "Domingo"). Só formata a grade que o
// serviço de horários já calculou — não decide aberto/fechado.
export function linhasDeHorario(funcionamento, canal = "externo") {
  const grade = gradeDoCanal(funcionamento, canal);
  const grupos = [];
  for (const dia of ORDEM_SEMANA) {
    const texto = faixasDoDia(grade[dia]);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.texto === texto) ultimo.dias.push(dia);
    else grupos.push({ texto, dias: [dia] });
  }
  return grupos.map(({ texto, dias }) => {
    const primeiro = DIAS_ROTULO[dias[0]];
    const ultimo = DIAS_ROTULO[dias[dias.length - 1]].toLowerCase();
    const rotulo = dias.length === 1 ? primeiro : dias.length === 2 ? `${primeiro} e ${ultimo}` : `${primeiro} a ${ultimo}`;
    return { rotulo, texto: texto || "Fechado", fechado: !texto };
  });
}
