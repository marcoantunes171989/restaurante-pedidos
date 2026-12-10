// CRM passivo (controle do atendimento) — validação PURA do que o painel grava.
import { validarHorario } from "./horario.js";

// Usada pela ação "passivo_salvar" da Edge Function e testada em tests/whatsapp/passivo.test.js.

export const STATUS_ATENDIMENTO = ["aberta", "em_atendimento", "resolvida"];
export const MOTIVOS = ["duvida", "pedido", "status_pedido", "reclamacao", "elogio", "pagamento", "outro"];
export const SLA_OPCOES_MIN = [2, 5, 10, 15, 30, 60];

/**
 * Valida a alteração de uma conversa. Atualização parcial: só os campos enviados.
 * Retorna { erro } ou { conversaId, campos, sla }.
 *  - status "resolvida" grava resolvida_em; qualquer outro limpa.
 *  - responsavel_nome vazio/null = sem responsável.
 */
export function validarPassivo(body = {}, agora = new Date()) {
  const campos = {};
  let conversaId = null;
  if ("conversa_id" in body) {
    conversaId = Number(body.conversa_id);
    if (!Number.isInteger(conversaId) || conversaId <= 0) return { erro: "Conversa inválida." };
  }
  if ("status_atendimento" in body) {
    if (!STATUS_ATENDIMENTO.includes(body.status_atendimento)) return { erro: "Status inválido." };
    campos.status_atendimento = body.status_atendimento;
    campos.resolvida_em = body.status_atendimento === "resolvida" ? agora.toISOString() : null;
  }
  if ("motivo" in body) {
    const m = body.motivo;
    if (m !== null && m !== "" && !MOTIVOS.includes(m)) return { erro: "Motivo inválido." };
    campos.motivo = m || null;
  }
  if ("responsavel_nome" in body) {
    const nome = String(body.responsavel_nome ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    campos.responsavel_nome = nome || null;
    campos.responsavel_em = nome ? agora.toISOString() : null;
  }
  let sla = null;
  if ("sla_resposta_min" in body) {
    sla = Number(body.sla_resposta_min);
    if (!SLA_OPCOES_MIN.includes(sla)) return { erro: "Meta de resposta inválida." };
  }
  let horario = null;
  if ("horario" in body) {
    const r = validarHorario(body.horario || {});
    if (r.erro) return { erro: r.erro };
    horario = r.campos;
  }
  if (Object.keys(campos).length > 0 && conversaId === null) return { erro: "Informe a conversa." };
  if (Object.keys(campos).length === 0 && sla === null && horario === null) return { erro: "Nada para salvar." };
  return { conversaId, campos, sla, horario };
}
