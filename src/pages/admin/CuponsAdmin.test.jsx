// @vitest-environment jsdom
// Compara a tela Cupons nova com a versão antiga (cópia textual do HEAD no fim deste arquivo).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CuponsNova from "./CuponsAdmin.jsx";
import { act } from "react";
import { achar, clicar, digitar, limpar, montarPar, telaParaAPessoa } from "../../lib/testing/compararAntigoNovo.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useEffect, useState } from "react";
import { PageHeader, EmptyState } from "../../components/Prime";
import { IconPromocao } from "../../components/PrimeIcons";
import ConfirmModal from "../../components/ConfirmModal.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => { limpar(); vi.useRealTimers(); });

const cupons = [
  { id: 1, codigo: "PRIME10", descricao: "Campanha", tipo: "percentual", valor: 10, minimoCompra: 50, quantidadeTotal: 100, quantidadeUsada: 30, inicioEm: "2026-12-01T00:00:00", fimEm: "2026-12-31T23:59:59", horaInicio: "10:00", horaFim: "22:00", canal: "interno", ativo: true },
  { id: 2, codigo: "FIXO5", descricao: "", tipo: "valor", valor: 5, minimoCompra: 0, quantidadeTotal: 10, quantidadeUsada: 10, inicioEm: null, fimEm: null, horaInicio: "", horaFim: "", canal: "externo", ativo: true },
  { id: 3, codigo: "LIVRE", descricao: "sem limite", tipo: "valor", valor: 2.5, quantidadeTotal: null, quantidadeUsada: 4, ativo: false },
];

// `resp` define o retorno de cada ação: valor fixo ou função (chamada, índice).
function fabrica({ lista = cupons, erro = "", add = { ok: true }, editar = { ok: true }, toggle = undefined, remover = { ok: true } } = {}) {
  return () => {
    const chamadas = [];
    const resp = (nome, v) => async (...a) => { chamadas.push([nome, ...a]); if (v instanceof Error) throw v; return v; };
    return { log: () => chamadas, props: { cupons: lista, cuponsErro: erro, addCupom: resp("add", add), editarCupom: resp("editar", editar), toggleCupom: resp("toggle", toggle), removerCupom: resp("remover", remover) } };
  };
}
const campo = (el, rotulo) => {
  const lab = [...el.querySelectorAll("label")].find((l) => l.textContent === rotulo);
  return lab.parentElement.querySelector("input,select");
};
const botao = (el, t) => achar(el, "button", t);
const doCupom = (el, codigo, t) => {
  const linha = el.querySelector(`[data-cupom="${codigo}"]`) || [...el.querySelectorAll("article")].find((a) => a.textContent.includes(codigo));
  return [...linha.querySelectorAll("button")].find((b) => `${b.textContent} ${b.getAttribute("aria-label") || ""}`.includes(t));
};
// Etapa 2 das telas clean: o formulário foi para uma janela e os cartões viraram linhas.
// A comparação fica no que é gravado e na janela de exclusão.
const soAExclusao = (html) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return [...d.querySelectorAll("[role=alertdialog]")].map((j) => telaParaAPessoa(j.outerHTML));
};
const abrirFormulario = (el) => { const b = botao(el, "Novo cupom"); if (b) clicar(b); };
async function correr(ms) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }

