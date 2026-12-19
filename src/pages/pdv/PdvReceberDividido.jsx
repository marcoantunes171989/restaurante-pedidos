// Pacotes externos
import {
  useMemo,
  useState,
} from "react";
import {
  Minus,
  Plus,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { rotuloFracao } from "../../lib/contaParcial";

// Módulos do PDV
import {
  formatCurrency,
  numeroParaMoeda,
} from "./pdvHelpers";

// Cota arredondada pra BAIXO (centavos): o centavo de diferença vai pra última
// parte, que absorve o resto — nunca sobra nem falta centavo na soma total.
function cotaParaBaixo(total, pessoas) {
  const centavos = Math.round((Number(total) || 0) * 100);
  const n = Math.floor(Number(pessoas) || 0);
  return centavos > 0 && n > 0 ? Math.floor(centavos / n) / 100 : 0;
}

/**
 * Tela cheia "Receber · dividir a conta" — reescrita 100% igual ao mockup
 * enviado pelo usuário (04/12/2026): cabeçalho escuro com operador/caixa,
 * coluna esquerda com os 6 modos de divisão + grade de partes, coluna
 * direita com o fechamento (forma, valor da parte, valor recebido, troco,
 * lançar pagamento, pagamentos já lançados). Substitui o modal antigo
 * (PdvDividirConta.jsx, que seguia aberto só no botão "Dividir conta") só
 * nesta tela — nada mais no PDV muda.
 */
const MODOS = [
  { id: "partesIguais", titulo: "Partes iguais", subtitulo: "Total ÷ nº de pessoas" },
  { id: "porItens", titulo: "Por itens", subtitulo: "Cada um paga o que consumiu" },
  { id: "porPessoaLancada", titulo: "Por pessoa lançada", subtitulo: "Usa P1, P2... marcados no pedido" },
  { id: "porValor", titulo: "Por valor", subtitulo: "Digita quanto cada um paga" },
  { id: "porPercentual", titulo: "Por percentual", subtitulo: "Ex.: 60% / 40%" },
  { id: "itemCompartilhado", titulo: "Item compartilhado", subtitulo: "Ex.: porção ÷ 3 pessoas" },
];

const VALORES_RAPIDOS = [60, 70, 100];

function Stepper({ valor, min = 1, max = 30, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, valor - 1))}
        disabled={valor <= min}
        aria-label="Diminuir pessoas"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] disabled:opacity-40"
      >
        <Minus size={15} />
      </button>
      <span className="text-xl font-semibold tabular-nums text-[var(--pp-text)]">{valor}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, valor + 1))}
        disabled={valor >= max}
        aria-label="Aumentar pessoas"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] disabled:opacity-40"
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

