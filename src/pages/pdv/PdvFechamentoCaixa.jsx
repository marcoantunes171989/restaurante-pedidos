import { useMemo, useState } from "react";
import { Lock, CheckCircle2, TriangleAlert } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";

// ════════════════════════════════════════════════════════════════════════
//  Fechamento de Caixa (F12) — mockup do usuário, 05/12/2026: conferência
//  CEGA por finalizadora (o operador informa o que contou SEM ver o
//  esperado do sistema antes — só aparece depois, na fita impressa, ver
//  pdvCuponsTermicos.js). Antes desta tela, F12 só navegava pra um modal
//  genérico de admin que já mostrava o esperado em dinheiro na hora,
//  sem nenhuma conferência por forma de pagamento (Pix/Crédito/Débito/
//  Vale-refeição/Outros ficavam de fora). Por decisão do usuário, vira
//  conferência cega de verdade pra todas as finalizadoras, com o banco
//  guardando o valor informado de cada uma (migration 277).
//
//  "Pedidos por link" do mockup original não existe como campo próprio
//  no projeto — só "pedido externo" de forma genérica (mesmo ajuste já
//  documentado em PdvListaUnica.jsx) — por isso a pendência aqui é
//  "mesas abertas / comandas abertas / pedidos externos em aberto", os
//  três grupos que o sistema realmente distingue, com contagem real.
// ════════════════════════════════════════════════════════════════════════

const CEDULAS = [200, 100, 50, 20, 10, 5, 2];

