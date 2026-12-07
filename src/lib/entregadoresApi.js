// ════════════════════════════════════════════════════════════
//  Entregadores e despacho da entrega (migration 289).
//  Tudo por funções do banco (security definer): a loja de quem chama é
//  resolvida no servidor, nunca pelo navegador.
// ════════════════════════════════════════════════════════════
import { supabase } from "./supabase";

function dbParaEntregador(r) {
  return { id: r?.id ?? null, lojaId: r?.lojaId ?? null, nome: r?.nome ?? "", telefone: r?.telefone ?? "", ativo: r?.ativo !== false, usuarioId: r?.usuarioId ?? null };
}

/** Lista os entregadores da loja (super admin pode filtrar por loja). */
export async function listarEntregadores(lojaId = null) {
  const { data, error } = await supabase.rpc("app_listar_entregadores", { p_loja_id: lojaId ?? null });
  if (error) throw error;
  return Array.isArray(data) ? data.map(dbParaEntregador) : [];
}

/** Cria (sem id) ou atualiza um entregador. Não há exclusão: desativar mantém o histórico dos pedidos. */
export async function salvarEntregador({ id = null, lojaId = null, nome, telefone = "", ativo = true } = {}) {
  const { data, error } = await supabase.rpc("app_entregador_salvar", {
    p_nome: nome, p_telefone: telefone || null, p_id: id, p_loja_id: lojaId, p_ativo: ativo !== false,
  });
  if (error) throw error;
  return dbParaEntregador(data);
}

/** Despacha um pedido de entrega pronto: grava entregador, hora de saída e código. */
export async function despacharPedido(pedidoId, entregadorId) {
  const { data, error } = await supabase.rpc("app_pedido_despachar", { p_pedido_id: pedidoId, p_entregador_id: entregadorId });
  if (error) throw error;
  return { entregadorNome: data?.entregadorNome ?? "", codigo: data?.codigo ?? "" };
}

/** Liga (ou desliga, com null) o usuário do aplicativo a um entregador (migration 292). */
export async function vincularUsuarioEntregador(entregadorId, usuarioId) {
  const { error } = await supabase.rpc("app_entregador_vincular_usuario", { p_entregador_id: entregadorId, p_usuario_id: usuarioId ?? null });
  if (error) throw error;
}

/** Pedidos despachados para o entregador logado, das últimas 24 horas (nunca o código). */
export async function minhasEntregas() {
  const { data, error } = await supabase.rpc("app_minhas_entregas");
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/** Confirma a entrega com o código do cliente: { ok, codigo, tentativasRestantes? }. */
export async function confirmarEntrega(pedidoId, codigo) {
  const { data, error } = await supabase.rpc("app_entrega_confirmar", { p_pedido_id: pedidoId, p_codigo: codigo });
  if (error) throw error;
  return { ok: data?.ok === true, codigo: String(data?.codigo || ""), tentativasRestantes: data?.tentativasRestantes ?? null };
}

/** Tempo médio de entrega nos últimos N dias, no geral e por entregador (migration 295). */
export async function relatorioEntregas(lojaId, dias) {
  const { data, error } = await supabase.rpc("app_relatorio_entregas", { p_loja_id: lojaId ?? null, p_dias: dias });
  if (error) throw error;
  const r = data || {};
  return { dias: r.dias ?? dias, resumo: r.resumo || {}, porEntregador: Array.isArray(r.porEntregador) ? r.porEntregador : [] };
}

/** Minutos em texto curto: 42 → "42 min", 135 → "2h15". */
export function formatarMinutos(min) {
  if (min == null || !Number.isFinite(Number(min))) return "—";
  const m = Math.round(Number(min));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

/** Pedido de ENTREGA pronto (status "ready") pode ser despachado; despachado de novo troca o entregador. */
export function podeDespachar(pedido) {
  return !!pedido && /^\s*Externo · Entrega/i.test(pedido.table || "") && pedido.status === "ready";
}

const MENSAGENS = {
  forbidden: "Seu usuário não tem permissão para isso.",
  nome_invalido: "Informe o nome do entregador (de 2 a 80 letras).",
  telefone_invalido: "Telefone inválido. Use DDD + número.",
  pedido_nao_e_entrega: "Só pedidos de entrega podem ser despachados.",
  pedido_nao_esta_pronto: "O pedido precisa estar pronto para ser despachado.",
  entregador_invalido: "Entregador não encontrado nesta loja.",
  entregador_inativo: "Este entregador está desativado.",
  usuario_invalido: "Escolha um usuário ativo desta loja.",
  usuario_ja_vinculado: "Este usuário já está ligado a outro entregador.",
  sem_cadastro_de_entregador: "Seu usuário não está ligado a um entregador. Fale com a loja.",
  pedido_nao_encontrado: "Pedido não encontrado para você.",
  loja_obrigatoria: "Escolha uma loja para ver o relatório.",
};
/** Mensagem em português para os erros das funções acima. */
export function mensagemDeErroEntrega(erro) {
  const texto = String(erro?.message || "");
  const chave = Object.keys(MENSAGENS).find((k) => texto.includes(k));
  if (chave) return MENSAGENS[chave];
  if (/could not find the function|does not exist|PGRST202/i.test(texto)) return "O cadastro de entregadores ainda não está disponível neste ambiente.";
  return "Não foi possível concluir agora. Tente de novo.";
}
