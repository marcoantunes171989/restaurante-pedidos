// Prévia da tela REAL "WhatsApp → Captação ativa" com dados de exemplo (sem banco, sem login, sem envio).
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import CaptacaoFriaAdmin from "../../src/pages/admin/CaptacaoFriaAdmin.jsx";

const seg = (segmento, m, c) => ({ segmento, ...m, ...c });
const resumo = {
  por_status: { novo: 118, enviado: 22, respondeu: 6, interessado: 4, convertido: 1, sem_interesse: 3, opt_out: 2 },
  por_segmento: [
    seg("pizzaria", { total: 52, novos: 40 }, { enviados: 12, respostas: 5, interessados: 3, convertidos: 1, optouts: 1 }),
    seg("lanchonete", { total: 41, novos: 33 }, { enviados: 8, respostas: 3, interessados: 1, convertidos: 0, optouts: 1 }),
    seg("hamburgueria", { total: 33, novos: 29 }, { enviados: 4, respostas: 2, interessados: 0, convertidos: 0, optouts: 0 }),
    seg("padaria", { total: 20, novos: 16 }, { enviados: 4, respostas: 1, interessados: 0, convertidos: 0, optouts: 0 }),
  ],
  bloqueados: 7, fila_simulada: 0,
};
const nomes = ["Pizzaria Bella Massa", "Lanche do Zé", "Burger Station Norte", "Padaria Pão Quente", "Cantina da Nonna", "Pizza Forno a Lenha", "Smash Burguer House", "Lanchonete Central"];
const segs = ["pizzaria", "lanchonete", "hamburgueria", "padaria", "restaurante", "pizzaria", "hamburgueria", "lanchonete"];
const leads = nomes.map((n, i) => ({ id: i + 1, cnpj: `1122233300${String(181 + i).padStart(4, "0")}`, nome_fantasia: n, segmento: segs[i], uf: "SP", municipio: "Presidente Prudente", telefone: `1899${String(6000000 + i * 137)}`.slice(0, 11).padEnd(11, "0"), status: i === 3 ? "interessado" : "novo" }));
const chamadas = (window.__chamadas = []);
const ok = (nome, ret = {}) => async (...a) => { chamadas.push([nome, a]); return ret; };
const api = {
  resumo: async () => resumo, listar: async () => leads,
  configLer: async () => ({ config: { aquecimento_inicio: new Date().toISOString().slice(0, 10), remetente: "Marco" }, modelos: [] }),
  configSalvar: ok("configSalvar"), modeloSalvar: ok("modeloSalvar", { id: 1 }), marcar: ok("marcar"), bloquear: ok("bloquear"),
  gerarFilaSimulada: ok("gerarFilaSimulada", { simulados: 5, enviados: 0 }), importar: ok("importar"),
};
createRoot(document.getElementById("root")).render(<div className="pp-admin-module mx-auto min-h-screen max-w-5xl bg-white p-4"><CaptacaoFriaAdmin lojaId={9} api={api} /></div>);
