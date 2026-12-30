// Prévia da tela REAL "WhatsApp → Funil de vendas" com dados fictícios (sem banco, sem login, sem enviar nada).
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/conforto.css";
import FunilVendasAdmin from "../../src/pages/admin/FunilVendasAdmin.jsx";

let seq = 20;
const l = (id, estado, estabelecimento, segmento, cidade, extra = {}) => ({ id, estado, estabelecimento, segmento, cidade, telefone: `1899999000${id}`, ...extra });
const leads = [
  l(1, "para_contatar", "Pizzaria Exemplo", "Pizzaria", "Araçatuba", { perfil: { destaque: "vocês têm rodízio às quintas" } }),
  l(2, "para_contatar", "Lanches Modelo", "Lanchonete", "Guararapes", { nome: "Mariana Exemplo", perfil: { lote: "2026-12-28", cnpj: "11222333000181" } }),
  l(3, "contatado", "Café Amostra", "Cafeteria", "Birigui", { contatado_em: new Date(Date.now() - 3 * 864e5).toISOString(), consentimento_em: "2026-12-01T12:00:00Z", followups: 1, perfil: { retorno_em: new Date(Date.now() - 864e5).toISOString() } }),
  l(8, "contatado", "Pastelaria Ensaio", "Lanchonete", "Guararapes", { contatado_em: new Date(Date.now() - 3 * 864e5).toISOString(), motivo_equipe: "Hora do retorno: o texto está pronto", followups: 1, perfil: { retorno_em: new Date(Date.now() - 864e5).toISOString(), retorno_manual: true } }),
  l(9, "encerrado", "Sorveteria Amostra", "Sorveteria ou açaí", "Birigui", { motivo_equipe: "Sem retorno em 3 meses" }),
  l(4, "apresentado", "Bar Fictício", "Bar", "Araçatuba"),
  l(5, "mesas", "Cantina Demo", "Restaurante", "Valparaíso", { nome: "Rita", mesas: 12, sistema_atual: "Caderno", perfil: { cargo: "Dona", dificuldade: "Pedido do WhatsApp se perde no almoço", delivery: true } }),
  l(6, "agendado", "Burger Teste", "Hamburgueria", "Guararapes"),
  l(10, "convertido", "Restaurante Ensaio", "Restaurante", "Guararapes", { telefone: "18999990010", valor_fechado: 1500 }),
  l(11, "encerrado", "Bar Amostra", "Bar", "Birigui", { telefone: "18999990011", motivo_perda: "Já usa outro sistema" }),
  l(7, "humano", "Espetaria Demo", "Bar", "Birigui", { motivo_equipe: "Perguntou o preço" }),
];
let config = { horarios: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], duracao_min: 50, numero_loja_id: 1, ativo: true, retorno_ativo: true };
let loja = false;
const agora = Date.now();
const c = (id, lead, previa, min, extra = {}) => ({ id, jid: `551899999000${lead}@s.whatsapp.net`, telefone: `551899999000${lead}`, ultima_previa: previa, ultima_msg_em: new Date(agora - min * 60000).toISOString(), nao_lidas: 0, ...extra });
const conversas = [c(105, 5, "São 12 mesas", 2, { nao_lidas: 1 }), c(107, 7, "Quanto custa por mês?", 14, { nao_lidas: 1 }), c(103, 3, "Olá, pessoal do Café Amostra!", 40), c(106, 6, "Combinado, terça às 10h", 90)];
const mensagens = { 105: [["saida", "atendente", "Olá, pessoal da Cantina Demo! Sou o Marco Antônio. Posso te mostrar em uma apresentação online?"], ["entrada", "cliente", "Pode sim"], ["saida", "robo", "Que bom! Sou o assistente virtual do Marco Antônio. Quantas mesas vocês têm?"], ["entrada", "cliente", "São 12 mesas"]], 107: [["entrada", "cliente", "Quanto custa por mês?"], ["saida", "robo", "Já avisei o Marco Antônio, ele responde por aqui."]] };
let reuniao = "marcado";
const api = {
  fechar: async (_l, id, v) => { Object.assign(leads.find((x) => x.id === id), { estado: "convertido", valor_fechado: v, motivo_equipe: null }); },
  perder: async (_l, id, m) => { Object.assign(leads.find((x) => x.id === id), { estado: "encerrado", motivo_perda: m, motivo_equipe: null }); },
  bloquear: async (_l, tel) => { const x = leads.find((y) => y.telefone === tel); if (x) Object.assign(x, { estado: "encerrado", motivo_perda: "Pediu para não receber contato", motivo_equipe: null }); },
  apresentacao: async (_l, id, r) => { reuniao = r; Object.assign(leads.find((x) => x.id === 6), r === "realizado" ? { estado: "realizado" } : { estado: "humano", motivo_equipe: "Não compareceu: combine outro horário" }); },
  loteResumo: async () => ({ estoque: { Guararapes: 13, "Valparaíso": 8, "Bento de Abreu": 2, Birigui: 82, "Araçatuba": 181 }, sem_contato: 1, ultimo_dia: "2026-12-28", ultimo_total: 15 }),
  loteImportar: async (_l, d) => ({ inseridos: d.leads.length }),
  conversas: async () => conversas.map((x) => ({ ...x })),
  mensagens: async (id) => (mensagens[id] || []).map(([direcao, origem, texto], i) => ({ id: i, direcao, origem, texto, criado_em: new Date(agora).toISOString() })),
  marcarLida: async (_l, id) => { conversas.find((x) => x.id === id).nao_lidas = 0; },
  enviar: async (_l, d) => { (mensagens[d.conversaId] ||= []).push(["saida", "atendente", d.texto]); conversas.find((x) => x.id === d.conversaId).humano_ate = new Date(agora + 3.6e6).toISOString(); return { conversa_id: d.conversaId }; },
  assumir: async (_l, id) => { conversas.find((x) => x.id === id).humano_ate = new Date(agora + 3.6e6).toISOString(); },
  devolver: async (_l, id) => { conversas.find((x) => x.id === id).humano_ate = null; },
  devolverLead: async (_l, id) => { leads.find((x) => x.id === id).estado = "horario"; },
  autorizar: async (_l, id, como, m) => { const x = leads.find((y) => y.id === id); Object.assign(x, { consentimento_como: como, consentimento_em: como, proxima_acao_em: como, mensagem_inicial: m || x.mensagem_inicial }); },
  iniciar: async (_l, id, t) => { leads.find((x) => x.id === id).estado = "contatado"; conversas.unshift(c(100 + id, id, t, 0)); mensagens[100 + id] = [["saida", "atendente", t]]; },
  atendimentoLoja: async (_l, v) => { loja = v; },
  demonstracao: async (_l, id, m) => { const x = leads.find((y) => y.id === id); x.perfil = { ...x.perfil, demo_ate: m ? new Date(Date.now() + m * 60000).toISOString() : null }; },
  painel: async () => ({ whatsapp: { status: "conectado", numero: "5518999990000", robo_ativo: loja }, config, leads: structuredClone(leads), agenda: [{ id: 1, lead_id: 6, inicio: new Date(agora - 36e5).toISOString(), status: reuniao }] }),
  adicionar: async (_l, itens) => { itens.forEach((i) => leads.push({ ...i, id: ++seq, estado: "para_contatar", mensagem_inicial: i.mensagem })); return { incluidos: itens.length }; },
  editar: async (_l, id, d) => { leads.find((x) => x.id === id).nome = d.nome; },
  mover: async (_l, id, e) => { leads.find((x) => x.id === id).estado = e; },
  configSalvar: async (_l, c) => { config = c; },
};
createRoot(document.getElementById("root")).render(<div className="pp-admin-module min-h-screen bg-white p-3 sm:p-6"><FunilVendasAdmin lojaId={1} api={api} /></div>);