export default function PdvReceberDividido({
  mesa = "",
  operadorNome = "",
  caixaNumero = "",
  total = 0,
  recebido = 0,
  itens = [],
  formasPagamento = [],
  pagamentos = [],
  onLancarPagamento,
  onEstornarPagamento,
  onImprimirPreContaPorParte,
  onEmitirUmaNfcePorParte,
  onDeixarParteEmAberto,
  onFechar,
}) {
  const [modo, setModo] = useState("partesIguais");
  const [pessoas, setPessoas] = useState(4);
  const [taxaPorPessoa, setTaxaPorPessoa] = useState(true);
  const [parteSelecionada, setParteSelecionada] = useState(0);
  const [formaSel, setFormaSel] = useState(formasPagamento[0] || null);
  const [valorRecebidoTxt, setValorRecebidoTxt] = useState("");
  const [nomePagador, setNomePagador] = useState("");

  // Por valor / por percentual / item compartilhado / por itens — estado simples,
  // compatível em espírito com o modal antigo (PdvDividirConta.jsx).
  const [percentual, setPercentual] = useState(50);
  const [valorDigitadoTxt, setValorDigitadoTxt] = useState("");
  const [itensSelecionados, setItensSelecionados] = useState(() => new Set());

  const falta = Math.max(0, Math.round((total - recebido) * 100) / 100);

  // Partes iguais: cota arredondada pra baixo, o centavo de diferença vai pra última parte.
  const cota = cotaParaBaixo(total, pessoas);
  const partes = useMemo(() => {
    const lista = [];
    let somaAnterior = 0;
    for (let i = 1; i <= pessoas; i++) {
      const valorParte = i === pessoas ? Math.round((total - somaAnterior) * 100) / 100 : Math.round(cota * 100) / 100;
      somaAnterior += valorParte;
      const pagamentosDaParte = pagamentos.filter((p) => p.parte === i);
      const pagoParte = pagamentosDaParte.reduce((s, p) => s + (Number(p.valor) || 0), 0);
      const quitada = pagoParte >= valorParte - 0.009;
      lista.push({ numero: i, valor: valorParte, quitada, forma: pagamentosDaParte[0]?.forma || null });
    }
    return lista;
  }, [pessoas, cota, total, pagamentos]);

  const parteAtual = partes[parteSelecionada] || partes[0] || { numero: 1, valor: 0 };

  const valorPercentual = Math.round(((total * percentual) / 100) * 100) / 100;
  const valorDigitado = Number(valorDigitadoTxt || 0) / 100;
  // Cada produto com o que já foi pago dele (`qtdAberta` vem da conta; sem ela, está tudo em aberto).
  const produtos = useMemo(() => itens.map((it) => {
    const qtd = Number(it.quantity) || 0;
    const aberta = Math.min(Number(it.qtdAberta ?? qtd), qtd);
    const paga = qtd - aberta;
    const quitado = aberta < 0.005;
    const totalAberto = quitado ? 0 : paga < 0.005 ? Number(it.total) || 0 : Math.round(((Number(it.total) || 0) * aberta / qtd) * 100) / 100;
    return { ...it, aberta, paga: paga < 0.005 ? 0 : paga, quitado, totalAberto };
  }), [itens]);
  const selecionados = produtos.filter((it) => itensSelecionados.has(it.key) && !it.quitado);
  const valorItensSelecionados = selecionados.reduce((s, it) => s + it.totalAberto, 0);
  // Item compartilhado: a soma dos itens marcados é dividida entre as pessoas do grupo;
  // Por itens/Por pessoa lançada: cada item marcado é pago inteiro por essa pessoa.
  // A cota do item compartilhado é sobre o produto inteiro, limitada ao que ainda falta dele.
  const valorItemCompartilhado = pessoas > 0 ? Math.round(selecionados.reduce((s, it) => s + Math.min((Number(it.total) || 0) / pessoas, it.totalAberto), 0) * 100) / 100 : 0;

  // Valor a receber AGORA — depende do modo escolhido (usado pro campo "Valor desta
  // parte", pro troco e pro que é de fato lançado em lancarPagamento).
  const valorAReceber = modo === "partesIguais" ? parteAtual.valor
    : modo === "porPercentual" ? valorPercentual
      : modo === "porValor" ? valorDigitado
        : modo === "itemCompartilhado" ? valorItemCompartilhado
          : valorItensSelecionados; // porItens / porPessoaLancada

  const valorDestaParteTxt = numeroParaMoeda(valorAReceber);
  const valorRecebido = Number(valorRecebidoTxt || 0) / 100;
  const troco = Math.max(0, Math.round((valorRecebido - valorAReceber) * 100) / 100);

  /**
   * Descreve a parte sendo trabalhada agora, pro cupom "Pré-conta por parte"
   * (achado testando a tela de dividir conta em homologação: o botão existia
   * mas sempre dizia "ainda não disponível" — cada modo de divisão aqui tem
   * sua própria forma de calcular o valor, então o cupom recebe já pronto o
   * que precisa mostrar, sem duplicar essa lógica em pdvCuponsTermicos.js).
   */
  function dadosParteAtual() {
    const base = { modo, valor: valorAReceber };
    if (modo === "partesIguais") return { ...base, numeroParte: parteAtual.numero, totalPartes: pessoas, taxaPorPessoa };
    if (modo === "porPercentual") return { ...base, percentual };
    if (modo === "itemCompartilhado") return { ...base, itens: selecionados, pessoas };
    if (modo === "porItens" || modo === "porPessoaLancada") return { ...base, itens: selecionados.map((it) => ({ ...it, total: it.totalAberto })) };
    return base; // porValor — só o valor digitado mesmo
  }

  function lancarPagamento() {
    if (!formaSel) return;
    const valor = valorAReceber;
    if (!(valor > 0)) return;
    // O que identifica esta parte no cupom: os produtos escolhidos ou, sem eles, a fração da conta.
    const porProduto = modo === "porItens" || modo === "porPessoaLancada" || modo === "itemCompartilhado";
    const escolhidos = porProduto
      ? selecionados.map((it) => ({ key: it.key, divisor: modo === "itemCompartilhado" ? pessoas : 1 }))
      : [];
    const rotulo = modo === "partesIguais" ? `Parte ${parteAtual.numero} de ${pessoas}`
      : modo === "porPercentual" ? `${percentual}% da conta`
        : modo === "itemCompartilhado" ? `1 de ${pessoas} pessoas`
          : null;
    onLancarPagamento?.({ forma: formaSel.nome, formaId: formaSel.id ?? null, valor: Math.min(valor, falta || valor), parte: modo === "partesIguais" ? parteAtual.numero : null, escolhidos, rotulo: [nomePagador.trim(), rotulo].filter(Boolean).join(" · ") || null });
    setNomePagador("");
    setValorRecebidoTxt("");
    if (modo === "porItens" || modo === "porPessoaLancada") setItensSelecionados(new Set());
    if (modo === "partesIguais") {
      const proxima = partes.findIndex((p, i) => i > parteSelecionada && !p.quitada);
      if (proxima !== -1) setParteSelecionada(proxima);
    }
  }

  /** Produto na lista de escolha: o já pago fica marcado e travado; o pago em parte mostra quanto falta. */
  function linhaProduto(it, soOQueFalta) {
    const marcado = !it.quitado && itensSelecionados.has(it.key);
    return (
      <button
        key={it.key}
        type="button"
        disabled={it.quitado}
        onClick={() => setItensSelecionados((cur) => { const n = new Set(cur); if (n.has(it.key)) n.delete(it.key); else n.add(it.key); return n; })}
        aria-pressed={marcado}
        data-testid={it.quitado ? "dividir-item-pago" : "dividir-item"}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left disabled:cursor-not-allowed ${marcado ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : it.quitado ? "border-[var(--pp-border)] bg-[var(--pp-bg)]" : "border-[var(--pp-border)] bg-white"}`}
      >
        <span className="min-w-0">
          <span className={`block truncate text-[12px] font-semibold ${it.quitado ? "text-[var(--pp-text-muted)] line-through" : "text-[var(--pp-text)]"}`}>{it.quantity}x {it.name}</span>
          {!it.quitado && it.paga > 0 && (
            <span className="block text-[11px] font-semibold text-[#1F7A3D]">Já pago {rotuloFracao(it.paga)} · falta {rotuloFracao(it.aberta)}</span>
          )}
        </span>
        {it.quitado
          ? <span className="shrink-0 text-[12px] font-semibold text-[#1F7A3D]">✓ Pago</span>
          : <span className="shrink-0 text-[12px] font-semibold tabular-nums">{formatCurrency(soOQueFalta ? it.totalAberto : it.total)}</span>}
      </button>
    );
  }

  return (
    <div className="pdv-toque fixed inset-0 z-[130] flex flex-col overflow-hidden bg-[var(--pp-bg)]">
      {/* Cabeçalho escuro */}
      <header className="flex shrink-0 items-center justify-between gap-3 bg-[#012E46] px-3 py-2 sm:px-6">
        <button
          type="button"
          onClick={onFechar}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-white/30 px-3 text-[12px] font-semibold text-white"
        >
          ← Voltar <span className="hidden text-white/60 sm:inline">· Esc</span>
        </button>
        <h1 className="min-w-0 truncate text-sm font-semibold text-white sm:text-base">
          Receber · {mesa}
        </h1>
        <p className="hidden shrink-0 text-right text-[12px] font-semibold text-white/80 sm:block">
          Operador: <span className="font-semibold text-white">{operadorNome || "—"}</span> · Caixa {caixaNumero || "—"}
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-3 p-3 lg:grid-cols-[1fr_360px] lg:p-4">
          {/* Coluna esquerda */}
          <section className="rounded-xl border border-[var(--pp-border)] bg-white p-3 lg:p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#012E46]">Como dividir a conta?</h2>
              <p className="hidden shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)] sm:block">
                Atalho: <span className="ml-1 rounded bg-[#012E46] px-1.5 py-0.5 text-[10px] font-semibold text-white">F8</span> alterna o modo
              </p>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {MODOS.map((m) => {
                const on = modo === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModo(m.id)}
                    aria-pressed={on}
                    title={m.subtitulo}
                    className={`min-h-10 rounded-lg border px-2.5 text-left text-[12.5px] font-semibold leading-tight transition ${
                      on ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[#012E46]/40"
                    }`}
                  >
                    {m.titulo}
                  </button>
                );
              })}
            </div>

            <p className="mt-1.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">{MODOS.find((m) => m.id === modo)?.subtitulo}</p>

            {modo === "partesIguais" && (
              <div className="mt-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2">
                  <span className="text-[12px] font-semibold text-[var(--pp-text-body)]">Pessoas</span>
                  <Stepper valor={pessoas} min={1} max={30} onChange={(n) => { setPessoas(n); setParteSelecionada(0); }} />
                  <span className="text-[11.5px] font-semibold text-[var(--pp-text-muted)]">
                    {formatCurrency(cota)} cada · o centavo de diferença vai para a última parte
                  </span>
                </div>

                <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text-body)]">
                  <input checked={taxaPorPessoa} type="checkbox" onChange={(evento) => setTaxaPorPessoa(evento.target.checked)} className="h-4 w-4 accent-[#012E46]" />
                  Taxa de serviço por pessoa (pode recusar)
                </label>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {partes.map((p, i) => {
                    const sel = i === parteSelecionada;
                    return (
                      <button
                        key={p.numero}
                        type="button"
                        onClick={() => setParteSelecionada(i)}
                        className={`rounded-lg border-2 px-2.5 py-2 text-left transition ${
                          sel && !p.quitada ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : p.quitada ? "border-[var(--pp-border)] bg-white" : "border-[var(--pp-border)] bg-white hover:border-[#012E46]/30"
                        }`}
                      >
                        <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">
                          Parte {p.numero}{sel && !p.quitada ? " · recebendo" : ""}
                        </span>
                        <span className="block text-base font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                        {p.quitada ? (
                          <span className="mt-0.5 block text-[11px] font-semibold text-[#1F7A3D]">✓ Pago · {p.forma}</span>
                        ) : sel ? null : (
                          <span className="mt-0.5 block text-[11px] font-semibold text-[var(--pp-text-muted)]">Pendente</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {modo === "porPercentual" && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {[10, 20, 25, 50, 75, 100].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPercentual(p)}
                      aria-pressed={percentual === p}
                      className={`h-10 rounded-lg border text-[12px] font-semibold ${percentual === p ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] text-[var(--pp-text-body)]"}`}
                    >
                      {p}%
                    </button>
                  ))}
                </div>
                <p className="rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2 text-[12px] font-semibold text-[var(--pp-text-body)]">
                  {percentual}% de {formatCurrency(total)} = {formatCurrency(valorPercentual)}
                </p>
              </div>
            )}

            {modo === "porValor" && (
              <div className="mt-4 space-y-2">
                <label className="block">
                  <span className="mb-1 block text-[12px] font-semibold text-[var(--pp-text-body)]">Quanto esta pessoa vai pagar</span>
                  <input
                    value={valorDigitadoTxt === "" ? "" : numeroParaMoeda(valorDigitado)}
                    onChange={(evento) => setValorDigitadoTxt(evento.target.value.replace(/\D/g, "").slice(0, 9))}
                    inputMode="numeric"
                    placeholder="0,00"
                    className="h-11 w-48 rounded-lg border-2 border-[#012E46] px-3 text-right text-lg font-semibold tabular-nums outline-none"
                  />
                </label>
              </div>
            )}

            {(modo === "porItens" || modo === "porPessoaLancada") && (
              <div className="mt-4 space-y-1.5">
                {modo === "porPessoaLancada" && (
                  <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">
                    Os itens ainda não têm P1/P2 marcados no pedido — selecione abaixo o que esta pessoa consumiu.
                  </p>
                )}
                {itens.length === 0 && (
                  <p className="rounded-lg border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-[11px] text-[var(--pp-text-muted)]">Nenhum item lançado.</p>
                )}
                {produtos.map((it) => linhaProduto(it, true))}
              </div>
            )}

            {modo === "itemCompartilhado" && (
              <div className="mt-4 space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Marque os itens que entram nesta divisão (ex.: porção ÷ pessoas).</p>
                {produtos.map((it) => linhaProduto(it, false))}
                {itensSelecionados.size > 0 && (
                  <Stepper valor={pessoas} min={2} max={30} onChange={setPessoas} />
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--pp-border)] pt-2.5">
              <button type="button" onClick={() => onImprimirPreContaPorParte?.(dadosParteAtual())} className="h-9 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-body)]">
                Imprimir pré-conta por parte
              </button>
              <button type="button" onClick={onEmitirUmaNfcePorParte} className="h-9 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-body)]">
                Uma NFC-e por parte
              </button>
              <button type="button" onClick={onDeixarParteEmAberto} className="h-9 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-body)]">
                Deixar parte em aberto na mesa
              </button>
            </div>
          </section>

          {/* Coluna direita */}
          <section className="flex flex-col gap-3">
            <div className="rounded-xl bg-[#012E46] p-3">
              <div className="flex items-baseline justify-between text-white">
                <span className="text-[12px] font-semibold text-white/70">Total da conta</span>
                <span className="text-[15px] font-semibold tabular-nums">{formatCurrency(total)}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between text-white">
                <span className="text-[12px] font-semibold text-white/70">Já recebido</span>
                <span className="text-[15px] font-semibold tabular-nums">{formatCurrency(recebido)}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between border-t border-white/15 pt-2">
                <span className="text-[13px] font-semibold uppercase tracking-wide text-[#F38525]">Falta</span>
                <span className="text-xl font-semibold tabular-nums text-[#F38525]">{formatCurrency(falta)}</span>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
              <label className="mb-2.5 block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Nome de quem paga (opcional)</span>
                <input
                  value={nomePagador}
                  onChange={(evento) => setNomePagador(evento.target.value.slice(0, 30))}
                  placeholder="Ex.: Marco"
                  autoComplete="off"
                  data-testid="dividir-nome-pagador"
                  className="h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-2.5 text-[13px] font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]"
                />
              </label>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Forma de pagamento</h3>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {formasPagamento.slice(0, 6).map((f, i) => {
                  const on = formaSel?.id != null ? formaSel.id === f.id : formaSel?.nome === f.nome;
                  return (
                    <button
                      key={f.id ?? f.nome}
                      type="button"
                      onClick={() => setFormaSel(f)}
                      aria-pressed={on}
                      className={`h-10 rounded-lg border px-1.5 text-[11.5px] font-semibold ${on ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] text-[var(--pp-text-body)]"}`}
                    >
                      {i + 1} · {f.nome}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div>
                  <span className="mb-1 block text-[10.5px] font-semibold uppercase text-[var(--pp-text-muted)]">Valor desta parte</span>
                  <div className="flex h-10 items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 text-[15px] font-semibold tabular-nums text-[var(--pp-text)]">
                    {valorDestaParteTxt}
                  </div>
                </div>
                <div>
                  <span className="mb-1 block text-[10.5px] font-semibold uppercase text-[var(--pp-text-muted)]">Valor recebido</span>
                  <input
                    value={valorRecebidoTxt === "" ? "" : numeroParaMoeda(valorRecebido)}
                    onChange={(evento) => setValorRecebidoTxt(evento.target.value.replace(/\D/g, "").slice(0, 9))}
                    inputMode="numeric"
                    placeholder="0,00"
                    className="h-10 w-full rounded-lg border-2 border-[#012E46] px-2.5 text-right text-[15px] font-semibold tabular-nums outline-none"
                  />
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {VALORES_RAPIDOS.map((v) => (
                  <button key={v} type="button" onClick={() => setValorRecebidoTxt(String(v * 100))} className="h-9 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-body)]">
                    R$ {v}
                  </button>
                ))}
                <button type="button" onClick={() => setValorRecebidoTxt(String(Math.round(valorAReceber * 100)))} className="h-9 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-body)]">
                  Valor exato
                </button>
              </div>

              {troco > 0 && (
                <div className="mt-2 flex items-baseline justify-between rounded-lg bg-[var(--pp-primary-soft)] px-3 py-2">
                  <span className="text-[12px] font-semibold text-[var(--pp-primary-text)]">Troco</span>
                  <span className="text-[15px] font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(troco)}</span>
                </div>
              )}

              <button
                type="button"
                onClick={lancarPagamento}
                disabled={!formaSel || !(valorAReceber > 0)}
                className="btn-laranja mt-3 h-11 w-full rounded-xl text-[13px] font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Lançar pagamento <span className="ml-1 hidden opacity-70 sm:inline">Enter</span>
              </button>

              <div className="mt-3 border-t border-[var(--pp-border)] pt-3">
                <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Pagamentos lançados</h4>
                {pagamentos.length === 0 ? (
                  <p className="text-[11.5px] font-semibold text-[var(--pp-text-muted)]">Nenhum pagamento ainda.</p>
                ) : (
                  <ul className="space-y-1">
                    {pagamentos.map((p) => (
                      <li key={p.id} className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[var(--pp-text-body)]">
                          {p.forma}{p.pagador ? ` · ${p.pagador}` : p.parte ? ` · Parte ${p.parte}` : ""}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
                          <button type="button" onClick={() => onEstornarPagamento?.(p.id)} className="text-[11px] font-semibold text-[var(--pp-danger)] underline">
                            estornar
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-[10.5px] font-semibold text-[var(--pp-text-muted)]">
                  A conta só finaliza (e emite a NFC-e) quando Falta = R$ 0,00.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
