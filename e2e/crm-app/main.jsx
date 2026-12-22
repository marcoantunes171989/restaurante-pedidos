// Prévia da tela REAL "WhatsApp → CRM" com dados de exemplo (sem banco, sem login, sem enviar nada).
// Salvamentos e envios ficam em window.__chamadas. ?cap=desligada|ligada controla a captação.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import CrmWhatsAppAdmin from "../../src/pages/admin/CrmWhatsAppAdmin.jsx";
import AtendimentoWhatsAppAdmin from "../../src/pages/admin/AtendimentoWhatsAppAdmin.jsx";
import { criarFunilDeExemplo } from "./funil-exemplo.js";
import CrmFormularioPublico from "../../src/pages/CrmFormularioPublico.jsx";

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
const minAtras = (n) => new Date(Date.now() - n * 60000).toISOString();
const nomes = ["Maria Souza", "João Lima", "Ana Costa", "Carlos Mendes", "Fernanda Alves", "Rafael Dias", "Patrícia Rocha", "Bruno Teixeira", "Luiza Prado", "Marcos Vieira", "Aline Souza", "Diego Pires"];
const previas = ["Cadê meu pedido?", "Vocês aceitam Pix?", "Quero 2 X-Burger", "Chegou frio, queria reclamar", "Obrigada, estava ótimo!", "Qual o horário hoje?", "Pode trocar a bebida?", "Ainda está no forno?", "Boa noite", "Faz entrega no centro?", "Esqueceram a batata", "Quero cancelar"];
const passivo = nomes.map((nome, i) => {
  const esperando = i < 4; const resolvida = i >= 8; const humano = i % 3 === 1 || resolvida;
  const inicio = 400 - i * 35;
  return {
    conversa_id: 100 + i, telefone: `55189999${String(9000 + i)}`, nome, status_atendimento: resolvida ? "resolvida" : i === 5 ? "em_atendimento" : "aberta",
    responsavel_nome: i === 5 ? "Carla" : resolvida ? (i % 2 ? "Carla" : "Rafael") : null, motivo: [null, "pagamento", "pedido", "reclamacao", "elogio", "duvida", "pedido", null, "status_pedido", "duvida", "reclamacao", "outro"][i],
    precisa_equipe: i === 3 || i === 0, humano_ate: null, nao_lidas: esperando ? 1 : 0, ultima_msg_em: minAtras(esperando ? [47, 22, 9, 3][i] : 60 + i * 20), ultima_direcao: esperando ? "entrada" : "saida",
    ultima_previa: previas[i], criado_em: minAtras(inicio + 30), entradas: 2 + (i % 4), saidas_robo: 2, saidas_atendente: humano ? 2 : 0,
    primeira_entrada_em: minAtras(inicio), primeira_resposta_em: minAtras(inicio - [0.3, 12, 0.5, 25, 0.4, 3, 0.6, 18, 0.5, 1, 40, 0.3][i]),
    primeira_resposta_humana_em: humano ? minAtras(inicio - [0, 14, 0, 30, 0, 5, 0, 22, 8, 0, 44, 6][i]) : null,
  };
});
const pesquisasEx = [
  [5, "Maria Souza", null], [5, "Carlos Mendes", null], [4, "Fernanda Alves", null], [5, "Luiza Prado", null], [3, "Marcos Vieira", "Demorou mais que o combinado"],
  [2, "João Lima", "Chegou frio e faltou a batata"], [5, "Aline Souza", null], [4, "Diego Pires", null], [1, "Bruno Teixeira", null], [5, "Patrícia Rocha", null],
].map(([nota, cliente, comentario], i) => ({ id: i + 1, pedido_id: `#${120 + i}`, telefone: `55189999${String(9000 + i)}`.slice(2), cliente, status: "respondida", nota, comentario, enviada_em: minAtras(900 - i * 60), respondida_em: minAtras(880 - i * 60) }))
  .concat([{ id: 20, pedido_id: "#130", telefone: "18999999100", cliente: "Rafael Dias", status: "enviada", nota: null, comentario: null, enviada_em: minAtras(40), respondida_em: null }, { id: 21, pedido_id: "#131", telefone: "18999999101", cliente: "Ana Costa", status: "expirada", nota: null, comentario: null, enviada_em: minAtras(3000), respondida_em: null }]);
