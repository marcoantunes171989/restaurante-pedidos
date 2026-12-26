import { useState } from "react";
import { Pencil, Trash2, Plus } from "lucide-react";
import { EmptyState } from "../../../Prime";
import ChaveSituacao from "../../ChaveSituacao";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { FISCAL_BTN } from "./botoes.js";
import { BulkBar, FiltroSituacaoBusca } from "./BarrasDeLista.jsx";
import { useFiltroLista } from "./useFiltroLista.js";
import FiscalModalShell from "../FiscalModalShell";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { soDigitos } from "../../../../lib/soDigitosTexto.js";
import CampoFiscalValidado from "./CampoFiscalValidado.jsx";
import { CST_PIS_COFINS, CST_IPI } from "../../../../lib/fiscal/opcoesCadastro.js";

// ── Lista fiscal genérica (CFOP, PIS, COFINS, IPI, CEST) ─────
// Reaproveita busca, filtro por situação, seleção em lote, paginação e
// contagem de produtos vinculados. Só o conteúdo da linha e o modal mudam.
function FiscalListaSimples({ titulo, subtitulo, itens, api, usoDe, buscaPh, textoBusca, tile, novoRotulo, emptyTitulo, emptyDica, nomeDe, rotuloUso, renderResumo, renderModal }) {
  const [editando, setEditando] = useState(null);
  const [criando, setCriando]   = useState(false);
  const [excluir, setExcluir]   = useState(null);
  const [sel, setSel]           = useState(() => new Set());
  const f = useFiltroLista(itens, textoBusca);

  const toggleSel = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const idsVisiveis = f.visiveis.map((x) => x.id);
  const todosMarcados = idsVisiveis.length > 0 && idsVisiveis.every((id) => sel.has(id));
  const marcarTodos = () => setSel((s) => { const x = new Set(s); todosMarcados ? idsVisiveis.forEach((id) => x.delete(id)) : idsVisiveis.forEach((id) => x.add(id)); return x; });
  const emLote = async (ativo) => { for (const id of sel) await api.editar(id, { ativo }); setSel(new Set()); };

  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">{titulo}</h3><p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">{subtitulo}</p></div>
        <button onClick={() => setCriando(true)} className={FISCAL_BTN}><Plus size={16} aria-hidden="true" /> {novoRotulo}</button>
      </div>
      <FiltroSituacaoBusca f={f} placeholder={buscaPh} />
      <BulkBar n={sel.size} onAtivar={() => emLote(true)} onInativar={() => emLote(false)} onLimpar={() => setSel(new Set())} />

      {f.filtrados.length === 0 ? (
        <EmptyState titulo={itens.length === 0 ? emptyTitulo : "Nenhum registro encontrado"}
          dica={itens.length === 0 ? emptyDica : "Ajuste a busca ou o filtro de situação."}
          acao={itens.length === 0 ? <button onClick={() => setCriando(true)} className={FISCAL_BTN}>+ {novoRotulo}</button> : null} />
      ) : (<>
        <label className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">
          <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} className="h-4 w-4 accent-[#012E46]" /> Selecionar os desta página
        </label>
        <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {f.visiveis.map((x) => {
            const uso = usoDe(x.id);
            return (
              <div key={x.id} className={`flex flex-wrap items-center gap-3 px-3 py-3 ${x.ativo === false ? "opacity-60" : ""}`}>
                <input aria-label={`Selecionar ${x.codigo || x.descricao || x.id}`} type="checkbox" checked={sel.has(x.id)} onChange={() => toggleSel(x.id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[13px] font-semibold ${tile.cor === "laranja" ? "bg-[rgba(243,133,37,0.12)] text-[#8A5200]" : "bg-[rgba(1,46,70,0.12)] text-[#012E46]"}`}>{tile.txt}</span>
                <div className="min-w-[160px] flex-1">
                  <p className="font-semibold text-[var(--pp-text)]">{nomeDe(x)}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--pp-text-muted)]">
                    {renderResumo(x)}
                    <span className={uso > 0 ? "text-[#1F7A3D]" : "text-[var(--pp-text-muted)]"}>{uso} {rotuloUso}{uso === 1 ? "" : "s"}</span>
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <ChaveSituacao ligada={x.ativo !== false} rotulo={`${nomeDe(x)} ativo`} onAlternar={() => api.editar(x.id, { ativo: !(x.ativo !== false) })} />
                  <button onClick={() => setEditando(x)} title="Editar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#012E46] hover:border-[#012E46]" aria-label="Editar"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button onClick={() => setExcluir(x)} title="Excluir" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#C81E4A] hover:border-[#C81E4A]" aria-label="Excluir"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
        </div>
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="registro(s)" tema="claro" />
      </>)}

      {criando && renderModal(null, () => setCriando(false))}
      {editando && renderModal(editando, () => setEditando(null))}
      {excluir && (
        <Confirmacao titulo={`Excluir ${titulo}?`}
          mensagem={`Excluir "${nomeDe(excluir)}"? ${usoDe(excluir.id)} produto(s) vinculado(s) ficarão sem este vínculo. Dica: você pode apenas inativá-lo.`}
          confirmar="Sim, excluir" onConfirmar={() => { api.remover(excluir.id); setExcluir(null); }} onFechar={() => setExcluir(null)} />
      )}
    </div>
  );
}

export function FiscalCfopLista({ cfop, api, usoDe }) {
  const capi = { add: api.addCfop, editar: api.editarCfop, remover: api.removerCfop };
  return (
    <FiscalListaSimples titulo="CFOP" subtitulo="Reutilize o mesmo CFOP em vários produtos e operações fiscais."
      itens={cfop} api={capi} usoDe={usoDe} buscaPh="Buscar CFOP por código ou descrição..."
      textoBusca={(x) => `${x.codigo} ${x.descricao || ""}`} tile={{ txt: "CFOP", cor: "petroleo" }}
      novoRotulo="Cadastrar CFOP" emptyTitulo="Nenhum CFOP cadastrado"
      emptyDica="Cadastre os CFOPs usados nas vendas (ex.: 5.102, 6.102). Requer a migration 082 aplicada no Supabase."
      nomeDe={(x) => x.codigo} rotuloUso="produto"
      renderResumo={(x) => (<>
        {x.descricao && <span className="pp-cabe">{x.descricao}</span>}
        {x.tipo && <span className="rounded-full bg-[var(--pp-bg)] px-2 py-0.5">{x.tipo}</span>}
        {x.operacao && <span>{x.operacao}</span>}
      </>)}
      renderModal={(item, onFechar) => <CfopModal cfop={item} api={capi} onFechar={onFechar} />} />
  );
}

export function FiscalCestLista({ cest, api, usoDe }) {
  const capi = { add: api.addCest, editar: api.editarCest, remover: api.removerCest };
  return (
    <FiscalListaSimples titulo="CEST" subtitulo="Código Especificador da Substituição Tributária, quando aplicável."
      itens={cest} api={capi} usoDe={usoDe} buscaPh="Buscar CEST por código ou descrição..."
      textoBusca={(x) => `${x.codigo} ${x.descricao || ""}`} tile={{ txt: "CEST", cor: "petroleo" }}
      novoRotulo="Cadastrar CEST" emptyTitulo="Nenhum CEST cadastrado"
      emptyDica="Cadastre os CESTs dos produtos sujeitos a ST. Requer a migration 082 aplicada no Supabase."
      nomeDe={(x) => x.codigo} rotuloUso="produto"
      renderResumo={(x) => (x.descricao ? <span className="pp-cabe">{x.descricao}</span> : <span className="text-[var(--pp-text-muted)]">Sem descrição</span>)}
      renderModal={(item, onFechar) => <CestModal cest={item} api={capi} onFechar={onFechar} />} />
  );
}

// Lista de PIS/COFINS/IPI (estrutura idêntica; `tipo` só muda o rótulo).
export function FiscalTribLista({ tipo, itens, api, usoDe }) {
  return (
    <FiscalListaSimples titulo={tipo} subtitulo={`Regras de ${tipo} reutilizáveis e vinculáveis aos produtos.`}
      itens={itens} api={api} usoDe={usoDe} buscaPh={`Buscar ${tipo} por descrição, código ou CST...`}
      textoBusca={(x) => `${x.descricao} ${x.codigo || ""} ${x.cst || ""}`} tile={{ txt: tipo.slice(0, 3).toUpperCase() === "IPI" ? "IPI" : tipo.slice(0, 3), cor: "laranja" }}
      novoRotulo={`Cadastrar ${tipo}`} emptyTitulo={`Nenhuma regra de ${tipo} cadastrada`}
      emptyDica={`Cadastre as regras de ${tipo} (CST, tipo de cálculo, alíquota). Requer a migration 082 aplicada no Supabase.`}
      nomeDe={(x) => x.descricao} rotuloUso="produto"
      renderResumo={(x) => (<>
        {x.cst && <span className="rounded-full bg-[var(--pp-bg)] px-2 py-0.5">CST {x.cst}</span>}
        <span>{Number(x.aliquota || 0).toFixed(2)}%</span>
        {x.tipoCalculo && <span>{x.tipoCalculo}</span>}
        {x.codigo && <span className="text-[var(--pp-text-muted)]">cód. {x.codigo}</span>}
      </>)}
      renderModal={(item, onFechar) => <TribModal tipo={tipo} item={item} api={api} onFechar={onFechar} />} />
  );
}

// Modal de CFOP.
function CfopModal({ cfop = null, api, onFechar }) {
  const ehEdicao = !!cfop;
  const [d, setD] = useState(() => ({ codigo: cfop?.codigo || "", descricao: cfop?.descricao || "", tipo: cfop?.tipo || "", operacao: cfop?.operacao || "", finalidade: cfop?.finalidade || "", ativo: cfop?.ativo !== false }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.codigo.trim()) { setErro("Informe o código do CFOP."); return; }
    setErro(""); setSalvando(true);
    try { const ok = ehEdicao ? await api.editar(cfop.id, d) : await api.add(d); if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 082 foi aplicada."); }
    finally { setSalvando(false); }
  }
  return (
    <FiscalModalShell titulo={ehEdicao ? "Editar CFOP" : "Cadastrar CFOP"} sub="Reutilizável em vários produtos e operações." erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={!!d.codigo.trim()} rotulo={ehEdicao ? "Salvar alterações" : "Cadastrar CFOP"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="listas-simples-codigo-cfop" className={PP_LBL}>Código CFOP *</label><input id="listas-simples-codigo-cfop" autoFocus value={d.codigo} onChange={(e) => set("codigo", e.target.value)} placeholder="Ex.: 5.102" className={PP_INP} /></div>
        <div><label htmlFor="listas-simples-tipo" className={PP_LBL}>Tipo</label><select id="listas-simples-tipo" value={d.tipo} onChange={(e) => set("tipo", e.target.value)} className={PP_INP}><option value="">Selecione...</option><option>Entrada</option><option>Saída</option></select></div>
        <div className="sm:col-span-2"><label htmlFor="listas-simples-descricao" className={PP_LBL}>Descrição</label><input id="listas-simples-descricao" value={d.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Ex.: Venda de mercadoria adquirida de terceiros" className={PP_INP} /></div>
        <div><label htmlFor="listas-simples-tipo-de-operacao" className={PP_LBL}>Tipo de operação</label><select id="listas-simples-tipo-de-operacao" value={d.operacao} onChange={(e) => set("operacao", e.target.value)} className={PP_INP}><option value="">Selecione...</option><option>Interna</option><option>Interestadual</option><option>Exterior</option></select></div>
        <div><label htmlFor="listas-simples-finalidade" className={PP_LBL}>Finalidade</label><input id="listas-simples-finalidade" value={d.finalidade} onChange={(e) => set("finalidade", e.target.value)} placeholder="Ex.: Venda" className={PP_INP} /></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]"><input type="checkbox" checked={d.ativo} onChange={(e) => set("ativo", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> CFOP ativo</label>
    </FiscalModalShell>
  );
}

// Modal de CEST.
function CestModal({ cest = null, api, onFechar }) {
  const ehEdicao = !!cest;
  const [d, setD] = useState(() => ({ codigo: cest?.codigo || "", descricao: cest?.descricao || "", ativo: cest?.ativo !== false }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.codigo.trim()) { setErro("Informe o código do CEST."); return; }
    setErro(""); setSalvando(true);
    try { const ok = ehEdicao ? await api.editar(cest.id, d) : await api.add(d); if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 082 foi aplicada."); }
    finally { setSalvando(false); }
  }
  return (
    <FiscalModalShell titulo={ehEdicao ? "Editar CEST" : "Cadastrar CEST"} sub="Código Especificador da Substituição Tributária." erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={soDigitos(d.codigo).length === 7} rotulo={ehEdicao ? "Salvar alterações" : "Cadastrar CEST"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoFiscalValidado tipo="cest" label="Código CEST" obrigatorio valor={d.codigo} onChange={(v) => set("codigo", v)} />
        <div className="sm:col-span-2"><label htmlFor="listas-simples-descricao-2" className={PP_LBL}>Descrição</label><input id="listas-simples-descricao-2" value={d.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Descrição do CEST" className={PP_INP} /></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]"><input type="checkbox" checked={d.ativo} onChange={(e) => set("ativo", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> CEST ativo</label>
    </FiscalModalShell>
  );
}

// Modal de PIS/COFINS/IPI (mesma estrutura).
function TribModal({ tipo, item = null, api, onFechar }) {
  const ehEdicao = !!item;
  const [d, setD] = useState(() => ({ codigo: item?.codigo || "", descricao: item?.descricao || "", cst: item?.cst || "", tipoCalculo: item?.tipoCalculo || "Percentual", aliquota: item?.aliquota ?? "", ativo: item?.ativo !== false }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.descricao.trim()) { setErro("Informe a descrição da regra."); return; }
    setErro(""); setSalvando(true);
    try { const ok = ehEdicao ? await api.editar(item.id, d) : await api.add(d); if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 082 foi aplicada."); }
    finally { setSalvando(false); }
  }
  const cstOpts = tipo === "IPI" ? CST_IPI : CST_PIS_COFINS;
  return (
    <FiscalModalShell titulo={ehEdicao ? `Editar ${tipo}` : `Cadastrar ${tipo}`} sub={`Regra de ${tipo} reutilizável nos produtos.`} erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={!!d.descricao.trim()} rotulo={ehEdicao ? "Salvar alterações" : `Cadastrar ${tipo}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="listas-simples-descricao-3" className={PP_LBL}>Descrição *</label><input id="listas-simples-descricao-3" autoFocus value={d.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder={`Ex.: ${tipo} tributável 1,65%`} className={PP_INP} /></div>
        <div><label htmlFor="listas-simples-codigo" className={PP_LBL}>Código</label><input id="listas-simples-codigo" value={d.codigo} onChange={(e) => set("codigo", e.target.value)} placeholder="Opcional" className={PP_INP} /></div>
        <div><label htmlFor="listas-simples-cst" className={PP_LBL}>CST</label><select id="listas-simples-cst" value={d.cst} onChange={(e) => set("cst", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{cstOpts.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        <div><label htmlFor="listas-simples-tipo-de-calculo" className={PP_LBL}>Tipo de cálculo</label><select id="listas-simples-tipo-de-calculo" value={d.tipoCalculo} onChange={(e) => set("tipoCalculo", e.target.value)} className={PP_INP}><option>Percentual</option><option>Valor por unidade</option></select></div>
        <div><label htmlFor="listas-simples-aliquota" className={PP_LBL}>Alíquota (%)</label><input id="listas-simples-aliquota" inputMode="decimal" value={d.aliquota} onChange={(e) => set("aliquota", e.target.value.replace(/[^\d.,]/g, ""))} placeholder="Ex.: 1,65" className={PP_INP} /></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]"><input type="checkbox" checked={d.ativo} onChange={(e) => set("ativo", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> Regra ativa</label>
    </FiscalModalShell>
  );
}
