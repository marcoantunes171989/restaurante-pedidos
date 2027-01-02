import { useState } from "react";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../components/Lista.jsx";
import { EmptyState, PageHeader, PrimeButton, CampoTexto, PrimeModal } from "../../components/Prime";
import { validarOperador } from "../../lib/caixaControle.js";

// ════════════════════════════════════════════════════════════
//  Admin — Cadastro de Operador (migration 360)
//  Quem opera o caixa: código, nome e SENHA são obrigatórios. A senha é guardada só como hash no banco e
//  nunca é exibida; para trocá-la, edite o operador e digite uma nova. Usada na abertura e no fechamento do caixa.
// ════════════════════════════════════════════════════════════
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
      <PageHeader titulo="Operadores de caixa"
        descricao="Quem opera o caixa. Código, nome e senha são obrigatórios; o operador se identifica com código e senha ao abrir e ao fechar o caixa."
        acao={<PrimeButton onClick={() => abrirForm(null)}>Cadastrar operador</PrimeButton>} />

      {operadores.length === 0 ? <EmptyState titulo="Nenhum operador cadastrado ainda" dica="Cadastre quem vai abrir e fechar o caixa." /> : (
        <ul className={CLASSE_LISTA}>
          {operadores.map((o) => (
            <li key={o.id} className={CLASSE_LINHA} data-testid={`operador-${o.id}`}>
              <div className="min-w-0 flex-[1_1_13rem]">
                <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{o.nome}</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">Código {o.codigo}</p>
              </div>
              <p className={`text-[13px] sm:w-40 ${o.temSenha ? "text-[var(--pp-text-muted)]" : "font-semibold text-[#8A5200]"}`}>{o.temSenha ? "Senha cadastrada" : "Falta definir a senha"}</p>
              <div className="sm:w-24"><Situacao tom={o.ativo ? "ok" : "neutro"}>{o.ativo ? "Ativo" : "Inativo"}</Situacao></div>
              <AcoesDaLinha className="sm:w-60 sm:justify-end">
                <AcaoDaLinha onClick={() => abrirForm(o)} aria-label={`Editar ${o.nome}`}>Editar</AcaoDaLinha>
                <AcaoDaLinha onClick={() => api.editar(o.id, { ativo: !o.ativo })} aria-label={`${o.ativo ? "Inativar" : "Ativar"} ${o.nome}`} className="sm:min-w-[5.25rem]">{o.ativo ? "Inativar" : "Ativar"}</AcaoDaLinha>
                <AcaoDaLinha perigo onClick={() => api.remover(o.id)} aria-label={`Excluir ${o.nome}`}>Excluir</AcaoDaLinha>
              </AcoesDaLinha>
            </li>
          ))}
        </ul>
      )}

      {editando && (
        <PrimeModal titulo={editando.id ? "Editar operador" : "Novo operador"} maxWidth="max-w-sm" onFechar={() => setEditando(null)}
          footer={(<>
            <PrimeButton variante="ghost" onClick={() => setEditando(null)}>Cancelar</PrimeButton>
            <PrimeButton onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</PrimeButton>
          </>)}>
          <div className="space-y-3">
            <CampoTexto rotulo="Código *" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex.: 001" autoFocus autoComplete="off" />
            {erros.codigo && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.codigo}</p>}
            <CampoTexto rotulo="Nome *" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Lucas Oliveira" autoComplete="off" />
            {erros.nome && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.nome}</p>}
            <CampoTexto rotulo={editando.id ? "Nova senha (deixe vazio para manter)" : "Senha *"} type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Mínimo 4 caracteres" autoComplete="new-password" />
            {erros.senha && <p className="-mt-2 text-xs text-[var(--pp-danger)]">{erros.senha}</p>}
          </div>
        </PrimeModal>
      )}
    </main>
  );
}
