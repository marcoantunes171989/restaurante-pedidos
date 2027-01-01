// Histórico do Copiloto (migration 420): as conversas de cada usuário, na empresa em foco. Guarda a pergunta e as
// datas; a resposta é calculada de novo ao abrir. Banco sem a 420: a conversa dura até fechar a página.
import { funcaoAusente } from "../../../lib/parametrosCaixa.js";
import { chaveDia } from "../../../lib/relatorios/analiseVendas.js";

export const LIMITE_DA_CONVERSA = 50;

const rpc = async (supabase, nome, parametros) => {
  const { data, error } = await supabase.rpc(nome, parametros);
  if (error && !funcaoAusente(error)) throw error;
  return error ? null : data;
};

export async function buscarConversas(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return [];
  const data = await rpc(supabase, "app_copiloto_conversas", { p_loja_id: lojaId });
  return (Array.isArray(data) ? data : []).filter((c) => c.id && c.mensagens?.length).map(({ id, mensagens }) => ({ id, mensagens }));
}

export async function guardarPergunta(supabase, lojaId, conversaId, m) {
  if (!supabase?.rpc || lojaId == null) return;
  await rpc(supabase, "app_copiloto_guardar", { p_loja_id: lojaId, p_conversa: conversaId, p_pergunta: m.pergunta, p_periodo: m.periodo, p_de: m.de, p_ate: m.ate });
}

const ultimaVez = (c) => c.mensagens.at(-1).em;

/** Da mais recente para a mais antiga, separadas por dia: Hoje, Ontem, 28/12. */
export function porDia(conversas, agora = new Date()) {
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  const nomes = { [chaveDia(agora)]: "Hoje", [chaveDia(ontem)]: "Ontem" };
  const dias = new Map();
  [...conversas].sort((a, b) => new Date(ultimaVez(b)) - new Date(ultimaVez(a))).forEach((c) => {
    const quando = new Date(ultimaVez(c));
    const outroAno = quando.getFullYear() !== agora.getFullYear();
    const dia = nomes[chaveDia(quando)] || quando.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(outroAno && { year: "numeric" }) });
    dias.set(dia, [...(dias.get(dia) || []), c]);
  });
  return [...dias].map(([dia, lista]) => ({ dia, conversas: lista }));
}
