// Pacotes externos
import { rotuloDoCaixa } from "../../lib/caixaDoComputador.js";
import { useId } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Gift,
  Printer,
  SplitSquareHorizontal,
  UserPlus,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import CampoDocumentoFiscal from "../../components/CampoDocumentoFiscal";
import { BarraDeTela, BotaoGuardado, Cartao, Cedulas, FormasDePagamento, ResumoDaConta, RodapeDeAcao, Tecla, Troco } from "../../components/caixa/ui.jsx";
import { botao, BOTAO_BARRA, CAMPO, chip } from "../../components/caixa/estilos.js";
import EntradaReais from "../../components/EntradaReais.jsx";
import { centavosDeReais, reaisDeCentavos } from "../../lib/valorEmReais.js";

// Módulos do PDV
import {
  formatCurrency,
  rotuloFormaCurto,
} from "./pdvHelpers";
import PdvSeloFiscal from "./PdvSeloFiscal";

// ════════════════════════════════════════════════════════════════════════
//  Receber pagamento (passo 1 do fechamento). À esquerda o que o operador faz
//  (forma e valor), à direita o que ele confere (falta, troco, lançados) e,
//  embaixo, sempre à vista, a ação do momento: Lançar enquanto falta,
//  Finalizar quando a conta está quitada. "Lançar" chama o mesmo onConfirmar
//  de sempre; o valor passa por onDefinirValor (que aplica o teto da forma).
// ════════════════════════════════════════════════════════════════════════

const ehFormaEscolhida = (forma, escolhida) => !!escolhida && (escolhida.id === forma.id || escolhida.nome === forma.nome);

function LinhaPagamento({ pagamento: p, aoEstornar }) {
  return (
    <li className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] py-1 last:border-0">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pp-text)]">
          <CheckCircle2 size={15} className="shrink-0 text-[var(--pp-success)]" aria-hidden="true" />
          {rotuloFormaCurto(p.forma)}
        </span>
        {p.pagador ? <span className="block break-words pl-5 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pagador}</span> : null}
        {p.pontos && p.pontosQtd > 0 && (
          <span className="block pl-5 text-xs font-semibold text-[var(--pp-text-muted)]">{p.pontosQtd} pts</span>
        )}
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
      <button
        type="button"
        onClick={() => aoEstornar?.(p.id)}
        className="min-h-11 shrink-0 px-1 text-xs font-semibold text-[var(--pp-text-muted)] underline lg:min-h-9"
      >
        estornar
      </button>
    </li>
  );
}

