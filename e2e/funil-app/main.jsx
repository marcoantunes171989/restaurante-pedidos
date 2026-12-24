// Prévia da tela REAL "WhatsApp → Funil de vendas" com dados fictícios (sem banco, sem login, sem enviar nada).
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import FunilVendasAdmin from "../../src/pages/admin/FunilVendasAdmin.jsx";

let seq = 20;
const l = (id, estado, estabelecimento, segmento, cidade, extra = {}) => ({ id, estado, estabelecimento, segmento, cidade, telefone: `1899999000${id}`, ...extra });
const leads = [
  l(1, "para_contatar", "Pizzaria Exemplo", "Pizzaria", "Araçatuba", { perfil: { destaque: "vocês têm rodízio às quintas" } }),
  l(2, "para_contatar", "Lanches Modelo", "Lanchonete", "Guararapes"),
  l(3, "contatado", "Café Amostra", "Cafeteria", "Birigui"),
  l(4, "apresentado", "Bar Fictício", "Bar", "Araçatuba"),
  l(5, "mesas", "Cantina Demo", "Restaurante", "Valparaíso"),
  l(6, "agendado", "Burger Teste", "Hamburgueria", "Guararapes"),
  l(7, "humano", "Espetaria Demo", "Bar", "Birigui", { motivo_equipe: "Perguntou o preço" }),
];
let config = { horarios: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], duracao_min: 50, numero_loja_id: 1, ativo: true };
let loja = false;
const api = {
  atendimentoLoja: async (_l, v) => { loja = v; },
  demonstracao: async (_l, id, m) => { const x = leads.find((y) => y.id === id); x.perfil = { ...x.perfil, demo_ate: m ? new Date(Date.now() + m * 60000).toISOString() : null }; },
  painel: async () => ({ whatsapp: { status: "conectado", robo_ativo: loja }, config, leads: structuredClone(leads), agenda: [{ id: 1, lead_id: 6, inicio: "2026-12-28T13:00:00Z", status: "marcado" }] }),
  adicionar: async (_l, itens) => { itens.forEach((i) => leads.push({ ...i, id: ++seq, estado: "para_contatar", mensagem_inicial: i.mensagem })); return { incluidos: itens.length }; },
  editar: async (_l, id, d) => { leads.find((x) => x.id === id).mensagem_inicial = d.mensagem; },
  mover: async (_l, id, e) => { leads.find((x) => x.id === id).estado = e; },
  configSalvar: async (_l, c) => { config = c; },
};
createRoot(document.getElementById("root")).render(<div className="pp-admin-module min-h-screen bg-white p-3 sm:p-6"><FunilVendasAdmin lojaId={1} api={api} /></div>);
