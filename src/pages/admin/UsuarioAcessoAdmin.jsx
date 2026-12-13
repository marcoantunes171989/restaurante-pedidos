import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, QrCode, Search } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, PrimeModal, CAMPO_SELECT_CLS } from "../../components/Prime";
import { IconLink } from "../../components/PrimeIcons";
import QRLoginCardModal from "../../components/admin/usuarios/QRLoginCardModal";
import { rotuloAcesso, textoBuscaUsuario } from "../../lib/usuarioForm";

const POR_PAGINA = 20;
const ACOES_MODULO = [
  ["ver", "Visualizar"], ["incluir", "Incluir"], ["alterar", "Alterar"],
  ["excluir", "Excluir"], ["inativar", "Inativar"], ["exportar", "Exportar"],
];
const TODAS_AS_ACOES = ACOES_MODULO.map(([k]) => k);

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

const SeloAdmin = () => <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 text-[10px] font-semibold text-[#F38525]">ADMIN GERAL</span>;

// Quantas telas ativas o usuário tem e quais permissões inativas ainda estão com ele.
function resumoAcessos(usuario, accesses) {
  const ids = usuario.accessIds || [];
  return {
    liberadas: accesses.filter((a) => a.active !== false && ids.includes(a.id)).length,
    inativas: accesses.filter((a) => a.active === false && ids.includes(a.id)),
  };
}

function Interruptor({ ligado, rotulo, onClick }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} onClick={onClick} className="flex min-h-11 shrink-0 items-center">
      <span className={`relative h-6 w-10 rounded-full transition ${ligado ? "bg-[#012E46]" : "bg-[#D0D5DD]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligado ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function AcessosModal({ usuario, accesses, empresa, outrosUsuarios, toggleUserAccess, definirAcessos, definirAcoesUsuario, onFechar }) {
  const [qrAberto, setQrAberto] = useState(false);
  const [acoes, setAcoes] = useState(usuario.permissoesAcoes || {}); // ações por módulo; sem entrada = todas
  const [expandido, setExpandido] = useState(null);
  const ativas = accesses.filter((a) => a.active !== false);
  const { liberadas, inativas } = resumoAcessos(usuario, accesses);

  const acoesDe = (id) => (Array.isArray(acoes[id]) ? acoes[id] : TODAS_AS_ACOES);
  const gravarAcoes = (mapa) => { setAcoes(mapa); definirAcoesUsuario(usuario.id, mapa); };
  const alternarAcao = (id, acao) => {
    const atual = acoesDe(id);
    gravarAcoes({ ...acoes, [id]: atual.includes(acao) ? atual.filter((x) => x !== acao) : [...atual, acao] });
  };
  const restaurar = (id) => { const mapa = { ...acoes }; delete mapa[id]; gravarAcoes(mapa); };
  // "Liberar todas" só acrescenta: o que o usuário já tem fora da lista (inativas, acessos de operação) continua.
  const liberarTodas = () => definirAcessos(usuario.id, [...new Set([...(usuario.accessIds || []), ...ativas.map((a) => a.id)])]);

  return (
    <>
      <PrimeModal
        titulo={usuario.name}
        subtitulo={[rotuloAcesso(usuario), usuario.role, empresa, usuario.active ? "Ativo" : "Inativo"].filter(Boolean).join(" · ")}
        onFechar={() => (qrAberto ? setQrAberto(false) : onFechar())}
        footer={(
          <>
            <button type="button" className={BTN_SECUNDARIO} onClick={() => setQrAberto(true)}><QrCode size={15} aria-hidden="true" />QR de login</button>
            <button type="button" className={BTN_PRIMARIO} onClick={onFechar}>Concluir</button>
          </>
        )}>
        <div className="space-y-3">
          <p className="text-[13px] text-[var(--pp-text-muted)]">
            <b className="text-xl font-semibold tabular-nums text-[#012E46]" data-testid="acessos-contagem">{liberadas} de {ativas.length}</b> telas liberadas. Cada mudança é salva na hora.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={BTN_SECUNDARIO} onClick={liberarTodas}>Liberar todas</button>
            <button type="button" className={`${BTN_SECUNDARIO} !text-[#C81E4A] hover:!border-[#C81E4A]`} onClick={() => definirAcessos(usuario.id, [])}>Bloquear todas</button>
            {outrosUsuarios.length > 0 && (
              <select aria-label="Copiar acesso de outro usuário" value="" className={`${CAMPO_SELECT_CLS} sm:!w-auto`}
                onChange={(e) => { const u = outrosUsuarios.find((x) => String(x.id) === e.target.value); if (u) definirAcessos(usuario.id, [...(u.accessIds || [])]); }}>
                <option value="" disabled>Copiar de outro usuário…</option>
                {outrosUsuarios.map((u) => <option key={u.id} value={u.id}>{u.name} ({(u.accessIds || []).length})</option>)}
              </select>
            )}
          </div>

          {ativas.length === 0 && <p className="text-sm text-[var(--pp-text-muted)]">Nenhuma permissão ativa cadastrada.</p>}
          {ativas.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {ativas.map((a) => {
                const liberada = (usuario.accessIds || []).includes(a.id);
                const aberto = liberada && expandido === a.id;
                return (
                  <li key={a.id} data-testid="acesso-linha" className="px-3 py-2">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--pp-text)]">{a.label}</p>
                        {a.desc && <p className="break-words text-xs text-[var(--pp-text-muted)]">{a.desc}</p>}
                      </div>
                      {liberada && (
                        <button type="button" aria-expanded={aberto} aria-label={`Ações de ${a.label}`} onClick={() => setExpandido(aberto ? null : a.id)}
                          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#012E46] hover:bg-[#F7F9FA]">
                          {Array.isArray(acoes[a.id]) ? `${acoes[a.id].length}/${ACOES_MODULO.length}` : "Ações"}
                          <ChevronDown size={14} aria-hidden="true" className={aberto ? "rotate-180" : ""} />
                        </button>
                      )}
                      <Interruptor ligado={liberada} rotulo={`Liberar ${a.label}`} onClick={() => toggleUserAccess(usuario.id, a.id)} />
                    </div>
                    {aberto && (
                      <div className="pb-1 pt-2">
                        <div className="flex flex-wrap gap-1.5">
                          {ACOES_MODULO.map(([k, rotulo]) => (
                            <FilterChip key={k} size="sm" label={rotulo} selected={acoesDe(a.id).includes(k)} onClick={() => alternarAcao(a.id, k)} />
                          ))}
                        </div>
                        <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">
                          {Array.isArray(acoes[a.id]) ? "Ações escolhidas para este usuário." : "Todas as ações liberadas (padrão)."}
                          {Array.isArray(acoes[a.id]) && <button type="button" onClick={() => restaurar(a.id)} className="ml-2 font-semibold text-[#012E46] underline">Restaurar padrão</button>}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {inativas.length > 0 && (
            <div data-testid="acessos-inativos">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F38525]">Permissões inativas que este usuário ainda tem</p>
              <ul className="mt-1.5 divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
                {inativas.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold text-[var(--pp-text)]">{a.label}</p>
                    <Interruptor ligado rotulo={`Tirar ${a.label}`} onClick={() => toggleUserAccess(usuario.id, a.id)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </PrimeModal>

      {qrAberto && <QRLoginCardModal usuario={usuario} nomeEmpresa={empresa} onFechar={() => setQrAberto(false)} />}
    </>
  );
}

export default function UsuarioAcessoAdmin({ users = [], accesses = [], toggleUserAccess, definirAcessos, definirAcoesUsuario = async () => {}, lojaInfo = null, lojas = [], isSuperAdmin = false }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const [editandoId, setEditandoId] = useState(null);
  const nomeLoja = (u) => (u.superAdmin ? "Todas as empresas" : lojas.find((l) => l.id === u.lojaId)?.nome || "Sem empresa");
  const totalAtivas = accesses.filter((a) => a.active !== false).length;
  const temAcesso = (u) => (u.accessIds || []).length > 0;

  // Lista sempre da EMPRESA EM FOCO (seletor da lateral). Sem foco definido, o administrador geral vê todas.
  const daEmpresa = (isSuperAdmin && lojaInfo)
    ? users.filter((u) => String(u.lojaId ?? "") === String(lojaInfo.id))
    : users;
  const com = daEmpresa.filter(temAcesso).length;
  const termo = busca.trim().toLowerCase();
  const lista = daEmpresa
    .filter((u) => filtro === "todos" || temAcesso(u) === (filtro === "com"))
    .filter((u) => !termo || `${textoBuscaUsuario(u)} ${u.role} ${nomeLoja(u)} ${lojas.find((l) => l.id === u.lojaId)?.prefixo || ""}`.toLowerCase().includes(termo));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const visiveis = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);
  const filtros = [["todos", "Todos", daEmpresa.length], ["com", "Com acesso", com], ["sem", "Sem acesso", daEmpresa.length - com]];
  const editando = users.find((u) => u.id === editandoId) || null; // sempre o dado atual

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconLink />}
        titulo="Usuário × Acesso"
        descricao="Escolha, para cada pessoa, quais telas e ações ficam disponíveis."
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
          {lista.length === 0 && <EmptyState icone={<IconLink />} titulo="Nenhum usuário encontrado." dica="Mude o filtro ou a busca." />}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {visiveis.map((u) => {
                const { liberadas, inativas } = resumoAcessos(u, accesses);
                return (
                  <li key={u.id} data-testid="vinculo-linha">
                    <button type="button" onClick={() => setEditandoId(u.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-[#F7F9FA]">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-[var(--pp-text)]">
                          <span className="min-w-0 truncate">{u.name}</span>{u.superAdmin && <SeloAdmin />}
                        </span>
                        <span className="block break-words text-xs text-[var(--pp-text-muted)]">
                          {[rotuloAcesso(u), u.role || "Sem cargo", isSuperAdmin ? nomeLoja(u) : ""].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${temAcesso(u) ? "bg-[#012E46]/[0.07] text-[#012E46]" : "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]"}`}>
                          {liberadas}/{totalAtivas} telas
                        </span>
                        {inativas.length > 0 && <span className="mt-0.5 block text-[11px] text-[#F38525]">+ {inativas.length} inativa{inativas.length === 1 ? "" : "s"}</span>}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
                <ChevronLeft size={15} aria-hidden="true" />Anterior
              </button>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="vinculos-pagina">Página {atual} de {paginas} · {lista.length} usuários</p>
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>
                Próxima<ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </section>

      {editando && (
        <AcessosModal key={editando.id} usuario={editando} accesses={accesses} empresa={nomeLoja(editando)}
          outrosUsuarios={users.filter((u) => u.id !== editando.id && temAcesso(u))}
          toggleUserAccess={toggleUserAccess} definirAcessos={definirAcessos} definirAcoesUsuario={definirAcoesUsuario}
          onFechar={() => setEditandoId(null)} />
      )}
    </main>
  );
}