const notasEx = { 100: [{ id: 2, autor: "Carla", texto: "Prometi 10% de desconto no próximo pedido.", criado_em: minAtras(120) }, { id: 1, autor: "Rafael", texto: "Cliente alérgico a amendoim.", criado_em: minAtras(1500) }] };
const conversasAt = passivo.map((c) => ({ id: c.conversa_id, telefone: c.telefone, nome: c.nome, nao_lidas: c.nao_lidas, ultima_previa: c.ultima_previa, ultima_direcao: c.ultima_direcao, ultima_msg_em: c.ultima_msg_em, humano_ate: null, status_atendimento: c.status_atendimento, precisa_equipe: c.precisa_equipe }));
const ligada = new URLSearchParams(location.search).get("cap") === "ligada";
window.__chamadas = [];
const funilApi = criarFunilDeExemplo(new Date(), (nome, dados) => window.__chamadas.push([nome, dados]));
const api = {
  crmContatos: async () => contatos,
  crmCaptacao: async () => ({ disponivel: true, ativa: ligada, apresentacao: "", numero: "5518977776666", conectado: true }),
  crmSalvar: async (_l, d) => { window.__chamadas.push(["crmSalvar", d]); return { ok: true }; },
  captacaoSalvar: async (_l, d) => { window.__chamadas.push(["captacaoSalvar", d]); return { ok: true }; },
  crmPassivo: async () => passivo,
  crmPassivoSla: async () => ({ sla: 10, numero: "5518977776666", horario: { ativo: true, semana: { 1: [["11:00", "23:00"]], 2: [["11:00", "23:00"]], 3: [["11:00", "23:00"]], 4: [["11:00", "23:00"]], 5: [["11:00", "23:59"]], 6: [["12:00", "23:59"]] }, mensagem: "" }, pesquisa: { ativa: true, atraso_min: 30, mensagem: "", link: "https://g.page/r/exemplo" } }),
  pesquisas: async () => pesquisasEx,
  pesquisaSalvar: async (_l, d) => { window.__chamadas.push(["pesquisaSalvar", d]); return { ok: true }; },
  passivoSalvar: async (_l, d) => { window.__chamadas.push(["passivoSalvar", d]); return { ok: true }; },
  conversas: async () => conversasAt,
  status: async () => ({ config: { status: "conectado", numero_conectado: "5518977776666", robo_ativo: true } }),
  mensagensDaConversa: async () => [{ id: 1, direcao: "entrada", origem: "cliente", texto: "Cadê meu pedido?", criado_em: minAtras(47) }],
  marcarLida: async () => ({ ok: true }),
  notas: async (id) => notasEx[id] || [],
  notaSalvar: async (_l, d) => { window.__chamadas.push(["notaSalvar", d]); return { ok: true, nota: { id: Date.now(), autor: d.autor, texto: d.texto, criado_em: new Date().toISOString() } }; },
  notaRemover: async () => ({ ok: true }),
  enviar: async (_l, d) => { window.__chamadas.push(["enviar", d]); return { ok: true }; },
};
const telaAtendimento = new URLSearchParams(location.search).get("tela") === "atendimento";
if (new URLSearchParams(location.search).get("tela") === "formulario") {
  createRoot(document.getElementById("root")).render(<CrmFormularioPublico codigo="x" api={{
    ler: async () => ({ loja: "Burger Station", titulo: "Orce sua festa", texto: "Conte como é o seu evento e respondemos pelo WhatsApp." }),
    enviar: async (_c, d) => { window.__chamadas.push(["formularioEnviar", d]); },
  }} />);
} else createRoot(document.getElementById("root")).render(
  // Mesmas classes do painel administrativo: sem elas a prévia não aplica as medidas e cores do admin.
  <div data-theme="light" className="pp-admin-module" style={{ background: "#fff", minHeight: "100vh" }}>
    <div className="tema-claro-area pp-admin-content bg-white p-4 sm:p-5 lg:p-6">
      {telaAtendimento ? <AtendimentoWhatsAppAdmin lojaId={9} api={api} nomeUsuario="Carla" pedidos={[]} intervaloMs={600000} /> : <CrmWhatsAppAdmin funilApi={funilApi} superAdmin lojaId={9} nomeUsuario="Carla" abaInicial={new URLSearchParams(location.search).get("aba") || "ativo"} intervaloMs={0} api={api} nomeLoja="Burger Station" numeroProprio="5518977776666" onAbrirAtendimento={() => {}} />}
    </div>
  </div>,
);
