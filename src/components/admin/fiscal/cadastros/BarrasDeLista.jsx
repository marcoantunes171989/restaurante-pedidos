import { AcaoDaLinha, AcoesDaLinha, BarraDaLista, CampoBusca, CLASSE_LINHA, FiltroContado, Situacao } from "../../../Lista.jsx";

/** Título da lista, com uma frase de apoio e as ações do cadastro. */
export function CabecalhoDaLista({ titulo, apoio, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-[1_1_16rem]">
        <h2 className="text-lg font-semibold text-[#012E46]">{titulo}</h2>
        {apoio && <p className="text-[13px] text-[var(--pp-text-muted)]">{apoio}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function FiltroSituacaoBusca({ f, placeholder }) {
  return (
    <BarraDaLista>
      <CampoBusca rotulo="Buscar" placeholder={placeholder} valor={f.busca} onMudar={f.setBusca} />
      <FiltroContado valor={f.situacao} onMudar={f.setSituacao} opcoes={[["todos", "Todos", f.contagem.todos], ["ativos", "Ativos", f.contagem.ativos], ["inativos", "Inativos", f.contagem.inativos]]} />
    </BarraDaLista>
  );
}

/** Marcar a página (ou todo o filtro) e, com itens marcados, as ações em lote. */
export function SelecaoEmLote({ n, todosMarcados, onMarcarTodos, totalDoFiltro = 0, naPagina = 0, filtroMarcado = false, onMarcarFiltro = null, onLimpar, children }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 pl-4">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-[13px] font-semibold text-[#012E46]">
        <input type="checkbox" checked={todosMarcados} onChange={onMarcarTodos} className="h-5 w-5 accent-[#012E46]" />Selecionar os desta página
      </label>
      {onMarcarFiltro && totalDoFiltro > naPagina && !filtroMarcado && <AcaoDaLinha data-testid="selecionar-todos-filtrados" onClick={onMarcarFiltro}>Selecionar todos os {totalDoFiltro}</AcaoDaLinha>}
      {n > 0 && (
        <AcoesDaLinha className="sm:ml-auto">
          <span className="px-2.5 text-[13px] text-[var(--pp-text)]">{n} {n === 1 ? "selecionado" : "selecionados"}</span>
          {children}
          <AcaoDaLinha onClick={onLimpar}>Limpar seleção</AcaoDaLinha>
        </AcoesDaLinha>
      )}
    </div>
  );
}

/** Uma linha dos cadastros fiscais: nome, detalhes, situação e ações escritas. */
export function LinhaDoCadastro({ nome, detalhes = [], uso, ativo, textos = ["Ativo", "Inativo"], marcado, onMarcar, onEditar, onAlternar, onExcluir }) {
  return (
    <li className={CLASSE_LINHA}>
      <label className="flex min-w-0 flex-[1_1_18rem] cursor-pointer items-center gap-3 max-sm:basis-full">
        <input type="checkbox" checked={marcado} onChange={onMarcar} aria-label={`Selecionar ${nome}`} className="h-5 w-5 shrink-0 accent-[#012E46]" />
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium text-[var(--pp-text)]">{nome}</span>
          <span className="block break-words text-[13px] text-[var(--pp-text-muted)]">{[...detalhes.filter(Boolean), uso].join(" · ")}</span>
        </span>
      </label>
      <div className="sm:w-20"><Situacao tom={ativo ? "ok" : "neutro"}>{ativo ? textos[0] : textos[1]}</Situacao></div>
      <AcoesDaLinha>
        <AcaoDaLinha onClick={onEditar} aria-label={`Editar ${nome}`}>Editar</AcaoDaLinha>
        <AcaoDaLinha onClick={onAlternar} aria-label={`${ativo ? "Inativar" : "Ativar"} ${nome}`} className="sm:w-[4.5rem]">{ativo ? "Inativar" : "Ativar"}</AcaoDaLinha>
        <AcaoDaLinha perigo onClick={onExcluir} aria-label={`Excluir ${nome}`}>Excluir</AcaoDaLinha>
      </AcoesDaLinha>
    </li>
  );
}