describe("CuponsAdmin: novo × antigo", () => {
  it("lista: uso, valor, vigência e situação; filtra por situação e busca", async () => {
    const { b } = await montarPar(CuponsAntiga, CuponsNova, fabrica(), soAExclusao);
    const linhas = () => [...b.el.querySelectorAll("li")].map((l) => l.textContent);
    expect(linhas()).toHaveLength(3);
    expect(linhas()[0]).toContain("PRIME10 · 10% · Campanha30 de 100 usados, 70 disponíveis · Interno (mesa)");
    expect(linhas()[0]).toContain("01/12/2026 a 31/12/2026 · 10:00 às 22:00Ativo");
    expect(linhas()[1]).toContain("Esgotado");
    expect(linhas()[2]).toContain("4 usados, sem limite");
    await act(async () => clicar(botao(b.el, "Esgotados")));
    expect(linhas()).toHaveLength(1);
    await act(async () => clicar(botao(b.el, "Todos")));
    await act(async () => digitar(achar(b.el, "input"), "livre"));
    expect(linhas()).toHaveLength(1);
  });

  it("vazio e com erro ao carregar", () => {
    expect(renderToStaticMarkup(<CuponsNova {...fabrica({ lista: [] })().props} />)).toContain("Nenhum cupom cadastrado.");
    expect(renderToStaticMarkup(<CuponsNova {...fabrica({ erro: "falhou" })().props} />)).toContain("Falha ao carregar os cupons.");
  });

  it("validações do formulário e criação (sucesso, local, falha, exceção)", { timeout: 30000 }, async () => {
    for (const add of [{ ok: true }, true, { ok: true, local: true }, { ok: false, erro: "Código repetido" }, { ok: false }, new Error("rede")]) {
      const par = await montarPar(CuponsAntiga, CuponsNova, fabrica({ add }), soAExclusao);
      await par.passo("abrir", abrirFormulario);
      expect(botao(par.b.el, "Criar cupom").disabled).toBe(true);
      await par.passo("codigo", (el) => digitar(campo(el, "Código"), "ab c1"));
      await par.passo("codigo curto", (el) => digitar(campo(el, "Código"), "ab"));
      await par.passo("codigo ok", (el) => digitar(campo(el, "Código"), "prime 20"));
      await par.passo("valor", (el) => digitar(campo(el, "Desconto (%)"), "150"));
      expect(par.b.el.textContent).toContain("O percentual máximo permitido é 100%.");
      await par.passo("clicar bloqueado", (el) => clicar(botao(el, "Criar cupom")));
      await par.passo("valor 1.234,5", (el) => digitar(campo(el, "Desconto (%)"), "1.234,5"));
      await par.passo("valor 20", (el) => digitar(campo(el, "Desconto (%)"), "20"));
      await par.passo("tipo valor", (el) => digitar(campo(el, "Tipo de desconto"), "valor"));
      await par.passo("valor R$", (el) => digitar(campo(el, "Desconto (R$)"), "10,50"));
      await par.passo("minimo", (el) => digitar(campo(el, "Consumo mínimo (R$)"), "30"));
      await par.passo("quantidade", (el) => digitar(campo(el, "Quantidade disponível"), "1a2b"));
      await par.passo("canal", (el) => digitar(campo(el, "Utilização"), "externo"));
      await par.passo("datas invertidas", (el) => { digitar(campo(el, "Válido de"), "2026-12-20"); });
      await par.passo("data fim", (el) => digitar(campo(el, "Válido até"), "2026-12-10"));
      await par.passo("salvar com datas invertidas", (el) => clicar(botao(el, "Criar cupom")));
      expect(par.b.el.textContent).toContain("A data final não pode ser anterior");
      await par.passo("data fim ok", (el) => digitar(campo(el, "Válido até"), "2026-12-25"));
      await par.passo("horas", (el) => { digitar(campo(el, "Horário inicial"), "09:00"); });
      await par.passo("hora fim", (el) => digitar(campo(el, "Horário final"), "18:30"));
      await par.passo("descrição", (el) => digitar(campo(el, "Descrição"), "Teste"));
      await par.passo("salvar", (el) => clicar(botao(el, "Criar cupom")));
      expect(par.b.ctx.log()[0][0]).toBe("add");
      await correr(2100);
      par.iguais("depois dos 2s");
      limpar();
    }
  });

  it("editar: preenche o formulário, salva, cancela e falha", { timeout: 30000 }, async () => {
    for (const editar of [{ ok: true }, { ok: false, erro: "Código em uso" }]) {
      const par = await montarPar(CuponsAntiga, CuponsNova, fabrica({ editar }), soAExclusao);
      for (const nome of ["PRIME10", "FIXO5", "LIVRE"]) {
        await par.passo(`editar ${nome}`, (el) => clicar(doCupom(el, nome, "Editar")));
        expect(par.b.el.textContent).toContain("Editar cupom");
        await par.passo("muda", (el) => digitar(campo(el, "Descrição"), "novo texto"));
        await par.passo("cancelar", (el) => clicar(botao(el, "Cancelar")));
        await par.passo(`editar ${nome}`, (el) => clicar(doCupom(el, nome, "Editar")));
        await par.passo("salvar", (el) => clicar(botao(el, "Salvar cupom")));
        await correr(2100);
        par.iguais("após 2s");
      }
      expect(par.b.ctx.log().some((c) => c[0] === "editar")).toBe(true);
      limpar();
    }
  });

  it("ativar/desativar com sucesso e com erro; feedback some só se ok", async () => {
    for (const toggle of [undefined, { ok: true }, { ok: false, erro: "Sem permissão" }, { ok: false }]) {
      const par = await montarPar(CuponsAntiga, CuponsNova, fabrica({ toggle }), soAExclusao);
      await par.passo("desativar", (el) => clicar(doCupom(el, "PRIME10", "Desativar")));
      await correr(1000);
      par.iguais("1s");
      await par.passo("ativar", (el) => clicar(doCupom(el, "LIVRE", "Ativar")));
      await correr(2100);
      par.iguais("2,1s");
      limpar();
    }
  });

  it("excluir: confirmar, cancelar, erro do servidor, Esc e duplo clique", async () => {
    for (const remover of [{ ok: true }, { ok: false, erro: "cupom_possui_usos" }, { ok: false }]) {
      const par = await montarPar(CuponsAntiga, CuponsNova, fabrica({ remover }), soAExclusao);
      await par.passo("excluir", (el) => clicar(doCupom(el, "PRIME10", "Excluir")));
      expect(par.b.el.textContent).toContain("Excluir cupom?");
      await par.passo("cancelar", (el) => clicar(achar(el, "[role=alertdialog] button", "Cancelar")));
      await par.passo("excluir", (el) => clicar(doCupom(el, "PRIME10", "Excluir")));
      await par.passo("Esc", () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
      await par.passo("excluir", (el) => clicar(doCupom(el, "PRIME10", "Excluir")));
      await par.passo("confirmar", (el) => clicar(achar(el, "[role=alertdialog] button", "Excluir cupom")));
      await par.passo("fundo", (el) => { const f = el.querySelector(".fixed"); if (f) clicar(f); });
      await correr(2100);
      par.iguais("fim");
      limpar();
    }
  });

  it("exclusão em andamento trava duplo clique e Esc", async () => {
    let soltar;
    const par = await montarPar(CuponsAntiga, CuponsNova, () => {
      const chamadas = [];
      return { log: () => chamadas, props: { ...fabrica()().props, removerCupom: (...a) => { chamadas.push(["remover", ...a]); return new Promise((r) => { soltar = r; }); } } };
    }, soAExclusao);
    await par.passo("excluir", (el) => clicar(doCupom(el, "PRIME10", "Excluir")));
    await par.passo("confirmar + duplo", async (el) => { const b = achar(el, "[role=alertdialog] button", "Excluir cupom"); b.click(); b.click(); });
    await par.passo("Esc em andamento", () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(par.b.el.textContent).toContain("Excluindo...");
    // Dois cliques no mesmo instante passam antes de `excluindo` virar true (comportamento antigo, preservado).
    expect(par.b.ctx.log().length).toBe(2);
    await act(async () => { soltar({ ok: true }); });
    await act(async () => {});
  });

  it("erro de carga e lista vazia; props novas", async () => {
    const par = await montarPar(CuponsAntiga, CuponsNova, fabrica(), soAExclusao);
    await par.rerender("erro", (p) => ({ ...p, cuponsErro: "Falha X" }));
    await par.rerender("vazio", (p) => ({ ...p, cuponsErro: "", cupons: [] }));
    await par.rerender("um", (p) => ({ ...p, cupons: [cupons[0]] }));
  });
});


// ════════════════════════════════════════════════════════════
// CÓPIA TEXTUAL do código antigo (git HEAD 023d6193, src/App.jsx), só para comparação. Não editar.
// ════════════════════════════════════════════════════════════
function CuponsAdmin({ cupons = [], cuponsErro = "", addCupom, editarCupom, toggleCupom, removerCupom }) {
  const VAZIO = {
    codigo: "", descricao: "", tipo: "percentual", valor: "", minimoCompra: "",
    quantidadeTotal: "", inicioEm: "", fimEm: "", horaInicio: "", horaFim: "",
    canal: "ambos", ativo: true,
  };
  const [form, setForm] = useState(VAZIO);
  const [editandoId, setEditandoId] = useState(null);
  const [salvando, setSalvando] = useState(false);
  // Feedback na própria tela — o toast global do hub fica atrás do Admin fullscreen.
  const [feedback, setFeedback] = useState(null); // { tipo: 'ok'|'erro', texto }
  // Auto-dismiss só de SUCESSO (tipo 'ok') — erro fica até o usuário agir ou
  // uma ação nova substituir o feedback. Cada setFeedback({...}) cria um
  // objeto novo, então a troca de mensagem (mesmo com texto igual) já
  // reinicia o efeito: o cleanup cancela o timer antigo antes do novo
  // começar, então uma mensagem mais recente nunca é apagada pelo timer de
  // uma mensagem anterior.
  useEffect(() => {
    if (!feedback || feedback.tipo !== "ok") return undefined;
    const timer = setTimeout(() => setFeedback(null), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);
  // Confirmação de exclusão — cupom pendente de confirmação (ou null), estado
  // de processamento (trava duplo clique) e erro server-side (ex.:
  // cupom_possui_usos) exibido DENTRO do modal, que só fecha após sucesso.
  const [excluirAlvo, setExcluirAlvo] = useState(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroExclusao, setErroExclusao] = useState("");

  const emEdicao = editandoId != null;
  const valorNum = Number(String(form.valor).replace(/\./g, "").replace(",", ".")) || Number(String(form.valor).replace(",", ".")) || 0;
  const percentualInvalido = form.tipo === "percentual" && valorNum > 100;
  const podeSalvar = String(form.codigo).trim().length >= 3 && valorNum > 0 && !percentualInvalido && !salvando;
  const totalAtivos = cupons.filter((c) => c.ativo !== false).length;
  const totalEsgotados = cupons.filter((c) => c.quantidadeTotal != null && Math.max(0, c.quantidadeTotal - (c.quantidadeUsada || 0)) <= 0).length;

  function iniciarEdicao(c) {
    setFeedback(null);
    setEditandoId(c.id);
    setForm({
      codigo: c.codigo, descricao: c.descricao || "", tipo: c.tipo, valor: String(c.valor),
      minimoCompra: c.minimoCompra ? String(c.minimoCompra) : "",
      quantidadeTotal: c.quantidadeTotal == null ? "" : String(c.quantidadeTotal),
      inicioEm: c.inicioEm ? String(c.inicioEm).slice(0, 10) : "",
      fimEm: c.fimEm ? String(c.fimEm).slice(0, 10) : "",
      horaInicio: c.horaInicio || "",
      horaFim: c.horaFim || "",
      canal: c.canal || "ambos",
      ativo: c.ativo,
    });
  }

  async function salvar() {
    if (!podeSalvar) {
      setFeedback({ tipo: "erro", texto: percentualInvalido ? "O desconto percentual não pode ultrapassar 100%." : "Preencha o código (mín. 3 caracteres) e o valor do desconto." });
      return;
    }
    if (form.inicioEm && form.fimEm && form.fimEm < form.inicioEm) {
      setFeedback({ tipo: "erro", texto: "A data final não pode ser anterior à data inicial." });
      return;
    }
    setSalvando(true);
    setFeedback(null);
    try {
      const dados = {
        ...form,
        codigo: String(form.codigo).trim().toUpperCase(),
        canal: form.canal || "ambos",
        horaInicio: form.horaInicio || "",
        horaFim: form.horaFim || "",
        inicioEm: form.inicioEm ? `${form.inicioEm}T00:00:00` : null,
        fimEm: form.fimEm ? `${form.fimEm}T23:59:59` : null,
      };
      const r = emEdicao ? await editarCupom(editandoId, dados) : await addCupom(dados);
      // Compatível com retorno antigo (true) e novo ({ ok, erro }).
      const ok = r === true || r?.ok === true;
      if (ok) {
        setForm(VAZIO);
        setEditandoId(null);
        setFeedback({
          tipo: "ok",
          texto: emEdicao
            ? "Cupom atualizado no banco."
            : r?.local
              ? `Cupom ${dados.codigo} criado em modo local.`
              : `Cupom ${dados.codigo} criado e gravado no banco.`,
        });
      } else {
        setFeedback({ tipo: "erro", texto: r?.erro || "Não foi possível salvar o cupom. Tente de novo." });
      }
    } catch (e) {
      setFeedback({ tipo: "erro", texto: "Erro inesperado: " + (e?.message || e) });
    } finally {
      setSalvando(false);
    }
  }

  async function aoAlternar(c) {
    const querAtivar = !c.ativo;
    const r = await toggleCupom(c.id);
    if (r && r.ok === false) {
      setFeedback({ tipo: "erro", texto: r.erro || "Falha ao alterar status." });
      return;
    }
    setFeedback({ tipo: "ok", texto: querAtivar ? "Cupom ativado." : "Cupom desativado." });
  }
  function pedirExclusao(c) {
    setErroExclusao("");
    setExcluirAlvo(c);
  }
  function cancelarExclusao() {
    if (excluindo) return; // não fecha no meio de uma chamada em andamento
    setExcluirAlvo(null);
    setErroExclusao("");
  }
  async function confirmarExclusao() {
    if (!excluirAlvo || excluindo) return; // trava clique duplo
    setExcluindo(true);
    setErroExclusao("");
    const r = await removerCupom(excluirAlvo.id);
    setExcluindo(false);
    if (r && r.ok === false) {
      // Mantém o modal aberto (ex.: cupom_possui_usos) — a mensagem amigável
      // já vem mapeada por mensagemErroCupom() em App.jsx. O cupom continua
      // na lista (removerCupom só reverte o estado otimista em caso de erro).
      setErroExclusao(r.erro || "Não foi possível excluir o cupom.");
      return;
    }
    setExcluirAlvo(null);
    setFeedback({ tipo: "ok", texto: "Cupom excluído." });
  }

  return (
    <main className="space-y-5">
      <PageHeader icone={<IconPromocao />} titulo="Cupons" descricao="Crie códigos de desconto, controle limites de uso e defina onde e quando cada benefício poderá ser aplicado."
        indicadores={[
          { valor: cupons.length, rotulo: cupons.length === 1 ? "cupom" : "cupons" },
          { valor: totalAtivos, rotulo: "ativos", tom: "ok" },
          { valor: cupons.length - totalAtivos, rotulo: "inativos" },
          { valor: totalEsgotados, rotulo: "esgotados", tom: totalEsgotados ? "erro" : "gold" },
        ]} />

      <section className="rounded-[1.75rem] border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5" aria-label={emEdicao ? "Editar cupom" : "Novo cupom"}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div><h3 className="text-base font-semibold text-[#012E46]">{emEdicao ? "Editar cupom" : "Novo cupom"}</h3><p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Campos com regras de aplicação são conferidos novamente no fechamento.</p></div>
          {emEdicao && <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#012E46]">Modo de edição</span>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <CampoCupom label="Código" valor={form.codigo} onChange={(v) => setForm({ ...form, codigo: v.toUpperCase().replace(/\s/g, "") })} placeholder="PRIME10" />
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Tipo de desconto</label>
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]">
              <option value="percentual">Percentual (%)</option>
              <option value="valor">Valor fixo (R$)</option>
            </select>
          </div>
          <CampoCupom label={form.tipo === "valor" ? "Desconto (R$)" : "Desconto (%)"} valor={form.valor} onChange={(v) => setForm({ ...form, valor: v })} placeholder={form.tipo === "valor" ? "10,00" : "10"} />
          <CampoCupom label="Consumo mínimo (R$)" valor={form.minimoCompra} onChange={(v) => setForm({ ...form, minimoCompra: v })} placeholder="0,00" />
          <CampoCupom label="Quantidade disponível" valor={form.quantidadeTotal} onChange={(v) => setForm({ ...form, quantidadeTotal: v.replace(/\D/g, "") })} placeholder="vazio = ilimitado" />
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">Utilização</label>
            <select value={form.canal} onChange={(e) => setForm({ ...form, canal: e.target.value })} className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]">
              <option value="ambos">Interno e externo</option>
              <option value="interno">Somente interno (mesa)</option>
              <option value="externo">Somente externo (delivery)</option>
            </select>
          </div>
          <CampoCupom label="Válido de" tipo="date" valor={form.inicioEm} onChange={(v) => setForm({ ...form, inicioEm: v })} />
          <CampoCupom label="Válido até" tipo="date" valor={form.fimEm} onChange={(v) => setForm({ ...form, fimEm: v })} />
          <CampoCupom label="Horário inicial" tipo="time" valor={form.horaInicio} onChange={(v) => setForm({ ...form, horaInicio: v })} />
          <CampoCupom label="Horário final" tipo="time" valor={form.horaFim} onChange={(v) => setForm({ ...form, horaFim: v })} />
          <CampoCupom label="Descrição" valor={form.descricao} onChange={(v) => setForm({ ...form, descricao: v })} placeholder="Campanha Pedido Prime" />
        </div>
        {percentualInvalido && <p className="mt-3 rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.12)] px-3 py-2 text-xs font-semibold text-[var(--pp-laranja)]">O percentual máximo permitido é 100%.</p>}
        {feedback && (
          <p
            role="status"
            className={`mt-3 rounded-xl border px-3 py-2 text-sm font-semibold ${
              feedback.tipo === "ok"
                ? "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.12)] text-[#3F6420]"
                : "border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] text-[#C81E4A]"
            }`}
          >
            {feedback.texto}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!podeSalvar}
            onClick={salvar}
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#012E46] px-5 text-sm font-semibold text-white transition hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:bg-[rgba(1,46,70,0.12)] disabled:text-[var(--pp-text-muted)]"
          >
            {salvando ? "Salvando…" : emEdicao ? "Salvar cupom" : "Criar cupom"}
          </button>
          {emEdicao && (
            <button
              type="button"
              onClick={() => { setEditandoId(null); setForm(VAZIO); setFeedback(null); }}
              className="rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2 text-sm font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.04)]"
            >
              Cancelar
            </button>
          )}
        </div>
        <p className="mt-3 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2 text-[11px] leading-5 text-[var(--pp-text-muted)]"><b className="text-[#012E46]">Como funciona:</b> o código é salvo em maiúsculas. O PDV valida canal, vigência, horário, consumo mínimo e quantidade ao aplicar e no fechamento. Horário vazio significa qualquer hora do dia.</p>
      </section>

      {cuponsErro ? (
        <div className="rounded-[2rem] border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.06)] py-14 text-center shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgba(200,30,74,0.12)] text-[#C81E4A]"><IconPromocao /></span>
          <p className="mt-3 font-semibold text-[#C81E4A]">Falha ao carregar os cupons.</p>
          <p className="mx-auto max-w-md px-4 text-sm text-[#C81E4A]">{cuponsErro}</p>
        </div>
      ) : cupons.length === 0 ? (
        <EmptyState icone={<IconPromocao />} titulo="Nenhum cupom cadastrado." dica="Crie um código para o caixa aplicar no fechamento da conta." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cupons.map((c) => {
            const restantes = c.quantidadeTotal == null ? null : Math.max(0, c.quantidadeTotal - (c.quantidadeUsada || 0));
            const esgotado = restantes != null && restantes <= 0;
            const canalLabel = c.canal === "interno" ? "Interno (mesa)" : c.canal === "externo" ? "Externo (delivery)" : "Interno e externo";
            return (
              <article key={c.id} className={`flex flex-col rounded-[1.5rem] border bg-white p-5 shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:-translate-y-0.5 hover:shadow-md ${c.ativo && !esgotado ? "border-[rgba(1,46,70,0.35)]" : "border-[var(--pp-border)] opacity-75"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="pp-cabe font-semibold tracking-wide text-[#012E46]">{c.codigo}</p>
                    <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{c.descricao || "Sem descrição"}</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[rgba(243,133,37,0.12)] px-2.5 py-1 text-xs font-semibold text-[var(--pp-laranja)]">
                    {c.tipo === "valor" ? formatCurrency(c.valor) : `${c.valor}%`}
                  </span>
                </div>
                <ul className="mt-3 flex-1 space-y-1 text-xs leading-5 text-[var(--pp-text-muted)]">
                  <li>Utilização: <strong className="text-[#012E46]">{canalLabel}</strong></li>
                  <li>Usados: <strong className="text-[#012E46]">{c.quantidadeUsada || 0}</strong>{c.quantidadeTotal != null ? ` de ${c.quantidadeTotal}` : " (ilimitado)"}</li>
                  {restantes != null && <li className={esgotado ? "text-[#C81E4A]" : ""}>Disponíveis: <strong>{restantes}</strong></li>}
                  {c.minimoCompra > 0 && <li>Mínimo: {formatCurrency(c.minimoCompra)}</li>}
                  {(c.inicioEm || c.fimEm) && (
                    <li>
                      Vigência: {c.inicioEm ? new Date(c.inicioEm).toLocaleDateString("pt-BR") : "—"}
                      {" → "}
                      {c.fimEm ? new Date(c.fimEm).toLocaleDateString("pt-BR") : "—"}
                    </li>
                  )}
                  {(c.horaInicio || c.horaFim) && (
                    <li>
                      Horário: {c.horaInicio || "00:00"} → {c.horaFim || "23:59"}
                    </li>
                  )}
                </ul>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--pp-border)] pt-3">
                  <button type="button" onClick={() => iniciarEdicao(c)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.04)]">Editar</button>
                  <button type="button" onClick={() => aoAlternar(c)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-xs font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">{c.ativo ? "Desativar" : "Ativar"}</button>
                  <button type="button" onClick={() => pedirExclusao(c)} className="rounded-xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A] hover:bg-[rgba(200,30,74,0.16)]">Excluir</button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {excluirAlvo && (
        <ConfirmModal tema="claro"
          titulo="Excluir cupom?"
          mensagem={<>Você está prestes a excluir o cupom <b className="font-semibold text-[var(--pp-text)]">{excluirAlvo.codigo}</b>.<br />Esta ação não poderá ser desfeita.</>}
          confirmar="Excluir cupom"
          processando={excluindo}
          textoProcessando="Excluindo..."
          erro={erroExclusao}
          focoInicial
          escFecha
          onConfirmar={confirmarExclusao}
          onCancelar={cancelarExclusao}
        />
      )}
    </main>
  );
}

function CampoCupom({ label, valor, onChange, placeholder = "", tipo = "text" }) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{label}</label>
      <input
        type={tipo}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-sm text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]"
      />
    </div>
  );
}
const CuponsAntiga = CuponsAdmin;
