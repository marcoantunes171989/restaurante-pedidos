import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { PageHeader, EmptyState, PrimeModal, PrimeButton } from "../../components/Prime";
import { IconUsuarios } from "../../components/PrimeIcons";
import UsuarioFormModal from "../../components/admin/usuarios/UsuarioFormModal";
import ChaveSituacao from "../../components/admin/ChaveSituacao";
import { rotuloAcesso, textoBuscaUsuario } from "../../lib/usuarioForm";

const POR_PAGINA = 20;

const iniciais = (nome) => String(nome || "").trim().split(/\s+/).filter(Boolean)
  .filter((_, i, todas) => i === 0 || i === todas.length - 1).map((p) => p[0].toUpperCase()).join("") || "?";

function Linha({ u, empresa, onAlternar, onEditar, onExcluir }) {
  const acessos = u.accessIds?.length || 0;
  return (
    <li data-testid="usuario-linha" className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[13px] font-semibold text-[#012E46]">{iniciais(u.name)}</span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-[var(--pp-text)]">
            <span className="pp-cabe">{u.name}</span>
            {u.superAdmin && <Situacao tom="acao">Administrador geral</Situacao>}
          </p>
          <p className="break-words text-[13px] text-[var(--pp-text-muted)]">
            {[rotuloAcesso(u), u.role || "Sem cargo", empresa, `${acessos} ${acessos === 1 ? "acesso" : "acessos"}`].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2">
        <div className="mr-auto sm:mr-2"><ChaveSituacao ligada={!!u.active} rotulo={`Usuário ${u.name} ativo`} onAlternar={onAlternar} /></div>
        <AcaoDaLinha aria-label={`Editar ${u.name}`} onClick={onEditar}>Editar</AcaoDaLinha>
        <AcaoDaLinha perigo aria-label={`Excluir ${u.name}`} title={u.superAdmin ? "O administrador geral não pode ser excluído" : "Excluir"} disabled={u.superAdmin} onClick={onExcluir}>Excluir</AcaoDaLinha>
      </div>
    </li>
  );
}

export default function UsuariosAdmin({ users = [], addUser, toggleUserStatus, editarUsuario, removerUsuario, lojaInfo, lojas = [], isSuperAdmin = false, cargos = [] }) {
  const [emEdicao, setEmEdicao] = useState(null);
  const [paraExcluir, setParaExcluir] = useState(null);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const lojasAtivas = lojas.filter((l) => l.active !== false);
  const cargosAtivos = cargos.filter((cargo) => cargo.active !== false);
  const nomeLoja = (u) => lojas.find((l) => l.id === u.lojaId)?.nome || (u.superAdmin ? "Todas as empresas" : "Sem empresa");

  // Lista sempre da EMPRESA EM FOCO (seletor da lateral). Sem foco definido, o administrador geral vê todas.
  const daEmpresa = (isSuperAdmin && lojaInfo)
    ? users.filter((u) => String(u.lojaId ?? "") === String(lojaInfo.id))
    : users;
  const ativos = daEmpresa.filter((u) => u.active).length;
  const termo = textoBusca.trim().toLowerCase();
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
          <PrimeButton onClick={() => setCadastroAberto(true)}>
            <Plus size={16} aria-hidden="true" />Cadastrar usuário
          </PrimeButton>
        )}
      />

      <BarraDaLista>
        <FiltroContado rotulo="Filtrar usuários" valor={filtro} onMudar={(id) => { setFiltro(id); setPagina(1); }} opcoes={filtros} />
        <CampoBusca rotulo="Buscar usuário" placeholder="Nome, usuário, cargo ou empresa" valor={textoBusca} onMudar={(v) => { setTextoBusca(v); setPagina(1); }} />
      </BarraDaLista>

        <div>
          {lista.length === 0 && (
            <EmptyState icone={<IconUsuarios />}
              titulo={daEmpresa.length ? "Nenhum usuário encontrado." : "Nenhum usuário cadastrado."}
              dica={daEmpresa.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar usuário."} />
          )}
          {lista.length > 0 && (
            <ul className={CLASSE_LISTA}>
              {visiveis.map((u) => (
                <Linha key={u.id} u={u} empresa={isSuperAdmin ? nomeLoja(u) : ""}
                  onAlternar={() => toggleUserStatus(u.id)} onEditar={() => setEmEdicao(u)} onExcluir={() => setParaExcluir(u)} />
              ))}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <PrimeButton variante="ghost" disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
                <ChevronLeft size={15} aria-hidden="true" />Anterior
              </PrimeButton>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="usuarios-pagina">Página {atual} de {paginas} · {lista.length} usuários</p>
              <PrimeButton variante="ghost" disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>
                Próxima<ChevronRight size={15} aria-hidden="true" />
              </PrimeButton>
            </div>
          )}
        </div>

      {cadastroAberto && <UsuarioFormModal modo="novo" {...formulario} onSalvar={(d) => addUser(d)} onFechar={() => setCadastroAberto(false)} />}
      {emEdicao && <UsuarioFormModal modo="editar" usuario={emEdicao} {...formulario} onSalvar={(d) => editarUsuario(emEdicao.id, d)} onFechar={() => setEmEdicao(null)} />}
      {paraExcluir && (
        <PrimeModal titulo="Excluir usuário?" maxWidth="max-w-sm" onFechar={() => setParaExcluir(null)}
          footer={(
            <>
              <PrimeButton variante="ghost" onClick={() => setParaExcluir(null)}>Cancelar</PrimeButton>
              <PrimeButton data-testid="usuario-excluir-confirmar" onClick={() => { removerUsuario(paraExcluir.id); setParaExcluir(null); }}
                variante="danger">Excluir</PrimeButton>
            </>
          )}>
          <p className="text-sm leading-6 text-[var(--pp-text-body)]">
            Excluir o usuário <b className="text-[var(--pp-text)]">{paraExcluir.name}</b> ({rotuloAcesso(paraExcluir)})? Essa ação não pode ser desfeita.
          </p>
        </PrimeModal>
      )}
    </main>
  );
}
