// ════════════════════════════════════════════════════════════
//  Peças do caixa: o mesmo visual em todas as telas e janelas
//  (skill padrao-pedido-prime e docs/dev/tipografia.md).
//  Só apresentação: nenhuma regra, conta ou acesso a dado.
// ════════════════════════════════════════════════════════════
import { useLayoutEffect, useRef } from "react";
import ModalCentral from "../ModalCentral.jsx";
import { CARTAO, chip, FOCO } from "./estilos.js";

export function Tecla({ children, clara = false, className = "" }) {
  return <kbd className={`rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums ${clara ? "bg-white/20" : "bg-black/10"} ${className}`}>{children}</kbd>;
}

export function Cartao({ titulo, apoio, acoes, className = "", children, ...resto }) {
  return (
    <section className={`${CARTAO} ${className}`} {...resto}>
      {(titulo || acoes) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 flex-[1_1_10rem] text-xs font-semibold text-[var(--pp-text-muted)]">
            {titulo}{apoio ? <span className="font-normal"> · {apoio}</span> : null}
          </h3>
          {acoes}
        </div>
      )}
      {children}
    </section>
  );
}

/** Número com rótulo, em quadro cinza (gaveta, movimentos de hoje, totais). */
export function Indicador({ rotulo, valor, apoio, className = "", ...resto }) {
  return (
    <div className={`rounded-xl bg-[#F7F9FA] px-3 py-2.5 ${className}`} {...resto}>
      <p className="text-xs font-medium text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className="mt-0.5 pp-cabe text-base font-semibold tabular-nums text-[#012E46]">{valor}</p>
      {apoio && <p className="text-xs text-[var(--pp-text-muted)]">{apoio}</p>}
    </div>
  );
}

export function LinhaResumo({ rotulo, valor, destaque = false, ...resto }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <span className="min-w-0 text-[var(--pp-text-body)]">{rotulo}</span>
      <span className={`shrink-0 font-semibold tabular-nums ${destaque ? "text-[var(--pp-laranja-texto,#A84A05)]" : "text-[var(--pp-text)]"}`} {...resto}>{valor}</span>
    </div>
  );
}

/** Total em destaque: o número que o operador confere antes de confirmar. */
export function Total({ rotulo, valor, className = "", ...resto }) {
  return (
    <div className={`flex items-end justify-between gap-3 rounded-xl bg-[#EEF4F7] px-3 py-2.5 ${className}`}>
      <span className="text-[13px] font-semibold text-[#012E46]">{rotulo}</span>
      <span className="text-2xl font-semibold tabular-nums text-[#012E46]" {...resto}>{valor}</span>
    </div>
  );
}

const AVISOS = {
  info: "border-[var(--pp-border)] bg-[#F7F9FA] text-[#012E46]",
  alerta: "border-[#F5DFA3] bg-[#FFFBEB] text-[#6B4200]",
  erro: "border-[#F5C2C0] bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]",
  ok: "border-[#BBE5C8] bg-[#ECF8F0] text-[var(--pp-success)]",
};
export function Aviso({ tipo = "info", icone = null, className = "", children, ...resto }) {
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-semibold ${AVISOS[tipo]} ${className}`} {...resto}>
      {icone}
      <p className="min-w-0">{children}</p>
    </div>
  );
}

/** Janela do caixa: ModalCentral com o título, a tecla e o rodapé no mesmo lugar em todas. */
export function Janela({ tecla, titulo, ariaLabel, camada = "z-[120]", tamanho = "md", badges, children, ...resto }) {
  return (
    <ModalCentral
      ariaLabel={ariaLabel || (typeof titulo === "string" ? titulo : undefined)}
      titulo={titulo}
      camada={camada}
      tamanho={tamanho}
      badges={<>{tecla && <kbd className="hidden rounded-md bg-[#012E46] px-2 py-0.5 text-xs font-semibold text-white sm:inline">{tecla}</kbd>}{badges}</>}
      {...resto}
    >
      {children}
    </ModalCentral>
  );
}

/** Tela cheia do caixa (fechamento, pesagem, nova venda): barra petróleo e corpo com rolagem própria. */
export function BarraDeTela({ titulo, tecla, selo, apoio, children }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 bg-[#012E46] px-3 py-2 text-white sm:px-5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h1 className="pp-titulo-barra pp-cabe text-[15px] font-semibold">{titulo}</h1>
        {tecla && <Tecla clara>{tecla}</Tecla>}
        {selo}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {apoio && <p className="hidden text-xs text-white/75 sm:block">{apoio}</p>}
        {children}
      </div>
    </header>
  );
}

/** Quanto falta, em destaque, com o total e o já pago ao lado. Os valores chegam formatados. */
export function ResumoDaConta({ rotuloFalta = "Falta pagar", rotuloQuitada = "Conta quitada", rotuloPago = "Já pago", falta, total, pago, percentual = 0, quitado = false, className = "" }) {
  return (
    <section aria-label="Resumo da conta" className={`shrink-0 overflow-hidden rounded-xl text-white ${quitado ? "bg-[var(--pp-success)]" : "bg-[#012E46]"} ${className}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-3 py-2.5 sm:px-4">
        <div aria-live="polite">
          <p className={`text-[13px] font-semibold ${quitado ? "text-white" : "text-[#F38525]"}`}>{quitado ? rotuloQuitada : rotuloFalta}</p>
          <p className="text-3xl font-semibold tabular-nums">{falta}</p>
        </div>
        <dl className="min-w-[10.5rem] flex-1 whitespace-nowrap space-y-0.5 text-[13px] sm:max-w-[13rem]">
          <div className="flex justify-between gap-3"><dt className="text-white/75">Total da conta</dt><dd className="font-semibold tabular-nums">{total}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-white/75">{rotuloPago}</dt><dd className="font-semibold tabular-nums">{pago}</dd></div>
        </dl>
      </div>
      <div className="h-1 bg-white/20" aria-hidden="true">
        <div className="h-full bg-[#F38525] transition-all" style={{ width: `${percentual}%` }} />
      </div>
    </section>
  );
}

