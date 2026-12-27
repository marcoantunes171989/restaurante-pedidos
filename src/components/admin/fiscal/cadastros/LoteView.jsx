import { useState } from "react";
import { IconBusca } from "../../../PrimeIcons";
import Confirmacao from "../../Confirmacao.jsx";
import { fallbackImage } from "../../../../lib/fallbackImage.js";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import Paginacao from "../../../Paginacao.jsx";
import { FISCAL_BTN, FISCAL_BTN_LEVE } from "./botoes.js";

// ── Atualização fiscal em lote (Fase 3) ─────────────────────
// Filtra produtos (categoria, NCM, ICMS, CFOP, situação), mostra o impacto
// ("afetará X produtos"), permite simular e confirmar a atualização dos
// vínculos fiscais (NCM/CFOP/PIS/COFINS/IPI/CEST) de todos de uma vez.
const LOTE_CAMPOS = [
  { campo: "ncmId", rot: "NCM", lista: "ncm", texto: (x) => `${x.codigo}${x.descricao ? ` — ${x.descricao}` : ""}` },
  { campo: "cfopId", rot: "CFOP", lista: "cfop", texto: (x) => `${x.codigo}${x.descricao ? ` — ${x.descricao}` : ""}` },
  { campo: "cestId", rot: "CEST", lista: "cest", texto: (x) => `${x.codigo}${x.descricao ? ` — ${x.descricao}` : ""}` },
  { campo: "pisId", rot: "PIS", lista: "pis", texto: (x) => x.descricao },
  { campo: "cofinsId", rot: "COFINS", lista: "cofins", texto: (x) => x.descricao },
  { campo: "ipiId", rot: "IPI", lista: "ipi", texto: (x) => x.descricao },
];

