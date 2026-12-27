// @vitest-environment jsdom
// Compara a tela Setores de Produtos nova com a antiga (cópia textual do HEAD no fim deste arquivo).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SetoresNova from "./SetoresCozinhaAdmin.jsx";
import { achar, clicar, digitar, limpar, montarPar, tecla, telaParaAPessoa } from "../../lib/testing/compararAntigoNovo.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useMemo, useRef, useState } from "react";
import { PageHeader, PrimeButton, CAMPO_INPUT_CLS } from "../../components/Prime";
import { IconBusca } from "../../components/PrimeIcons";
import { useScrollLock } from "../../lib/scrollLock";

beforeEach(() => vi.useFakeTimers());
afterEach(() => { limpar(); vi.useRealTimers(); });

const setores = [
  { id: 1, nome: "Cozinha", descricao: "Pratos quentes", ativo: true, ordem: 1 },
  { id: 2, nome: "Bar", descricao: "", ativo: false, ordem: 0 },
  { id: 3, nome: "Chapa", ativo: true },
];
const produtos = [
  { id: 10, name: "Burger", category: "Lanches", price: 30, setorId: 1, active: true },
  { id: 11, name: "Suco", category: "Bebidas", price: 8.5, setorId: 2, active: true },
  { id: 12, name: "Pizza", category: "Pizzas", price: 45, setorId: null, active: false },
  { id: 13, name: "Pastel", price: 12, setorId: null },
];
const orders = [
  { id: 1, status: "preparing", items: [{ name: "Burger" }] },
  { id: 2, status: "preparing", items: [{ name: "Suco" }, { name: "Burger" }] },
  { id: 3, status: "received", items: [{ name: "Burger" }] },
];

function fabrica({ lista = setores, falha = false, falhaVinculo = false } = {}) {
  return () => {
    const chamadas = [];
    const falhar = (v) => { if (v) throw new Error("x"); };
    return {
      log: () => chamadas,
      props: {
        setores: lista, produtos, orders,
        api: {
          add: async (d) => { chamadas.push(["add", d]); falhar(falha); },
          editar: async (id, d) => { chamadas.push(["editar", id, d]); falhar(falha); },
        },
        vincularProduto: async (...a) => { chamadas.push(["vincular", ...a]); falhar(falhaVinculo); },
        irParaCozinha: (...a) => chamadas.push(["irParaCozinha", ...a]),
      },
    };
  };
}
// As janelas passaram ao PrimeModal: "Cancelar" vem antes de "Salvar", então a ordem não entra na comparação.
function retrato(html) {
  const d = document.createElement("div");
  d.innerHTML = html;
  const textos = [];
  const andar = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) if (n.textContent.replace(/[\s+✓]/g, "")) textos.push(n.textContent.trim());
  const { campos, botoes } = telaParaAPessoa(html);
  return { textos: textos.sort(), campos, botoes: botoes.map((b) => b.join("|")).filter((b) => !b.startsWith("|") && !b.startsWith("Setorativo")).sort() };
}
// A lista foi redesenhada (etapa 2 das telas clean): a comparação fica nas janelas e nas chamadas.
const soAsJanelas = (html) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return [...d.querySelectorAll(".fixed")].filter((j) => !j.parentElement.closest(".fixed")).map((j) => retrato(j.outerHTML));
};
const modal = (el) => el.querySelector(".fixed.inset-0");
async function correr(ms) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
const cartao = (el, nome) => el.querySelector(`[data-setor="${nome}"]`) || [...el.querySelectorAll(".space-y-3 > div")].find((d) => d.querySelector("p")?.textContent === nome);