/** Troco em destaque: o dinheiro que volta para o cliente. */
export function Troco({ rotulo = "Troco a devolver", valor, className = "", ...resto }) {
  return (
    <div className={`flex shrink-0 flex-wrap items-center justify-between gap-x-3 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2 text-[#6B4200] ${className}`} {...resto}>
      <span className="text-sm font-semibold">{rotulo}</span>
      <span className="text-3xl font-semibold tabular-nums">{valor}</span>
    </div>
  );
}

/**
 * Botões das formas de pagamento. Com `numeradas`, mostram a tecla (1–9) que escolhe cada uma. O número vem de
 * ::before (CSS), não de um nó de texto: o nome do botão continua sendo só o nome da forma.
 */
export function FormasDePagamento({ formas, marcada, onEscolher, rotular = (forma) => forma.nome, numeradas = false, className = "" }) {
  return (
    <div role="group" aria-label="Forma de pagamento" className={`grid grid-cols-3 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(112px,1fr))] sm:gap-2 ${className}`}>
      {formas.map((forma, i) => {
        const ativa = marcada(forma);
        return (
          <button key={forma.id ?? forma.nome} type="button" onClick={() => onEscolher?.(forma)} aria-pressed={ativa}
            className={`flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border-2 px-1.5 py-1 text-center text-[13px] font-semibold leading-tight [overflow-wrap:anywhere] transition lg:min-h-14 ${FOCO} ${
              ativa ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[#012E46]/40"
            }`}>
            {numeradas && i < 9 && (
              <span aria-hidden="true" data-num={i + 1}
                className={`hidden h-5 w-5 shrink-0 place-items-center rounded-md text-xs before:content-[attr(data-num)] sm:grid ${ativa ? "bg-white/20" : "bg-[#F2F4F7] text-[var(--pp-text-muted)]"}`} />
            )}
            {rotular(forma)}
          </button>
        );
      })}
    </div>
  );
}

/** Atalhos de cédula: um toque preenche o valor. */
export function Cedulas({ valores = [10, 20, 50, 100, 200], onEscolher, antes = null, className = "flex flex-wrap" }) {
  return (
    <div className={`gap-1.5 ${className}`} role="group" aria-label="Atalhos de valor">
      {antes}
      {valores.map((reais) => (
        <button key={reais} type="button" onClick={() => onEscolher(reais)} className={chip(false, "flex-1 whitespace-nowrap !px-2")}>{`R$ ${reais}`}</button>
      ))}
    </div>
  );
}

const GUARDA_DE_TOQUE_MS = 500;

/**
 * Botão que acabou de aparecer, ou que mudou de ação (`acao`), ignora clique e toque por meio segundo: o segundo
 * toque de um toque duplo não vale para o que surgiu no mesmo lugar. Teclado (Enter, Espaço, atalhos) responde na
 * hora: o clique que ele gera não tem contagem de toques (`detail` 0).
 */
export function BotaoGuardado({ acao, onClick, ...resto }) {
  const desde = useRef(0);
  useLayoutEffect(() => { desde.current = performance.now(); }, [acao]);
  const aoClicar = (evento) => {
    if (evento.detail > 0 && performance.now() - desde.current < GUARDA_DE_TOQUE_MS) { evento.preventDefault(); return; }
    onClick?.(evento);
  };
  return <button type="button" {...resto} onClick={aoClicar} />;
}

/** Faixa de baixo das telas cheias: a ação principal fica sempre à vista. */
export function RodapeDeAcao({ children }) {
  return (
    <footer className="shrink-0 border-t border-[var(--pp-border)] bg-white px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-4">
      {children}
    </footer>
  );
}
