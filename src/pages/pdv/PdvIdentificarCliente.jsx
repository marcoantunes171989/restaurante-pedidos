import { BadgeCheck, Gift, Search, UserPlus, X } from "lucide-react";
import { useIdentificacaoCliente } from "./useIdentificacaoCliente";

// Classes de cada parte da janela; ficam como strings inteiras porque a ordem das classes aparece no HTML.
const CLASSE = {
  caixa: "w-full max-w-md overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] shadow-2xl sm:rounded-2xl",
  topo: "flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3",
  fechar: "grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]",
  rotulo: "mb-1 block text-[11px] font-semibold text-[var(--pp-text-body)]",
  telefone: "h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-3 text-[14px] font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]",
  nome: "h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-[14px] font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]",
  achou: "flex items-center gap-1.5 rounded-lg border border-[#BFE3CB] bg-[#F2FBF5] px-2.5 py-2 text-[11px] font-semibold text-[#1F7A3D]",
  semCadastro: "flex items-center gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 py-2 text-[11px] font-semibold text-[var(--pp-text-body)]",
  rodape: "grid grid-cols-2 gap-2 border-t border-[var(--pp-border)] px-4 py-3",
  cancelar: "h-11 rounded-lg border border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)]",
  confirmar: "btn-verde h-11 rounded-lg text-[12px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50",
};

function Cabecalho({ onFechar }) {
  return (
    <div className={CLASSE.topo}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-[var(--pp-text)]">Identificar cliente</h2>
        <p className="mt-0.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">
          Cliente identificado acumula pontos nesta compra e pode usá-los nas próximas.
        </p>
      </div>
      <button type="button" onClick={onFechar} aria-label="Fechar" className={CLASSE.fechar}>
        <X size={16} />
      </button>
    </div>
  );
}

function CampoTelefone({ valor, aoDigitar }) {
  return (
    <div>
      <label htmlFor="pdv-cli-telefone" className={CLASSE.rotulo}>Telefone (WhatsApp)</label>
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
        <input
          id="pdv-cli-telefone"
          inputMode="numeric"
          autoFocus
          value={valor}
          onChange={(evento) => aoDigitar(evento.target.value)}
          placeholder="(11) 90000-0000"
          className={CLASSE.telefone}
        />
      </div>
    </div>
  );
}

function CampoNome({ valor, aoDigitar }) {
  return (
    <div>
      <label htmlFor="pdv-cli-nome" className={CLASSE.rotulo}>Nome</label>
      <input
        id="pdv-cli-nome"
        value={valor}
        onChange={(evento) => aoDigitar(evento.target.value)}
        placeholder="Nome do cliente"
        className={CLASSE.nome}
      />
    </div>
  );
}

function AvisoCadastro({ encontrado }) {
  if (!encontrado) {
    return (
      <p className={CLASSE.semCadastro}>
        <UserPlus size={14} className="shrink-0" aria-hidden="true" />
        Telefone sem cadastro — será cadastrado ao confirmar.
      </p>
    );
  }
  const pontos = encontrado.pontos ?? null;
  return (
    <p className={CLASSE.achou}>
      <BadgeCheck size={14} className="shrink-0" aria-hidden="true" />
      Cliente já cadastrado{encontrado.nome ? ` · ${encontrado.nome}` : ""}
      {pontos != null && pontos > 0 && (
        <span className="ml-auto shrink-0 tabular-nums">{pontos} pts</span>
      )}
    </p>
  );
}

function textoConfirmar(salvando, encontrado) {
  if (salvando) return "Salvando…";
  return encontrado ? "Usar este cliente" : "Cadastrar cliente";
}

function NotaDosPontos({ pontosPorReal }) {
  return (
    <p className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">
      <Gift size={12} className="shrink-0" aria-hidden="true" />
      {pontosPorReal} pontos equivalem a R$ 1,00 em pagamentos futuros.
    </p>
  );
}

function Rodape({ onFechar, podeConfirmar, onConfirmar, rotuloConfirmar }) {
  return (
    <div className={CLASSE.rodape}>
      <button type="button" onClick={onFechar} className={CLASSE.cancelar}>
        Cancelar
      </button>
      <button type="button" disabled={!podeConfirmar} onClick={onConfirmar} className={CLASSE.confirmar}>
        {rotuloConfirmar}
      </button>
    </div>
  );
}

/** Fundo escuro que cobre o PDV e centraliza (no celular, encosta embaixo) a caixa de diálogo. */
function FundoDaJanela({ children }) {
  return (
    <div className="fixed inset-0 z-[118] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Identificar cliente"
        className={CLASSE.caixa}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {children}
      </div>
    </div>
  );
}

/** Campos do formulário e, quando há telefone suficiente, o aviso de cadastro encontrado. */
function CorpoDoFormulario({ ident, pontosPorReal }) {
  return (
    <div className="space-y-3 px-4 py-3">
      <CampoTelefone valor={ident.telefone} aoDigitar={ident.digitarTelefone} />
      <CampoNome valor={ident.nome} aoDigitar={ident.digitarNome} />
      {ident.buscaAtiva && <AvisoCadastro encontrado={ident.cadastro} />}
      <NotaDosPontos pontosPorReal={pontosPorReal} />
    </div>
  );
}

/**
 * Janela de identificação do cliente na hora de pagar. O telefone funciona como chave:
 * ao digitar, a base da loja é consultada e o caixa é avisado quando o cadastro já existe,
 * evitando recadastrar. Sem identificação não há acúmulo de pontos.
 */
export default function ModalIdentificarCliente(props) {
  const { onConfirmar, onFechar, clientes = [], telefoneInicial = "", nomeInicial = "", pontosPorReal = 100, salvando = false } = props;
  const ident = useIdentificacaoCliente({ clientes, telefoneInicial, nomeInicial, salvando, onConfirmar });
  const rotuloConfirmar = textoConfirmar(salvando, ident.cadastro);

  return (
    <FundoDaJanela>
      <Cabecalho onFechar={onFechar} />
      <CorpoDoFormulario ident={ident} pontosPorReal={pontosPorReal} />
      <Rodape
        onFechar={onFechar}
        podeConfirmar={ident.podeConfirmar}
        onConfirmar={ident.confirmar}
        rotuloConfirmar={rotuloConfirmar}
      />
    </FundoDaJanela>
  );
}
