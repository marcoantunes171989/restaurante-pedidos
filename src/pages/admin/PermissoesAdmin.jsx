import { BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado } from "../../components/Lista.jsx";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, EmptyState, PrimeModal, CampoTexto, PrimeButton } from "../../components/Prime";
import { IconPermissoes } from "../../components/PrimeIcons";
import ChaveSituacao from "../../components/admin/ChaveSituacao";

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
        <p className="-mt-1 text-xs text-[var(--pp-text-muted)]">Sem espaços nem acentos.</p>
        <CampoTexto rotulo="Nome do acesso *" name="nome" value={accessForm.label} onChange={mudar("label")} placeholder="Ex.: Relatórios" />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoTexto rotulo="Tipo / grupo" name="tipo" list="tipos-de-permissao" value={accessForm.type} onChange={mudar("type")} placeholder="Ex.: Operacional" />
          <CampoTexto rotulo="Descrição" name="descricao" value={accessForm.desc} onChange={mudar("desc")} placeholder="Breve descrição" />
        </div>
        <datalist id="tipos-de-permissao">{tipos.map((t) => <option key={t} value={t} />)}</datalist>
        <div className="flex justify-end gap-2 pt-2">
          <PrimeButton variante="ghost" onClick={onFechar}>Cancelar</PrimeButton>
          <PrimeButton type="submit"  disabled={!pode}>Cadastrar permissão</PrimeButton>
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
          <PrimeButton onClick={abrirCadastro}>
            <Plus size={16} aria-hidden="true" />Cadastrar permissão
          </PrimeButton>
        )}
      />

      <BarraDaLista>
        <FiltroContado rotulo="Filtrar permissões" valor={filtro} onMudar={(id) => setFiltro(id)} opcoes={filtros} />
        <CampoBusca rotulo="Buscar permissão" placeholder="Nome, código ou tipo" valor={textoBusca} onMudar={(v) => setTextoBusca(v)} />
      </BarraDaLista>

        <div className="space-y-4">
          {lista.length === 0 && (
            <EmptyState icone={<IconPermissoes />}
              titulo={accesses.length ? "Nenhuma permissão encontrada." : "Nenhuma permissão cadastrada."}
              dica={accesses.length ? "Mude o filtro ou a busca." : "Use o botão Cadastrar permissão."} />
          )}
          {[...grupos].map(([tipo, itens]) => (
            <div key={tipo} data-testid="permissao-grupo">
              <h2 className="mb-2 text-lg font-semibold text-[#012E46]">{tipo}</h2>
              <ul className={CLASSE_LISTA}>
                {itens.map((a) => (
                  <li key={a.id} data-testid="permissao-linha" className="flex items-center gap-3 px-4 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{a.label}</p>
                      <p className="break-words text-[13px] text-[var(--pp-text-muted)]">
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

      {cadastroAberto && (
        <NovaPermissaoModal accessForm={accessForm} setAccessForm={setAccessForm} tipos={tipos} onFechar={() => setCadastroAberto(false)}
          onSalvar={async () => { if (await addAccess()) setCadastroAberto(false); }} />
      )}
    </main>
  );
}