describe("SetoresCozinhaAdmin: novo × antigo", () => {
  it("lista: produtos, pedidos em preparo e situação; filtra por situação e busca", async () => {
    const { b } = await montarPar(SetoresAntiga, SetoresNova, fabrica(), soAsJanelas);
    const linhas = () => [...b.el.querySelectorAll("li")].map((l) => l.textContent);
    expect(linhas()).toHaveLength(3);
    expect(cartao(b.el, "Cozinha").textContent).toContain("CozinhaPratos quentes · 1 produto(s) · 2 pedido(s) em preparoAtivo");
    await act(async () => clicar(achar(b.el, "button", "Inativos")));
    expect(linhas()).toHaveLength(1);
    expect(linhas()[0]).toContain("Bar1 produto(s) · 1 pedido(s) em preparoInativo");
    await act(async () => digitar(achar(b.el, "input"), "zzz"));
    expect(b.el.textContent).toContain("Nenhum setor encontrado.");
  });

  it("sem setores, convida a criar", () => {
    expect(renderToStaticMarkup(<SetoresNova {...fabrica({ lista: [] })().props} />)).toContain("Nenhum setor cadastrado ainda.");
  });

  it("busca e ações do cartão (filtrar cozinha, ativar, inativar com confirmação)", async () => {
    for (const falha of [false, true]) {
      const par = await montarPar(SetoresAntiga, SetoresNova, fabrica({ falha }), soAsJanelas);
      for (const t of ["coz", "zzz", ""]) await par.passo(`busca ${t}`, (el) => digitar(achar(el, "input"), t));
      await par.passo("filtrar", (el) => clicar(achar(cartao(el, "Cozinha"), "button", "Filtrar cozinha") || achar(cartao(el, "Cozinha"), "button", "Ver na cozinha")));
      await par.passo("ativar", (el) => clicar(achar(cartao(el, "Bar"), "button", "Ativar")));
      await correr(2100);
      await par.passo("inativar", (el) => clicar(achar(cartao(el, "Cozinha"), "button", "Inativar")));
      await par.passo("cancelar", (el) => clicar(achar(modal(el), "button", "Cancelar")));
      await par.passo("inativar", (el) => clicar(achar(cartao(el, "Cozinha"), "button", "Inativar")));
      await par.passo("fundo", (el) => clicar(modal(el).querySelector("button[aria-label=Fechar]")));
      await par.passo("inativar", (el) => clicar(achar(cartao(el, "Chapa"), "button", "Inativar")));
      await par.passo("confirmar", (el) => clicar(achar(el, "button", "Confirmar inativação")));
      await correr(2100);
      par.iguais("após 2s");
      limpar();
    }
  });

  it("cadastro: validações, duplicado, limpar, status, Enter e salvar", async () => {
    for (const falha of [false, true]) {
      const par = await montarPar(SetoresAntiga, SetoresNova, fabrica({ falha }), soAsJanelas);
      await par.passo("abrir", (el) => clicar(achar(el, "button", "Cadastrar setor")));
      await par.passo("salvar vazio", (el) => clicar(achar(modal(el), "button", "Cadastrar setor")));
      await par.passo("Enter vazio", (el) => tecla(modal(el).querySelector("input"), "Enter"));
      await par.passo("nome duplicado", (el) => digitar(modal(el).querySelector("input"), " cozinha "));
      await par.passo("Enter duplicado", (el) => tecla(modal(el).querySelector("input"), "Enter"));
      await par.passo("descrição", (el) => digitar(modal(el).querySelector("textarea"), "Pizzas no forno"));
      await par.passo("status", (el) => clicar(modal(el).querySelector("button[role=switch], .rounded-full.w-11")));
      await par.passo("limpar", (el) => clicar(achar(modal(el), "button", "Limpar")));
      await par.passo("nome", (el) => digitar(modal(el).querySelector("input"), "Pizzaria"));
      await par.passo("descrição", (el) => digitar(modal(el).querySelector("textarea"), " Forno "));
      await par.passo("status", (el) => clicar(modal(el).querySelector("button[role=switch], .rounded-full.w-11")));
      await par.passo("salvar", (el) => clicar(achar(modal(el), "button", "Cadastrar setor")));
      await correr(2100);
      par.iguais("após 2s");
      expect(par.b.ctx.log()[0]).toEqual(["add", { nome: "Pizzaria", descricao: "Forno", ativo: false, ordem: 3 }]);
      limpar();
    }
  });

  it("cadastro por lista vazia e fechar pelo X e pelo fundo", async () => {
    const par = await montarPar(SetoresAntiga, SetoresNova, fabrica({ lista: [] }), soAsJanelas);
    await par.passo("criar primeiro", (el) => clicar(achar(el, "button", "Criar primeiro setor")));
    await par.passo("X", (el) => clicar([...modal(el).querySelectorAll("button")].find((b) => b.querySelector("svg"))));
    await par.passo("criar primeiro", (el) => clicar(achar(el, "button", "Criar primeiro setor")));
    await par.passo("fundo", (el) => clicar(modal(el).querySelector("button[aria-label=Fechar]")));
  });

  it("edição: validações, duplicado, status, salvar, falha e cancelar", async () => {
    for (const falha of [false, true]) {
      const par = await montarPar(SetoresAntiga, SetoresNova, fabrica({ falha }), soAsJanelas);
      await par.passo("editar", (el) => clicar(achar(cartao(el, "Cozinha"), "button", "Editar")));
      await par.passo("nome vazio", (el) => digitar(modal(el).querySelector("input"), "  "));
      await par.passo("salvar vazio", (el) => clicar(achar(el, "button", "Salvar alterações")));
      await par.passo("duplicado", (el) => digitar(modal(el).querySelector("input"), "bar"));
      await par.passo("salvar dup", (el) => clicar(achar(el, "button", "Salvar alterações")));
      await par.passo("nome", (el) => digitar(modal(el).querySelector("input"), " Cozinha Nova "));
      await par.passo("desc", (el) => digitar(modal(el).querySelector("textarea"), " desc "));
      await par.passo("status", (el) => clicar(modal(el).querySelector("button[role=switch], .rounded-full.w-11")));
      await par.passo("status", (el) => clicar(modal(el).querySelector("button[role=switch], .rounded-full.w-11")));
      await par.passo("salvar", (el) => clicar(achar(el, "button", "Salvar alterações")));
      await correr(2100);
      await par.passo("editar sem descrição", (el) => clicar(achar(cartao(el, "Chapa"), "button", "Editar")));
      await par.passo("cancelar", (el) => clicar(achar(el, "button", "Cancelar")));
      par.iguais("fim");
      limpar();
    }
  });

  it("vincular produtos: busca, marcar/desmarcar, salvar (com e sem falha) e cancelar", async () => {
    for (const falhaVinculo of [false, true]) {
      const par = await montarPar(SetoresAntiga, SetoresNova, fabrica({ falhaVinculo }), soAsJanelas);
      await par.passo("abrir", (el) => clicar(achar(cartao(el, "Cozinha"), "button", "Vincular produtos")));
      expect(par.b.el.textContent).toContain("Vincular produtos ao setor");
      await par.passo("busca", (el) => digitar(modal(el).querySelector("input"), "pi"));
      await par.passo("busca vazia result", (el) => digitar(modal(el).querySelector("input"), "zzz"));
      await par.passo("limpa", (el) => digitar(modal(el).querySelector("input"), ""));
      await par.passo("marca pizza", (el) => clicar(achar(modal(el), "button", "Pizza")));
      await par.passo("marca pastel", (el) => clicar(achar(modal(el), "button", "Pastel")));
      await par.passo("desmarca burger", (el) => clicar(achar(modal(el), "button", "Burger")));
      await par.passo("desmarca pastel", (el) => clicar(achar(modal(el), "button", "Pastel")));
      await par.passo("salvar", (el) => clicar(achar(el, "button", "Salvar vínculos")));
      await correr(2100);
      expect(par.b.ctx.log().filter((c) => c[0] === "vincular")).toEqual(par.a.ctx.log().filter((c) => c[0] === "vincular"));
      await par.passo("abrir bar", (el) => clicar(achar(cartao(el, "Bar"), "button", "Vincular produtos")));
      await par.passo("cancelar", (el) => clicar(achar(modal(el), "button", "Cancelar")));
      await par.passo("abrir de novo", (el) => clicar(achar(cartao(el, "Chapa"), "button", "Vincular produtos")));
      await par.passo("X", (el) => clicar(modal(el).querySelector("button[aria-label=Fechar]")));
      limpar();
    }
  });

  it("vincular sem produtos disponíveis", async () => {
    const par = await montarPar(SetoresAntiga, SetoresNova, () => {
      const f = fabrica()();
      return { ...f, props: { ...f.props, produtos: produtos.filter((p) => p.setorId === 2) } };
    }, soAsJanelas);
    await par.passo("abrir", (el) => clicar(achar(cartao(el, "Chapa"), "button", "Vincular produtos")));
    expect(par.b.el.textContent).toContain("Nenhum produto disponível");
  });
});


