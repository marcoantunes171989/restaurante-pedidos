import { rotuloDoCaixa } from "../../lib/caixaDoComputador.js";
import { useMemo, useState } from "react";
import { Check, CheckCircle2, Minus, Plus, Printer } from "lucide-react";
import { BarraDeTela, BotaoGuardado, Cartao, Cedulas, FormasDePagamento, ResumoDaConta, RodapeDeAcao, Tecla, Troco } from "../../components/caixa/ui.jsx";
import { botao, BOTAO_BARRA, CAMPO, chip, FOCO, ROTULO } from "../../components/caixa/estilos.js";
import { rotuloFracao } from "../../lib/contaParcial.js";
import {
  cotaParaBaixo,
  partesIguaisDaConta,
  produtosComSaldo,
  rotuloDoModo,
  valorDoItemCompartilhado,
} from "./pdvDivisaoConta";
import { formaPermiteTroco, formatCurrency, numeroParaMoeda } from "./pdvHelpers";

// Tela cheia "Receber · dividir a conta". À esquerda, como dividir (6 modos) e quem paga o quê; à direita,
// quanto falta e o pagamento da parte (nome, forma, valor, troco). Embaixo, sempre à vista, a ação do momento.
const MODOS = [
  { id: "partesIguais", titulo: "Partes iguais", subtitulo: "Total ÷ nº de pessoas" },
  { id: "porItens", titulo: "Por itens", subtitulo: "Cada um paga o que consumiu" },
  { id: "porPessoaLancada", titulo: "Por pessoa lançada", subtitulo: "Usa P1, P2... marcados no pedido" },
  { id: "porValor", titulo: "Por valor", subtitulo: "Digita quanto cada um paga" },
  { id: "porPercentual", titulo: "Por percentual", subtitulo: "Ex.: 60% / 40%" },
  { id: "itemCompartilhado", titulo: "Item compartilhado", subtitulo: "Ex.: porção ÷ 3 pessoas" },
];

const PERCENTUAIS = [10, 20, 25, 50, 75, 100];
const CAMPO_DINHEIRO = `${CAMPO} text-right !text-lg tabular-nums`;
const soDigitos = (texto) => texto.replace(/\D/g, "").slice(0, 9);

/** Sufixo do pagamento na lista: quem pagou, ou a parte quando não há nome. */
function complementoDoPagamento(pagamento) {
  if (pagamento.pagador) return ` · ${pagamento.pagador}`;
  if (pagamento.parte) return ` · Parte ${pagamento.parte}`;
  return "";
}
// Nestes modos a parte paga é identificada pelos produtos marcados.
const MODOS_POR_PRODUTO = ["porItens", "porPessoaLancada", "itemCompartilhado"];

