// Pacotes externos
import {
  BadgeCheck,
  Gift,
  SplitSquareHorizontal,
  UserPlus,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";

// Módulos do PDV
import {
  formatCurrency,
  numeroParaMoeda,
  rotuloFormaCurto,
} from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";

// ════════════════════════════════════════════════════════════════════════
//  Receber pagamento (passo 1 do fechamento) — mockup do usuário, 04/12/2026.
//  Substitui o antigo PdvPaymentPanel (coluna estreita + teclado numérico):
//  decisão explícita do usuário foi ir 100% pelo mockup, trocando o teclado
//  por um campo de valor comum — "Lançar" chama o MESMO onConfirmar de
//  sempre (registrarPagamentoParcial), só muda como o valor chega até ele
//  (tecladoDefinir, que aplica a mesma trava de teto que o teclado antigo).
// ════════════════════════════════════════════════════════════════════════

const ehFormaEscolhida = (forma, escolhida) => !!escolhida && (escolhida.id === forma.id || escolhida.nome === forma.nome);

function BotaoDividir({ aoClicar, desabilitado }) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      disabled={desabilitado}
      className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
    >
      <SplitSquareHorizontal size={14} aria-hidden="true" /> Dividir conta <kbd className="hidden rounded bg-black/20 px-1.5 sm:inline py-0.5 text-[10px]">F8</kbd>
    </button>
  );
}

const FORMA_MARCADA = "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white";
const FORMA_LIVRE = "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[var(--pp-primary)]";
const NUMERO_MARCADO = "bg-[#F38525] text-[#012E46]";
const NUMERO_LIVRE = "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";

function BotaoForma({ forma, posicao, marcada, aoEscolher }) {
  return (
    <button
      type="button"
      onClick={() => aoEscolher?.(forma)}
      aria-pressed={marcada}
      className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 text-left text-[13px] font-semibold transition ${marcada ? FORMA_MARCADA : FORMA_LIVRE}`}
    >
      {/* Número vem de ::before (CSS), não de um nó de texto — senão o
          nome do botão deixa de bater exatamente com forma.nome (ex.:
          testes que clicam o botão pelo texto "Dinheiro" puro). */}
      <span
        aria-hidden="true"
        data-num={posicao}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold before:content-[attr(data-num)] ${marcada ? NUMERO_MARCADO : NUMERO_LIVRE}`}
      />
      {rotuloFormaCurto(forma.nome)}
    </button>
  );
}

function LinhaPagamento({ pagamento: p, aoEstornar }) {
  return (
    <li className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] pb-1.5 last:border-0 last:pb-0">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text)]">
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#F2FBF5] text-[#1F7A3D]">✓</span>
          {rotuloFormaCurto(p.forma)}
        </span>
        {p.pagador && (
          <span className="block break-words pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pagador}</span>
        )}
        {p.pontos && p.pontosQtd > 0 && (
          <span className="block pl-6 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pontosQtd} pts</span>
        )}
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
      <button
        type="button"
        onClick={() => aoEstornar?.(p.id)}
        className="shrink-0 text-xs font-semibold text-[var(--pp-text-muted)] underline"
      >
        estornar
      </button>
    </li>
  );
}

/** Faixa com os três valores da conta: total, já pago e o que falta. */
function ResumoDaConta({ totalCobrar, recebido, restante, quitado }) {
  const percentualPago = totalCobrar > 0 ? Math.min(100, Math.round((recebido / totalCobrar) * 100)) : 0;
  return (
    <>
      {/* Uma faixa só: total · já pago · falta. */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
          <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Total da conta</p>
          <p className="text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(totalCobrar)}</p>
        </div>
        <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
          <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Já pago</p>
          <p className="text-base font-semibold tabular-nums text-[#1F7A3D]">{formatCurrency(recebido)}</p>
        </div>
        <div className="rounded-xl bg-[var(--pp-primary-text)] px-3 py-2">
          <p className="text-[11px] font-semibold text-[#F38525]">{quitado ? "Conta quitada" : "Falta pagar"}</p>
          <p className="text-base font-semibold tabular-nums text-white">{formatCurrency(restante)}</p>
        </div>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--pp-border)]">
        <div className="h-full rounded-full bg-[#1F7A3D] transition-all" style={{ width: `${percentualPago}%` }} />
      </div>
    </>
  );
}

