import { BadgeCheck, Gift, Search, UserPlus } from "lucide-react";
import { Janela } from "../../components/caixa/ui.jsx";
import { CAMPO, ROTULO, botao } from "../../components/caixa/estilos.js";
import { useIdentificacaoCliente } from "./useIdentificacaoCliente";

const CLASSE = {
  rotulo: ROTULO,
  telefone: `${CAMPO} !pl-9 tabular-nums`,
  nome: CAMPO,
  achou: "flex items-center gap-1.5 rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-3 py-2 text-xs font-semibold text-[var(--pp-success-text)]",
  semCadastro: "flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-xs font-semibold text-[#1F2933]",
};
const ICONE_DA_BUSCA = "pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]";
const ICONE_NO_AVISO = "shrink-0";
const NOTA_DE_PONTOS = "flex items-center gap-1.5 text-xs font-semibold text-[var(--pp-text-muted)]";
const CORPO_DO_FORMULARIO = "space-y-3";

function CampoTelefone({ valor, aoDigitar }) {
  return (
    <div>
      <label htmlFor="pdv-cli-telefone" className={CLASSE.rotulo}>Telefone (WhatsApp)</label>
      <div className="relative">
        <Search size={14} className={ICONE_DA_BUSCA} aria-hidden="true" />
        <input id="pdv-cli-telefone" inputMode="numeric" autoFocus value={valor}
          onChange={(evento) => aoDigitar(evento.target.value)}
          placeholder="(11) 90000-0000" className={CLASSE.telefone} />
      </div>
    </div>
  );
}

function CampoNome({ valor, aoDigitar }) {
  return (
    <div>
      <label htmlFor="pdv-cli-nome" className={CLASSE.rotulo}>Nome</label>
      <input id="pdv-cli-nome" value={valor} onChange={(evento) => aoDigitar(evento.target.value)}
        placeholder="Nome do cliente" className={CLASSE.nome} />
    </div>
  );
}

function AvisoCadastro({ encontrado }) {
  if (!encontrado) {
    return (
      <p className={CLASSE.semCadastro}>
        <UserPlus size={14} className={ICONE_NO_AVISO} aria-hidden="true" />Telefone sem cadastro — será cadastrado ao confirmar.
      </p>
    );
  }
  const pontos = encontrado.pontos ?? null;
  return (
    <p className={CLASSE.achou}>
      <BadgeCheck size={14} className={ICONE_NO_AVISO} aria-hidden="true" />Cliente já cadastrado{encontrado.nome ? ` · ${encontrado.nome}` : ""}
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
    <p className={NOTA_DE_PONTOS}>
      <Gift size={12} className={ICONE_NO_AVISO} aria-hidden="true" />{pontosPorReal} pontos equivalem a R$ 1,00 em pagamentos futuros.
    </p>
  );
}

/** Campos do formulário e, quando há telefone suficiente, o aviso de cadastro encontrado. */
function CorpoDoFormulario({ ident, pontosPorReal }) {
  return (
    <div className={CORPO_DO_FORMULARIO}>
      <CampoTelefone valor={ident.telefone} aoDigitar={ident.digitarTelefone} />
      <CampoNome valor={ident.nome} aoDigitar={ident.digitarNome} />
      {ident.buscaAtiva && <AvisoCadastro encontrado={ident.cadastro} />}
      <NotaDosPontos pontosPorReal={pontosPorReal} />
    </div>
  );
}

// Janela de identificação do cliente na hora de pagar. O telefone funciona como chave:
// ao digitar, a base da loja é consultada e o caixa é avisado quando o cadastro já existe,
// evitando recadastrar. Sem identificação não há acúmulo de pontos.
export default function ModalIdentificarCliente(props) {
  const { onConfirmar, onFechar, clientes = [], telefoneInicial = "", nomeInicial = "", pontosPorReal = 100, salvando = false } = props;
  const ident = useIdentificacaoCliente({ clientes, telefoneInicial, nomeInicial, salvando, onConfirmar });
  const rotuloConfirmar = textoConfirmar(salvando, ident.cadastro);

  return (
    <Janela titulo="Identificar cliente" camada="z-[118]" fecharNoFundo={false} onFechar={onFechar}
      subtitulo="Cliente identificado acumula pontos nesta compra e pode usá-los nas próximas."
      rodape={(
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className={botao("secundario")}>Cancelar</button>
          <button type="button" disabled={!ident.podeConfirmar} onClick={ident.confirmar} className="btn-verde min-h-11 rounded-xl text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{rotuloConfirmar}</button>
        </div>
      )}>
      <CorpoDoFormulario ident={ident} pontosPorReal={pontosPorReal} />
    </Janela>
  );
}