/** Botão do cliente, pontos que a compra rende e mensagem de situação do cliente. */
function LinhaDoCliente({
  cliente, saldoPontos, pontosGanhar, fidelidadeAtiva, mensagemCliente,
  onIdentificarCliente, onResolverConvenio,
}) {
  if (!onIdentificarCliente && !mensagemCliente) return null;
  const identificado = Boolean(cliente?.nome || cliente?.telefone);
  const IconeCliente = identificado ? BadgeCheck : UserPlus;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {onIdentificarCliente && (
        <button
          type="button"
          onClick={onIdentificarCliente}
          className={botao("secundario", "compacto", identificado ? "!border-[#BFE3CB] !bg-[#F2FBF5] !text-[var(--pp-success-text)]" : "")}
        >
          <IconeCliente size={14} aria-hidden="true" />
          {identificado ? (cliente.nome || cliente.telefone) : "Identificar cliente"}
          {identificado && saldoPontos > 0 && <span>· {saldoPontos} pts</span>}
        </button>
      )}
      {fidelidadeAtiva && pontosGanhar > 0 && (
        <span className="flex items-center gap-1 text-xs font-semibold text-[var(--pp-success)]">
          <Gift size={13} aria-hidden="true" /> Ganha {pontosGanhar} {pontosGanhar === 1 ? "ponto" : "pontos"}
        </span>
      )}
      {mensagemCliente && (
        <span className={`flex flex-wrap items-center gap-1.5 text-xs font-semibold ${mensagemCliente.tom || "text-[var(--pp-text-muted)]"}`}>
          {mensagemCliente.texto}
          {mensagemCliente.acao === "convenio" && onResolverConvenio && (
            <button type="button" onClick={onResolverConvenio} className="min-h-11 rounded-lg border border-current px-2 font-semibold lg:min-h-9">
              Cadastrar/vincular
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** Campo do valor e atalhos. Não leva foco automático (ver nota no componente principal). */
function FormularioDeValor({ id, formaLabel, bufferEntrada, restante, onDefinirValor, onValorTotal, onConfirmar }) {
  const lancar = (evento) => {
    evento?.preventDefault();
    onConfirmar?.();
  };
  return (
    <Cartao titulo="Valor a pagar">
      <form id={id} onSubmit={lancar} className="space-y-2">
        <label className="block rounded-xl border-2 border-[#012E46] bg-white px-3 py-1.5 focus-within:ring-4 focus-within:ring-[#012E46]/10">
          <span className="block text-xs font-medium text-[var(--pp-text-muted)]">
            {formaLabel ? `Valor recebido em ${formaLabel}` : "Escolha a forma de pagamento acima"}
          </span>
          <EntradaReais
            valor={reaisDeCentavos(bufferEntrada)}
            aoMudar={(v) => onDefinirValor?.(centavosDeReais(v))}
            aria-label="Valor a pagar"
            data-testid="receber-pagamento-valor"
            className="pp-campo-valor min-h-11 w-full min-w-0 bg-transparent text-right text-3xl font-semibold tabular-nums text-[#012E46] outline-none"
          />
        </label>
        <Cedulas
          onEscolher={(reais) => onDefinirValor?.(String(Math.round(reais * 100)))}
          antes={restante > 0.001 ? <button type="button" onClick={onValorTotal} className={chip(false, "flex-[2] whitespace-nowrap !px-2")}>Valor que falta</button> : null}
        />
      </form>
    </Cartao>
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
  seloFiscal = null,
  cpfNota = "",
  emiteNota = false,
  mensagemCliente = null,
  fidelidadeAtiva = false,
  pontosGanhar = 0,
  saldoPontos = 0,
  cliente = null,
  confirmarDesabilitado = false,
  dividirDesabilitado = false,
  finalizarDesabilitado = false,
  coberta = false,
  onVoltar,
  onIdentificarCliente,
  onResolverConvenio,
  onSelecionarForma,
  onRemoverPagamento,
  onDividir,
  onDefinirValor,
  onValorTotal,
  onConfirmar,
  onCpfChange,
  onFinalizar,
  onImprimirPreConta,
  onDeixarEmAberto,
  teclaConcluir = "F9",
}) {
  const idDoFormulario = useId();
  const formasAtivas = formasPagamento.filter((forma) => forma.active !== false && (forma.nome || "").trim());
  const formaLabel = formaSelecionada?.nome ? rotuloFormaCurto(formaSelecionada.nome) : "";
  const quitado = restante <= 0.001 && totalCobrar > 0;
  // Os botões do rodapé rearmam a guarda contra toque duplo quando a conta quita e quando fecha uma janela
  // que estava por cima: o segundo toque em "Voltar para finalizar" caía no Finalizar de baixo.
  const acaoDoRodape = `${quitado}-${coberta}`;
  const percentualPago = totalCobrar > 0 ? Math.min(100, Math.round((recebido / totalCobrar) * 100)) : 0;
  // Quitada, o troco não some nem que a forma marcada não dê troco.
  const trocoADevolver = troco > 0 && (permiteTroco || quitado);
  const valorNoCampo = Number(bufferEntrada || 0) / 100;
  // Só mostra, antes do lançamento, o que voltaria para o cliente: não entra em nenhuma conta.
  const trocoPrevisto = permiteTroco && restante > 0.001 ? Math.max(0, Math.round((valorNoCampo - restante) * 100) / 100) : 0;

  // Sem foco automático no campo de propósito: a tela abre com o atalho 1–9 (escolher a
  // forma pela posição, seção 4.2 da V3) pronto para uso. Com o campo já focado, digitar
  // "1".."9" iria direto para o valor em vez de selecionar a forma.
  const aoTeclar = (evento) => {
    // Com uma janela por cima (divisão da conta), o foco pode ter ficado aqui embaixo: o Esc é dela.
    if (evento.key !== "Escape" || coberta) return;
    evento.stopPropagation();
    onVoltar?.();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[#F7F9FA]" onKeyDown={aoTeclar}>
      <BarraDeTela
        titulo={`Receber pagamento${mesa ? ` · ${mesa}` : ""}`}
        apoio={operadorNome || caixaNumero ? `Operador: ${operadorNome}${caixaNumero ? ` · ${rotuloDoCaixa(caixaNumero)}` : ""}` : null}
      >
        {typeof onDividir === "function" && (
          <button type="button" onClick={onDividir} disabled={dividirDesabilitado} className={`${BOTAO_BARRA} disabled:cursor-not-allowed disabled:opacity-40`}>
            <SplitSquareHorizontal size={14} aria-hidden="true" /> Dividir conta <Tecla clara className="hidden sm:inline">F8</Tecla>
          </button>
        )}
        <button type="button" onClick={onVoltar} data-testid="receber-pagamento-voltar" className={BOTAO_BARRA}>
          ← Voltar <Tecla clara className="hidden sm:inline">Esc</Tecla>
        </button>
      </BarraDeTela>

      <PdvSeloFiscal selo={seloFiscal} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Celular: resumo → pagamento → conferência. Telas largas: pagamento à esquerda, conferência à direita. */}
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:items-start">
          <div className="min-w-0 space-y-2 lg:col-start-2 lg:row-start-1">
            <ResumoDaConta
              falta={formatCurrency(restante)}
              total={formatCurrency(totalCobrar)}
              pago={formatCurrency(recebido)}
              percentual={percentualPago}
              quitado={quitado}
            />
            {trocoADevolver && <Troco valor={formatCurrency(troco)} />}
          </div>

          <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <LinhaDoCliente
              cliente={cliente}
              saldoPontos={saldoPontos}
              pontosGanhar={pontosGanhar}
              fidelidadeAtiva={fidelidadeAtiva}
              mensagemCliente={mensagemCliente}
              onIdentificarCliente={onIdentificarCliente}
              onResolverConvenio={onResolverConvenio}
            />
            {quitado && (
              <Cartao className="text-center" data-testid="receber-quitado">
                <CheckCircle2 size={40} className="mx-auto text-[var(--pp-success)]" aria-hidden="true" />
                <p className="mt-2 text-base font-semibold text-[#012E46]">Pagamento completo</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">Confira os lançamentos e finalize. Para mudar, estorne um pagamento.</p>
              </Cartao>
            )}
            {/* Quitada, não há o que lançar: forma e valor saem de cena até um estorno. */}
            <div className={quitado ? "hidden" : "space-y-3"}>
              <Cartao titulo="Forma de pagamento" acoes={formasAtivas.length > 0 ? <span className="hidden text-xs text-[var(--pp-text-muted)] sm:inline">teclas 1 a {Math.min(formasAtivas.length, 9)}</span> : null}>
                {formasAtivas.length > 0 ? (
                  <FormasDePagamento
                    formas={formasAtivas}
                    numeradas
                    marcada={(forma) => ehFormaEscolhida(forma, formaSelecionada)}
                    onEscolher={onSelecionarForma}
                    rotular={(forma) => rotuloFormaCurto(forma.nome)}
                  />
                ) : (
                  <p className="rounded-xl border border-dashed border-[#E5E7EB] px-3 py-4 text-center text-sm font-semibold text-[var(--pp-text-muted)]">Nenhuma forma cadastrada. Cadastre em Administrativo → Pagamento.</p>
                )}
              </Cartao>
              <FormularioDeValor
                id={idDoFormulario}
                formaLabel={formaLabel}
                bufferEntrada={bufferEntrada}
                restante={restante}
                onDefinirValor={onDefinirValor}
                onValorTotal={onValorTotal}
                onConfirmar={onConfirmar}
              />
            </div>
          </div>

          <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-2">
            <Cartao titulo={`Pagamentos lançados${pagamentos.length > 0 ? ` (${pagamentos.length})` : ""}`}>
              {pagamentos.length === 0 ? (
                <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento ainda.</p>
              ) : (
                <ul>
                  {pagamentos.map((p) => <LinhaPagamento key={p.id} pagamento={p} aoEstornar={onRemoverPagamento} />)}
                </ul>
              )}
            </Cartao>

            {emiteNota && (
              <CampoDocumentoFiscal
                label="CPF/CNPJ na NFC-e (opcional)"
                labelClassName="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]"
                testId="campo-cpf-nota"
                value={cpfNota}
                onChange={onCpfChange}
                className={`${CAMPO} tabular-nums`}
              />
            )}

            {typeof onDeixarEmAberto === "function" && (
              <button type="button" onClick={onDeixarEmAberto} data-testid="guardar-parcial" className={botao("secundario", "medio", "w-full")}>
                Guardar pagamento e manter a mesa aberta
              </button>
            )}
            {typeof onImprimirPreConta === "function" && (
              <button type="button" onClick={onImprimirPreConta} className={botao("secundario", "medio", "w-full")}>
                <Printer size={15} aria-hidden="true" /> Imprimir pré-conta <Tecla className="hidden sm:inline">F10</Tecla>
              </button>
            )}
          </div>
        </div>
      </div>

      <RodapeDeAcao>
        <div className="mx-auto grid w-full max-w-[1176px] grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
          {quitado
            ? <p className="hidden items-center text-[13px] font-semibold text-[var(--pp-success)] lg:flex">Conta quitada: finalize a venda.</p>
            : null}
          <div className={quitado ? "hidden" : "flex flex-col justify-end gap-2"}>
            {trocoPrevisto > 0 && <Troco rotulo="Troco previsto" valor={formatCurrency(trocoPrevisto)} data-testid="receber-troco-previsto" />}
            <BotaoGuardado
              acao={acaoDoRodape}
              type="submit"
              form={idDoFormulario}
              disabled={confirmarDesabilitado}
              data-testid="receber-pagamento-lancar"
              className={botao("primario", "grande", "w-full")}
            >
              Lançar{valorNoCampo > 0 ? ` ${formatCurrency(valorNoCampo)}` : ""} <Tecla clara className="hidden sm:inline">Enter</Tecla>
            </BotaoGuardado>
          </div>
          {/* Uma ação principal por vez: Finalizar só ganha destaque (e aparece no celular) com a conta quitada. */}
          <BotaoGuardado
            acao={acaoDoRodape}
            onClick={onFinalizar}
            data-testid="receber-pagamento-finalizar"
            disabled={finalizarDesabilitado}
            className={botao(quitado ? "primario" : "secundario", "grande", quitado ? "w-full" : "w-full self-end max-lg:!hidden")}
          >
            Finalizar <Tecla clara={quitado} className="hidden sm:inline">{teclaConcluir}</Tecla>
          </BotaoGuardado>
        </div>
      </RodapeDeAcao>
    </div>
  );
}
