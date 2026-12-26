import { useMemo, useState } from "react";
import { Lock, CheckCircle2, TriangleAlert } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";
import CredenciaisOperador from "../../components/admin/CredenciaisOperador";
import { operadorPorCodigo } from "../../lib/caixaControle.js";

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
  exigePin = true,
  caixaNumero = "",
  operadorNome = "",
  abertoEmISO = null,
  fundoCaixa = 0,
  formasPagamento = [],
  pendencias = { mesasAbertas: 0, comandasAbertas: 0, balcaoAberto: 0, externoAberto: 0 },
  processando = false,
  // Controle financeiro SIM: lista dos operadores ativos; o operador se identifica com código + senha.
  operadoresCaixa = null,
  onEncerrar,
  onFechar,
}) {
  const [credenciais, setCredenciais] = useState({ codigo: "", senha: "" });
  const exigeOperador = Array.isArray(operadoresCaixa);
  const operadorOk = !exigeOperador || (!!operadorPorCodigo(operadoresCaixa, credenciais.codigo) && credenciais.senha !== "");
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
  // Só o Dinheiro é obrigatório (é o que está na gaveta). As demais finalizadoras são opcionais:
  // o operador informa apenas o que tem em mãos. Loja sem Dinheiro cadastrado: todas continuam obrigatórias.
  const obrigatorias = formas.some(ehDinheiro) ? formas.filter(ehDinheiro) : formas;
  const ehObrigatoria = (f) => obrigatorias.includes(f);
  const faltam = obrigatorias.filter((f) => !(f in informados));
  const qtdInformadas = formas.filter((f) => f in informados).length;
  const pendenciasTotal = (pendencias.mesasAbertas || 0) + (pendencias.comandasAbertas || 0) + (pendencias.balcaoAberto || 0) + (pendencias.externoAberto || 0);
  const podeEncerrar = faltam.length === 0 && pendenciasTotal === 0 && !processando && operadorOk;
  const deixarSoFundo = () => setDigitos(String(Math.round(Math.max(0, fundoCaixa) * 100)));

  const hora = abertoEmISO ? new Date(abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
  const identidade = [caixaNumero ? `Caixa ${caixaNumero}` : null, operadorNome || null, hora ? `aberto ${hora}` : null].filter(Boolean).join(" · ");
  const pendenciasLista = [
    [pendencias.mesasAbertas, "mesa(s) aberta(s)"],
    [pendencias.comandasAbertas, "comanda(s) aberta(s)"],
    [pendencias.balcaoAberto, "balcão em aberto"],
    [pendencias.externoAberto, "pedido(s) externo(s) em aberto"],
  ].filter(([n]) => Number(n) > 0);

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-white"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}
      data-testid="tela-fechamento-caixa"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 bg-[#012E46] px-3 py-2.5 text-white sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="pp-titulo-barra text-[15px] font-semibold">Fechamento de caixa</h1>
          <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold">F12</kbd>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90" title="Vendas bloqueadas até encerrar ou fechar esta tela">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F38525]" aria-hidden="true" /> Conferência cega
          </span>
        </div>
        <div className="flex items-center gap-3">
          {identidade && <p className="hidden text-[12px] text-white/70 sm:block">{identidade}</p>}
          <button type="button" onClick={onFechar} className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-white/20 px-2.5 text-[12px] font-semibold text-white transition hover:bg-white/10">
            Fechar <kbd className="rounded bg-black/20 px-1 text-[10px]">Esc</kbd>
          </button>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-1 content-start gap-3 overflow-y-auto bg-[var(--pp-bg)] p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <main className="min-w-0 space-y-3">
          {/* Andamento: três passos numa linha só */}
          <ol className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5" aria-label="Andamento do fechamento">
            <Passo ok={pendenciasTotal === 0} atual={pendenciasTotal > 0} numero={1} titulo="Pendências" detalhe={pendenciasTotal === 0 ? "nenhuma" : `${pendenciasTotal} em aberto`} />
            <Passo ok={faltam.length === 0} atual={pendenciasTotal === 0 && faltam.length > 0} numero={2} titulo="Valores" detalhe={`${qtdInformadas} de ${formas.length}${faltam.length === 0 && qtdInformadas < formas.length ? " · demais opcionais" : ""}`} />
            <Passo ok={false} atual={pendenciasTotal === 0 && faltam.length === 0} numero={3} titulo="Encerrar e imprimir fita" />
          </ol>

          {pendenciasTotal > 0 && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5" data-testid="fechamento-pendencias">
              <TriangleAlert size={15} className="mt-0.5 shrink-0 text-[#012E46]" aria-hidden="true" />
              <p className="text-[13px] text-[#012E46]">
                <span className="font-semibold">Resolva antes de encerrar: </span>
                {pendenciasLista.map(([n, rotulo]) => `${n} ${rotulo}`).join(" · ")}.
              </p>
            </div>
          )}

          <section className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
            <h2 className="mb-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">Finalizadora <span className="font-normal">· só o Dinheiro é obrigatório; informe as outras se tiver em mãos</span></h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {formas.map((forma, i) => {
                const ativa = finalizadoraSel === forma;
                const jaInformada = forma in informados;
                return (
                  <button
                    key={forma}
                    type="button"
                    onClick={() => selecionar(forma)}
                    data-testid={`fechamento-finalizadora-${forma}`}
                    className={`flex min-h-11 flex-wrap items-center gap-x-2 rounded-lg border px-2.5 py-1 text-left text-[13px] font-semibold transition ${
                      ativa ? "border-[#012E46] bg-[#012E46] text-white" : jaInformada ? "border-[var(--pp-success)]/40 bg-[var(--pp-success)]/10 text-[var(--pp-text)]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:border-[#012E46]/40"
                    }`}
                  >
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] ${ativa ? "bg-white/20" : "bg-[var(--pp-bg)]"}`}>{i + 1}</span>
                    <span className="pp-cabe">{forma}</span>
                    {!jaInformada && (
                      <span className={`ml-auto shrink-0 text-[10px] font-semibold ${ativa ? "text-white/70" : "text-[var(--pp-text-muted)]"}`}>{ehObrigatoria(forma) ? "obrigatório" : "opcional"}</span>
                    )}
                    {jaInformada && !ativa && <CheckCircle2 size={14} className="ml-auto shrink-0 text-[var(--pp-success)]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          {finalizadoraSel && ehDinheiro(finalizadoraSel) && (
            <section className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
              <h2 className="mb-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">Contagem do dinheiro <span className="font-normal">· opcional, soma sozinha</span></h2>
              <div className="grid grid-cols-4 gap-2">
                {CEDULAS.map((c) => (
                  <label key={c} className="rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1.5 focus-within:border-[#012E46]">
                    <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">R$ {c}</span>
                    <input
                      type="number" min="0" inputMode="numeric"
                      value={cedulas[c] ?? ""}
                      onChange={(e) => atualizarCedula(c, e.target.value.replace(/\D/g, "").slice(0, 4))}
                      data-testid={`fechamento-cedula-${c}`}
                      className="w-full bg-transparent text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none"
                    />
                  </label>
                ))}
                <label className="col-span-2 rounded-lg border border-[var(--pp-border)] bg-white px-2.5 py-1.5 focus-within:border-[#012E46]">
                  <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">Moedas R$</span>
                  <input
                    inputMode="decimal"
                    value={moedas}
                    onChange={(e) => atualizarMoedas(e.target.value.replace(/[^\d,]/g, ""))}
                    data-testid="fechamento-moedas"
                    className="w-full bg-transparent text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </label>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
            <h2 className="text-[12px] font-semibold text-[var(--pp-text-muted)]">Valor contado</h2>
            <p className="mb-2 text-[12px] text-[var(--pp-text-muted)]">Conte e informe antes de ver o esperado do sistema: a diferença aparece na fita, sem ajuste na contagem.</p>
            {finalizadoraSel ? (
              <form onSubmit={informar} className="flex flex-wrap items-stretch gap-2">
                <div className="min-w-[180px] flex-1 rounded-lg border-2 border-[#012E46] bg-white px-3 py-1.5">
                  <span className="block text-[11px] font-semibold text-[var(--pp-text-muted)]">Total em {finalizadoraSel}{ehDinheiro(finalizadoraSel) ? " na gaveta" : ""}</span>
                  <input
                    value={digitos === "" ? "" : numeroParaMoeda(valor)}
                    onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, 9))}
                    inputMode="numeric"
                    placeholder="0,00"
                    autoFocus
                    aria-label={`Total contado em ${finalizadoraSel}`}
                    data-testid="fechamento-valor"
                    className="w-full bg-transparent text-xl font-semibold tabular-nums text-[var(--pp-text)] outline-none"
                  />
                </div>
                {ehDinheiro(finalizadoraSel) && (
                  <button type="button" onClick={deixarSoFundo} className="min-h-11 rounded-lg border border-[var(--pp-border)] bg-white px-3 text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[#012E46]/40">Só o fundo</button>
                )}
                <button type="submit" data-testid="fechamento-informar" style={{ backgroundColor: "#F38525" }} className="flex min-h-11 min-w-[120px] items-center justify-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-[#012E46]">
                  Informar <kbd className="rounded bg-black/10 px-1 text-[10px]">Enter</kbd>
                </button>
              </form>
            ) : (
              <p className="text-[13px] font-semibold text-[var(--pp-text-muted)]">Todas as finalizadoras já foram informadas.</p>
            )}
          </section>
        </main>

        <aside className="space-y-3 lg:sticky lg:top-0">
          <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
            <h3 className="text-[12px] font-semibold text-[var(--pp-text-muted)]">Valores informados</h3>
            <div className="mt-2 space-y-1.5">
              {formas.map((forma) => (
                <div key={forma} className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="text-[var(--pp-text-body)]">{forma}</span>
                  {forma in informados ? (
                    <span className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(informados[forma])}</span>
                      <button type="button" onClick={() => corrigir(forma)} className="text-[12px] font-semibold text-[var(--pp-primary-text)] underline">corrigir</button>
                    </span>
                  ) : (
                    <span className="text-[12px] text-[var(--pp-text-muted)]">não informado · {ehObrigatoria(forma) ? "obrigatório" : "opcional"}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-end justify-between border-t border-dashed border-[var(--pp-border)] pt-3">
              <span className="text-[12px] font-semibold text-[var(--pp-text-muted)]">Total informado</span>
              <span className="text-xl font-semibold tabular-nums text-[#012E46]" data-testid="fechamento-total-informado">{formatCurrency(totalInformado)}</span>
            </div>
          </div>

          {exigeOperador && (
            <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="fechamento-operador">
              <CredenciaisOperador operadores={operadoresCaixa} valor={credenciais} onChange={setCredenciais} rotulo="Operador que fecha" />
            </div>
          )}
          <button
            type="button"
            onClick={() => (exigeOperador ? onEncerrar?.(informados, cedulasDinheiro, credenciais) : onEncerrar?.(informados, cedulasDinheiro))}
            disabled={!podeEncerrar}
            data-testid="fechamento-encerrar"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#012E46] text-[13px] font-semibold text-white transition hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Encerrar caixa e imprimir fita <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px]">F12</kbd>
          </button>
          <p className="flex items-start gap-1.5 px-1 text-[12px] text-[var(--pp-text-muted)]">
            <Lock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{exigePin ? "Pede a senha do supervisor. " : ""}Depois de encerrar, os valores só mudam pela tesouraria.</span>
          </p>
        </aside>
      </div>
    </div>
  );
}

function Passo({ ok, atual, numero, titulo, detalhe }) {
  return (
    <li className="flex items-center gap-2" aria-current={atual ? "step" : undefined}>
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
        ok ? "bg-[var(--pp-success)]/15 text-[var(--pp-success)]" : atual ? "bg-[#012E46] text-white" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"
      }`}>
        {ok ? <CheckCircle2 size={14} aria-hidden="true" /> : numero}
      </span>
      <span className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</span>
      {detalhe && <span className="text-[12px] text-[var(--pp-text-muted)]">{detalhe}</span>}
    </li>
  );
}
