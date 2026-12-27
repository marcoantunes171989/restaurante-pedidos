import { useState } from "react";
import { EmptyState, PrimeButton } from "../../../Prime";
import { AcaoDaLinha, CLASSE_LISTA } from "../../../Lista.jsx";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { CabecalhoDaLista, FiltroSituacaoBusca, LinhaDoCadastro, SelecaoEmLote } from "./BarrasDeLista.jsx";
import { produtosEmUso, useFiltroLista } from "./useFiltroLista.js";
import FiscalModalShell from "../FiscalModalShell";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { soDigitos } from "../../../../lib/soDigitosTexto.js";
import CampoFiscalValidado from "./CampoFiscalValidado.jsx";
import { CST_PIS_COFINS, CST_IPI } from "../../../../lib/fiscal/opcoesCadastro.js";

// ── Lista fiscal genérica (CFOP, PIS, COFINS, IPI, CEST) ─────
// Reaproveita busca, filtro por situação, seleção em lote, paginação e
// contagem de produtos vinculados. Só o conteúdo da linha e o modal mudam.
function FiscalListaSimples({ titulo, subtitulo, itens, api, usoDe, buscaPh, textoBusca, novoRotulo, emptyTitulo, emptyDica, nomeDe, detalhesDe, renderModal }) {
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
    <div className="space-y-4">
      <CabecalhoDaLista titulo={titulo} apoio={subtitulo}>
        <PrimeButton onClick={() => setCriando(true)}>{novoRotulo}</PrimeButton>
      </CabecalhoDaLista>
      <FiltroSituacaoBusca f={f} placeholder={buscaPh} />

      {f.filtrados.length === 0 ? (
        <EmptyState titulo={itens.length === 0 ? emptyTitulo : "Nenhum registro encontrado"}
          dica={itens.length === 0 ? emptyDica : "Ajuste a busca ou o filtro de situação."}
          acao={itens.length === 0 ? <PrimeButton onClick={() => setCriando(true)}>{novoRotulo}</PrimeButton> : null} />
      ) : (<>
        <SelecaoEmLote n={sel.size} todosMarcados={todosMarcados} onMarcarTodos={marcarTodos} onLimpar={() => setSel(new Set())}>
          <AcaoDaLinha onClick={() => emLote(true)}>Ativar</AcaoDaLinha>
          <AcaoDaLinha onClick={() => emLote(false)}>Inativar</AcaoDaLinha>
        </SelecaoEmLote>
        <ul className={CLASSE_LISTA}>
          {f.visiveis.map((x) => (
            <LinhaDoCadastro key={x.id} nome={nomeDe(x)} detalhes={detalhesDe(x)} ativo={x.ativo !== false} uso={produtosEmUso(usoDe(x.id))}
              marcado={sel.has(x.id)} onMarcar={() => toggleSel(x.id)} onEditar={() => setEditando(x)} onAlternar={() => api.editar(x.id, { ativo: x.ativo === false })} onExcluir={() => setExcluir(x)} />
          ))}
        </ul>
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="registro(s)" />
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
      itens={cfop} api={capi} usoDe={usoDe} buscaPh="Código ou descrição"
      textoBusca={(x) => `${x.codigo} ${x.descricao || ""}`}
      novoRotulo="Cadastrar CFOP" emptyTitulo="Nenhum CFOP cadastrado"
      emptyDica="Cadastre os CFOPs usados nas vendas (ex.: 5.102, 6.102)."
      nomeDe={(x) => x.codigo}
      detalhesDe={(x) => [x.descricao, x.tipo, x.operacao]}
      renderModal={(item, onFechar) => <CfopModal cfop={item} api={capi} onFechar={onFechar} />} />
  );
}

export function FiscalCestLista({ cest, api, usoDe }) {
  const capi = { add: api.addCest, editar: api.editarCest, remover: api.removerCest };
  return (
    <FiscalListaSimples titulo="CEST" subtitulo="Código Especificador da Substituição Tributária, quando aplicável."
      itens={cest} api={capi} usoDe={usoDe} buscaPh="Código ou descrição"
      textoBusca={(x) => `${x.codigo} ${x.descricao || ""}`}
      novoRotulo="Cadastrar CEST" emptyTitulo="Nenhum CEST cadastrado"
      emptyDica="Cadastre os CESTs dos produtos sujeitos a ST."
      nomeDe={(x) => x.codigo}
      detalhesDe={(x) => [x.descricao || "sem descrição"]}
      renderModal={(item, onFechar) => <CestModal cest={item} api={capi} onFechar={onFechar} />} />
  );
}

// Lista de PIS/COFINS/IPI (estrutura idêntica; `tipo` só muda o rótulo).
export function FiscalTribLista({ tipo, itens, api, usoDe }) {
  return (
    <FiscalListaSimples titulo={tipo} subtitulo={`Regras de ${tipo} reutilizáveis e vinculáveis aos produtos.`}
      itens={itens} api={api} usoDe={usoDe} buscaPh="Descrição, código ou CST"
      textoBusca={(x) => `${x.descricao} ${x.codigo || ""} ${x.cst || ""}`}
      novoRotulo={`Cadastrar ${tipo}`} emptyTitulo={`Nenhuma regra de ${tipo} cadastrada`}
      emptyDica={`Cadastre as regras de ${tipo} (CST, tipo de cálculo, alíquota).`}
      nomeDe={(x) => x.descricao}
      detalhesDe={(x) => [x.cst && `CST ${x.cst}`, `${Number(x.aliquota || 0).toFixed(2).replace(".", ",")}%`, x.tipoCalculo, x.codigo && `código ${x.codigo}`]}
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
