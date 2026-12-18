import { useState } from "react";
import { BadgeCheck, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, PrimeModal, CampoTexto } from "../../components/Prime";
import { IconCargos } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:opacity-50";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]";
const BTN_ICONE = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition disabled:cursor-not-allowed disabled:opacity-30";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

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
          <button type="button" className={BTN_SECUNDARIO} onClick={onFechar}>Cancelar</button>
          <button type="submit" className={BTN_PRIMARIO} disabled={!pode}>{cargo ? "Salvar alterações" : "Cadastrar cargo"}</button>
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
          <button type="button" className={BTN_PRIMARIO} onClick={() => setCadastroAberto(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar cargo
          </button>
        )}
      />

      <section className={CARTAO}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar cargos">
            {filtros.map(([id, rotulo, total]) => (
              <FilterChip key={id} size="sm" label={`${rotulo} (${total})`} selected={filtro === id} onClick={() => setFiltro(id)} />
            ))}
          </div>
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={textoBusca} onChange={(e) => setTextoBusca(e.target.value)} aria-label="Buscar cargo" placeholder="Buscar por nome ou descrição"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
          </div>
        </div>

        <div className="mt-3">
          {lista.length === 0 && (
            <EmptyState icone={<IconCargos />}
              titulo={cargos.length ? "Nenhum cargo encontrado." : "Nenhum cargo cadastrado."}
              dica={cargos.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar cargo."} />
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {lista.map((c) => {
                const qtd = usuariosDe(c.id);
                return (
                  <li key={c.id} data-testid="cargo-linha" className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><BadgeCheck size={18} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{c.nome}</p>
                        {c.descricao && <p className="break-words text-xs text-[var(--pp-text-muted)]">{c.descricao}</p>}
                        <p className="text-[11px] text-[var(--pp-text-muted)]">{qtd === 0 ? "Sem usuários" : `${qtd} ${qtd === 1 ? "usuário" : "usuários"}`}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                      <div className="mr-auto sm:mr-2"><ChaveSituacao ligada={c.active !== false} rotulo={`Cargo ${c.nome} ativo`} onAlternar={() => toggleCargo(c.id)} /></div>
                      <button type="button" aria-label={`Editar ${c.nome}`} title="Editar" onClick={() => setEmEdicao(c)} className={`${BTN_ICONE} text-[#012E46] hover:border-[#012E46]`}>
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                      <button type="button" aria-label={`Excluir ${c.nome}`} title={qtd > 0 ? "Há usuários neste cargo: inative em vez de excluir" : "Excluir"} disabled={qtd > 0} onClick={() => setParaExcluir(c)}
                        className={`${BTN_ICONE} text-[#C81E4A] enabled:hover:border-[#C81E4A]`}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {cadastroAberto && <CargoModal onSalvar={async (d) => !!(await addCargo(d))} onFechar={() => setCadastroAberto(false)} />}
      {emEdicao && <CargoModal cargo={emEdicao} onSalvar={(d) => { editarCargo(emEdicao.id, d); }} onFechar={() => setEmEdicao(null)} />}
      {paraExcluir && (
        <PrimeModal titulo="Excluir cargo?" maxWidth="max-w-sm" onFechar={() => setParaExcluir(null)}
          footer={(
            <>
              <button type="button" className={BTN_SECUNDARIO} onClick={() => setParaExcluir(null)}>Cancelar</button>
              <button type="button" data-testid="cargo-excluir-confirmar" onClick={() => { removerCargo(paraExcluir.id); setParaExcluir(null); }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#C81E4A] px-4 text-[13px] font-semibold text-white transition hover:bg-[#A8183E]">Excluir</button>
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
