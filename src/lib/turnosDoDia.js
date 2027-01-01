// Turnos do dia por empresa (migration 419): a Análise Gerencial soma as vendas em cada um.
// Sem nada gravado, ou em banco sem a 419, valem os horários padrão.
import { funcaoAusente } from "./parametrosCaixa.js";
import { totalPedido } from "./relatorios/analiseVendas.js";

export const TURNOS_PADRAO = Object.freeze([
  Object.freeze({ id: "almoco", nome: "Almoço", inicio: "11:00", fim: "15:00" }),
  Object.freeze({ id: "tarde", nome: "Tarde", inicio: "15:00", fim: "18:00" }),
  Object.freeze({ id: "noite", nome: "Noite", inicio: "18:00", fim: "23:00" }),
]);
export const FORA_DOS_TURNOS = "Outros horários";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const emMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
/** O fim não entra no turno; fim menor que o início = passa da meia-noite. */
function contem({ inicio, fim }, minuto) {
  const a = emMinutos(inicio), b = emMinutos(fim);
  return a < b ? minuto >= a && minuto < b : minuto >= a || minuto < b;
}

/** Mensagem do primeiro erro, ou "" quando os turnos podem ser salvos. As mesmas regras valem no servidor. */
export function erroDosTurnos(turnos) {
  const incompleto = turnos.find((t) => !HORA.test(t.inicio) || !HORA.test(t.fim));
  if (incompleto) return `${incompleto.nome}: informe o início e o fim.`;
  const vazio = turnos.find((t) => t.inicio === t.fim);
  if (vazio) return `${vazio.nome}: o início e o fim não podem ser iguais.`;
  for (let i = 0; i < turnos.length; i += 1) {
    for (let j = i + 1; j < turnos.length; j += 1) {
      if (contem(turnos[i], emMinutos(turnos[j].inicio)) || contem(turnos[j], emMinutos(turnos[i].inicio))) {
        return `${turnos[i].nome} e ${turnos[j].nome} estão no mesmo horário. Ajuste um dos dois.`;
      }
    }
  }
  return "";
}

const hora = (h) => `${Number(h.slice(0, 2))}h${h.endsWith("00") ? "" : h.slice(3)}`;
/** "Almoço, 11h às 15h" */
export const rotuloDoTurno = (t) => `${t.nome}, ${hora(t.inicio)} às ${hora(t.fim)}`;

/** Quanto entrou em cada turno; o que fica fora deles só aparece quando houver venda. */
export function porTurno(pagos, turnos) {
  const linhas = turnos.map((t) => ({ rotulo: rotuloDoTurno(t), valor: 0 }));
  const outros = { rotulo: FORA_DOS_TURNOS, valor: 0 };
  (pagos || []).forEach((o) => {
    const d = new Date(o.createdAtISO);
    const i = turnos.findIndex((t) => contem(t, d.getHours() * 60 + d.getMinutes()));
    (linhas[i] || outros).valor += totalPedido(o);
  });
  return outros.valor ? [...linhas, outros] : linhas;
}

/** Junta os horários gravados aos nomes; gravação fora do formato cai no padrão. */
function montar(gravados) {
  const turnos = TURNOS_PADRAO.map((t) => ({ ...t, ...(Array.isArray(gravados) ? gravados.find((g) => g?.id === t.id) : null), nome: t.nome }));
  return erroDosTurnos(turnos) ? TURNOS_PADRAO : turnos;
}

/** null = banco sem a migration 419. */
export async function buscarTurnos(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_turnos_do_dia", { p_loja_id: lojaId });
  if (error) { if (funcaoAusente(error)) return null; throw error; }
  return montar(data?.turnos);
}

/** Salvar os horários padrão limpa a gravação: a empresa volta a seguir o sistema. */
export async function salvarTurnos(supabase, lojaId, turnos) {
  const padrao = turnos.every((t, i) => t.inicio === TURNOS_PADRAO[i].inicio && t.fim === TURNOS_PADRAO[i].fim);
  const { data, error } = await supabase.rpc("app_salvar_turnos_do_dia", {
    p_loja_id: lojaId, p_turnos: padrao ? null : turnos.map(({ id, inicio, fim }) => ({ id, inicio, fim })),
  });
  if (error) throw error;
  return montar(data?.turnos);
}

const RECUSAS = { turnos_se_cruzam: "Dois turnos estão no mesmo horário.", turno_invalido: "Confira os horários informados.", forbidden: "Só o administrador altera os turnos." };
export const motivoDosTurnos = (erro) => RECUSAS[Object.keys(RECUSAS).find((c) => String(erro?.message || "").includes(c))] || "Não foi possível salvar. Tente novamente.";
