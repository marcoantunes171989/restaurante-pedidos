import { useMemo, useState } from "react";
import { BadgeCheck, Building2, Search, UserPlus } from "lucide-react";
import { mascaraTelefone as formatarTelefone } from "../../lib/masks";
import { Janela } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";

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
    <Janela titulo="Cliente do convênio" ariaLabel="Vincular cliente ao convênio" camada="z-[119]" fecharNoFundo={false} onFechar={onFechar}
      subtitulo="Convênio exige cliente cadastrado e vinculado a uma empresa."
      rodape={(
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className={botao("secundario")}>Cancelar</button>
          <button type="button" disabled={!podeConfirmar} onClick={confirmar} className="btn-verde min-h-11 rounded-xl text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {salvando ? "Salvando…" : encontrado ? "Vincular cliente" : "Cadastrar e vincular"}
          </button>
        </div>
      )}>
      <div className="space-y-3">
          <div>
            <label htmlFor="pdv-conv-telefone" className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]">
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
                className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pdv-conv-nome" className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]">Nome</label>
            <input
              id="pdv-conv-nome"
              value={nomeEfetivo}
              onChange={(e) => { setTocouNome(true); setNome(e.target.value); }}
              placeholder="Nome do cliente"
              className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
            />
          </div>

          <div>
            <label htmlFor="pdv-conv-documento" className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]">CPF (opcional)</label>
            <input
              id="pdv-conv-documento"
              inputMode="numeric"
              value={documento}
              onChange={(e) => setDocumento(e.target.value.replace(/\D/g, "").slice(0, 14))}
              placeholder="Só números"
              className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
            />
          </div>

          {digitos.length >= 10 && (
            encontrado ? (
              <p className="flex items-center gap-1.5 rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-2.5 py-2 text-xs font-semibold text-[var(--pp-success-text)]">
                <BadgeCheck size={14} className="shrink-0" aria-hidden="true" />
                Cliente já cadastrado{encontrado.nome ? ` · ${encontrado.nome}` : ""}
                {jaVinculada && <span className="ml-auto shrink-0">já é {jaVinculada.nomeFantasia || jaVinculada.razaoSocial}</span>}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 py-2 text-xs font-semibold text-[var(--pp-text-body)]">
                <UserPlus size={14} className="shrink-0" aria-hidden="true" />
                Telefone sem cadastro — será cadastrado ao confirmar.
              </p>
            )
          )}

          <div>
            <label htmlFor="pdv-conv-empresa" className="mb-1 block text-xs font-semibold text-[var(--pp-text-body)]">
              Empresa conveniada
            </label>
            <div className="relative">
              <Building2 size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
              <select
                id="pdv-conv-empresa"
                value={empresaId}
                onChange={(e) => setEmpresaId(e.target.value)}
                className="h-11 w-full appearance-none rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-3 text-[14px] font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
              >
                <option value="">Selecione…</option>
                {empresasAtivas.map((e) => (
                  <option key={e.id} value={e.id}>{e.nomeFantasia || e.razaoSocial}</option>
                ))}
              </select>
            </div>
            {empresasAtivas.length === 0 && (
              <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]">
                Nenhuma empresa conveniada cadastrada. Cadastre em Administrativo → Convênio.
              </p>
            )}
          </div>

          {erro && (
            <p className="rounded-xl border border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)] px-2.5 py-2 text-xs font-semibold text-[var(--pp-danger-text)]">
              {erro}
            </p>
          )}
      </div>
    </Janela>
  );
}
