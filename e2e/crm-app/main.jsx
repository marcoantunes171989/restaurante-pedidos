// Prévia da tela REAL "WhatsApp → CRM" com dados de exemplo (sem banco, sem login, sem enviar nada).
// Salvamentos e envios ficam em window.__chamadas. ?cap=desligada|ligada controla a captação.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import CrmWhatsAppAdmin from "../../src/pages/admin/CrmWhatsAppAdmin.jsx";

const dias = (n) => new Date(Date.now() - n * 86400000).toISOString();
const contatos = [
  { telefone: "18999990001", nome: "Maria Souza", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(1), contato_desde: dias(2), link_enviado_em: dias(2), link_aberto_em: dias(1), conversa_id: 5, tags: ["Instagram"], ultima_direcao: "entrada" },
  { telefone: "18999990002", nome: "João Lima", pedidos_qtd: 6, pedidos_total: 480, ultimo_pedido_em: dias(2), ultima_msg_em: dias(2), tags: ["Empresa"], conversa_id: 6 },
  { telefone: "18999990003", nome: "Ana Costa", pedidos_qtd: 2, pedidos_total: 90, ultimo_pedido_em: dias(70), ultima_msg_em: dias(70), tags: [], conversa_id: 7, ultima_direcao: "saida" },
  { telefone: "18999990004", nome: "Carlos Mendes", pedidos_qtd: 1, pedidos_total: 54.9, ultimo_pedido_em: dias(9), ultima_msg_em: dias(9), tags: [], ultima_direcao: "saida" },
  { telefone: "18999990005", nome: "Fernanda Alves", pedidos_qtd: 3, pedidos_total: 160, ultimo_pedido_em: dias(4), ultima_msg_em: dias(4), tags: ["Delivery"] },
  { telefone: "18999990006", nome: "Rafael Dias", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(25), contato_desde: dias(25), tags: [], ultima_direcao: "entrada" },
  { telefone: "18999990007", nome: "Patrícia Rocha", pedidos_qtd: 0, pedidos_total: 0, ultima_msg_em: dias(0.1), contato_desde: dias(0.1), tags: [], ultima_direcao: "entrada", conversa_id: 8 },
  { telefone: "18999990008", nome: "Bruno Teixeira", pedidos_qtd: 0, pedidos_total: 0, etapa_manual: "perdido", nao_contatar: true, ultima_msg_em: dias(40), tags: ["Reclamou"] },
  { telefone: "18988880001", nome: "Padaria do Zé", funil: "captacao", etapa_manual: "apresentacao", apresentado_em: dias(3), captado_em: dias(3), ultima_direcao: "saida", ultima_msg_em: dias(3), conversa_id: 20, tags: [] },
  { telefone: "18988880002", nome: "Burger Top", funil: "captacao", etapa_manual: "interessado", apresentado_em: dias(1), captado_em: dias(1), ultima_direcao: "entrada", ultima_msg_em: dias(0.2), conversa_id: 21, tags: ["Hamburgueria"], observacao: "Quer ver o PDV e a nota fiscal." },
  { telefone: "18988880003", nome: "Pizzaria X", funil: "captacao", etapa_manual: "sem_interesse", nao_contatar: true, apresentado_em: dias(2), captado_em: dias(2), ultima_direcao: "saida", ultima_msg_em: dias(2), conversa_id: 22, tags: [] },
  { telefone: "18988880004", nome: "Açaí da Praça", funil: "captacao", etapa_manual: "aguardando_retorno", apresentado_em: dias(4), captado_em: dias(4), proximo_contato_em: dias(-1), ultima_direcao: "entrada", ultima_msg_em: dias(4), conversa_id: 23, tags: [] },
  { telefone: "18988880005", nome: "Restaurante Sabor", funil: "captacao", etapa_manual: "apresentacao", apresentado_em: dias(0.05), captado_em: dias(0.05), ultima_direcao: "saida", ultima_msg_em: dias(0.05), conversa_id: 24, tags: [] },
];
const ligada = new URLSearchParams(location.search).get("cap") === "ligada";
window.__chamadas = [];
const api = {
  crmContatos: async () => contatos,
  crmCaptacao: async () => ({ disponivel: true, ativa: ligada, apresentacao: "", numero: "5518977776666", conectado: true }),
  crmSalvar: async (_l, d) => { window.__chamadas.push(["crmSalvar", d]); return { ok: true }; },
  captacaoSalvar: async (_l, d) => { window.__chamadas.push(["captacaoSalvar", d]); return { ok: true }; },
  enviar: async (_l, d) => { window.__chamadas.push(["enviar", d]); return { ok: true }; },
};
createRoot(document.getElementById("root")).render(
  <div data-theme="light" style={{ padding: 16, background: "#fff", minHeight: "100vh" }}>
    <CrmWhatsAppAdmin lojaId={9} api={api} nomeLoja="Burger Station" numeroProprio="5518977776666" onAbrirAtendimento={() => {}} />
  </div>,
);
