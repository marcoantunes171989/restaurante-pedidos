import { useState } from "react";
import { UserRound } from "lucide-react";
import { PageHeader, PrimeButton, CampoTexto, PrimeModal } from "../../components/Prime";
import { validarOperador } from "../../lib/caixaControle.js";

// ════════════════════════════════════════════════════════════
//  Admin — Cadastro de Operador (migration 360)
//  Quem opera o caixa: código, nome e SENHA são obrigatórios. A senha é guardada só como hash no banco e
//  nunca é exibida; para trocá-la, edite o operador e digite uma nova. Usada na abertura e no fechamento do caixa.
// ════════════════════════════════════════════════════════════
const BTN = "rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA]";

export default function OperadoresCaixaAdmin({ operadores = [], api }) {
  const [editando, setEditando] = useState(null); // null | {} (novo) | operador
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState({});
  const [salvando, setSalvando] = useState(false);

  function abrirForm(o) { setEditando(o || {}); setCodigo(o?.codigo || ""); setNome(o?.nome || ""); setSenha(""); setErros({}); }
  async function salvar() {
    const novo = !editando?.id;
    const v = validarOperador({ codigo, nome, senha }, { novo });
    setErros(v.erros);
    if (!v.ok) return;
    setSalvando(true);
    const ok = novo ? await api.criar({ codigo, nome, senha }) : await api.editar(editando.id, { codigo, nome, ...(senha ? { senha } : {}) });
    setSalvando(false);
    if (ok) setEditando(null);
  }

  return (
    <main className="space-y-3">
      <PageHeader icone={<UserRound className="h-5 w-5" aria-hidden="true" />} titulo="Cadastro de Operador"
        descricao="Quem opera o caixa. Código, nome e senha são obrigatórios; o operador se identifica com código e senha ao abrir e ao fechar o caixa."
        acao={<PrimeButton onClick={() => abrirForm(null)}>+ Cadastrar operador</PrimeButton>} />

      <section className="overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
        <div className="hidden grid-cols-[120px_1fr_140px_auto] gap-2 bg-[#F9FAFB] px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-[#667085] sm:grid"><span>Código</span><span>Nome</span><span>Senha</span><span className="text-right">Ações</span></div>
        {operadores.length === 0 && <p className="px-4 py-4 text-[13px] text-[#667085]">Nenhum operador cadastrado ainda.</p>}
        {operadores.map((o) => (
          <div key={o.id} className="grid grid-cols-1 items-center gap-x-2 gap-y-1 border-t border-[var(--pp-border)] px-4 py-2.5 text-[13px] first:border-t-0 sm:grid-cols-[120px_1fr_140px_auto]" data-testid={`operador-${o.id}`}>
            <span className="font-semibold tabular-nums text-[#012E46]">{o.codigo}</span>
            <span className="pp-cabe text-[#111111]">{o.nome}{!o.ativo && <span className="ml-2 text-[11px] text-[#667085]">(inativo)</span>}</span>
            <span className={o.temSenha ? "text-[#1F7A3D]" : "font-semibold text-[#B45309]"}>{o.temSenha ? "Cadastrada" : "Pendente — defina"}</span>
            <span className="flex flex-wrap justify-end gap-1.5">
              <button type="button" className={BTN} onClick={() => abrirForm(o)}>Editar</button>
              <button type="button" className={BTN} onClick={() => api.editar(o.id, { ativo: !o.ativo })}>{o.ativo ? "Inativar" : "Ativar"}</button>
              <button type="button" className="rounded-lg border border-[#C81E4A]/30 bg-white px-2.5 py-1 text-[12px] font-semibold text-[#C81E4A] transition hover:bg-[#C81E4A]/[0.06]" onClick={() => api.remover(o.id)}>Excluir</button>
            </span>
          </div>
        ))}
      </section>

      {editando && (
        <PrimeModal titulo={editando.id ? "Editar operador" : "Novo operador"} maxWidth="max-w-sm" onFechar={() => setEditando(null)}
          footer={(<>
            <button type="button" onClick={() => setEditando(null)} className={BTN + " px-4 py-2.5 text-[13px]"}>Cancelar</button>
            <PrimeButton onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</PrimeButton>
          </>)}>
          <div className="space-y-3">
            <CampoTexto rotulo="Código *" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 001" autoFocus autoComplete="off" />
            {erros.codigo && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.codigo}</p>}
            <CampoTexto rotulo="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Lucas Oliveira" autoComplete="off" />
            {erros.nome && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.nome}</p>}
            <CampoTexto rotulo={editando.id ? "Nova senha (deixe vazio para manter)" : "Senha *"} type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Mínimo 4 caracteres" autoComplete="new-password" />
            {erros.senha && <p className="-mt-2 text-[12px] text-[#C81E4A]">{erros.senha}</p>}
          </div>
        </PrimeModal>
      )}
    </main>
  );
}
