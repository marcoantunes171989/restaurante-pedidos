import { Check, Download, Loader2, Volume2 } from "lucide-react";
import { instrucoesInstalacao, tocarSomAlerta } from "../../lib/notificacoes";
import {
  CLASSE_BOTAO_PRINCIPAL,
  CLASSE_LINHA_STATUS,
  OPCOES_DE_PREFERENCIA,
  ROTULO_PERMISSAO,
} from "./textosConfiguracao";

export function Interruptor({ ligado, onToggle, disabled, label }) {
  const classe = ligado ? "pp-notif-toggle is-on" : "pp-notif-toggle ";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={label}
      onClick={onToggle}
      disabled={disabled}
      className={classe}
    >
      <span className="pp-notif-knob" />
    </button>
  );
}

const CLASSE_LINHA_DE_OPCAO = "flex items-center justify-between gap-3 py-3";

function LinhaDeOpcao({ titulo, desc, children: controle }) {
  const descricao = desc && <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{desc}</p>;
  return (
    <div className={CLASSE_LINHA_DE_OPCAO}>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
        {descricao}
      </div>
      <div className="shrink-0">{controle}</div>
    </div>
  );
}

export function MensagemDeResultado({ mensagem }) {
  const ehErro = mensagem.tipo === "erro";
  const classeCor = mensagem.tipo === "ok"
    ? "border-[var(--pp-border)] bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"
    : "border-[var(--pp-border)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]";
  return (
    <div
      role={ehErro ? "alert" : "status"}
      aria-live={ehErro ? "assertive" : "polite"}
      className={`mb-3 rounded-xl border p-3 text-xs font-medium ${classeCor}`}
    >
      {mensagem.texto}
    </div>
  );
}

export function CaixaDeInstalacao({ cap, temPrompt, processando, aoInstalar }) {
  const botaoInstalar = temPrompt && (
    <button
      type="button"
      onClick={aoInstalar}
      disabled={processando}
      className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl btn-petroleo bg-[var(--pp-primary-hover)] text-sm font-semibold text-white transition hover:bg-[var(--pp-primary)] disabled:opacity-40"
    >
      <Download aria-hidden="true" size={15} /> Instalar o Pedido Prime
    </button>
  );
  return (
    <div className="mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-3">
      <p className="text-xs leading-relaxed text-[var(--pp-text-body)]">{instrucoesInstalacao(cap?.so, cap?.navegador)}</p>
      {botaoInstalar}
    </div>
  );
}

const CLASSE_MARCADOR_POR_ESTADO = {
  ok: "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]",
  bloqueado: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]",
};
const CLASSE_MARCADOR_PENDENTE = "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";