export default function PdvFechamentoCaixa({
  caixaNumero = "",
  operadorNome = "",
  abertoEmISO = null,
  fundoCaixa = 0,
  formasPagamento = [],
  pendencias = { mesasAbertas: 0, comandasAbertas: 0, balcaoAberto: 0, externoAberto: 0 },
  processando = false,
  onEncerrar,
  onFechar,
}) {
  const formas = useMemo(() => formasPagamento.map((f) => (f.nome || "").trim()).filter(Boolean), [formasPagamento]);
  const [informados, setInformados] = useState({});
  // Contagem de cédulas do Dinheiro (seção 2), guardada à parte quando informada de verdade —
  // vai pra seção 6 da fita impressa (relatorioFechamentoCaixa.js); se o operador digitou o
  // total direto, sem usar a contagem, fica null (a fita avisa "não informada", nunca inventa).
  const [cedulasDinheiro, setCedulasDinheiro] = useState(null);
  const [finalizadoraSel, setFinalizadoraSel] = useState(formas[0] || null);
  const [digitos, setDigitos] = useState("");
  const [cedulas, setCedulas] = useState({});
  const [moedas, setMoedas] = useState("");

  const ehDinheiro = (f) => /dinheiro/i.test(f || "");
  const valor = Number(digitos || 0) / 100;
  const somarCedulas = (mapaCedulas, valorMoedas) =>
    Math.round((CEDULAS.reduce((s, c) => s + (Number(mapaCedulas[c]) || 0) * c, 0) + (Number(String(valorMoedas).replace(",", ".")) || 0)) * 100) / 100;

  // Contagem de cédulas soma sozinha no "Valor contado" (seção 2 do mockup) — atualizada
  // direto nos handlers abaixo, em vez de um efeito observando o total, pra não disparar
  // setState dentro de um efeito por uma conta que já está disponível no próprio evento.
  function atualizarCedula(c, valorDigitado) {
    const novasCedulas = { ...cedulas, [c]: valorDigitado };
    setCedulas(novasCedulas);
    setDigitos(String(Math.round(somarCedulas(novasCedulas, moedas) * 100)));
  }
  function atualizarMoedas(valorDigitado) {
    setMoedas(valorDigitado);
    setDigitos(String(Math.round(somarCedulas(cedulas, valorDigitado) * 100)));
  }

  function selecionar(forma) {
    setFinalizadoraSel(forma);
    setDigitos("");
    setCedulas({});
    setMoedas("");
  }

  function informar(e) {
    e?.preventDefault();
    if (!finalizadoraSel || processando) return;
    const atualizados = { ...informados, [finalizadoraSel]: valor };
    setInformados(atualizados);
    const usouContagem = Object.values(cedulas).some((q) => Number(q) > 0) || Number(String(moedas).replace(",", ".")) > 0;
    if (ehDinheiro(finalizadoraSel)) setCedulasDinheiro(usouContagem ? { ...cedulas, moedas } : null);
    selecionar(formas.find((f) => !(f in atualizados)) || null);
  }

  function corrigir(forma) {
    setInformados((cur) => { const n = { ...cur }; delete n[forma]; return n; });
    if (ehDinheiro(forma)) setCedulasDinheiro(null);
    selecionar(forma);
  }

  const totalInformado = Object.values(informados).reduce((s, v) => s + (Number(v) || 0), 0);
  const faltam = formas.filter((f) => !(f in informados));
  const pendenciasTotal = (pendencias.mesasAbertas || 0) + (pendencias.comandasAbertas || 0) + (pendencias.balcaoAberto || 0) + (pendencias.externoAberto || 0);
  const podeEncerrar = faltam.length === 0 && pendenciasTotal === 0 && !processando;
  const deixarSoFundo = () => setDigitos(String(Math.round(Math.max(0, fundoCaixa) * 100)));

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-white"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}
      data-testid="tela-fechamento-caixa"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[#012E46] px-4 py-3 text-white sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base font-black uppercase tracking-tight sm:text-lg">Fechamento de caixa</h1>
          <kbd className="rounded-md bg-white/15 px-2 py-0.5 text-[11px] font-black">F12</kbd>
          <span className="flex items-center gap-1.5 rounded-full bg-[#F38525]/20 px-2.5 py-1 text-[11px] font-bold text-[var(--pp-laranja)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F38525]" aria-hidden="true" /> Conferência cega · vendas bloqueadas
          </span>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold text-white/70">
            {[caixaNumero ? `Caixa ${caixaNumero}` : null, operadorNome ? `Operador ${operadorNome}` : null, abertoEmISO ? `aberto ${new Date(abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : null].filter(Boolean).join(" · ")}
          </p>
          <button type="button" onClick={onFechar} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/10">
            Fechar <kbd className="ml-1 rounded bg-black/20 px-1 text-[10px]">Esc</kbd>
          </button>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-[var(--pp-bg)] p-4 lg:grid-cols-[260px_1fr_300px] sm:p-6">
        {/* Coluna esquerda: passos + explicação do cego */}
        <aside className="space-y-3">
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3.5">
            <PassoLinha ok={pendenciasTotal === 0} numero={1} titulo="Pendências"
              descricao={`${pendencias.mesasAbertas || 0} mesa(s) aberta(s) · ${pendencias.comandasAbertas || 0} comanda(s) aberta(s) · ${pendencias.balcaoAberto || 0} balcão em aberto · ${pendencias.externoAberto || 0} pedido(s) externo(s) em aberto`} />
            <PassoLinha ok={faltam.length === 0} atual={pendenciasTotal === 0 && faltam.length > 0} numero={2} titulo="Informar valores"
              descricao="Por finalizadora, sem ver o esperado" />
            <PassoLinha ok={false} atual={pendenciasTotal === 0 && faltam.length === 0} numero={3} titulo="Encerrar e imprimir fita"
              descricao="Comparativo vai para a tesouraria" ultimo />
          </div>
          <div className="rounded-2xl border border-[#F5DFA3] bg-[#FFFBEB] p-3.5">
            <p className="text-xs font-black uppercase tracking-wide text-[#8A5200]">Por que cego?</p>
            <p className="mt-1 text-xs font-semibold leading-relaxed text-[#8A5200]">
              O operador conta e informa antes de ver o valor do sistema. Assim a diferença aparece como ela é, sem ajuste na contagem.
            </p>
          </div>
        </aside>

        {/* Centro: 1. Finalizadora / 2. Contagem / 3. Valor contado */}
        <main className="space-y-5">
          <section>
            <h2 className="mb-2 text-xs font-black uppercase tracking-wide text-[var(--pp-text-muted)]">1. Finalizadora</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {formas.map((forma, i) => {
                const ativa = finalizadoraSel === forma;
                const jaInformada = forma in informados;
                return (
                  <button
                    key={forma}
                    type="button"
                    onClick={() => selecionar(forma)}
                    data-testid={`fechamento-finalizadora-${forma}`}
                    className={`flex min-h-14 items-center gap-2 rounded-xl border px-3 text-left text-sm font-black transition ${
                      ativa ? "border-[#012E46] bg-[#012E46] text-white" : jaInformada ? "border-[var(--pp-success)]/40 bg-[var(--pp-success)]/10 text-[var(--pp-text)]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)]"
                    }`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] ${ativa ? "bg-white/20" : "bg-[var(--pp-bg)]"}`}>{i + 1}</span>
                    <span className="min-w-0 truncate">{forma}</span>
                    {jaInformada && !ativa && <CheckCircle2 size={15} className="ml-auto shrink-0 text-[var(--pp-success)]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          {finalizadoraSel && ehDinheiro(finalizadoraSel) && (
            <section>
              <h2 className="mb-2 text-xs font-black uppercase tracking-wide text-[var(--pp-text-muted)]">2. Contagem do dinheiro (opcional, soma sozinha)</h2>
              <div className="grid grid-cols-4 gap-2">
                {CEDULAS.map((c) => (
                  <label key={c} className="rounded-xl border border-[var(--pp-border)] bg-white px-2.5 py-2">
                    <span className="block text-xs font-bold text-[var(--pp-text-muted)]">R$ {c}</span>
                    <input
                      type="number" min="0" inputMode="numeric"
                      value={cedulas[c] ?? ""}
                      onChange={(e) => atualizarCedula(c, e.target.value.replace(/\D/g, "").slice(0, 4))}
                      data-testid={`fechamento-cedula-${c}`}
                      className="mt-0.5 w-full bg-transparent text-lg font-black tabular-nums text-[var(--pp-text)] outline-none"
                    />
                  </label>
                ))}
                <label className="col-span-2 rounded-xl border border-[var(--pp-border)] bg-white px-2.5 py-2">
                  <span className="block text-xs font-bold text-[var(--pp-text-muted)]">Moedas R$</span>
                  <input
                    inputMode="decimal"
                    value={moedas}
                    onChange={(e) => atualizarMoedas(e.target.value.replace(/[^\d,]/g, ""))}
                    data-testid="fechamento-moedas"
                    className="mt-0.5 w-full bg-transparent text-lg font-black tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </label>
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-2 text-xs font-black uppercase tracking-wide text-[var(--pp-text-muted)]">3. Valor contado</h2>
            {finalizadoraSel ? (
              <form onSubmit={informar} className="flex items-stretch gap-2">
                <div className="flex-1 rounded-xl border-2 border-[var(--pp-primary-text)] bg-white px-3 py-2">
                  <span className="block text-xs font-bold text-[var(--pp-text-muted)]">Total em {finalizadoraSel}{ehDinheiro(finalizadoraSel) ? " na gaveta" : ""}</span>
                  <input
                    value={digitos === "" ? "" : numeroParaMoeda(valor)}
                    onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 9))}
                    inputMode="numeric"
                    placeholder="0,00"
                    autoFocus
                    aria-label={`Total contado em ${finalizadoraSel}`}
                    data-testid="fechamento-valor"
                    className="w-full bg-transparent text-2xl font-black tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  {ehDinheiro(finalizadoraSel) && (
                    <button type="button" onClick={deixarSoFundo} className="min-h-9 rounded-xl border border-[var(--pp-border)] bg-white px-2 text-[11px] font-bold text-[var(--pp-text-body)]">Só o fundo</button>
                  )}
                  <button type="submit" data-testid="fechamento-informar" style={{ backgroundColor: "#F38525" }} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-black text-[#012E46]">
                    Informar <kbd className="rounded bg-black/10 px-1 text-[10px]">Enter</kbd>
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-sm font-semibold text-[var(--pp-text-muted)]">Todas as finalizadoras já foram informadas.</p>
            )}
          </section>
        </main>

        {/* Direita: valores informados + encerrar */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4">
            <h3 className="text-xs font-black uppercase tracking-wide text-[var(--pp-text-muted)]">Valores informados</h3>
            <div className="mt-2 space-y-2">
              {formas.map((forma) => (
                <div key={forma} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-[var(--pp-text-body)]">{forma}</span>
                  {forma in informados ? (
                    <span className="flex items-center gap-2">
                      <span className="font-black tabular-nums text-[var(--pp-text)]">{formatCurrency(informados[forma])}</span>
                      <button type="button" onClick={() => corrigir(forma)} className="text-xs font-bold text-[var(--pp-primary-text)] underline">corrigir</button>
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-[var(--pp-text-muted)]">não informado</span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-end justify-between border-t border-dashed border-[var(--pp-border)] pt-3">
              <span className="text-xs font-black uppercase tracking-wide text-[var(--pp-text)]">Total informado</span>
              <span className="text-xl font-black tabular-nums text-[var(--pp-primary-text)]" data-testid="fechamento-total-informado">{formatCurrency(totalInformado)}</span>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5">
            <Lock size={15} className="mt-0.5 shrink-0 text-[var(--pp-text-muted)]" aria-hidden="true" />
            <p className="text-xs font-semibold text-[var(--pp-text-muted)]">
              O valor esperado só aparece na fita, depois de encerrar. Depois disso os valores não podem ser alterados, só ajustados pela tesouraria.
            </p>
          </div>

          {pendenciasTotal > 0 && (
            <p role="alert" className="flex items-center gap-1.5 text-xs font-bold text-[var(--pp-danger)]">
              <TriangleAlert size={14} aria-hidden="true" /> Resolva as pendências antes de encerrar.
            </p>
          )}

          <button
            type="button"
            onClick={() => onEncerrar?.(informados, cedulasDinheiro)}
            disabled={!podeEncerrar}
            data-testid="fechamento-encerrar"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#012E46] text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            Encerrar caixa e imprimir fita <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px]">F12</kbd>
          </button>
          <p className="text-center text-[11px] font-semibold text-[var(--pp-text-muted)]">Pede a senha do supervisor para encerrar</p>
        </aside>
      </div>
    </div>
  );
}

function PassoLinha({ ok, atual, numero, titulo, descricao, ultimo = false }) {
  return (
    <div className={`flex gap-2.5 ${ultimo ? "" : "pb-3"}`}>
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
        ok ? "bg-[var(--pp-success)]/15 text-[var(--pp-success)]" : atual ? "bg-[#012E46] text-white" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"
      }`}>
        {ok ? <CheckCircle2 size={16} aria-hidden="true" /> : numero}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-black text-[var(--pp-text)]">{titulo}</p>
        <p className="text-xs font-semibold leading-snug text-[var(--pp-text-muted)]">{descricao}</p>
      </div>
    </div>
  );
}
