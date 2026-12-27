import { useState } from "react";
import { CampoBusca, CLASSE_LISTA } from "../../../Lista.jsx";
import Confirmacao from "../../Confirmacao.jsx";
import { fallbackImage } from "../../../../lib/fallbackImage.js";
import { CAMPO_LABEL_CLS as PP_LBL, CAMPO_SELECT_CLS as PP_INP, PrimeButton } from "../../../Prime.jsx";
import Paginacao from "../../../Paginacao.jsx";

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
    <div className="space-y-7">
      {/* 1 — Filtros */}
      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold text-[#012E46]">1. Escolha os produtos</h2><p className="text-[13px] text-[var(--pp-text-muted)]">Combine os filtros e desmarque os que não devem mudar.</p></div>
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
            <PrimeButton onClick={() => setFiltros({ categoriaId: "", ncmId: "", cfopId: "", icmsId: "", situacao: "todos" })} variante="ghost">Limpar filtros</PrimeButton>
          </div>
        </div>
        <p className="text-sm text-[var(--pp-text)]"><b className="font-semibold text-[#012E46]">{alvo.length}</b> de {filtrados.length} produtos marcados{temFiltro ? " neste filtro" : ""}.</p>

        {/* Lista de seleção — marque todos ou escolha produto a produto */}
        {filtrados.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 pl-4 text-[13px] font-semibold text-[#012E46]">
                <input type="checkbox" checked={todosMarcados} onChange={toggleTodos} className="h-5 w-5 accent-[#012E46]" />Selecionar todos
              </label>
              <CampoBusca rotulo="Filtrar por nome nesta lista" placeholder="Nome ou categoria" valor={buscaProd} onMudar={setBuscaProd} />
            </div>
            <div className={`${CLASSE_LISTA} max-h-80 !overflow-y-auto`}>
              {visiveisProd.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-3 px-4 py-2">
                  <input type="checkbox" checked={!excluidos.has(p.id)} onChange={() => toggleProd(p.id)} className="h-5 w-5 shrink-0 accent-[#012E46]" />
                  <img src={p.imageUrl || fallbackImage} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-[var(--pp-text)]">{p.name}</span>
                    <span className="block break-words text-[13px] text-[var(--pp-text-muted)]">{[catNome(p.categoriaId), ...(chipsFiscais(p).length ? chipsFiscais(p) : ["sem vínculos fiscais"])].join(" · ")}</span>
                  </span>
                </label>
              ))}
              {visiveisProd.length === 0 && <p className="py-3 text-center text-xs text-[var(--pp-text-muted)]">Nenhum produto neste filtro/busca.</p>}
            </div>
          </div>
        )}
      </section>

      {/* 2 — Alterações */}
      <section className="space-y-3">
        <div><h2 className="text-lg font-semibold text-[#012E46]">2. Defina o que alterar</h2><p className="text-[13px] text-[var(--pp-text-muted)]">O que ficar em “Não alterar” permanece como está.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LOTE_CAMPOS.map(({ campo, rot, lista, texto }) => (
            <div key={campo}><label className={PP_LBL}>{rot}</label>
              <select aria-label={rot} value={valorSelect(campo)} onChange={(e) => setAlterCampo(campo, e.target.value)} className={`${PP_INP} ${campo in alter ? "!border-[#012E46] font-semibold" : ""}`}>
                <option value="">— Não alterar —</option>
                <option value="__clear__">Remover vínculo</option>
                {(listas[lista] || []).filter((x) => x.ativo !== false).map((x) => <option key={x.id} value={x.id}>{texto(x)}</option>)}
              </select></div>
          ))}
        </div>
      </section>

      {/* 3 — Impacto e ação */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#012E46]">3. {afetados.length === 1 ? "1 produto vai mudar" : `${afetados.length} produtos vão mudar`}</h2>
          <div className="flex flex-wrap gap-2">
            <PrimeButton onClick={() => setSimular((s) => !s)} disabled={chaves.length === 0} variante="ghost">{simular ? "Ocultar prévia" : "Ver prévia"}</PrimeButton>
            <PrimeButton onClick={() => setConfirmar(true)} disabled={!simular || salvando || chaves.length === 0 || afetados.length === 0}>Confirmar atualização</PrimeButton>
          </div>
        </div>
        {chaves.length > 0 && !simular && <p className="text-[13px] text-[var(--pp-text-muted)]">Veja a prévia do que muda em cada produto para liberar a confirmação.</p>}
        {chaves.length === 0 && <p className="text-[13px] text-[var(--pp-text-muted)]">Escolha ao menos um vínculo para alterar (passo 2).</p>}

        {simular && chaves.length > 0 && (() => {
          const POR = 10;
          const totalPag = Math.max(1, Math.ceil(afetados.length / POR));
          const pag = Math.min(pagSim, totalPag);
          const vis = afetados.slice((pag - 1) * POR, pag * POR);
          return (
            <div className="space-y-3">
              {afetados.length === 0 ? <p className="text-[13px] text-[var(--pp-text-muted)]">Nenhum produto seria alterado — os selecionados já possuem esses vínculos.</p> : (<>
                <ul className={CLASSE_LISTA}>
                  {vis.map((p) => (
                    <li key={p.id} className="px-4 py-2.5">
                      <p className="text-sm font-medium text-[var(--pp-text)]">{p.name}</p>
                      {LOTE_CAMPOS.filter(({ campo }) => campo in alter && String(p[campo] ?? "") !== String(alter[campo] ?? "")).map(({ campo, rot, lista }) => (
                        <p key={campo} className="break-words text-[13px] text-[var(--pp-text-muted)]">{rot}: {p[campo] ? labelDe(lista, p[campo]) : "vazio"} → <b className="font-semibold text-[#012E46]">{alter[campo] == null ? "vazio" : labelDe(lista, alter[campo])}</b></p>
                      ))}
                    </li>
                  ))}
                </ul>
                <Paginacao pagina={pag} totalPaginas={totalPag} total={afetados.length} porPagina={POR} onMudar={setPagSim} rotulo="produto(s) afetado(s)" />
              </>)}
            </div>
          );
        })()}
      </section>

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
