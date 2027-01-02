import { rotuloDoCaixa } from "../../lib/caixaDoComputador.js";
import { useMemo, useRef, useState } from "react";
import { Lock, CheckCircle2, TriangleAlert } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";
import { numeroDeTexto, textoDoNumero } from "../../lib/valorEmReais.js";
import EntradaReais from "../../components/EntradaReais.jsx";
import CredenciaisOperador from "../../components/admin/CredenciaisOperador";
import { operadorPorCodigo } from "../../lib/caixaControle.js";
import { Aviso, BarraDeTela, Cartao, Tecla, Total } from "../../components/caixa/ui.jsx";
import { BOTAO_BARRA, FOCO, botao } from "../../components/caixa/estilos.js";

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
// Valor calculado (cédulas, "Só o fundo") no formato do que se digita: em reais, como na abertura do caixa.
const emTexto = (n) => (n > 0 ? n.toFixed(2).replace(".", ",") : "");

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
  const [texto, setTexto] = useState("");
  const campoRef = useRef(null);
  const [cedulas, setCedulas] = useState({});
  const [moedas, setMoedas] = useState("");

  const ehDinheiro = (f) => /dinheiro/i.test(f || "");
  const valor = numeroDeTexto(texto) || 0;
  const somarCedulas = (mapaCedulas, valorMoedas) =>
    Math.round((CEDULAS.reduce((s, c) => s + (Number(mapaCedulas[c]) || 0) * c, 0) + (Number(String(valorMoedas).replace(",", ".")) || 0)) * 100) / 100;

  // Contagem de cédulas soma sozinha no "Valor contado" (seção 2 do mockup) — atualizada
  // direto nos handlers abaixo, em vez de um efeito observando o total, pra não disparar
  // setState dentro de um efeito por uma conta que já está disponível no próprio evento.
  function atualizarCedula(c, valorDigitado) {
    const novasCedulas = { ...cedulas, [c]: valorDigitado };
    setCedulas(novasCedulas);
    setTexto(emTexto(somarCedulas(novasCedulas, moedas)));
  }
  function atualizarMoedas(valorDigitado) {
    setMoedas(valorDigitado);
    setTexto(emTexto(somarCedulas(cedulas, valorDigitado)));
  }

  function selecionar(forma) {
    setFinalizadoraSel(forma);
    campoRef.current?.focus(); // escolheu a forma: já pode digitar o valor
    setTexto("");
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
  const deixarSoFundo = () => setTexto(emTexto(Math.max(0, fundoCaixa)));

  const hora = abertoEmISO ? new Date(abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;
  const identidade = [rotuloDoCaixa(caixaNumero) || null, operadorNome || null, hora ? `aberto ${hora}` : null].filter(Boolean).join(" · ");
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
      <BarraDeTela titulo="Fechamento de caixa" tecla="F12" apoio={identidade}
        selo={(
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold" title="Vendas bloqueadas até encerrar ou fechar esta tela">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F38525]" aria-hidden="true" /> Conferência cega
          </span>
        )}>
        <button type="button" onClick={onFechar} className={BOTAO_BARRA}>Fechar <Tecla clara>Esc</Tecla></button>
      </BarraDeTela>

      {/* Andamento: três passos numa linha só */}
      <ol className="flex shrink-0 flex-wrap gap-x-4 gap-y-1.5 border-b border-[#E5E7EB] px-3 py-2 sm:px-5" aria-label="Andamento do fechamento">
        <Passo ok={pendenciasTotal === 0} atual={pendenciasTotal > 0} numero={1} titulo="Pendências" detalhe={pendenciasTotal === 0 ? "nenhuma" : `${pendenciasTotal} em aberto`} />
        <Passo ok={faltam.length === 0} atual={pendenciasTotal === 0 && faltam.length > 0} numero={2} titulo="Valores" detalhe={`${qtdInformadas} de ${formas.length}${faltam.length === 0 && qtdInformadas < formas.length ? " · demais opcionais" : ""}`} />
        <Passo ok={false} atual={pendenciasTotal === 0 && faltam.length === 0} numero={3} titulo="Encerrar e imprimir fita" />
      </ol>

      <div className="grid flex-1 grid-cols-1 content-start gap-3 overflow-y-auto bg-[#F7F9FA] p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <main className="min-w-0 space-y-3">
          {pendenciasTotal > 0 && (
            <Aviso tipo="alerta" role="alert" data-testid="fechamento-pendencias" icone={<TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />}>
              Resolva antes de encerrar: {pendenciasLista.map(([n, rotulo]) => `${n} ${rotulo}`).join(" · ")}.
            </Aviso>
          )}

          <Cartao titulo="Finalizadora" apoio="só o Dinheiro é obrigatório; informe as outras se tiver em mãos">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {formas.map((forma, i) => {
                const ativa = finalizadoraSel === forma;
                const jaInformada = forma in informados;
                return (
                  <button key={forma} type="button" onClick={() => selecionar(forma)} data-testid={`fechamento-finalizadora-${forma}`} aria-pressed={ativa}
                    className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left text-[13px] font-semibold transition ${FOCO} ${
                      ativa ? "border-[#012E46] bg-[#012E46] text-white" : jaInformada ? "border-[#BBE5C8] bg-[#ECF8F0] text-[var(--pp-text)]" : "border-[#E5E7EB] bg-white text-[var(--pp-text)] hover:border-[#012E46]/40"
                    }`}>
                    <span className="flex w-full items-center gap-2">
                      <span className="shrink-0 text-xs opacity-70">{i + 1}</span>
                      <span className="min-w-0 flex-1 pp-cabe">{forma}</span>
                      {jaInformada && !ativa && <CheckCircle2 size={15} className="shrink-0 text-[var(--pp-success)]" aria-hidden="true" />}
                    </span>
                    <span className={`text-xs font-medium ${ativa ? "text-white/75" : "text-[var(--pp-text-muted)]"}`}>
                      {jaInformada ? formatCurrency(informados[forma]) : ehObrigatoria(forma) ? "obrigatório" : "opcional"}
                    </span>
                  </button>
                );
              })}
            </div>
          </Cartao>

          <Cartao titulo="Valor contado" apoio="informe antes de ver o esperado do sistema; a diferença aparece na fita">
            {finalizadoraSel ? (
              <form onSubmit={informar} className="flex flex-wrap items-stretch gap-2">
                <div className="min-w-[180px] flex-1 rounded-xl border-2 border-[#012E46] bg-white px-3 py-1.5">
                  <span className="block text-xs font-medium text-[var(--pp-text-muted)]">Total em {finalizadoraSel}{ehDinheiro(finalizadoraSel) ? " na gaveta" : ""}</span>
                  <EntradaReais ref={campoRef} valor={numeroDeTexto(texto)} aoMudar={(v) => setTexto(textoDoNumero(v))} autoFocus aria-label={`Total contado em ${finalizadoraSel}`} data-testid="fechamento-valor"
                    className="w-full bg-transparent text-right text-3xl font-semibold tabular-nums text-[#012E46] outline-none" />
                </div>
                {ehDinheiro(finalizadoraSel) && <button type="button" onClick={deixarSoFundo} className={botao("secundario")}>Só o fundo</button>}
                <button type="submit" data-testid="fechamento-informar" className={botao("primario", "grande", "min-w-[130px] flex-1 sm:flex-none")}>
                  Informar <Tecla clara className="hidden sm:inline">Enter</Tecla>
                </button>
              </form>
            ) : (
              <Aviso tipo="ok">Todas as finalizadoras já foram informadas.</Aviso>
            )}
          </Cartao>

          {finalizadoraSel && ehDinheiro(finalizadoraSel) && (
            <Cartao titulo="Contagem do dinheiro" apoio="opcional, soma sozinha">
              <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-4">
                {CEDULAS.map((c) => (
                  <label key={c} className="rounded-xl border border-[#E5E7EB] px-2.5 py-1.5 focus-within:border-[#012E46]">
                    <span className="block text-xs font-medium text-[var(--pp-text-muted)]">R$ {c}</span>
                    <input type="number" min="0" inputMode="numeric" value={cedulas[c] ?? ""} onChange={(e) => atualizarCedula(c, e.target.value.replace(/\D/g, "").slice(0, 4))}
                      data-testid={`fechamento-cedula-${c}`} className="w-full min-w-0 bg-transparent text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none" />
                  </label>
                ))}
                <label className="col-span-2 rounded-xl border border-[#E5E7EB] px-2.5 py-1.5 focus-within:border-[#012E46] min-[360px]:col-span-1">
                  <span className="block text-xs font-medium text-[var(--pp-text-muted)]">Moedas R$</span>
                  <EntradaReais valor={numeroDeTexto(moedas)} aoMudar={(v) => atualizarMoedas(textoDoNumero(v))} data-testid="fechamento-moedas"
                    className="w-full min-w-0 bg-transparent text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none" />
                </label>
              </div>
            </Cartao>
          )}
        </main>

        <aside className="space-y-3 lg:sticky lg:top-0">
          <Cartao titulo="Valores informados">
            <div className="space-y-1.5">
              {formas.map((forma) => (
                <div key={forma} className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span className="text-[var(--pp-text-body)]">{forma}</span>
                  {forma in informados ? (
                    <span className="flex items-center gap-2">
                      <span className="font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(informados[forma])}</span>
                      <button type="button" onClick={() => corrigir(forma)} className={botao("secundario", "compacto")}>corrigir</button>
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--pp-text-muted)]">não informado · {ehObrigatoria(forma) ? "obrigatório" : "opcional"}</span>
                  )}
                </div>
              ))}
            </div>
            <Total rotulo="Total informado" valor={formatCurrency(totalInformado)} className="mt-3" data-testid="fechamento-total-informado" />
          </Cartao>

          {exigeOperador && (
            <Cartao data-testid="fechamento-operador">
              <CredenciaisOperador operadores={operadoresCaixa} valor={credenciais} onChange={setCredenciais} rotulo="Operador que fecha" />
            </Cartao>
          )}
          <button type="button" onClick={() => (exigeOperador ? onEncerrar?.(informados, cedulasDinheiro, credenciais) : onEncerrar?.(informados, cedulasDinheiro))}
            disabled={!podeEncerrar} data-testid="fechamento-encerrar" className={botao("primario", "grande", "w-full")}>
            Encerrar caixa e imprimir fita <Tecla clara className="hidden sm:inline">F12</Tecla>
          </button>
          <p className="flex items-start gap-1.5 px-1 text-xs text-[var(--pp-text-muted)]">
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
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        ok ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]" : atual ? "bg-[#012E46] text-white" : "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"
      }`}>
        {ok ? <CheckCircle2 size={14} aria-hidden="true" /> : numero}
      </span>
      <span className="text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</span>
      {detalhe && <span className="text-[12px] text-[var(--pp-text-muted)]">{detalhe}</span>}
    </li>
  );
}
