import { useState } from "react";
import { produtosSemFiscal } from "../../../../lib/fiscal/ativacaoFiscal.js";
import { CAMPO_INPUT_CLS, CAMPO_LABEL_CLS, CAMPO_SELECT_CLS, EmptyState, PrimeButton } from "../../../Prime";
import { BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado, SemResultado } from "../../../Lista.jsx";
import { SelecaoEmLote } from "../cadastros/BarrasDeLista.jsx";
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

  const daBusca = produtos.filter((p) => (p.name || "").toLowerCase().includes(busca.toLowerCase()));
  const comPendencia = daBusca.filter((p) => pendenciasPorProduto.has(String(p.id)));
  const filtrados = soPendentes ? comPendencia : daBusca;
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
    <div className="space-y-4">
      <BarraDaLista>
        <CampoBusca rotulo="Buscar produto" placeholder="Nome do produto" valor={busca} onMudar={buscarSet} />
        <FiltroContado rotulo="Regra fiscal" prefixoDeTeste="filtro-" valor={soPendentes ? "so-pendentes" : "todos"} onMudar={(v) => { setSoPendentes(v === "so-pendentes"); setPag(1); }}
          opcoes={[["todos", "Todos", daBusca.length], ["so-pendentes", "Falta regra fiscal", comPendencia.length]]} />
      </BarraDaLista>

      {filtrados.length === 0 ? (
        <div className={CLASSE_LISTA}><SemResultado>{soPendentes && !busca ? "Todos os produtos ativos já têm regra completa." : "Nenhum produto com essa busca."}</SemResultado></div>
      ) : (<>
        <SelecaoEmLote n={sel.size} todosMarcados={todosVis} onMarcarTodos={marcarTodos} naPagina={visiveis.length} totalDoFiltro={filtrados.length} filtroMarcado={filtrados.every((p) => sel.has(p.id))}
          onMarcarFiltro={() => setSel(new Set(filtrados.map((p) => p.id)))} onLimpar={() => setSel(new Set())} />

        {sel.size === 0 ? <p className="text-[13px] text-[var(--pp-text-muted)]">Marque os produtos para aplicar uma regra da loja a todos de uma vez.</p> : (
          <div className="flex flex-wrap items-start gap-x-8 gap-y-4 rounded-xl border border-[#012E46] bg-white p-4">
            <div className="min-w-0 flex-[2_1_20rem]">
              <label htmlFor="regra-em-lote" className={CAMPO_LABEL_CLS}>Regra da loja</label>
              <div className="flex flex-wrap gap-2">
                <select id="regra-em-lote" value={alvo} onChange={(e) => setAlvo(e.target.value)} className={`${CAMPO_SELECT_CLS} !w-auto min-w-0 flex-[1_1_12rem]`}>
                  <option value="">Tirar a regra (desvincular)</option>
                  {importadas.map((c) => <option key={c.id} value={c.id}>{c.regraNome || `Regra #${c.id}`}{c.versaoImportada ? `, versão ${c.versaoImportada}` : ""}</option>)}
                </select>
                <PrimeButton onClick={aplicar} variante={alvo ? "blue" : "danger"}>{alvo ? "Aplicar regra" : "Desvincular"}</PrimeButton>
              </div>
            </div>
            {/* Obrigatório nos produtos em CSOSN 101; o valor vem do contador (0,01 a 5%). */}
            {api?.aplicarCredito && (
              <div className="min-w-0 flex-[1_1_16rem]" data-testid="credito-lote">
                <label htmlFor="credito-simples-lote" className={CAMPO_LABEL_CLS}>Crédito do Simples (%), CSOSN 101</label>
                <div className="flex flex-wrap gap-2">
                  <input id="credito-simples-lote" inputMode="decimal" value={creditoLote} onChange={(e) => setCreditoLote(e.target.value.replace(/[^0-9,.]/g, "").slice(0, 5))} placeholder="Ex.: 1,25" className={`${CAMPO_INPUT_CLS} !w-32`} />
                  <PrimeButton variante="ghost" disabled={!creditoLote} onClick={aplicarCredito}>Aplicar crédito</PrimeButton>
                </div>
                <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">Percentual confirmado pelo contador. Os outros dados fiscais do produto não mudam.</p>
              </div>
            )}
          </div>
        )}

        <ul className={CLASSE_LISTA}>
          {visiveis.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                <input aria-label={`Selecionar ${p.name || p.nome || p.id}`} type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} className="h-5 w-5 shrink-0 accent-[#012E46]" />
                <img src={p.imageUrl || fallbackImage} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-[var(--pp-text)]">{p.name}</span>
                  <span className="block break-words text-[13px] text-[var(--pp-text-muted)]">{[p.category, nomeConfig(p.lojaFiscalRegraId) || "sem regra da loja"].filter(Boolean).join(" · ")}</span>
                  {pendenciasPorProduto.has(String(p.id)) && <span className="block text-[13px] font-semibold text-[#8A5200]">Falta: {pendenciasPorProduto.get(String(p.id)).join(", ")}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <Paginacao pagina={pagAtual} totalPaginas={totalPag} total={filtrados.length} porPagina={POR} onMudar={setPag} rotulo="produto(s)" />
      </>)}
    </div>
  );
}
