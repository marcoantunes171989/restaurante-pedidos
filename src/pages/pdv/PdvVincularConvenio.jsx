import { useMemo, useState } from "react";
import { BadgeCheck, Building2, Search, UserPlus, X } from "lucide-react";
import { mascaraTelefone as formatarTelefone } from "../../lib/masks";

function soDigitos(v) {
  return String(v || "").replace(/\D/g, "");
}

/**
 * Pedido do usuário (04/12/2026): ao fechar com Convênio, o cliente da conta é
 * obrigatório — se ele ainda não existe ou não está vinculado a uma empresa
 * conveniada, esta tela cadastra/vincula na hora (telefone é a chave: acha o
 * cliente já cadastrado, ou cadastra um novo). Reaproveita as mesmas funções
 * de backend do cadastro de convênio do admin (criarClienteConvenio /
 * vincularClienteConvenio em src/lib/supabase.js — migration 258/265).
 */
export default function PdvVincularConvenio({
  telefoneInicial = "",
  nomeInicial = "",
  empresasConvenio = [],
  clientes = [],
  onConfirmar,
  onFechar,
  salvando = false,
}) {
  const [telefone, setTelefone] = useState(formatarTelefone(telefoneInicial));
  const [nome, setNome] = useState(nomeInicial || "");
  const [tocouNome, setTocouNome] = useState(false);
  const [documento, setDocumento] = useState("");
  const [empresaId, setEmpresaId] = useState("");
  const [erro, setErro] = useState("");

  const empresasAtivas = useMemo(() => (empresasConvenio || []).filter((e) => e.ativo !== false), [empresasConvenio]);
  const digitos = soDigitos(telefone);
  const encontrado = useMemo(() => {
    if (digitos.length < 10) return null;
    return clientes.find((c) => soDigitos(c.telefone) === digitos) || null;
  }, [clientes, digitos]);

  // Nome/documento do cadastro existente entram sozinhos enquanto o caixa não digitar o seu.
  const nomeEfetivo = !tocouNome && encontrado?.nome ? encontrado.nome : nome;
  const jaVinculada = encontrado?.empresaConvenioId != null
    ? empresasAtivas.find((e) => e.id === encontrado.empresaConvenioId)
    : null;
  const podeConfirmar = digitos.length >= 10 && nomeEfetivo.trim().length >= 2 && !!empresaId && !salvando;

  function confirmar() {
    if (!podeConfirmar) return;
    setErro("");
    onConfirmar?.({
      clienteId: encontrado?.id ?? null,
      nome: nomeEfetivo.trim(),
      telefone: digitos,
      documento: documento.trim(),
      empresaConvenioId: Number(empresaId),
    }, { onErro: setErro });
  }

  return (
    <div className="fixed inset-0 z-[119] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Vincular cliente ao convênio"
        className="w-full max-w-md overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[var(--pp-text)]">Cliente do convênio</h2>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
              Convênio exige cliente cadastrado e vinculado a uma empresa.
            </p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[70dvh] space-y-3 overflow-y-auto px-4 py-3">
          <div>
            <label htmlFor="pdv-conv-telefone" className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-body)]">
              Telefone (WhatsApp)
            </label>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
              <input
                id="pdv-conv-telefone"
                inputMode="numeric"
                autoFocus
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
                placeholder="(11) 90000-0000"
                className="h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pdv-conv-nome" className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-body)]">Nome</label>
            <input
              id="pdv-conv-nome"
              value={nomeEfetivo}
              onChange={(e) => { setTocouNome(true); setNome(e.target.value); }}
              placeholder="Nome do cliente"
              className="h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
            />
          </div>

          <div>
            <label htmlFor="pdv-conv-documento" className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-body)]">CPF (opcional)</label>
            <input
              id="pdv-conv-documento"
              inputMode="numeric"
              value={documento}
              onChange={(e) => setDocumento(e.target.value.replace(/\D/g, "").slice(0, 14))}
              placeholder="Só números"
              className="h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
            />
          </div>

          {digitos.length >= 10 && (
            encontrado ? (
              <p className="flex items-center gap-1.5 rounded-lg border border-[#BFE3CB] bg-[#F2FBF5] px-2.5 py-2 text-[11px] font-semibold text-[#1F7A3D]">
                <BadgeCheck size={14} className="shrink-0" aria-hidden="true" />
                Cliente já cadastrado{encontrado.nome ? ` · ${encontrado.nome}` : ""}
                {jaVinculada && <span className="ml-auto shrink-0">já é {jaVinculada.nomeFantasia || jaVinculada.razaoSocial}</span>}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 py-2 text-[11px] font-semibold text-[var(--pp-text-body)]">
                <UserPlus size={14} className="shrink-0" aria-hidden="true" />
                Telefone sem cadastro — será cadastrado ao confirmar.
              </p>
            )
          )}

          <div>
            <label htmlFor="pdv-conv-empresa" className="mb-1 block text-[11px] font-semibold text-[var(--pp-text-body)]">
              Empresa conveniada
            </label>
            <div className="relative">
              <Building2 size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
              <select
                id="pdv-conv-empresa"
                value={empresaId}
                onChange={(e) => setEmpresaId(e.target.value)}
                className="h-11 w-full appearance-none rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-3 text-[14px] font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
              >
                <option value="">Selecione…</option>
                {empresasAtivas.map((e) => (
                  <option key={e.id} value={e.id}>{e.nomeFantasia || e.razaoSocial}</option>
                ))}
              </select>
            </div>
            {empresasAtivas.length === 0 && (
              <p className="mt-1 text-[11px] font-semibold text-[var(--pp-danger)]">
                Nenhuma empresa conveniada cadastrada. Cadastre em Administrativo → Convênio.
              </p>
            )}
          </div>

          {erro && (
            <p className="rounded-lg border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] px-2.5 py-2 text-[11px] font-semibold text-[var(--pp-danger)]">
              {erro}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-[var(--pp-border)] px-4 py-3">
          <button type="button" onClick={onFechar} className="h-11 rounded-lg border border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)]">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!podeConfirmar}
            onClick={confirmar}
            className="btn-verde h-11 rounded-lg text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {salvando ? "Salvando…" : encontrado ? "Vincular cliente" : "Cadastrar e vincular"}
          </button>
        </div>
      </div>
    </div>
  );
}
