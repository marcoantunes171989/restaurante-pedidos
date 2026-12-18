import { useState } from "react";
import { KeyRound, Plus, Search } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, PrimeModal, CampoTexto } from "../../components/Prime";
import { IconPermissoes } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:opacity-50";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const SEM_TIPO = "Outras";
// Tipo sugerido ao abrir o cadastro de uma nova permissão.
const TIPO_INICIAL = "Operacional";

function NovaPermissaoModal({ accessForm, setAccessForm, tipos, onSalvar, onFechar }) {
  const [salvando, setSalvando] = useState(false);
  const pode = (accessForm.id || "").trim() && (accessForm.label || "").trim() && !salvando;
  const mudar = (campo) => (e) => setAccessForm({ ...accessForm, [campo]: e.target.value });

  async function salvar(e) {
    e.preventDefault();
    if (!pode) return;
    setSalvando(true);
    await onSalvar();
    setSalvando(false);
  }

  return (
    <PrimeModal titulo="Nova permissão" subtitulo="O código é usado pelo sistema para montar o menu." maxWidth="max-w-md" onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-3">
        <CampoTexto rotulo="Código do acesso *" name="codigo" autoFocus value={accessForm.id} onChange={mudar("id")} placeholder="Ex.: relatorios" inputClassName="font-mono" />
        <p className="-mt-1 text-[11px] text-[var(--pp-text-muted)]">Sem espaços nem acentos.</p>
        <CampoTexto rotulo="Nome do acesso *" name="nome" value={accessForm.label} onChange={mudar("label")} placeholder="Ex.: Relatórios" />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoTexto rotulo="Tipo / grupo" name="tipo" list="tipos-de-permissao" value={accessForm.type} onChange={mudar("type")} placeholder="Ex.: Operacional" />
          <CampoTexto rotulo="Descrição" name="descricao" value={accessForm.desc} onChange={mudar("desc")} placeholder="Breve descrição" />
        </div>
        <datalist id="tipos-de-permissao">{tipos.map((t) => <option key={t} value={t} />)}</datalist>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={BTN_SECUNDARIO} onClick={onFechar}>Cancelar</button>
          <button type="submit" className={BTN_PRIMARIO} disabled={!pode}>Cadastrar permissão</button>
        </div>
      </form>
    </PrimeModal>
  );
}

export default function PermissoesAdmin({ accesses = [], accessForm, setAccessForm, addAccess, toggleAccessStatus }) {
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");

  const ativas = accesses.filter((a) => a.active).length;
  const termo = textoBusca.trim().toLowerCase();
  const lista = accesses
    .filter((a) => filtro === "todas" || !!a.active === (filtro === "ativas"))
    .filter((a) => !termo || `${a.label} ${a.id} ${a.type} ${a.desc}`.toLowerCase().includes(termo));
  // Uma lista por tipo, na ordem em que os tipos aparecem.
  const grupos = lista.reduce((m, a) => m.set(a.type || SEM_TIPO, [...(m.get(a.type || SEM_TIPO) || []), a]), new Map());
  const tipos = [...new Set(accesses.map((a) => a.type).filter(Boolean))];
  const filtros = [["todas", "Todas", accesses.length], ["ativas", "Ativas", ativas], ["inativas", "Inativas", accesses.length - ativas]];

  // Abre o cadastro com o formulário zerado e o tipo inicial já escolhido.
  function abrirCadastro() {
    const formularioVazio = { id: "", label: "", desc: "", type: TIPO_INICIAL };
    setAccessForm(formularioVazio);
    setCadastroAberto(true);
  }

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPermissoes />}
        titulo="Permissões"
        descricao="Telas e módulos que podem ser liberados para cada usuário. Permissão inativa não aparece na hora de liberar; quem já a tem continua com ela."
        acao={(
          <button type="button" className={BTN_PRIMARIO} onClick={abrirCadastro}>
            <Plus size={16} aria-hidden="true" />Cadastrar permissão
          </button>
        )}
      />

      <section className={CARTAO}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar permissões">
            {filtros.map(([id, rotulo, total]) => (
              <FilterChip key={id} size="sm" label={`${rotulo} (${total})`} selected={filtro === id} onClick={() => setFiltro(id)} />
            ))}
          </div>
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={textoBusca} onChange={(e) => setTextoBusca(e.target.value)} aria-label="Buscar permissão" placeholder="Buscar por nome, código ou tipo"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
          </div>
        </div>

        <div className="mt-3 space-y-4">
          {lista.length === 0 && (
            <EmptyState icone={<IconPermissoes />}
              titulo={accesses.length ? "Nenhuma permissão encontrada." : "Nenhuma permissão cadastrada."}
              dica={accesses.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar permissão."} />
          )}
          {[...grupos].map(([tipo, itens]) => (
            <div key={tipo} data-testid="permissao-grupo">
              <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{tipo} · {itens.length}</h2>
              <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
                {itens.map((a) => (
                  <li key={a.id} data-testid="permissao-linha" className="flex items-center gap-3 px-3 py-2.5">
                    <span aria-hidden="true" className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46] sm:flex"><KeyRound size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{a.label}</p>
                      <p className="break-words text-xs text-[var(--pp-text-muted)]">
                        <span className="font-mono text-[#012E46]">{a.id}</span>{a.desc ? ` · ${a.desc}` : ""}
                      </p>
                    </div>
                    <ChaveSituacao ligada={!!a.active} rotulo={`Permissão ${a.label} ativa`} textos={["Ativa", "Inativa"]} onAlternar={() => toggleAccessStatus(a.id)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {cadastroAberto && (
        <NovaPermissaoModal accessForm={accessForm} setAccessForm={setAccessForm} tipos={tipos} onFechar={() => setCadastroAberto(false)}
          onSalvar={async () => { if (await addAccess()) setCadastroAberto(false); }} />
      )}
    </main>
  );
}