// ════════════════════════════════════════════════════════════
// CÓPIA TEXTUAL do código antigo (git HEAD 023d6193, src/App.jsx), só para comparação. Não editar.
// ════════════════════════════════════════════════════════════
const svSet = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
const IcoChef    = (p) => (<svg {...svSet} {...p}><path d="M7 21h10M6 11a4 4 0 0 1 1-7.5 4 4 0 0 1 10 0A4 4 0 0 1 18 11" /><path d="M6 11h12v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6Z" /></svg>);
const IcoLayers  = (p) => (<svg {...svSet} {...p}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></svg>);
const IcoBox     = (p) => (<svg {...svSet} {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></svg>);
const IcoFogo    = (p) => (<svg {...svSet} {...p}><path d="M12 3c1 3.5-2 4.5-2 7a2 2 0 0 0 4 0c0-.7-.2-1.2-.4-1.7C16 10 17 12.5 17 15a5 5 0 0 1-10 0c0-3.5 3-6 5-12Z" /></svg>);
const IcoBulb    = (p) => (<svg {...svSet} {...p}><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.5.9.5 1.6h6c0-.7 0-1.2.5-1.6A6 6 0 0 0 12 3Z" /></svg>);
const IcoEditSet = (p) => (<svg {...svSet} {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" /></svg>);
const IcoLinkSet = (p) => (<svg {...svSet} {...p}><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" /></svg>);
const IcoFiltro  = (p) => (<svg {...svSet} {...p}><path d="M3 5h18l-7 8v6l-4-2v-4L3 5Z" /></svg>);
const IcoPower   = (p) => (<svg {...svSet} {...p}><path d="M12 4v8" /><path d="M6.3 7.3a8 8 0 1 0 11.4 0" /></svg>);
const IcoFechaSet= (p) => (<svg {...svSet} {...p}><path d="m6 6 12 12M18 6 6 18" /></svg>);

function brl(v) { return `R$ ${(Number(v) || 0).toFixed(2).replace(".", ",")}`; }

function SetoresCozinhaAdmin({ setores = [], produtos = [], orders = [], api, vincularProduto = async () => {}, irParaCozinha = () => {} }) {
  // Formulário de novo setor
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ativoNovo, setAtivoNovo] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(null); // { tipo, texto }
  const nomeRef = useRef(null);
  // Busca + modais
  const [busca, setBusca] = useState("");
  const [criando, setCriando] = useState(false);    // modal de novo setor (padrão Mesas)
  const [editando, setEditando] = useState(null);   // setor em edição (modal)
  const [confirmar, setConfirmar] = useState(null);  // setor a inativar (modal)
  const [vinculando, setVinculando] = useState(null);// setor p/ vincular produtos (modal)

  const aviso = (tipo, texto) => { setMsg({ tipo, texto }); setTimeout(() => setMsg(null), 2000); };

  // Mapa nome do produto → setorId (itens de pedido referenciam por nome)
  const setorPorNome = useMemo(() => { const m = {}; produtos.forEach((p) => { if (p.setorId) m[p.name] = p.setorId; }); return m; }, [produtos]);
  const contarProdutos = (sid) => produtos.filter((p) => p.setorId === sid).length;
  const pedidosEmPreparo = (sid) => orders.filter((o) => o.status === "preparing" && (o.items || []).some((it) => setorPorNome[it.name] === sid)).length;

  // Indicadores gerenciais
  const totalSetores = setores.length;
  const setoresAtivos = setores.filter((s) => s.ativo !== false).length;
  const pctAtivos = totalSetores ? Math.round((setoresAtivos / totalSetores) * 100) : 0;
  const produtosVinculados = produtos.filter((p) => p.setorId).length;
  const pedidosPreparoTotal = orders.filter((o) => o.status === "preparing").length;

  // Duplicidade (case-insensitive, por estabelecimento já filtrado em `setores`)
  const nomeDuplicado = (n, exceto = null) => setores.some((s) => s.id !== exceto && (s.nome || "").trim().toLowerCase() === n.trim().toLowerCase());

  const lista = [...setores].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const termo = busca.trim().toLowerCase();
  const filtrados = termo ? lista.filter((s) => `${s.nome} ${s.descricao || ""}`.toLowerCase().includes(termo)) : lista;

  async function criar() {
    const n = nome.trim();
    if (!n) { aviso("erro", "Informe o nome do setor."); nomeRef.current?.focus(); return; }
    if (nomeDuplicado(n)) { aviso("erro", "Já existe um setor com esse nome."); return; }
    setSalvando(true);
    try {
      await api?.add({
        nome: n,
        descricao: descricao.trim(),
        ativo: ativoNovo,
        ordem: setores.length,
      });
      setNome(""); setDescricao(""); setAtivoNovo(true); setCriando(false);
      aviso("ok", "Setor criado com sucesso.");
    } catch { aviso("erro", "Não foi possível criar o setor."); }
    finally { setSalvando(false); }
  }
  function limpar() { setNome(""); setDescricao(""); setAtivoNovo(true); setMsg(null); }

  async function salvarEdicao() {
    const n = (editando.nome || "").trim();
    if (!n) { aviso("erro", "O nome do setor não pode ficar vazio."); return; }
    if (nomeDuplicado(n, editando.id)) { aviso("erro", "Já existe um setor com esse nome."); return; }
    try {
      await api?.editar(editando.id, {
        nome: n,
        descricao: (editando.descricao || "").trim(),
        ativo: editando.ativo !== false,
        ordem: editando.ordem ?? 0,
      });
      setEditando(null); aviso("ok", "Setor atualizado.");
    } catch { aviso("erro", "Não foi possível salvar o setor."); }
  }
  async function alternarAtivo(s, ativo) {
    try { await api?.editar(s.id, { nome: s.nome, descricao: s.descricao || "", ativo, ordem: s.ordem ?? 0 }); aviso("ok", ativo ? "Setor reativado." : "Setor inativado."); }
    catch { aviso("erro", "Não foi possível alterar o status."); }
    setConfirmar(null);
  }

  const inp = CAMPO_INPUT_CLS;

  return (
    <main className="space-y-5">
      {/* Toast de feedback */}
      {msg && (
        <div className={`fixed right-5 top-5 z-[60] rounded-2xl border px-4 py-3 text-sm font-semibold shadow-xl ${msg.tipo === "ok" ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.12)] text-[#2F9E52]" : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"}`}>{msg.texto}</div>
      )}

      {/* ── Cabeçalho — botão de cadastro no topo direito (padrão Mesas) ── */}
      <PageHeader titulo="Setores de Produtos"
        descricao="Organize a cozinha por setores e vincule produtos. A impressora é configurada em Operação → Setor Impressoras e ligada na categoria/produto."
        acao={<PrimeButton onClick={() => setCriando(true)}><span className="text-lg leading-none">+</span> Cadastrar setor</PrimeButton>} />

      {/* ── Cards de resumo ───────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { rotulo: "Total de setores", valor: totalSetores, sub: "Setores cadastrados", icone: <IcoLayers />, cor: "#012E46" },
          { rotulo: "Setores ativos", valor: setoresAtivos, sub: `${pctAtivos}% dos setores ativos`, icone: <IcoChef />, cor: "#2F9E52" },
          { rotulo: "Produtos vinculados", valor: produtosVinculados, sub: "Em todos os setores", icone: <IcoBox />, cor: "#012E46" },
          { rotulo: "Pedidos em preparo", valor: pedidosPreparoTotal, sub: "Agora na cozinha", icone: <IcoFogo />, cor: "#F38525" },
        ].map((c) => (
          <div key={c.rotulo} className="rounded-2xl border border-[var(--pp-border)] bg-white p-3.5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{c.rotulo}</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full [&>svg]:h-[18px] [&>svg]:w-[18px]" style={{ background: `${c.cor}14`, color: c.cor }}>{c.icone}</span>
            </div>
            <p className="mt-1.5 text-xl font-semibold tabular-nums" style={{ color: c.cor }}>{c.valor}</p>
            <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* ── Listagem (largura total) — cadastro agora abre em modal ── */}
      <div className="rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Setores cadastrados</h4>
              <p className="text-xs text-[var(--pp-text-muted)]">Gerencie os setores da sua cozinha.</p>
            </div>
            <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{filtrados.length} de {totalSetores} setor(es)</span>
          </div>

          <div className="relative mt-4">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar setor..." className={`${inp} pl-11`} />
          </div>

          {lista.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[var(--pp-border)] py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525] [&>svg]:h-7 [&>svg]:w-7"><IcoChef /></span>
              <p className="mt-3 font-semibold text-[var(--pp-text)]">Nenhum setor cadastrado ainda.</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--pp-text-muted)]">Crie setores para organizar o preparo dos pedidos e facilitar o controle da cozinha.</p>
              <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Exemplos: Bar, Pizzaria, Chapa, Cozinha, Sobremesas e Bebidas.</p>
              <button onClick={() => setCriando(true)} className="btn-laranja mt-4 rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46]">Criar primeiro setor</button>
            </div>
          ) : filtrados.length === 0 ? (
            <p className="mt-6 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum setor encontrado para "{busca}".</p>
          ) : (
            <div className="mt-4 space-y-3">
              {filtrados.map((s) => {
                const ativo = s.ativo !== false;
                return (
                  <div key={s.id} className={`rounded-2xl border p-4 transition ${ativo ? "border-[var(--pp-border)] bg-white shadow-[0_1px_2px_rgba(1,46,70,0.04)] hover:border-[rgba(1,46,70,0.24)]" : "border-[var(--pp-border)] bg-white opacity-70"}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.25)] bg-[rgba(243,133,37,0.1)] text-[#F38525] [&>svg]:h-5 [&>svg]:w-5"><IcoChef /></span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="page-title pp-cabe text-sm font-semibold text-[var(--pp-text)]">{s.nome}</p>
                            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ativo ? "border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "border-[var(--pp-border)] bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{ativo ? "Ativo" : "Inativo"}</span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-[var(--pp-text-muted)]">{s.descricao || "Sem descrição."}</p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--pp-text-muted)]">
                            <span><b className="font-semibold text-[#012E46]">{contarProdutos(s.id)}</b> produto(s) vinculado(s)</span>
                            <span><b className="font-semibold text-[#F38525]">{pedidosEmPreparo(s.id)}</b> pedido(s) em preparo</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        <button onClick={() => setEditando({ ...s })} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoEditSet /> Editar</button>
                        <button onClick={() => setVinculando(s)} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoLinkSet /> Vincular produtos</button>
                        <button onClick={() => irParaCozinha(s.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoFiltro /> Filtrar cozinha</button>
                        {ativo
                          ? <button onClick={() => setConfirmar(s)} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(200,30,74,0.24)] bg-white px-3 py-1.5 text-xs font-semibold text-[#C81E4A] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(200,30,74,0.08)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoPower /> Inativar</button>
                          : <button onClick={() => alternarAtivo(s, true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[rgba(47,158,82,0.3)] bg-white px-3 py-1.5 text-xs font-semibold text-[#2F9E52] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(47,158,82,0.08)] [&>svg]:h-3.5 [&>svg]:w-3.5"><IcoPower /> Ativar</button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </div>

      {/* ── Como funciona (largura total, informativo) ────── */}
      <div className="rounded-[2rem] border border-[rgba(243,133,37,0.25)] bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
        <div className="flex items-center gap-2 text-[#F38525]">
          <span className="[&>svg]:h-5 [&>svg]:w-5"><IcoBulb /></span>
          <h4 className="page-title text-sm font-semibold">Como funciona</h4>
        </div>
        <p className="mt-2 text-xs leading-5 text-[var(--pp-text-body)]">O setor organiza o painel da cozinha (produto → categoria). A impressora é cadastrada em <b className="font-semibold">Setor Impressoras</b> e vinculada na categoria (obrigatório) ou no produto (opcional). Monitore impresso/pendente/reimpressão em Operação → Impressões Setores.</p>
      </div>

      {/* ── Modal: novo setor (padrão Mesas) ──────────────── */}
      {criando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button aria-label="Fechar" onClick={() => setCriando(false)} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[rgba(243,133,37,0.12)] text-[#F38525] [&>svg]:h-[18px] [&>svg]:w-[18px]"><IcoChef /></span>
                <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Novo setor</h4>
              </div>
              <button onClick={() => setCriando(false)} className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-4 [&>svg]:w-4"><IcoFechaSet /></button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Nome do setor</label>
                <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Pizzaria, Chapa, Bar..." className={inp} autoFocus onKeyDown={(e) => { if (e.key === "Enter") criar(); }} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Descrição do setor</label>
                <textarea value={descricao} maxLength={120} onChange={(e) => setDescricao(e.target.value)} rows={2} placeholder="Descreva a função ou os tipos de preparo deste setor..." className={`${inp} resize-none`} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)]">
                <span className="text-sm font-semibold text-[var(--pp-text-body)]">Status</span>
                <button type="button" onClick={() => setAtivoNovo((v) => !v)} className={`relative h-6 w-11 rounded-full transition ${ativoNovo ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ativoNovo ? "left-[22px]" : "left-0.5"}`} />
                </button>
                <span className={`w-14 text-right text-xs font-semibold ${ativoNovo ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{ativoNovo ? "Ativo" : "Inativo"}</span>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button onClick={limpar} className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Limpar</button>
              <PrimeButton onClick={criar} disabled={salvando} className="flex-1"><span className="text-lg leading-none">+</span> {salvando ? "Criando…" : "Cadastrar setor"}</PrimeButton>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: editar setor ───────────────────────────── */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button aria-label="Fechar" onClick={() => setEditando(null)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Editar setor</h4>
              <button onClick={() => setEditando(null)} className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-4 [&>svg]:w-4"><IcoFechaSet /></button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Nome do setor</label>
                <input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} className={inp} autoFocus />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Descrição</label>
                <textarea value={editando.descricao || ""} maxLength={120} rows={2} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} className={`${inp} resize-none`} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(1,46,70,0.04)]">
                <span className="text-sm font-semibold text-[var(--pp-text-body)]">Status</span>
                <button type="button" onClick={() => setEditando({ ...editando, ativo: editando.ativo === false })} className={`relative h-6 w-11 rounded-full transition ${editando.ativo !== false ? "bg-[#2F9E52]" : "bg-[var(--pp-border)]"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${editando.ativo !== false ? "left-[22px]" : "left-0.5"}`} />
                </button>
                <span className={`w-14 text-right text-xs font-semibold ${editando.ativo !== false ? "text-[#2F9E52]" : "text-[var(--pp-text-muted)]"}`}>{editando.ativo !== false ? "Ativo" : "Inativo"}</span>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button onClick={salvarEdicao} className="btn-laranja flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#012E46]">Salvar alterações</button>
              <button onClick={() => setEditando(null)} className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: confirmar inativação ───────────────────── */}
      {confirmar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button aria-label="Fechar" onClick={() => setConfirmar(null)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative w-full max-w-md rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Deseja realmente inativar este setor?</h4>
            <p className="mt-2 text-sm leading-6 text-[var(--pp-text-muted)]">Setores inativos não aparecerão como opção principal no painel da cozinha, mas permanecerão no histórico do sistema.</p>
            <p className="mt-3 rounded-xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-sm font-semibold text-[var(--pp-text)]">{confirmar.nome}</p>
            <div className="mt-5 flex gap-2">
              <button onClick={() => alternarAtivo(confirmar, false)} className="flex-1 rounded-xl bg-[#C81E4A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B01A40]">Confirmar inativação</button>
              <button onClick={() => setConfirmar(null)} className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: vincular produtos ──────────────────────── */}
      {vinculando && (
        <VincularProdutosModal setor={vinculando} produtos={produtos} setores={setores} onFechar={() => setVinculando(null)}
          onSalvar={async (alteracoes) => {
            try { for (const [pid, sid] of alteracoes) await vincularProduto(pid, sid); aviso("ok", "Vínculos atualizados."); }
            catch { aviso("erro", "Não foi possível salvar os vínculos."); }
            setVinculando(null);
          }} />
      )}
    </main>
  );
}

// Modal de vínculo produto → setor de cozinha
function VincularProdutosModal({ setor, produtos = [], setores = [], onFechar, onSalvar }) {
  useScrollLock(); // trava a rolagem do fundo enquanto o modal está aberto
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState(() => new Set(produtos.filter((p) => p.setorId === setor.id).map((p) => p.id)));
  const [salvando, setSalvando] = useState(false);
  const termo = busca.trim().toLowerCase();
  const nomeSetor = (sid) => setores.find((s) => s.id === sid)?.nome || "Outro setor";
  // Regra: 1 produto = 1 setor. Mostra só produtos sem vínculo (ou já deste setor);
  // os que já pertencem a outro setor ficam fora da lista de seleção.
  const disponiveis = produtos.filter((p) => !p.setorId || p.setorId === setor.id);
  const lista = termo ? disponiveis.filter((p) => `${p.name} ${p.category || ""}`.toLowerCase().includes(termo)) : disponiveis;
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  async function salvar() {
    // Calcula só os produtos que mudaram de vínculo em relação a ESTE setor
    const alteracoes = [];
    produtos.forEach((p) => {
      const marcado = sel.has(p.id);
      // Validação interna: nunca revincular um produto já preso a OUTRO setor
      if (marcado && p.setorId && p.setorId !== setor.id) return;
      if (marcado && p.setorId !== setor.id) alteracoes.push([p.id, setor.id]);
      else if (!marcado && p.setorId === setor.id) alteracoes.push([p.id, null]);
    });
    setSalvando(true);
    await onSalvar(alteracoes);
    setSalvando(false);
  }
  const inp = CAMPO_INPUT_CLS;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Fechar" onClick={onFechar} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <div className="relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-3xl border border-[var(--pp-border)] bg-white shadow-2xl">
        <div className="border-b border-[var(--pp-border)] px-6 py-4">
          <div className="flex items-center justify-between">
            <h4 className="page-title text-base font-semibold text-[var(--pp-text)]">Vincular produtos ao setor</h4>
            <button onClick={onFechar} className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] transition hover:bg-[rgba(1,46,70,0.04)] [&>svg]:h-4 [&>svg]:w-4"><IcoFechaSet /></button>
          </div>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Selecione os produtos que devem ser preparados em <b className="font-semibold text-[#F38525]">{setor.nome}</b>.</p>
          <div className="relative mt-3">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto..." className={`${inp} pl-11`} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {lista.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">{termo ? "Nenhum produto encontrado." : "Nenhum produto disponível — os demais já estão vinculados a outros setores."}</p>
          ) : lista.map((p) => {
            const marcado = sel.has(p.id);
            const vinculado = p.setorId === setor.id;
            return (
              <button key={p.id} onClick={() => toggle(p.id)} className={`flex w-full items-center gap-3 border-b border-[var(--pp-border)] py-2.5 text-left transition hover:bg-[rgba(1,46,70,0.03)]`}>
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${marcado ? "border-[#F38525] bg-[#F38525] text-[#012E46]" : "border-[var(--pp-border)]"}`}>{marcado && <span className="text-[11px] font-semibold">✓</span>}</span>
                <span className="min-w-0 flex-1">
                  <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                  <span className="block pp-cabe text-[11px] text-[var(--pp-text-muted)]">{p.category || "Sem categoria"} · {brl(p.price)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {vinculado && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">{nomeSetor(p.setorId)}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.active !== false ? "bg-[rgba(47,158,82,0.1)] text-[#2F9E52]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{p.active !== false ? "Ativo" : "Inativo"}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-[var(--pp-border)] px-6 py-4">
          <span className="text-xs text-[var(--pp-text-muted)]"><b className="font-semibold text-[var(--pp-text)]">{sel.size}</b> selecionado(s)</span>
          <div className="flex gap-2">
            <button onClick={onFechar} className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Cancelar</button>
            <button onClick={salvar} disabled={salvando} className="btn-laranja rounded-xl px-5 py-2.5 text-sm font-semibold text-[#012E46] disabled:opacity-50">{salvando ? "Salvando…" : "Salvar vínculos"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
const SetoresAntiga = SetoresCozinhaAdmin;
