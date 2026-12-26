// Cadastro de entregadores da loja (Cardápio externo → Entrega e retirada).
// Sem exclusão: desativar tira o entregador da lista do caixa e mantém o histórico.
import { useEffect, useState } from "react";
import { listarEntregadores, salvarEntregador, vincularUsuarioEntregador, mensagemDeErroEntrega } from "../lib/entregadoresApi";
import { mascaraTelefone } from "../lib/masks";
import { CarregandoTexto } from "./Estados.jsx";

const inp = "w-full rounded-xl border border-[var(--pp-border)] bg-white px-4 py-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.15)]";

// `usuarios` + `definirAcessos` (opcionais): ligam o entregador ao usuário do aplicativo
// (módulo "Entregas" da Operação Mobile, migration 292) e liberam esse acesso.
export default function EntregadoresCadastro({ lojaId = null, semTitulo = false, usuarios = null, definirAcessos = null }) {
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [versao, setVersao] = useState(0); // muda para recarregar a lista
  useEffect(() => {
    let vivo = true;
    listarEntregadores(lojaId)
      .then((l) => { if (vivo) { setLista(l); setErro(""); } })
      .catch((e) => { if (vivo) setErro(mensagemDeErroEntrega(e)); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [lojaId, versao]);
  const carregar = () => setVersao((v) => v + 1);

  async function adicionar() {
    if (salvando) return;
    setSalvando(true);
    try {
      await salvarEntregador({ lojaId, nome: nome.trim(), telefone: telefone.replace(/\D/g, "") });
      setNome(""); setTelefone("");
      carregar();
    } catch (e) { setErro(mensagemDeErroEntrega(e)); }
    finally { setSalvando(false); }
  }
  async function vincular(e, usuarioId) {
    const novo = usuarioId ? (usuarios || []).find((u) => String(u.id) === String(usuarioId)) : null;
    const antigo = e.usuarioId ? (usuarios || []).find((u) => String(u.id) === String(e.usuarioId)) : null;
    try {
      await vincularUsuarioEntregador(e.id, novo ? novo.id : null);
      if (definirAcessos) {
        if (antigo && (!novo || antigo.id !== novo.id)) await definirAcessos(antigo.id, (antigo.accessIds || []).filter((id) => id !== "op_entregas"));
        if (novo && !(novo.accessIds || []).includes("op_entregas")) await definirAcessos(novo.id, [...(novo.accessIds || []), "op_entregas"]);
      }
      carregar();
    } catch (er) { setErro(mensagemDeErroEntrega(er)); }
  }
  async function alternarAtivo(e) {
    try { await salvarEntregador({ ...e, lojaId, ativo: !e.ativo }); carregar(); }
    catch (er) { setErro(mensagemDeErroEntrega(er)); }
  }

  return (
    <section className={`space-y-3 ${semTitulo ? "" : "border-t border-[var(--pp-border)] pt-4"}`} aria-label="Entregadores">
      <div className={semTitulo ? "sr-only" : ""}>
        <h4 className="text-sm font-semibold text-[var(--pp-text)]">Entregadores</h4>
        <p className="text-xs text-[var(--pp-text-muted)]">Aparecem para o caixa escolher ao despachar um pedido de entrega. O cliente vê o nome no acompanhamento.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto]">
        <input className={inp} value={nome} onChange={(e) => setNome(e.target.value.slice(0, 80))} placeholder="Nome do entregador" aria-label="Nome do entregador" />
        <input className={inp} inputMode="numeric" value={mascaraTelefone(telefone)} onChange={(e) => setTelefone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="Telefone (opcional)" aria-label="Telefone do entregador" />
        <button type="button" onClick={adicionar} disabled={salvando || nome.trim().length < 2}
          className="rounded-2xl bg-[#012E46] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0B4561] disabled:opacity-40">
          {salvando ? "Salvando…" : "+ Adicionar"}
        </button>
      </div>
      {erro && <p role="alert" className="text-xs font-semibold text-[#C81E4A]">{erro}</p>}
      {carregando ? (
        <CarregandoTexto />
      ) : lista.length === 0 ? (
        <p className="text-xs text-[var(--pp-text-muted)]">Nenhum entregador cadastrado.</p>
      ) : (
        <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white">
          {lista.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5">
              <div className="min-w-0">
                <p className={`pp-cabe text-sm font-semibold ${e.ativo ? "text-[var(--pp-text)]" : "text-[var(--pp-text-muted)] line-through"}`}>{e.nome}</p>
                {e.telefone && <p className="text-xs text-[var(--pp-text-muted)]">{mascaraTelefone(e.telefone)}</p>}
              </div>
              {usuarios && (
                <select value={e.usuarioId ?? ""} onChange={(ev) => vincular(e, ev.target.value || null)} aria-label={`Usuário do aplicativo de ${e.nome}`}
                  className="ml-auto max-w-[220px] rounded-xl border border-[var(--pp-border)] bg-white px-2 py-1.5 text-xs text-[var(--pp-text)]">
                  <option value="">Sem acesso ao aplicativo</option>
                  {usuarios.filter((u) => u.active !== false && !u.superAdmin && (e.lojaId == null || Number(u.lojaId) === Number(e.lojaId))).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
                </select>
              )}
              <button type="button" onClick={() => alternarAtivo(e)} aria-label={`${e.ativo ? "Desativar" : "Reativar"} ${e.nome}`}
                className="shrink-0 rounded-xl border border-[var(--pp-border)] px-3 py-1.5 text-xs font-semibold text-[#012E46] hover:border-[#012E46]">
                {e.ativo ? "Desativar" : "Reativar"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
