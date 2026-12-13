import { useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, PrimeModal } from "../../components/Prime";
import { IconUsuarios } from "../../components/PrimeIcons";
import UsuarioFormModal from "../../components/admin/usuarios/UsuarioFormModal";
import { rotuloAcesso, textoBuscaUsuario } from "../../lib/usuarioForm";

const POR_PAGINA = 20;
const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const BTN_ICONE = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition disabled:cursor-not-allowed disabled:opacity-30";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

const iniciais = (nome) => String(nome || "").trim().split(/\s+/).filter(Boolean)
  .filter((_, i, todas) => i === 0 || i === todas.length - 1).map((p) => p[0].toUpperCase()).join("") || "?";

function Chave({ usuario, onAlternar }) {
  const ligada = !!usuario.active;
  return (
    <button type="button" role="switch" aria-checked={ligada} aria-label={`Usuário ${usuario.name} ativo`} onClick={onAlternar}
      className="flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)]">
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition ${ligada ? "bg-[#012E46]" : "bg-[#D0D5DD]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligada ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className="w-12 text-left">{ligada ? "Ativo" : "Inativo"}</span>
    </button>
  );
}

function Linha({ u, empresa, onAlternar, onEditar, onExcluir }) {
  const acessos = u.accessIds?.length || 0;
  return (
    <li data-testid="usuario-linha" className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[13px] font-semibold text-[#012E46]">{iniciais(u.name)}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-[var(--pp-text)]">
            <span className="min-w-0 truncate">{u.name}</span>
            {u.superAdmin && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">ADMIN GERAL</span>}
          </p>
          <p className="break-words text-xs text-[var(--pp-text-muted)]">
            {[rotuloAcesso(u), u.role || "Sem cargo", empresa, `${acessos} ${acessos === 1 ? "acesso" : "acessos"}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2">
        <div className="mr-auto sm:mr-2"><Chave usuario={u} onAlternar={onAlternar} /></div>
        <button type="button" aria-label={`Editar ${u.name}`} title="Editar" onClick={onEditar} className={`${BTN_ICONE} text-[#012E46] hover:border-[#012E46]`}>
          <Pencil size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={`Excluir ${u.name}`} title={u.superAdmin ? "O administrador geral não pode ser excluído" : "Excluir"} disabled={u.superAdmin} onClick={onExcluir}
          className={`${BTN_ICONE} text-[#C81E4A] enabled:hover:border-[#C81E4A]`}>
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

export default function UsuariosAdmin({ users = [], addUser, toggleUserStatus, editarUsuario, removerUsuario, lojaInfo, lojas = [], isSuperAdmin = false, cargos = [] }) {
  const [editando, setEditando] = useState(null);
  const [excluir, setExcluir] = useState(null);
  const [criando, setCriando] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const lojasAtivas = lojas.filter((l) => l.active !== false);
  const cargosAtivos = cargos.filter((c) => c.active !== false);
  const nomeLoja = (u) => lojas.find((l) => l.id === u.lojaId)?.nome || (u.superAdmin ? "Todas as empresas" : "Sem empresa");

  // Lista sempre da EMPRESA EM FOCO (seletor da lateral). Sem foco definido, o administrador geral vê todas.
  const daEmpresa = (isSuperAdmin && lojaInfo)
    ? users.filter((u) => String(u.lojaId ?? "") === String(lojaInfo.id))
    : users;
  const ativos = daEmpresa.filter((u) => u.active).length;
  const termo = busca.trim().toLowerCase();
  const lista = daEmpresa
    .filter((u) => filtro === "todos" || !!u.active === (filtro === "ativos"))
    .filter((u) => !termo || `${textoBuscaUsuario(u)} ${u.role} ${lojas.find((l) => l.id === u.lojaId)?.nome || ""}`.toLowerCase().includes(termo));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const visiveis = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);
  const filtros = [["todos", "Todos", daEmpresa.length], ["ativos", "Ativos", ativos], ["inativos", "Inativos", daEmpresa.length - ativos]];
  const formulario = { cargos: cargosAtivos, lojas: lojasAtivas, isSuperAdmin, lojaInfo, existentes: users };

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconUsuarios />}
        titulo="Usuários"
        descricao={!isSuperAdmin && lojaInfo ? `Equipe com acesso ao sistema. Novos usuários ficam em ${lojaInfo.nome}.` : "Equipe com acesso ao sistema, com cargo, empresa e telas liberadas."}
        acao={(
          <button type="button" className={BTN_PRIMARIO} onClick={() => setCriando(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar usuário
          </button>
        )}
      />

      <section className={CARTAO}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar usuários">
            {filtros.map(([id, rotulo, total]) => (
              <FilterChip key={id} size="sm" label={`${rotulo} (${total})`} selected={filtro === id} onClick={() => { setFiltro(id); setPagina(1); }} />
            ))}
          </div>
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} aria-label="Buscar usuário" placeholder="Buscar por nome, usuário, cargo ou empresa"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
          </div>
        </div>

        <div className="mt-3">
          {lista.length === 0 && (
            <EmptyState icone={<IconUsuarios />}
              titulo={daEmpresa.length ? "Nenhum usuário encontrado." : "Nenhum usuário cadastrado."}
              dica={daEmpresa.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar usuário."} />
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {visiveis.map((u) => (
                <Linha key={u.id} u={u} empresa={isSuperAdmin ? nomeLoja(u) : ""}
                  onAlternar={() => toggleUserStatus(u.id)} onEditar={() => setEditando(u)} onExcluir={() => setExcluir(u)} />
              ))}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
                <ChevronLeft size={15} aria-hidden="true" />Anterior
              </button>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="usuarios-pagina">Página {atual} de {paginas} · {lista.length} usuários</p>
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>
                Próxima<ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>

      {criando && <UsuarioFormModal modo="novo" {...formulario} onSalvar={(d) => addUser(d)} onFechar={() => setCriando(false)} />}
      {editando && <UsuarioFormModal modo="editar" usuario={editando} {...formulario} onSalvar={(d) => editarUsuario(editando.id, d)} onFechar={() => setEditando(null)} />}
      {excluir && (
        <PrimeModal titulo="Excluir usuário?" maxWidth="max-w-sm" onFechar={() => setExcluir(null)}
          footer={(
            <>
              <button type="button" className={BTN_SECUNDARIO} onClick={() => setExcluir(null)}>Cancelar</button>
              <button type="button" data-testid="usuario-excluir-confirmar" onClick={() => { removerUsuario(excluir.id); setExcluir(null); }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#C81E4A] px-4 text-[13px] font-semibold text-white transition hover:bg-[#A8183E]">Excluir</button>
            </>
          )}>
          <p className="text-sm leading-6 text-[var(--pp-text-body)]">
            Excluir o usuário <b className="text-[var(--pp-text)]">{excluir.name}</b> ({rotuloAcesso(excluir)})? Essa ação não pode ser desfeita.
          </p>
        </PrimeModal>
      )}
    </main>
  );
}
