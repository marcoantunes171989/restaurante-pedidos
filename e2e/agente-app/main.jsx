// Prévia da tela REAL "WhatsApp → Agente de vendas" com dados de exemplo (sem banco, sem login, sem enviar nada).
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import AgenteVendasAdmin from "../../src/pages/admin/AgenteVendasAdmin.jsx";
import { horariosLivres } from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";

const [h1, h2] = horariosLivres({ config: {} });
const lead = (id, estado, estabelecimento, nome, extra = {}) => ({ id, estado, estabelecimento, nome, cidade: "Presidente Prudente", telefone: `1899999000${id}`, ...extra });
const dados = {
  config: { ativo: false },
  whatsapp: { status: "conectado", robo_ativo: false, numero: "(18) 90000-0000" },
  leads: [
    lead(1, "agendado", "Cantina da Nona", "Ana", { sistema_atual: "papel" }),
    lead(2, "horario", "Burger Top", "Bruno", { sistema_atual: "outro sistema" }),
    lead(3, "humano", "Pizzaria Bella", "Carla", { motivo_equipe: "Possível cliente fez uma pergunta que o agente não sabe responder" }),
    lead(4, "nome", null, "Diego", { cidade: null }),
    lead(5, "agendado", "Açaí da Praça", "Elisa", { sistema_atual: "só WhatsApp" }),
  ],
  agenda: [
    { id: 1, lead_id: 1, inicio: h1, status: "confirmado", nome: "Ana", estabelecimento: "Cantina da Nona", cidade: "Presidente Prudente", telefone: "18999990001" },
    { id: 2, lead_id: 5, inicio: h2, status: "marcado", nome: "Elisa", estabelecimento: "Açaí da Praça", cidade: "Álvares Machado", telefone: "18999990005" },
  ],
};
// Captação de exemplo para o botão "Sincronizar captação".
const captacao = { segmentos: [{ segmento: "lanchonete", total: 61 }, { segmento: "restaurante", total: 57 }, { segmento: "pizzaria", total: 12 }, { segmento: "hamburgueria", total: 12 }], na_fila: 0 };
const api = {
  captacaoDisponiveis: async () => structuredClone(captacao),
  captacaoSincronizar: async (_l, _s, n) => { captacao.na_fila += n; return n; },
  captacaoRetirar: async () => { const n = captacao.na_fila; captacao.na_fila = 0; return n; },
  painel: async () => structuredClone(dados),
  configSalvar: async (_l, c) => { dados.config = c; },
  leadAdicionar: async () => 9, leadAcao: async () => {}, agendamentoStatus: async () => {},
};

createRoot(document.getElementById("root")).render(
  <div className="pp-admin-module min-h-screen bg-white p-3 sm:p-6"><AgenteVendasAdmin lojaId={1} lojaNome="Pedido Prime Vendas" onConfigurarWhatsApp={() => {}} api={api} /></div>,
);
