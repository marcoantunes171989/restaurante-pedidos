import { useState } from "react";
import { Link2, Search } from "lucide-react";
import { produtosSemFiscal } from "../../../../lib/fiscal/ativacaoFiscal.js";
import { EmptyState } from "../../../Prime";
import { fallbackImage } from "../../../../lib/fallbackImage.js";
import Paginacao from "../../../Paginacao.jsx";

// Vínculo em lote produto ↔ configuração fiscal da loja (Fase 5, migration 105).
export default function LojaFiscalProdutos({ produtos = [], importadas = [], ctxFiscal = {}, api = null, soPendentesInicial = false }) {
  const [busca, setBusca] = useState("");
  // Produtos ativos a que ainda falta NCM, CFOP ou CST/CSOSN (a mesma conta do assistente "Ativar nota fiscal").
  const pendenciasPorProduto = new Map(produtosSemFiscal(produtos, importadas, ctxFiscal).map((x) => [String(x.id), x.pendencias]));
  const [soPendentes, setSoPendentes] = useState(soPendentesInicial);
  const [sel, setSel] = useState(() => new Set());
  const [alvo, setAlvo] = useState(""); // id da config a aplicar ("" = sem/desvincular)
  const [pag, setPag] = useState(1);
  const POR = 10;
  const configDe = (id) => importadas.find((c) => String(c.id) === String(id)) || null;
  const nomeConfig = (id) => { const c = configDe(id); return c ? (c.regraNome || `Config #${c.id}`) : null; };

  const filtrados = produtos.filter((p) => (p.name || "").toLowerCase().includes(busca.toLowerCase()) && (!soPendentes || pendenciasPorProduto.has(String(p.id))));
  const totalPag = Math.max(1, Math.ceil(filtrados.length / POR));
  const pagAtual = Math.min(pag, totalPag);
  const visiveis = filtrados.slice((pagAtual - 1) * POR, pagAtual * POR);
  const idsVis = visiveis.map((p) => p.id);
  const todosVis = idsVis.length > 0 && idsVis.every((id) => sel.has(id));
  const toggle = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const marcarTodos = () => setSel((s) => { const x = new Set(s); todosVis ? idsVis.forEach((id) => x.delete(id)) : idsVis.forEach((id) => x.add(id)); return x; });
  const buscarSet = (v) => { setBusca(v); setPag(1); };

  async function aplicar() {
    if (sel.size === 0) return;
    const ok = await api.vincularProdutos([...sel], alvo ? Number(alvo) : null);
    if (ok) setSel(new Set());
  }
  const [creditoLote, setCreditoLote] = useState("");
  async function aplicarCredito() {
    if (sel.size === 0 || !creditoLote) return;
    const ok = await api.aplicarCredito([...sel], creditoLote);
    if (ok) { setSel(new Set()); setCreditoLote(""); }
  }

  if (importadas.length === 0) {
    return <EmptyState titulo="Importe uma configuração primeiro" dica="Vá em “Minha loja” / “Biblioteca” e importe uma regra para poder vinculá-la aos produtos." />;
  }
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="mb-3"><p className="text-xs text-[var(--pp-text-muted)]">Selecione os produtos e a configuração da loja a aplicar. O vínculo é em lote — não altera os campos fiscais legados.</p></div>
      <div className="relative mb-3"><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input aria-label="Buscar produto" value={busca} onChange={(e) => buscarSet(e.target.value)} placeholder="Buscar produto..." className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" /></div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={soPendentes} data-testid="filtro-so-pendentes" onClick={() => { setSoPendentes((v) => !v); setPag(1); }}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${soPendentes ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
          Só os que faltam regra fiscal ({pendenciasPorProduto.size})
        </button>
        {soPendentes && pendenciasPorProduto.size === 0 && <span className="text-xs font-semibold text-[#3F6420]">Todos os produtos ativos já têm regra completa.</span>}
      </div>

      {/* Barra de ação em lote */}
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.06)] px-4 py-2.5">
        <span className="text-xs font-semibold text-[#012E46]">{sel.size} selecionado(s)</span>
        <select aria-label="Configuração a aplicar" value={alvo} onChange={(e) => setAlvo(e.target.value)} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)]">
          <option value="">Desvincular (sem configuração)</option>
          {importadas.map((c) => <option key={c.id} value={c.id}>{c.regraNome || `Config #${c.id}`}{c.versaoImportada ? ` (v${c.versaoImportada})` : ""}</option>)}
        </select>
        <button disabled={sel.size === 0} onClick={aplicar} className="ml-auto rounded-xl bg-[#012E46] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B4561] disabled:opacity-40">Aplicar aos selecionados</button>
      </div>

      {/* Crédito do Simples (%) em lote: obrigatório nos produtos em CSOSN 101; o valor vem do contador (0,01 a 5%). */}
      {api?.aplicarCredito && (
        <div className="mb-3 flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5" data-testid="credito-lote">
          <div>
            <label htmlFor="credito-simples-lote" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Crédito do Simples (%) — CSOSN 101</label>
            <input id="credito-simples-lote" inputMode="decimal" value={creditoLote} onChange={(e) => setCreditoLote(e.target.value.replace(/[^0-9,.]/g, "").slice(0, 5))} placeholder="Ex.: 1,25"
              className="w-36 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
          </div>
          <button type="button" disabled={sel.size === 0 || !creditoLote} onClick={aplicarCredito}
            className="rounded-xl bg-[#012E46] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Aplicar crédito aos {sel.size} selecionado(s)</button>
          <p className="basis-full text-[11px] text-[var(--pp-text-muted)]">Informe o percentual da tabela do Simples confirmado pelo contador. Mescla no cadastro de cada produto, sem apagar origem, unidade ou outros dados fiscais.</p>
        </div>
      )}

      {filtrados.length === 0 ? (
        <EmptyState titulo="Nenhum produto" dica="Ajuste a busca." />
      ) : (<>
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)]">
            <input type="checkbox" checked={todosVis} onChange={marcarTodos} className="h-4 w-4 accent-[#012E46]" /> Selecionar os desta página
          </label>
          {filtrados.length > visiveis.length && (
            <button type="button" data-testid="selecionar-todos-filtrados" onClick={() => setSel(new Set(filtrados.map((p) => p.id)))} className="text-xs font-semibold text-[#012E46] underline">
              Selecionar todos os {filtrados.length} da lista
            </button>
          )}
        </div>
        <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {visiveis.map((p) => {
            const nome = nomeConfig(p.lojaFiscalRegraId);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                <input aria-label={`Selecionar ${p.name || p.nome || p.id}`} type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
                <img src={p.imageUrl || fallbackImage} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                <div className="min-w-[160px] flex-1">
                  <p className="text-sm font-semibold text-[var(--pp-text)]">{p.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--pp-text-muted)]">
                    {p.category && <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5">{p.category}</span>}
                    {nome
                      ? <span className="rounded-full bg-[rgba(1,46,70,0.1)] px-2 py-0.5 font-semibold text-[#012E46]"><Link2 className="mr-1 inline h-3 w-3 align-[-1px]" aria-hidden="true" />{nome}</span>
                      : <span className="text-[var(--pp-text-muted)]">sem configuração fiscal</span>}
                    {pendenciasPorProduto.has(String(p.id)) && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 font-semibold text-[var(--pp-laranja)]">falta: {pendenciasPorProduto.get(String(p.id)).join(", ")}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <Paginacao pagina={pagAtual} totalPaginas={totalPag} total={filtrados.length} porPagina={POR} onMudar={setPag} rotulo="produto(s)" tema="claro" />
      </>)}
    </div>
  );
}
