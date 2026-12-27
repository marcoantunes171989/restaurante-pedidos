import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado } from "../../components/Lista.jsx";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, EmptyState, PrimeModal, CampoTexto, PrimeButton } from "../../components/Prime";
import { IconCargos } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";


// Cadastro e edição na mesma janela (Enter salva).
function CargoModal({ cargo = null, onSalvar, onFechar }) {
  const [nome, setNome] = useState(cargo?.nome || "");
  const [descricao, setDescricao] = useState(cargo?.descricao || "");
  const [salvando, setSalvando] = useState(false);
  const mudou = !cargo || nome.trim() !== cargo.nome || descricao.trim() !== (cargo.descricao || "");
  const pode = nome.trim().length > 0 && mudou && !salvando;

  async function salvar(e) {
    e.preventDefault();
    if (!pode) return;
    setSalvando(true);
    const ok = await onSalvar({ nome: nome.trim(), descricao: descricao.trim() });
    if (ok === false) setSalvando(false);
    else onFechar();
  }

  return (
    <PrimeModal titulo={cargo ? "Editar cargo" : "Novo cargo / perfil"} maxWidth="max-w-md" onFechar={onFechar}
      subtitulo={cargo ? "O novo nome vale também para quem já tem este cargo." : "Fica disponível no cadastro de usuários e empresas."}>
      <form onSubmit={salvar} className="space-y-3">
        <CampoTexto rotulo="Nome do cargo *" name="nome" autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Garçom, Gerente, Caixa" />
        <CampoTexto rotulo="Descrição" name="descricao" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Breve descrição das funções" />
        <div className="flex justify-end gap-2 pt-2">
          <PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>
          <PrimeButton type="submit"  disabled={!pode}>{cargo ? "Salvar alterações" : "Cadastrar cargo"}</PrimeButton>
        </div>
      </form>
    </PrimeModal>
  );
}

export default function CargosAdmin({ cargos = [], users = [], addCargo, editarCargo, toggleCargo, removerCargo }) {
  const [emEdicao, setEmEdicao] = useState(null);
  const [paraExcluir, setParaExcluir] = useState(null);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const usuariosDe = (id) => users.filter((u) => u.cargoId === id).length;

  const ativos = cargos.filter((c) => c.active !== false).length;
  const termo = textoBusca.trim().toLowerCase();
  const lista = cargos
    .filter((c) => filtro === "todos" || (c.active !== false) === (filtro === "ativos"))
    .filter((c) => !termo || `${c.nome} ${c.descricao || ""}`.toLowerCase().includes(termo));
  const filtros = [["todos", "Todos", cargos.length], ["ativos", "Ativos", ativos], ["inativos", "Inativos", cargos.length - ativos]];

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconCargos />}
        titulo="Cargos / Perfis"
        descricao="Perfis que aparecem no cadastro de usuários e empresas. Cargo em uso não pode ser excluído, só inativado."
        acao={(
          <PrimeButton onClick={() => setCadastroAberto(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar cargo
          </PrimeButton>
        )}
      />

      <BarraDaLista>
        <FiltroContado rotulo="Filtrar cargos" valor={filtro} onMudar={(id) => setFiltro(id)} opcoes={filtros} />
        <CampoBusca rotulo="Buscar cargo" placeholder="Nome ou descrição" valor={textoBusca} onMudar={(v) => setTextoBusca(v)} />
      </BarraDaLista>

        <div>
          {lista.length === 0 && (
            <EmptyState icone={<IconCargos />}
              titulo={cargos.length ? "Nenhum cargo encontrado." : "Nenhum cargo cadastrado."}
              dica={cargos.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar cargo."} />
          )}
          {lista.length > 0 && (
            <ul className={CLASSE_LISTA}>
              {lista.map((c) => {
                const qtd = usuariosDe(c.id);
                return (
                  <li key={c.id} data-testid="cargo-linha" className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{c.nome}</p>
                        <p className="break-words text-[13px] text-[var(--pp-text-muted)]">{[c.descricao, qtd === 0 ? "Sem usuários" : `${qtd} ${qtd === 1 ? "usuário" : "usuários"}`].filter(Boolean).join(" · ")}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                      <div className="mr-auto sm:mr-2"><ChaveSituacao ligada={c.active !== false} rotulo={`Cargo ${c.nome} ativo`} onAlternar={() => toggleCargo(c.id)} /></div>
                      <AcaoDaLinha aria-label={`Editar ${c.nome}`} onClick={() => setEmEdicao(c)}>Editar</AcaoDaLinha>
                      <AcaoDaLinha perigo aria-label={`Excluir ${c.nome}`} title={qtd> 0 ? "Há usuários neste cargo: inative em vez de excluir" : "Excluir"} disabled={qtd > 0} onClick={() => setParaExcluir(c)}>Excluir</AcaoDaLinha>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

      {cadastroAberto && <CargoModal onSalvar={async (d) => !!(await addCargo(d))} onFechar={() => setCadastroAberto(false)} />}
      {emEdicao && <CargoModal cargo={emEdicao} onSalvar={(d) => { editarCargo(emEdicao.id, d); }} onFechar={() => setEmEdicao(null)} />}
      {paraExcluir && (
        <PrimeModal titulo="Excluir cargo?" maxWidth="max-w-sm" onFechar={() => setParaExcluir(null)}
          footer={(
            <>
              <PrimeButton variante="ghost" onClick={() => setParaExcluir(null)}>Cancelar</PrimeButton>
              <PrimeButton data-testid="cargo-excluir-confirmar" onClick={() => { removerCargo(paraExcluir.id); setParaExcluir(null); }}
                variante="danger">Excluir</PrimeButton>
            </>
          )}>
          <p className="text-sm leading-6 text-[var(--pp-text-body)]">
            Excluir o cargo <b className="text-[var(--pp-text)]">{paraExcluir.nome}</b>? Essa ação não pode ser desfeita.
          </p>
        </PrimeModal>
      )}
    </main>
  );
}