/** Botão do cliente, pontos que a compra rende e mensagem de situação do cliente. */
function LinhaDoCliente({
  cliente, saldoPontos, pontosGanhar, fidelidadeAtiva, mensagemCliente,
  onIdentificarCliente, onResolverConvenio,
}) {
  if (!onIdentificarCliente && !mensagemCliente) return null;
  const identificado = !!(cliente?.nome || cliente?.telefone);
  const estiloBotao = identificado
    ? "border-[#BFE3CB] bg-[#F2FBF5] text-[#1F7A3D]"
    : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]";
  const IconeCliente = identificado ? BadgeCheck : UserPlus;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {onIdentificarCliente && (
        <button
          type="button"
          onClick={onIdentificarCliente}
          className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${estiloBotao}`}
        >
          <IconeCliente size={14} aria-hidden="true" />
          {identificado ? (cliente.nome || cliente.telefone) : "Identificar cliente"}
          {identificado && saldoPontos > 0 && <span className="font-semibold">· {saldoPontos} pts</span>}
        </button>
      )}
      {fidelidadeAtiva && pontosGanhar > 0 && (
        <span className="flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]">
          <Gift size={13} aria-hidden="true" /> Ganha {pontosGanhar} {pontosGanhar === 1 ? "ponto" : "pontos"}
        </span>
      )}
      {mensagemCliente && (
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${mensagemCliente.tom || "text-[var(--pp-text-muted)]"}`}>
          {mensagemCliente.texto}
          {mensagemCliente.acao === "convenio" && onResolverConvenio && (
            <button type="button" onClick={onResolverConvenio} className="rounded-md border border-current px-1.5 py-0.5 text-[10px] font-semibold">
              Cadastrar/vincular
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** Grade com as formas de pagamento ativas, numeradas para os atalhos 1–9. */
function GradeDeFormas({ formas, formaSelecionada, onSelecionarForma }) {
  return (
    <div>
      <h3 className="sr-only">Forma de pagamento</h3>
      {formas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--pp-border)] bg-white px-3 py-4 text-center text-sm font-semibold text-[var(--pp-text-muted)]">
          Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(112px,1fr))]">
          {formas.map((forma, indice) => (
            <BotaoForma
              key={forma.id ?? forma.nome}
              aoEscolher={onSelecionarForma}
              forma={forma}
              marcada={ehFormaEscolhida(forma, formaSelecionada)}
              posicao={indice + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const VALORES_RAPIDOS = [50, 100, 200];

/** Campo do valor, botão Lançar e atalhos de valor. Não leva foco automático (ver nota no componente principal). */
function FormularioDeValor({
  formaLabel, bufferEntrada, restante, confirmarDesabilitado, onDefinirValor, onValorTotal, onConfirmar,
}) {
  const valorNoCampo = Number(bufferEntrada || 0) / 100;
  const lancar = (evento) => {
    evento?.preventDefault();
    onConfirmar?.();
  };
  return (
    <form onSubmit={lancar}>
      <h3 className="sr-only">Valor a pagar</h3>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1 rounded-lg border-2 border-[var(--pp-primary-text)] bg-white px-3 py-1.5">
          <span className="block text-xs font-semibold text-[var(--pp-text-muted)]">
            {formaLabel ? `Valor recebido em ${formaLabel}` : "Escolha a forma de pagamento acima"}
          </span>
          <input
            value={valorNoCampo === 0 ? "" : numeroParaMoeda(valorNoCampo)}
            onChange={(evento) => onDefinirValor?.(evento.target.value)}
            inputMode="numeric"
            placeholder="0,00"
            aria-label="Valor a pagar"
            data-testid="receber-pagamento-valor"
            className="w-full bg-transparent text-xl font-semibold tabular-nums text-[var(--pp-text)] outline-none"
          />
        </label>
        <button
          type="submit"
          disabled={confirmarDesabilitado}
          data-testid="receber-pagamento-lancar"
          style={{ backgroundColor: "#F38525" }}
          className="flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-6 text-sm font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Lançar <kbd className="hidden rounded bg-black/10 px-1.5 sm:inline py-0.5 text-[10px] font-semibold">Enter</kbd>
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {restante > 0.001 && (
          <ChipValor onClick={onValorTotal}>Valor que falta</ChipValor>
        )}
        {VALORES_RAPIDOS.map((reais) => (
          <ChipValor key={reais} onClick={() => onDefinirValor?.(String(Math.round(reais * 100)))}>{`R$ ${reais}`}</ChipValor>
        ))}
      </div>
    </form>
  );
}

/** Coluna da direita: pagamentos lançados, CPF da nota e botões de encerrar. */
function ColunaDeFechamento({
  pagamentos, emiteNota, cpfNota, finalizarDesabilitado,
  onRemoverPagamento, onCpfChange, onFinalizar, onDeixarEmAberto, onImprimirPreConta,
}) {
  return (
    <div className="w-full shrink-0 space-y-2 lg:w-[340px]">
      <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
        <h3 className="mb-1 text-[12px] font-semibold text-[var(--pp-text-muted)]">
          Pagamentos lançados {pagamentos.length > 0 && <span className="text-[var(--pp-text-body)]">({pagamentos.length})</span>}
        </h3>
        {pagamentos.length === 0 ? (
          <p className="text-xs font-semibold text-[var(--pp-text-muted)]">
            Nenhum pagamento ainda.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {pagamentos.map((p) => <LinhaPagamento key={p.id} pagamento={p} aoEstornar={onRemoverPagamento} />)}
          </ul>
        )}
      </div>

      {emiteNota && (
        <CampoDocumentoFiscal
          label="CPF/CNPJ na NFC-e (opcional)"
          labelClassName="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]"
          testId="campo-cpf-nota"
          value={cpfNota}
          onChange={onCpfChange}
          className="min-h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
        />
      )}

      <button
        type="button"
        onClick={onFinalizar}
        disabled={finalizarDesabilitado}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-muted)] transition enabled:bg-[var(--pp-primary-text)] enabled:text-white disabled:cursor-not-allowed"
      >
        Finalizar
      </button>
      {typeof onDeixarEmAberto === "function" && (
        <button
          type="button"
          onClick={onDeixarEmAberto}
          data-testid="guardar-parcial"
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pp-primary-text)] text-sm font-semibold text-[var(--pp-primary-text)]"
        >
          Guardar pagamento e manter a mesa aberta
        </button>
      )}
      {typeof onImprimirPreConta === "function" && (
        <button
          type="button"
          onClick={onImprimirPreConta}
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pp-primary-text)] text-sm font-semibold text-[var(--pp-primary-text)]"
        >
          Imprimir pré-conta <kbd className="hidden rounded bg-[var(--pp-bg)] px-1.5 sm:inline py-0.5 text-[10px] font-semibold">F10</kbd>
        </button>
      )}
    </div>
  );
}