export default function FiscalLoteView({ produtos = [], categoriasDb = [], ncm = [], icms = [], cfop = [], pis = [], cofins = [], ipi = [], cest = [], aplicarLote }) {
  const listas = { ncm, cfop, cest, pis, cofins, ipi };
  const [filtros, setFiltros] = useState({ categoriaId: "", ncmId: "", cfopId: "", icmsId: "", situacao: "todos" });
  const setFil = (k, v) => setFiltros((c) => ({ ...c, [k]: v }));
  const [alter, setAlter] = useState({}); // { campo: id|null } — só as chaves a alterar
  const [simular, setSimular] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [excluidos, setExcluidos] = useState(() => new Set()); // ids desmarcados na lista
  const [buscaProd, setBuscaProd] = useState("");
  const [pagSim, setPagSim] = useState(1); // paginação da simulação

  const labelDe = (lista, id) => {
    const def = LOTE_CAMPOS.find((c) => c.lista === lista);
    const it = (listas[lista] || []).find((x) => String(x.id) === String(id));
    return it ? def.texto(it) : "—";
  };
  const catNome = (id) => categoriasDb.find((c) => String(c.id) === String(id))?.nome || "—";
  const icmsDoProduto = (p) => { const n = ncm.find((x) => String(x.id) === String(p.ncmId)); return n ? icms.find((r) => String(r.id) === String(n.icmsId)) : null; };

  // Produtos que passam pelos filtros
  const filtrados = produtos.filter((p) => {
    if (filtros.categoriaId && String(p.categoriaId ?? "") !== String(filtros.categoriaId)) return false;
    if (filtros.ncmId && String(p.ncmId ?? "") !== String(filtros.ncmId)) return false;
    if (filtros.cfopId && String(p.cfopId ?? "") !== String(filtros.cfopId)) return false;
    if (filtros.icmsId) { const r = icmsDoProduto(p); if (String(r?.id ?? "") !== String(filtros.icmsId)) return false; }
    if (filtros.situacao !== "todos" && (filtros.situacao === "ativos" ? p.active === false : p.active !== false)) return false;
    return true;
  });
  // Alvo = produtos do filtro que continuam marcados (não excluídos manualmente)
  const alvo = filtrados.filter((p) => !excluidos.has(p.id));
  const chaves = Object.keys(alter);
  const mudaProduto = (p) => chaves.some((k) => String(p[k] ?? "") !== String(alter[k] ?? ""));
  const afetados = chaves.length ? alvo.filter(mudaProduto) : [];
  const temFiltro = filtros.categoriaId || filtros.ncmId || filtros.cfopId || filtros.icmsId || filtros.situacao !== "todos";
  const visiveisProd = filtrados.filter((p) => `${p.name} ${catNome(p.categoriaId)}`.toLowerCase().includes(buscaProd.toLowerCase()));
  const todosMarcados = filtrados.length > 0 && alvo.length === filtrados.length;
  const toggleTodos = () => setExcluidos(todosMarcados ? new Set(filtrados.map((p) => p.id)) : new Set());
  const toggleProd = (id) => setExcluidos((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const chipsFiscais = (p) => LOTE_CAMPOS.map(({ campo, rot, lista }) => p[campo] ? `${rot} ${labelDe(lista, p[campo]).split(" — ")[0]}` : null).filter(Boolean);

  const setAlterCampo = (campo, raw) => setAlter((c) => {
    const n = { ...c };
    if (raw === "") delete n[campo];
    else n[campo] = raw === "__clear__" ? null : Number(raw);
    return n;
  });
  const valorSelect = (campo) => (campo in alter ? (alter[campo] == null ? "__clear__" : String(alter[campo])) : "");

  async function confirmarAplicar(justificativa) {
    setSalvando(true);
    const ok = await aplicarLote(afetados, alter, justificativa);
    setSalvando(false); setConfirmar(false);
    if (ok) { setAlter({}); setSimular(false); setPagSim(1); }
  }

  return (
    <div className="space-y-4">
      {/* 1 — Filtros */}
      <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[rgba(1,46,70,0.12)] text-sm font-semibold text-[#012E46]">1</span>
          <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Selecione os produtos</h3><p className="text-[12px] text-[var(--pp-text-muted)]">Combine os filtros para atingir só os produtos desejados.</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div><label htmlFor="lote-view-categoria" className={PP_LBL}>Categoria</label>
            <select id="lote-view-categoria" value={filtros.categoriaId} onChange={(e) => setFil("categoriaId", e.target.value)} className={PP_INP}><option value="">Todas</option>{categoriasDb.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
          <div><label htmlFor="lote-view-ncm" className={PP_LBL}>NCM</label>
            <select id="lote-view-ncm" value={filtros.ncmId} onChange={(e) => setFil("ncmId", e.target.value)} className={PP_INP}><option value="">Todos</option>{ncm.map((n) => <option key={n.id} value={n.id}>{n.codigo}</option>)}</select></div>
          <div><label htmlFor="lote-view-regra-de-icms" className={PP_LBL}>Regra de ICMS</label>
            <select id="lote-view-regra-de-icms" value={filtros.icmsId} onChange={(e) => setFil("icmsId", e.target.value)} className={PP_INP}><option value="">Todas</option>{icms.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select></div>
          <div><label htmlFor="lote-view-cfop" className={PP_LBL}>CFOP</label>
            <select id="lote-view-cfop" value={filtros.cfopId} onChange={(e) => setFil("cfopId", e.target.value)} className={PP_INP}><option value="">Todos</option>{cfop.map((c) => <option key={c.id} value={c.id}>{c.codigo}</option>)}</select></div>
          <div><label htmlFor="lote-view-situacao" className={PP_LBL}>Situação</label>
            <select id="lote-view-situacao" value={filtros.situacao} onChange={(e) => setFil("situacao", e.target.value)} className={PP_INP}><option value="todos">Todos</option><option value="ativos">Ativos</option><option value="inativos">Inativos</option></select></div>
          <div className="flex items-end">
            <button onClick={() => setFiltros({ categoriaId: "", ncmId: "", cfopId: "", icmsId: "", situacao: "todos" })} className={FISCAL_BTN_LEVE}>Limpar filtros</button>
          </div>
        </div>
        <p className="mt-3 text-[13px] font-semibold text-[var(--pp-text-body)]"><b className="text-[var(--pp-text)]">{filtrados.length}</b> produto(s) no filtro{temFiltro ? "" : " (todos)"} · <b className="text-[#1F7A3D]">{alvo.length}</b> marcado(s) para receber a alteração.</p>

        {/* Lista de seleção — marque todos ou escolha produto a produto */}
        {filtrados.length > 0 && (
          <div className="mt-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text-body)]">
                <input type="checkbox" checked={todosMarcados} onChange={toggleTodos} className="h-4 w-4 accent-[#012E46]" /> Selecionar todos ({filtrados.length})
              </label>
              <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--pp-text-muted)]"><IconBusca /></span>
                <input aria-label="Filtrar por nome nesta lista" value={buscaProd} onChange={(e) => setBuscaProd(e.target.value)} placeholder="Filtrar por nome nesta lista..." className="w-full rounded-xl border border-[var(--pp-border)] bg-white py-2 pl-8 pr-3 text-[12px] text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
              </div>
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {visiveisProd.map((p) => (
                <label key={p.id} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 transition ${excluidos.has(p.id) ? "border-[var(--pp-border)] bg-transparent opacity-60" : "border-[var(--pp-border)] bg-white"}`}>
                  <input type="checkbox" checked={!excluidos.has(p.id)} onChange={() => toggleProd(p.id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
                  <img src={p.imageUrl || fallbackImage} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{p.name} <span className="text-[11px] font-semibold text-[var(--pp-text-muted)]">· {catNome(p.categoriaId)}</span></p>
                    <div className="flex flex-wrap gap-1">
                      {chipsFiscais(p).length ? chipsFiscais(p).map((c, i) => <span key={i} className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">{c}</span>) : <span className="text-[10px] text-[var(--pp-laranja)]">sem vínculos fiscais</span>}
                    </div>
                  </div>
                </label>
              ))}
              {visiveisProd.length === 0 && <p className="py-3 text-center text-[12px] text-[var(--pp-text-muted)]">Nenhum produto neste filtro/busca.</p>}
            </div>
          </div>
        )}
      </div>

      {/* 2 — Alterações */}
      <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[rgba(243,133,37,0.15)] text-sm font-semibold text-[#8A5200]">2</span>
          <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Defina o que alterar</h3><p className="text-[12px] text-[var(--pp-text-muted)]">Deixe em “Não alterar” os vínculos que devem permanecer como estão.</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LOTE_CAMPOS.map(({ campo, rot, lista, texto }) => (
            <div key={campo}><label className={PP_LBL}>{rot}</label>
              <select aria-label={rot} value={valorSelect(campo)} onChange={(e) => setAlterCampo(campo, e.target.value)} className={`${PP_INP} ${campo in alter ? "border-[#F38525] bg-[rgba(243,133,37,0.06)]" : ""}`}>
                <option value="">— Não alterar —</option>
                <option value="__clear__">Remover vínculo</option>
                {(listas[lista] || []).filter((x) => x.ativo !== false).map((x) => <option key={x.id} value={x.id}>{texto(x)}</option>)}
              </select></div>
          ))}
        </div>
      </div>

      {/* 3 — Impacto e ação */}
      <div className="rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[rgba(243,133,37,0.15)] text-sm font-semibold text-[#8A5200]">3</span>
          <p className="text-base font-semibold tracking-tight text-[#012E46]">Esta alteração afetará <span className="text-[#8A5200]">{afetados.length}</span> produto(s).</p>
          <div className="ml-auto flex flex-wrap gap-2">
            <button onClick={() => setSimular((s) => !s)} disabled={chaves.length === 0} className={FISCAL_BTN_LEVE}>{simular ? "Ocultar prévia" : "Ver prévia"}</button>
            <button onClick={() => setConfirmar(true)} disabled={!simular || salvando || chaves.length === 0 || afetados.length === 0} className={FISCAL_BTN}>Confirmar atualização</button>
          </div>
        </div>
        {chaves.length > 0 && !simular && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Veja a prévia do que muda em cada produto para liberar a confirmação.</p>}
        {chaves.length === 0 && <p className="mt-2 text-[12px] text-[var(--pp-text-muted)]">Escolha ao menos um vínculo para alterar (passo 2).</p>}

        {simular && chaves.length > 0 && (() => {
          const POR = 10;
          const totalPag = Math.max(1, Math.ceil(afetados.length / POR));
          const pag = Math.min(pagSim, totalPag);
          const vis = afetados.slice((pag - 1) * POR, pag * POR);
          return (
            <div className="mt-4 space-y-2">
              {afetados.length === 0 ? <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum produto seria alterado — os selecionados já possuem esses vínculos.</p> : (<>
                {vis.map((p) => (
                  <div key={p.id} className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
                    <p className="text-[13px] font-semibold text-[var(--pp-text)]">{p.name} <span className="text-[12px] font-semibold text-[var(--pp-text-muted)]">· {catNome(p.categoriaId)}</span></p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {LOTE_CAMPOS.filter(({ campo }) => campo in alter && String(p[campo] ?? "") !== String(alter[campo] ?? "")).map(({ campo, rot, lista }) => (
                        <span key={campo} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--pp-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pp-text-body)]">
                          <span className="text-[var(--pp-text-muted)]">{rot}:</span>
                          <span className="text-[#C81E4A] line-through">{p[campo] ? labelDe(lista, p[campo]) : "vazio"}</span>
                          <span className="text-[var(--pp-text-muted)]">→</span>
                          <span className="text-[#1F7A3D]">{alter[campo] == null ? "vazio" : labelDe(lista, alter[campo])}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
                <Paginacao pagina={pag} totalPaginas={totalPag} total={afetados.length} porPagina={POR} onMudar={setPagSim} rotulo="produto(s) afetado(s)" />
              </>)}
            </div>
          );
        })()}
      </div>

      {confirmar && (
        <Confirmacao titulo="Aplicar atualização em lote?" perigo={false}
          mensagem={`Você vai alterar ${chaves.length} vínculo(s) fiscal(is) em ${afetados.length} produto(s). Os valores de hoje ficam no histórico e podem ser revertidos.`}
          campo={{ rotulo: "Motivo da alteração", obrigatorio: true }}
          confirmar={salvando ? "Aplicando…" : `Sim, atualizar ${afetados.length}`}
          onConfirmar={confirmarAplicar} onFechar={() => setConfirmar(false)} />
      )}
    </div>
  );
}