function Stepper({ valor, min = 1, max = 30, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => onChange(Math.max(min, valor - 1))} disabled={valor <= min} aria-label="Diminuir pessoas" className={botao("secundario", "icone")}>
        <Minus size={16} aria-hidden="true" />
      </button>
      <span className="min-w-8 text-center text-xl font-semibold tabular-nums text-[var(--pp-text)]">{valor}</span>
      <button type="button" onClick={() => onChange(Math.min(max, valor + 1))} disabled={valor >= max} aria-label="Aumentar pessoas" className={botao("secundario", "icone")}>
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Item da lista de escolha: o que já foi pago aparece marcado e travado; o pago em parte exibe o valor restante. */
function LinhaDoProduto({ item, marcado, soOQueFalta, aoAlternar }) {
  const fundo = marcado ? "border-[#012E46] bg-[#EEF4F7]" : item.quitado ? "border-[#E5E7EB] bg-[#F7F9FA]" : "border-[#E5E7EB] bg-white";
  return (
    <button
      type="button"
      disabled={item.quitado}
      onClick={aoAlternar}
      aria-pressed={marcado}
      data-testid={item.quitado ? "dividir-item-pago" : "dividir-item"}
      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left disabled:cursor-not-allowed ${FOCO} ${fundo}`}
    >
      <span className="min-w-0">
        <span className={`block pp-cabe text-[13px] font-semibold ${item.quitado ? "text-[var(--pp-text-muted)] line-through" : "text-[var(--pp-text)]"}`}>{item.quantity}x {item.name}</span>
        {!item.quitado && item.paga > 0 && (
          <span className="block text-xs font-semibold text-[#1F7A3D]">Já pago {rotuloFracao(item.paga)} · falta {rotuloFracao(item.aberta)}</span>
        )}
      </span>
      {!item.quitado
        ? <span className="shrink-0 text-[13px] font-semibold tabular-nums">{formatCurrency(soOQueFalta ? item.totalAberto : item.total)}</span>
        : <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1F7A3D]"><Check size={14} aria-hidden="true" /> Pago</span>}
    </button>
  );
}

/** Cada quadro é uma pessoa: quanto paga e se já pagou. */
function GradeDePartes({ partes, selecionada, onSelecionar }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
      {partes.map((p, i) => {
        const sel = i === selecionada && !p.quitada;
        const fundo = sel ? "border-[#012E46] bg-[#EEF4F7]" : p.quitada ? "border-[#BBE5C8] bg-[#ECF8F0]" : "border-[#E5E7EB] bg-white hover:border-[#012E46]/40";
        return (
          <button key={p.numero} type="button" onClick={() => onSelecionar(i)} aria-pressed={sel}
            className={`min-w-0 rounded-xl border-2 px-2.5 py-2 text-left transition ${FOCO} ${fundo}`}>
            <span className="block text-xs font-semibold text-[var(--pp-text-muted)]">Parte {p.numero}{sel ? " · recebendo" : ""}</span>
            <span className="block text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
            {p.quitada
              ? <span className="flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]"><Check size={14} aria-hidden="true" /> Pago · {p.forma}</span>
              : <span className="block text-xs font-semibold text-[var(--pp-text-muted)]">Pendente</span>}
          </button>
        );
      })}
    </div>
  );
}

function PagamentosLancados({ pagamentos, onEstornar }) {
  return (
    <Cartao titulo={`Pagamentos lançados${pagamentos.length > 0 ? ` (${pagamentos.length})` : ""}`}>
      {pagamentos.length === 0 ? (
        <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento ainda.</p>
      ) : (
        <ul>
          {pagamentos.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] text-[13px] last:border-0">
              <span className="min-w-0 break-words font-semibold text-[var(--pp-text-body)]">{p.forma}{complementoDoPagamento(p)}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                <button type="button" onClick={() => onEstornar?.(p.id)} className="min-h-11 px-1 text-xs font-semibold text-[var(--pp-danger)] underline lg:min-h-9">
                  estornar
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-[var(--pp-text-muted)]">A conta só finaliza (e emite a NFC-e) quando Falta = R$ 0,00.</p>
    </Cartao>
  );
}

export default function PdvReceberDividido({
  onFechar,
  onLancarPagamento,
  onEstornarPagamento,
  onImprimirPreContaPorParte,
  onEmitirUmaNfcePorParte,
  onDeixarParteEmAberto,
  recusarPagamento,
  mesa = "",
  operadorNome = "",
  caixaNumero = "",
  total = 0,
  recebido = 0,
  itens = [],
  formasPagamento = [],
  pagamentos = [],
}) {
  const [modo, setModo] = useState("partesIguais");
  const [pessoas, setPessoas] = useState(4);
  const [parteSelecionada, setParteSelecionada] = useState(0);
  const [formaSel, setFormaSel] = useState(formasPagamento[0] || null);
  const [valorRecebidoTxt, setValorRecebidoTxt] = useState("");
  const [nomePagador, setNomePagador] = useState(""); // quem está pagando esta parte (opcional)

  // Estado dos modos por valor, por percentual, item compartilhado e por itens.
  const [percentual, setPercentual] = useState(50);
  const [valorDigitadoTxt, setValorDigitadoTxt] = useState("");
  const [itensSelecionados, setItensSelecionados] = useState(() => new Set());

  const falta = Math.max(0, Math.round((total - recebido) * 100) / 100);

  // Partes iguais: cota arredondada para baixo, e a última parte fica com o centavo restante.
  const cota = cotaParaBaixo(total, pessoas);
  const partes = useMemo(
    () => partesIguaisDaConta({ pessoas, total, pagamentos }),
    [pessoas, total, pagamentos],
  );

  const parteAtual = partes[parteSelecionada] || partes[0] || { numero: 1, valor: 0 };

  const valorPercentual = Math.round(((total * percentual) / 100) * 100) / 100;
  const valorDigitado = Number(valorDigitadoTxt || 0) / 100;
  const produtos = useMemo(() => produtosComSaldo(itens), [itens]);
  const produtosMarcados = produtos.filter((it) => itensSelecionados.has(it.key) && !it.quitado);
  const valorItensSelecionados = Math.round(produtosMarcados.reduce((soma, it) => soma + it.totalAberto, 0) * 100) / 100;
  // Item compartilhado: a soma dos itens marcados é repartida entre as pessoas do grupo.
  // Por itens / por pessoa lançada: quem paga leva cada item marcado inteiro.
  const valorItemCompartilhado = valorDoItemCompartilhado(produtosMarcados, pessoas);

  // Valor a receber AGORA — depende do modo escolhido (usado pro campo "Valor desta
  // parte", pro troco e pro que é de fato lançado em lancarPagamento).
  const valorPorModo = {
    partesIguais: parteAtual.valor,
    porPercentual: valorPercentual,
    porValor: valorDigitado,
    itemCompartilhado: valorItemCompartilhado,
  };
  const valorAReceber = Object.hasOwn(valorPorModo, modo) ? valorPorModo[modo] : valorItensSelecionados; // porItens / porPessoaLancada

  const valorRecebido = Number(valorRecebidoTxt || 0) / 100;

  /**
   * Resume a parte em andamento para o cupom "Pré-conta por parte". Como cada modo calcula
   * o valor do seu jeito, o cupom já recebe tudo pronto e não repete essa lógica em
   * pdvCuponsTermicos.js.
   */
  function dadosParteAtual() {
    const base = { modo, valor: valorAReceber };
    switch (modo) {
      case "partesIguais":
        return { ...base, numeroParte: parteAtual.numero, totalPartes: pessoas };
      case "porPercentual":
        return { ...base, percentual };
      case "itemCompartilhado":
        return { ...base, itens: produtosMarcados, pessoas };
      case "porItens":
      case "porPessoaLancada":
        return { ...base, itens: produtosMarcados.map((it) => ({ ...it, total: it.totalAberto })) };
      default:
        return base; // porValor: só o valor digitado
    }
  }

  // Nada a receber: a conta já está coberta ou a parte escolhida já foi paga.
  const nadaAReceber = !(falta > 0) || (modo === "partesIguais" && !!parteAtual.quitada);
  const quitada = falta <= 0 && total > 0;
  // O troco é sobre o que será lançado (nunca mais que o que falta) e só para forma que dá troco, como no recebimento.
  const aLancar = nadaAReceber ? 0 : Math.min(valorAReceber, falta);
  const permiteTroco = formaPermiteTroco(formaSel) && !formaSel.pontos;
  const troco = permiteTroco && aLancar > 0 ? Math.max(0, Math.round((valorRecebido - aLancar) * 100) / 100) : 0;
  // Convênio sem cliente vinculado, bloqueado ou acima do limite não entra como parcela.
  const motivoDaRecusa = aLancar > 0 ? recusarPagamento?.(formaSel, aLancar) || null : null;
  const percentualPago = total > 0 ? Math.min(100, Math.round((recebido / total) * 100)) : 0;

  function lancarPagamento() {
    if (!formaSel || nadaAReceber || motivoDaRecusa) return;
    const valor = valorAReceber;
    if (!(valor > 0)) return;
    // Identificação desta parte no cupom: os produtos escolhidos ou, na falta deles, a fração da conta.
    const divisor = modo === "itemCompartilhado" ? pessoas : 1;
    const escolhidos = MODOS_POR_PRODUTO.includes(modo) ? produtosMarcados.map((it) => ({ key: it.key, divisor })) : [];
    const rotulo = rotuloDoModo({ modo, parteAtual, pessoas, percentual });
    const descricao = [nomePagador.trim(), rotulo].filter(Boolean).join(" · ");
    onLancarPagamento?.({
      forma: formaSel.nome,
      formaId: formaSel.id ?? null,
      valor: Math.min(valor, falta),
      parte: modo === "partesIguais" ? parteAtual.numero : null,
      escolhidos,
      rotulo: descricao || null,
    });
    setValorRecebidoTxt("");
    setNomePagador("");
    if (modo === "porItens" || modo === "porPessoaLancada") { setItensSelecionados(new Set()); }
    if (modo === "partesIguais") {
      const proxima = partes.findIndex((p, i) => i > parteSelecionada && !p.quitada);
      if (proxima !== -1) setParteSelecionada(proxima);
    }
  }

  function alternarItem(chave) {
    setItensSelecionados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(chave)) proximo.delete(chave);
      else proximo.add(chave);
      return proximo;
    });
  }

  const listaDeProdutos = (soOQueFalta) => produtos.map((it) => (
    <LinhaDoProduto key={it.key} item={it} marcado={!it.quitado && itensSelecionados.has(it.key)} soOQueFalta={soOQueFalta} aoAlternar={() => alternarItem(it.key)} />
  ));

  return (
    <div data-testid="tela-dividir-conta" className="pdv-toque fixed inset-0 z-[130] flex flex-col overflow-hidden bg-[#F7F9FA]">
      <BarraDeTela titulo={`Receber · ${mesa}`} apoio={`Operador: ${operadorNome || "—"} · ${rotuloDoCaixa(caixaNumero || "—")}`}>
        <button type="button" onClick={onFechar} className={BOTAO_BARRA}>← Voltar <Tecla clara className="hidden sm:inline">Esc</Tecla></button>
      </BarraDeTela>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Celular: quanto falta → como dividir → pagamento. Telas largas: divisão à esquerda. */}
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:items-start">
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <ResumoDaConta rotuloFalta="Falta" rotuloPago="Já recebido" falta={formatCurrency(falta)} total={formatCurrency(total)} pago={formatCurrency(recebido)} percentual={percentualPago} quitado={quitada} />
          </div>

          <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <Cartao titulo="Como dividir a conta?" apoio={MODOS.find((m) => m.id === modo)?.subtitulo}>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {MODOS.map((m) => (
                  <button key={m.id} type="button" onClick={() => setModo(m.id)} aria-pressed={modo === m.id} title={m.subtitulo} className={chip(modo === m.id, "leading-tight !px-2")}>
                    {m.titulo}
                  </button>
                ))}
              </div>

              <div className="mt-3 border-t border-[#E5E7EB] pt-3">
                {modo === "partesIguais" && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[13px] font-semibold text-[var(--pp-text-body)]">Pessoas</span>
                      <Stepper valor={pessoas} min={1} max={30} onChange={(n) => { setPessoas(n); setParteSelecionada(0); }} />
                      <span className="min-w-0 flex-[1_1_12rem] text-xs font-semibold text-[var(--pp-text-muted)]">
                        {formatCurrency(cota)} cada · o centavo de diferença vai para a última parte
                      </span>
                    </div>
                    <GradeDePartes partes={partes} selecionada={parteSelecionada} onSelecionar={setParteSelecionada} />
                  </div>
                )}

                {modo === "porPercentual" && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {PERCENTUAIS.map((p) => (
                        <button key={p} type="button" onClick={() => setPercentual(p)} aria-pressed={percentual === p} className={chip(percentual === p, "!px-2")}>
                          {p}%
                        </button>
                      ))}
                    </div>
                    <p className="text-sm font-semibold text-[var(--pp-text-body)]">
                      {percentual}% de {formatCurrency(total)} = {formatCurrency(valorPercentual)}
                    </p>
                  </div>
                )}

                {modo === "porValor" && (
                  <label className="block max-w-[16rem]">
                    <span className={ROTULO}>Quanto esta pessoa vai pagar</span>
                    <input
                      value={valorDigitadoTxt === "" ? "" : numeroParaMoeda(valorDigitado)}
                      onChange={(evento) => setValorDigitadoTxt(soDigitos(evento.target.value))}
                      inputMode="numeric"
                      placeholder="0,00"
                      className={`${CAMPO_DINHEIRO} !border-2 !border-[#012E46]`}
                    />
                  </label>
                )}

                {(modo === "porItens" || modo === "porPessoaLancada") && (
                  <div className="space-y-1.5">
                    {modo === "porPessoaLancada" && (
                      <p className="text-xs font-semibold text-[var(--pp-text-muted)]">
                        Os itens ainda não têm P1/P2 marcados no pedido — selecione abaixo o que esta pessoa consumiu.
                      </p>
                    )}
                    {itens.length === 0 && (
                      <p className="rounded-xl border border-dashed border-[#E5E7EB] px-3 py-4 text-center text-xs text-[var(--pp-text-muted)]">Nenhum item lançado.</p>
                    )}
                    {listaDeProdutos(true)}
                  </div>
                )}

                {modo === "itemCompartilhado" && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Marque os itens que entram nesta divisão (ex.: porção ÷ pessoas).</p>
                    {listaDeProdutos(false)}
                    {itensSelecionados.size > 0 && (
                      <div className="flex items-center gap-3 pt-1">
                        <span className="text-[13px] font-semibold text-[var(--pp-text-body)]">Pessoas</span>
                        <Stepper valor={pessoas} min={2} max={30} onChange={setPessoas} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Cartao>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button type="button" onClick={() => onImprimirPreContaPorParte?.(dadosParteAtual())} className={botao("secundario", "medio")}>
                <Printer size={15} className="shrink-0" aria-hidden="true" /> Imprimir pré-conta por parte
              </button>
              <button type="button" onClick={onEmitirUmaNfcePorParte} className={botao("secundario", "medio")}>
                Uma NFC-e por parte
              </button>
              <button type="button" onClick={onDeixarParteEmAberto} className={botao("secundario", "medio")}>
                Deixar parte em aberto na mesa
              </button>
            </div>
          </div>

          <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-2">
            {quitada ? (
              <Cartao className="text-center">
                <CheckCircle2 size={40} className="mx-auto text-[#1F7A3D]" aria-hidden="true" />
                <p className="mt-2 text-base font-semibold text-[#012E46]">Todas as partes foram pagas</p>
                <p className="text-[13px] text-[var(--pp-text-muted)]">Volte para finalizar a venda.</p>
              </Cartao>
            ) : (
              <Cartao titulo="Pagamento desta parte">
                <div className="space-y-2.5">
                  <label className="block">
                    <span className={ROTULO}>Nome de quem paga (opcional)</span>
                    <input value={nomePagador} onChange={(evento) => setNomePagador(evento.target.value.slice(0, 30))}
                      placeholder="Ex.: Marco" autoComplete="off" data-testid="dividir-nome-pagador" className={CAMPO} />
                  </label>
                  <FormasDePagamento
                    formas={formasPagamento}
                    marcada={(f) => (formaSel?.id != null ? formaSel.id === f.id : formaSel?.nome === f.nome)}
                    onEscolher={setFormaSel}
                    className="sm:!grid-cols-3"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0">
                      <span className={ROTULO}>Valor desta parte</span>
                      <p data-testid="dividir-valor-parte" className="flex min-h-11 items-center justify-end rounded-xl bg-[#EEF4F7] px-3 text-lg font-semibold tabular-nums text-[#012E46]">
                        {numeroParaMoeda(valorAReceber)}
                      </p>
                    </div>
                    <label className="block min-w-0">
                      <span className={ROTULO}>Valor recebido</span>
                      <input
                        aria-label="Valor recebido"
                        value={valorRecebidoTxt === "" ? "" : numeroParaMoeda(valorRecebido)}
                        onChange={(evento) => setValorRecebidoTxt(soDigitos(evento.target.value))}
                        inputMode="numeric"
                        placeholder="0,00"
                        className={CAMPO_DINHEIRO}
                      />
                    </label>
                  </div>

                  <Cedulas
                    className="grid grid-cols-3"
                    onEscolher={(reais) => setValorRecebidoTxt(String(reais * 100))}
                    antes={<button type="button" onClick={() => setValorRecebidoTxt(String(Math.round(valorAReceber * 100)))} className={chip(false, "flex-[2] whitespace-nowrap !px-2")}>Valor exato</button>}
                  />
                </div>
              </Cartao>
            )}
            <PagamentosLancados pagamentos={pagamentos} onEstornar={onEstornarPagamento} />
          </div>
        </div>
      </div>

      <RodapeDeAcao>
        <div className="mx-auto grid w-full max-w-[1176px] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-2 lg:col-start-2">
            {!quitada && troco > 0 && <Troco rotulo="Troco" valor={formatCurrency(troco)} data-testid="dividir-troco" />}
            {motivoDaRecusa && (
              <p role="alert" data-testid="dividir-recusa" className="text-[13px] font-semibold text-[var(--pp-warning-text)]">{motivoDaRecusa}</p>
            )}
            <BotaoGuardado acao={pagamentos.length} data-testid="dividir-lancar" onClick={lancarPagamento} disabled={!formaSel || nadaAReceber || !(valorAReceber > 0) || !!motivoDaRecusa}
              className={botao("primario", "grande", quitada ? "!hidden" : "w-full")}>
              {/* A forma vai no botão: no celular as formas ficam fora da tela e a primeira já vem marcada. */}
              Lançar pagamento{aLancar > 0 ? ` · ${formatCurrency(aLancar)}` : ""}{formaSel ? ` em ${formaSel.nome}` : ""}
            </BotaoGuardado>
            {quitada && (
              <BotaoGuardado data-testid="dividir-voltar-finalizar" onClick={onFechar} className={botao("primario", "grande", "w-full")}>Voltar para finalizar</BotaoGuardado>
            )}
          </div>
        </div>
      </RodapeDeAcao>
    </div>
  );
}