/** Aviso do troco que o caixa precisa devolver. */
function AvisoDeTroco({ troco }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2">
      <span className="text-sm font-semibold text-[#8A5200]">Troco a devolver</span>
      <span className="text-xl font-semibold tabular-nums text-[#8A5200]">{formatCurrency(troco)}</span>
    </div>
  );
}

export default function PdvReceberPagamento({
  mesa = "",
  operadorNome = "",
  caixaNumero = "",
  totalCobrar = 0,
  recebido = 0,
  restante = 0,
  troco = 0,
  permiteTroco = false,
  bufferEntrada = "",
  formasPagamento = [],
  formaSelecionada,
  pagamentos = [],
  cliente = null,
  saldoPontos = 0,
  pontosGanhar = 0,
  fidelidadeAtiva = false,
  mensagemCliente = null,
  seloFiscal = null,
  cpfNota = "",
  emiteNota = false,
  confirmarDesabilitado = false,
  dividirDesabilitado = false,
  finalizarDesabilitado = false,
  onVoltar,
  onSelecionarForma,
  onRemoverPagamento,
  onDividir,
  onIdentificarCliente,
  onResolverConvenio,
  onDefinirValor,
  onValorTotal,
  onConfirmar,
  onCpfChange,
  onFinalizar,
  onImprimirPreConta,
  onDeixarEmAberto,
}) {
  const formasAtivas = formasPagamento.filter((forma) => forma.active !== false && (forma.nome || "").trim());
  const formaLabel = formaSelecionada?.nome ? rotuloFormaCurto(formaSelecionada.nome) : "";
  const quitado = restante <= 0.001 && totalCobrar > 0;

  // Sem foco automático no campo de propósito: a tela abre com o atalho 1–9 (escolher a
  // forma pela posição, seção 4.2 da V3) pronto para uso. Com o campo já focado, digitar
  // "1".."9" iria direto para o valor em vez de selecionar a forma.
  const aoTeclar = (evento) => {
    if (evento.key !== "Escape") return;
    evento.stopPropagation();
    onVoltar?.();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pp-bg)]" onKeyDown={aoTeclar}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--pp-primary-text)] px-3 py-2 text-white sm:px-4">
        <button
          type="button"
          onClick={onVoltar}
          data-testid="receber-pagamento-voltar"
          className="flex min-h-9 items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold"
        >
          ← Voltar <kbd className="hidden rounded bg-black/20 px-1.5 sm:inline py-0.5 text-[10px]">Esc</kbd>
        </button>
        <h2 className="min-w-0 truncate text-sm font-semibold sm:text-base">
          Receber pagamento{mesa ? ` · ${mesa}` : ""}
        </h2>
        <div className="flex items-center gap-3">
          {typeof onDividir === "function" && <BotaoDividir aoClicar={onDividir} desabilitado={dividirDesabilitado} />}
          {(operadorNome || caixaNumero) && (
            <p className="hidden text-xs font-semibold text-white/80 sm:block">
              Operador: <b className="text-white">{operadorNome}</b>{caixaNumero ? ` · Caixa ${caixaNumero}` : ""}
            </p>
          )}
        </div>
      </div>

      <PdvSeloFiscal selo={seloFiscal} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3 p-3 sm:p-4 lg:flex-row">
          <div className="min-w-0 flex-1 space-y-2">
            <ResumoDaConta totalCobrar={totalCobrar} recebido={recebido} restante={restante} quitado={quitado} />
            <LinhaDoCliente
              cliente={cliente}
              saldoPontos={saldoPontos}
              pontosGanhar={pontosGanhar}
              fidelidadeAtiva={fidelidadeAtiva}
              mensagemCliente={mensagemCliente}
              onIdentificarCliente={onIdentificarCliente}
              onResolverConvenio={onResolverConvenio}
            />
            <GradeDeFormas formas={formasAtivas} formaSelecionada={formaSelecionada} onSelecionarForma={onSelecionarForma} />
            <FormularioDeValor
              formaLabel={formaLabel}
              bufferEntrada={bufferEntrada}
              restante={restante}
              confirmarDesabilitado={confirmarDesabilitado}
              onDefinirValor={onDefinirValor}
              onValorTotal={onValorTotal}
              onConfirmar={onConfirmar}
            />
            {permiteTroco && troco > 0 && <AvisoDeTroco troco={troco} />}
          </div>

          <ColunaDeFechamento
            pagamentos={pagamentos}
            emiteNota={emiteNota}
            cpfNota={cpfNota}
            finalizarDesabilitado={finalizarDesabilitado}
            onRemoverPagamento={onRemoverPagamento}
            onCpfChange={onCpfChange}
            onFinalizar={onFinalizar}
            onDeixarEmAberto={onDeixarEmAberto}
            onImprimirPreConta={onImprimirPreConta}
          />
        </div>
      </div>
    </div>
  );
}

function ChipValor({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="min-h-9 rounded-full border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text-body)]">
      {children}
    </button>
  );
}