export function PassoAPasso({ passos }) {
  return (
    <ol aria-label="Passo a passo" className="mb-3 grid gap-1.5">
      {passos.map(({ id, estado, titulo, detalhe }, posicao) => (
        <li key={id} className="flex items-center gap-2.5 text-xs">
          <span
            aria-hidden="true"
            className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${CLASSE_MARCADOR_POR_ESTADO[estado] ?? CLASSE_MARCADOR_PENDENTE}`}
          >
            {estado === "ok" ? <Check size={12} /> : posicao + 1}
          </span>
          <span className="font-semibold text-[var(--pp-text)]">{titulo}</span>
          <span className="ml-auto text-[var(--pp-text-muted)]">{detalhe}</span>
        </li>
      ))}
    </ol>
  );
}

function LinhaDeStatus({ rotulo, valor, classeValor, estiloValor, primeira }) {
  return (
    <div className={primeira ? CLASSE_LINHA_STATUS : `mt-2 ${CLASSE_LINHA_STATUS}`}>
      <span className="text-[var(--pp-text-muted)]">{rotulo}</span>
      <span className={classeValor} style={estiloValor}>{valor}</span>
    </div>
  );
}

const COR_BOA = "text-[var(--pp-success)]";

// Bloco "só leitura" com o estado atual do aparelho.
export function QuadroDeStatus({ cap, permissao, swAtivo }) {
  const permissaoInfo = ROTULO_PERMISSAO[permissao] || ROTULO_PERMISSAO.default;
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-3.5">
      <LinhaDeStatus
        primeira
        rotulo="Status do app"
        valor={cap?.instalado ? "Instalado" : "Não instalado"}
        classeValor={`font-semibold ${cap?.instalado ? COR_BOA : "text-[var(--pp-text-body)]"}`}
      />
      <LinhaDeStatus
        rotulo="Compatibilidade do dispositivo"
        valor={cap?.suportado ? "Compatível" : "Não compatível"}
        classeValor={`font-semibold ${cap?.suportado ? COR_BOA : "text-[var(--pp-danger)]"}`}
      />
      <LinhaDeStatus rotulo="Permissão atual" valor={permissaoInfo.txt} classeValor="font-semibold" estiloValor={{ color: permissaoInfo.cor }} />
      <LinhaDeStatus
        rotulo="Service Worker"
        valor={swAtivo ? "Ativo" : "Inativo"}
        classeValor={`font-semibold ${swAtivo ? COR_BOA : "text-[var(--pp-warning-text)]"}`}
      />
    </div>
  );
}

function BotaoOuvirSom() {
  return (
    <button
      type="button"
      onClick={() => tocarSomAlerta()}
      aria-label="Ouvir o som do alerta"
      title="Ouvir o som"
      className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"
    >
      <Volume2 aria-hidden="true" size={15} />
    </button>
  );
}

export function ListaDeOpcoes({ inscrito, podeAtivar, processando, prefs, aoAlternarPush, aoSalvarPref }) {
  return (
    <div className="divide-y divide-[var(--pp-border)]">
      <LinhaDeOpcao titulo="Notificações do dispositivo" desc={inscrito ? "Ativas neste aparelho" : "Desativadas neste aparelho"}>
        <Interruptor
          ligado={inscrito}
          onToggle={aoAlternarPush}
          disabled={processando || (!inscrito && !podeAtivar)}
          label="Notificações do dispositivo"
        />
      </LinhaDeOpcao>
      {OPCOES_DE_PREFERENCIA.map(({ campo, titulo, desc }) => {
        const interruptor = (
          <Interruptor ligado={!!prefs?.[campo]} onToggle={() => aoSalvarPref(campo, !prefs?.[campo])} disabled={processando} label={titulo} />
        );
        return (
          <LinhaDeOpcao key={campo} titulo={titulo} desc={desc}>
            {campo === "som" ? (
              <div className="flex items-center gap-2">
                {prefs?.som && <BotaoOuvirSom />}
                {interruptor}
              </div>
            ) : interruptor}
          </LinhaDeOpcao>
        );
      })}
    </div>
  );
}

function Girando({ ativo }) {
  return ativo ? <Loader2 aria-hidden="true" size={15} className="animate-spin" /> : null;
}

function ConfirmacaoDeRemocao({ processando, removendo, aoCancelar, aoRemover }) {
  return (
    <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
      <button
        onClick={aoCancelar}
        type="button"
        disabled={processando}
        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[var(--pp-bg)] disabled:opacity-40">Cancelar</button>
      <button
        onClick={aoRemover}
        type="button"
        disabled={processando}
        aria-busy={removendo}
        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--pp-danger)] text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
      >
        <Girando ativo={removendo} />
        {removendo ? "Removendo…" : "Confirmar remoção"}
      </button>
    </div>
  );
}

export function BotoesDeAcao({ confirmandoRemocao, processando, inscrito, acaoEmAndamento, aoTestar, aoPedirRemocao, aoCancelarRemocao, aoRemover }) {
  if (confirmandoRemocao) {
    return (
      <ConfirmacaoDeRemocao
        processando={processando}
        removendo={acaoEmAndamento === "remover"}
        aoCancelar={aoCancelarRemocao}
        aoRemover={aoRemover}
      />
    );
  }
  const testando = acaoEmAndamento === "teste";
  const travado = processando || !inscrito;
  return (
    <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
      <button onClick={aoTestar} type="button" disabled={travado} aria-busy={testando} className={CLASSE_BOTAO_PRINCIPAL}>
        <Girando ativo={testando} />
        {testando ? "Enviando teste…" : "Enviar notificação de teste"}
      </button>
      <button
        onClick={aoPedirRemocao}
        type="button"
        disabled={travado}
        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[#DC2626]/30 bg-[var(--pp-surface)] text-sm font-semibold text-[var(--pp-danger)] transition hover:bg-[var(--pp-danger-soft)] disabled:opacity-40">Remover este dispositivo</button>
    </div>
  );
}
