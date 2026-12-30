import { useState } from "react";
import { EmptyState, PrimeButton } from "../../../Prime";
import { AcaoDaLinha, CLASSE_LISTA } from "../../../Lista.jsx";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { CabecalhoDaLista, FiltroSituacaoBusca, LinhaDoCadastro, SelecaoEmLote } from "./BarrasDeLista.jsx";
import { produtosEmUso, useFiltroLista } from "./useFiltroLista.js";
import { VinculosNcmModal, NcmModal } from "./NcmModais.jsx";
import ImportarNcmModal from "./ImportarNcmModal.jsx";
import { CarregandoTexto } from "../../../Estados.jsx";

// ── Lista de NCM ─────────────────────────────────────────────
export default function FiscalNcmLista({ ncm, carregando = false, icms, api, produtos = [], produtosPorNcm }) {
  // Janelas abertas: NCM em edição, cadastro novo e NCM marcado para exclusão.
  const [ncmEmEdicao, setNcmEmEdicao] = useState(null);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [ncmParaExcluir, setNcmParaExcluir] = useState(null);
  const [importar, setImportar] = useState(false);
  const [vinculos, setVinculos] = useState(null); // { acao, itens:[{ncm, produtos}] }
  const [sel, setSel]           = useState(() => new Set());
  const f = useFiltroLista(ncm, (n) => `${n.codigo} ${n.descricao || ""}`);

  const produtosDoNcm = (id) => produtos.filter((p) => String(p.ncmId ?? "") === String(id));
  const toggleSel = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const idsVisiveis = f.visiveis.map((n) => n.id);
  const todosMarcados = idsVisiveis.length > 0 && idsVisiveis.every((id) => sel.has(id));
  const todosFiltradosMarcados = f.filtrados.length > 0 && f.filtrados.every((n) => sel.has(n.id));
  const marcarTodos = () => setSel((s) => { const x = new Set(s); todosMarcados ? idsVisiveis.forEach((id) => x.delete(id)) : idsVisiveis.forEach((id) => x.add(id)); return x; });
  const nomeIcms = (id) => icms.find((r) => String(r.id) === String(id))?.nome || null;

  // Guarda de vínculo: só permite inativar/excluir NCM sem produtos vinculados.
  // Com vínculos → mostra o modal listando os produtos para manutenção.
  function inativarUm(n) {
    const ativando = n.ativo === false;
    if (ativando) return api.editarNcm(n.id, { ativo: true });
    const ps = produtosDoNcm(n.id);
    if (ps.length === 0) return api.editarNcm(n.id, { ativo: false });
    setVinculos({ acao: "inativar", itens: [{ ncm: n, produtos: ps }] });
  }
  function excluirUm(n) {
    const ps = produtosDoNcm(n.id);
    if (ps.length === 0) return setNcmParaExcluir(n);
    setVinculos({ acao: "excluir", itens: [{ ncm: n, produtos: ps }] });
  }
  // Em lote (usa as operações em lote do banco): aplica aos SEM vínculo e
  // MANTÉM selecionados apenas os COM vínculo, mostrando-os no modal de
  // manutenção com quantos foram processados. Ativar não tem restrição.
  async function emLote(acao) {
    const selNcm = ncm.filter((n) => sel.has(n.id));
    if (acao === "ativar") { await api.inativarNcmLote(selNcm.map((n) => n.id), true); setSel(new Set()); return; }
    const bloqueados = [], livres = [];
    for (const n of selNcm) (produtosDoNcm(n.id).length ? bloqueados : livres).push(n);
    const livresIds = livres.map((n) => n.id);
    if (livresIds.length) {
      if (acao === "excluir") await api.excluirNcmLote(livresIds);
      else await api.inativarNcmLote(livresIds, false);
    }
    // Mantém marcados só os que ficaram (com vínculo), para continuar a manutenção.
    setSel(new Set(bloqueados.map((n) => n.id)));
    if (bloqueados.length) setVinculos({ acao, feitos: livres.length, itens: bloqueados.map((n) => ({ ncm: n, produtos: produtosDoNcm(n.id) })) });
  }

  return (
    <div className="space-y-4">
      <CabecalhoDaLista titulo="NCM" apoio="Cadastre um a um ou importe a tabela TIPI em Excel.">
        <PrimeButton onClick={() => setImportar(true)} disabled={carregando} variante="ghost">Importar TIPI (XLSX)</PrimeButton>
        <PrimeButton onClick={() => setCadastroAberto(true)} disabled={carregando}>Cadastrar NCM</PrimeButton>
      </CabecalhoDaLista>
      <FiltroSituacaoBusca f={f} placeholder="Código ou descrição" />

      {carregando ? (
        <CarregandoTexto rotulo="Carregando NCMs…" />
      ) : f.filtrados.length === 0 ? (
        <EmptyState titulo={ncm.length === 0 ? "Nenhum NCM cadastrado" : "Nenhum NCM encontrado"}
          dica={ncm.length === 0 ? "Cadastre o primeiro NCM e vincule uma regra de ICMS." : "Ajuste a busca ou o filtro de situação."}
          acao={ncm.length === 0 ? <PrimeButton onClick={() => setCadastroAberto(true)} disabled={carregando}>Cadastrar NCM</PrimeButton> : null} />
      ) : (<>
        <SelecaoEmLote n={sel.size} todosMarcados={todosMarcados} onMarcarTodos={marcarTodos} naPagina={f.visiveis.length} totalDoFiltro={f.filtrados.length} filtroMarcado={todosFiltradosMarcados}
          onMarcarFiltro={() => setSel(new Set(f.filtrados.map((n) => n.id)))} onLimpar={() => setSel(new Set())}>
          <AcaoDaLinha onClick={() => emLote("ativar")}>Ativar</AcaoDaLinha>
          <AcaoDaLinha onClick={() => emLote("inativar")}>Inativar</AcaoDaLinha>
          <AcaoDaLinha perigo onClick={() => emLote("excluir")}>Excluir</AcaoDaLinha>
        </SelecaoEmLote>
        <ul className={CLASSE_LISTA}>
          {f.visiveis.map((n) => (
            <LinhaDoCadastro key={n.id} nome={`${n.codigo}${n.exTipi ? ` EX ${n.exTipi}` : ""}`} ativo={n.ativo !== false} uso={produtosEmUso(produtosPorNcm(n.id))}
              detalhes={[n.descricao, n.tipo, nomeIcms(n.icmsId) ? `ICMS ${nomeIcms(n.icmsId)}` : "sem regra de ICMS", n.cest && `CEST ${n.cest}`]}
              marcado={sel.has(n.id)} onMarcar={() => toggleSel(n.id)} onEditar={() => setNcmEmEdicao(n)} onAlternar={() => inativarUm(n)} onExcluir={() => excluirUm(n)} />
          ))}
        </ul>
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="NCM(s)" />
      </>)}

      {cadastroAberto && <NcmModal icms={icms} api={api} onFechar={() => setCadastroAberto(false)} />}
      {ncmEmEdicao && <NcmModal ncm={ncmEmEdicao} icms={icms} api={api} onFechar={() => setNcmEmEdicao(null)} />}
      {importar && <ImportarNcmModal existentes={ncm} importar={api.importarNcm} onFechar={() => setImportar(false)} />}
      {ncmParaExcluir && (
        <Confirmacao titulo="Excluir NCM?"
          mensagem={`Excluir o NCM "${ncmParaExcluir.codigo}"? Nenhum produto usa este NCM — a exclusão é segura.`}
          confirmar="Sim, excluir" onConfirmar={() => { api.removerNcm(ncmParaExcluir.id); setNcmParaExcluir(null); }} onFechar={() => setNcmParaExcluir(null)} />
      )}
      {vinculos && <VinculosNcmModal acao={vinculos.acao} itens={vinculos.itens} onFechar={() => setVinculos(null)} />}
    </div>
  );
}
