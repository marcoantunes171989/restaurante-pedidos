import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Scale, Settings } from "lucide-react";
import { formatCurrency, produtoPorPeso } from "./pdvHelpers";
import { MOTIVOS_PESO, VELOCIDADES_TOLEDO, calcularPrato, formatarKg } from "../../lib/balanca/protocoloToledo";
import {
  definirPesoSimulado, escolherPortaWebSerial, lerConfigBalanca, lerPesoEstavel, pedidosAoEmulador,
  salvarConfigBalanca, simulacaoPermitida, webSerialDisponivel,
} from "../../lib/balanca/conexaoBalanca";

// ════════════════════════════════════════════════════════════════════════
//  Pesar prato (Ctrl+B) — comida por quilo com balança Toledo Prix ligada
//  no computador do caixa.
//
//  Fluxo: a conta (comanda) já está aberta no PDV → o operador põe o prato
//  na balança → esta janela pede o peso, espera ficar parado, desconta a
//  tara (prato vazio) e mostra peso × preço por kg → Enter lança na conta.
//
//  O peso NUNCA é digitado (regra de venda por peso): só a balança informa.
//  A configuração (porta, velocidade, tara, produto) é deste computador e
//  fica na aba "Configurar balança" desta mesma janela.
// ════════════════════════════════════════════════════════════════════════

const CONEXOES = [
  { id: "qz", nome: "QZ Tray (recomendado)" },
  { id: "webserial", nome: "Navegador (Chrome/Edge)" },
  { id: "simulada", nome: "Balança simulada (teste)" },
];

const kgParaTexto = (kg) => (Number(kg) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const textoParaKg = (t) => Math.max(0, Number(String(t || "").replace(/\./g, "").replace(",", ".")) || 0);

// produtoFixo: o operador já clicou num produto por peso (Nova venda / Adicionar item) — pesa esse.
export default function PdvPesarPrato({ products = [], produtoFixo = null, lojaId, contaTitulo = "", onLancar, onFechar, processando = false }) {
  const produtosPeso = useMemo(() => (products || []).filter((p) => p.active !== false && produtoPorPeso(p)), [products]);
  const [config, setConfig] = useState(() => lerConfigBalanca(lojaId));
  const [tela, setTela] = useState(() => (lerConfigBalanca(lojaId).ativa ? "pesar" : "config"));
  const [leitura, setLeitura] = useState({ estado: "parado" }); // parado | lendo | ok | erro
  const [simulado, setSimulado] = useState("0,650");
  const leituraAtual = useRef(0);
  const podeSimular = simulacaoPermitida();

  const produto = (produtoFixo && produtoPorPeso(produtoFixo) ? produtoFixo : null)
    || produtosPeso.find((p) => String(p.id) === String(config.produtoId)) || produtosPeso[0] || null;
  const precoKg = produto ? (produto.precoPromocional != null ? Number(produto.precoPromocional) : Number(produto.price) || 0) : 0;

  // balancando: no emulador, o prato fica instável por 3 leituras e depois para (como um prato real).
  const pesar = useCallback(async (cfg = config, { balancando = false } = {}) => {
    const minha = ++leituraAtual.current;
    if (cfg.conexao === "simulada") definirPesoSimulado(textoParaKg(simulado), balancando ? 3 : 0);
    setLeitura({ estado: "lendo", aviso: balancando ? "Prato balançando — esperando o peso parar…" : "" });
    const r = await lerPesoEstavel(cfg);
    if (minha !== leituraAtual.current) return; // chegou depois de outra leitura: ignora
    if (!r.ok) {
      setLeitura({ estado: "erro", mensagem: r.erro || MOTIVOS_PESO[r.motivo] || MOTIVOS_PESO.INVALIDA });
      return;
    }
    const prato = calcularPrato({ pesoBrutoKg: r.pesoKg, taraKg: cfg.taraKg, precoKg });
    if (!prato.ok) setLeitura({ estado: "erro", mensagem: MOTIVOS_PESO[prato.motivo] });
    else setLeitura({ estado: "ok", prato });
  }, [config, simulado, precoKg]);

  // Ao abrir já pesa (o prato normalmente já está na balança). Trocar de aba chama irParaPesagem().
  useEffect(() => {
    if (tela !== "pesar" || !produto) return undefined;
    const t = setTimeout(() => pesar(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function irParaPesagem() {
    setTela("pesar");
    if (produto) pesar();
    else setLeitura({ estado: "parado" });
  }

  async function lancar() {
    if (leitura.estado !== "ok" || !produto || processando) return;
    await onLancar?.(produto, leitura.prato);
  }

  useEffect(() => {
    // Fase de captura + stopPropagation: Esc/Enter desta janela não chegam à tela de trás
    // (ex.: o Esc fecharia também a "Nova venda" ou o PDV inteiro).
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onFechar?.(); return; }
      if (tela !== "pesar" || e.target?.tagName === "INPUT" || e.target?.tagName === "SELECT") return;
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (leitura.estado === "ok") lancar();
        else if (leitura.estado !== "lendo") pesar();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  function salvar(mudancas) {
    setConfig((c) => salvarConfigBalanca(lojaId, { ...c, ...mudancas }));
  }

  async function pesarTara() {
    if (config.conexao === "simulada") definirPesoSimulado(textoParaKg(simulado));
    setLeitura({ estado: "lendo" });
    const r = await lerPesoEstavel(config);
    if (!r.ok) { setLeitura({ estado: "erro", mensagem: r.erro || MOTIVOS_PESO[r.motivo] }); return; }
    salvar({ taraKg: r.pesoKg });
    setLeitura({ estado: "parado", aviso: `Tara gravada: ${formatarKg(r.pesoKg)}.` });
  }

  const caixaInput = "min-h-11 w-full rounded-xl border-2 border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]";
  const rotulo = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pesar prato"
        data-testid="modal-pesar-prato"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <Scale size={20} aria-hidden="true" className="shrink-0 text-[var(--pp-laranja)]" />
            <h2 className="truncate text-lg font-semibold text-[var(--pp-text)]">{tela === "pesar" ? "Pesar prato" : "Configurar balança"}</h2>
            <kbd className="rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white">Ctrl B</kbd>
          </div>
          <button
            type="button"
            onClick={() => { if (tela === "pesar") { setTela("config"); setLeitura({ estado: "parado" }); } else irParaPesagem(); }}
            disabled={tela === "config" && !config.ativa}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--pp-border)] px-2.5 text-[12px] font-semibold text-[var(--pp-text-body)] disabled:opacity-40"
          >
            {tela === "pesar" ? <><Settings size={14} aria-hidden="true" /> Configurar</> : <><Scale size={14} aria-hidden="true" /> Voltar a pesar</>}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {!produtosPeso.length && (
            <p className="mb-3 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2 text-[12px] font-semibold text-[#012E46]">
              Nenhum produto está marcado como "Vendido por peso". No cadastro do produto (aba Preço), ligue "Vendido por peso".
            </p>
          )}

          {config.conexao === "simulada" && podeSimular && (
            <div className="mb-3 rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-bg)] p-3" data-testid="painel-simulador">
              <p className="mb-1.5 text-[11px] font-semibold text-[var(--pp-text-muted)]">Balança simulada — só para teste (não existe no site de produção)</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--pp-text)]">
                  Peso na balança
                  <input value={simulado} onChange={(e) => setSimulado(e.target.value.replace(/[^\d,]/g, ""))} inputMode="decimal" data-testid="peso-simulado"
                    className="h-9 w-24 rounded-lg border border-[var(--pp-border)] px-2 text-right tabular-nums" /> kg
                </label>
                <button type="button" onClick={() => pesar(config, { balancando: true })}
                  className="h-9 rounded-lg border border-[var(--pp-border)] bg-white px-2 text-[11px] font-semibold text-[var(--pp-text-body)]">
                  Prato balançando
                </button>
                {["INSTAVEL", "SOBRECARGA", "NEGATIVO"].map((m) => (
                  <button key={m} type="button" onClick={async () => {
                    const minha = ++leituraAtual.current;
                    definirPesoSimulado(m);
                    setLeitura({ estado: "lendo" });
                    const r = await lerPesoEstavel(config, { tentativas: 3 });
                    if (minha === leituraAtual.current) setLeitura({ estado: "erro", mensagem: MOTIVOS_PESO[r.motivo] });
                  }}
                    className="h-9 rounded-lg border border-[var(--pp-border)] bg-white px-2 text-[11px] font-semibold text-[var(--pp-text-body)]">
                    {m === "INSTAVEL" ? "Instável" : m === "SOBRECARGA" ? "Sobrecarga" : "Negativo"}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-[var(--pp-text-muted)]" data-testid="contador-emulador">
                Emulador Toledo Prix (mesmo protocolo do cabo: ENQ → STX + peso + ETX) · {pedidosAoEmulador()} leitura(s)
              </p>
            </div>
          )}

          {tela === "pesar" ? (
            <>
              <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">
                Lançar em: <span className="text-[var(--pp-text)]">{contaTitulo || "conta selecionada"}</span>
              </p>
              {produtosPeso.length > 1 && !produtoFixo && (
                <div className="mt-2">
                  <label className={rotulo} htmlFor="pesar-produto">Produto</label>
                  <select id="pesar-produto" value={produto?.id ?? ""} onChange={(e) => { salvar({ produtoId: e.target.value }); setLeitura({ estado: "parado" }); }} className={caixaInput}>
                    {produtosPeso.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              )}

              <div className="mt-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-4 text-center" aria-live="polite" data-testid="resultado-pesagem">
                {leitura.estado === "lendo" && <p className="py-6 text-base font-semibold text-[var(--pp-text-muted)]">{leitura.aviso || "Lendo a balança…"}</p>}
                {leitura.estado === "parado" && <p className="py-6 text-base font-semibold text-[var(--pp-text-muted)]">{leitura.aviso || "Coloque o prato na balança e aperte Enter."}</p>}
                {leitura.estado === "erro" && (
                  <p className="py-5 text-[14px] font-semibold text-[var(--pp-danger)]" role="alert">{leitura.mensagem}</p>
                )}
                {leitura.estado === "ok" && (
                  <>
                    <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">{produto?.name}</p>
                    <p className="mt-1 text-4xl font-semibold tabular-nums text-[var(--pp-text)]" data-testid="peso-liquido">{formatarKg(leitura.prato.pesoLiquidoKg)}</p>
                    <p className="mt-1 text-[12px] tabular-nums text-[var(--pp-text-muted)]">
                      Balança {formatarKg(leitura.prato.pesoBrutoKg)} − prato {formatarKg(leitura.prato.taraKg)} · {formatCurrency(leitura.prato.precoKg)}/kg
                    </p>
                    <p className="mt-2 text-3xl font-semibold tabular-nums text-[var(--pp-laranja)]" data-testid="valor-prato">{formatCurrency(leitura.prato.total)}</p>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] px-3 py-2.5">
                <span className="text-[13px] font-semibold text-[var(--pp-text)]">Usar balança neste computador</span>
                <input type="checkbox" checked={config.ativa} onChange={(e) => salvar({ ativa: e.target.checked })} className="h-5 w-5 accent-[#F38525]" data-testid="balanca-ativa" />
              </label>
              <div>
                <label className={rotulo} htmlFor="balanca-conexao">Como a balança se conecta</label>
                <select id="balanca-conexao" value={config.conexao} onChange={(e) => salvar({ conexao: e.target.value })} className={caixaInput}>
                  {CONEXOES.filter((c) => c.id !== "simulada" || podeSimular).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              {config.conexao === "qz" && (
                <div>
                  <label className={rotulo} htmlFor="balanca-porta">Porta da balança</label>
                  <input id="balanca-porta" value={config.porta} onChange={(e) => salvar({ porta: e.target.value.toUpperCase().trim() })} placeholder="COM3" className={caixaInput} />
                  <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">No Windows: Gerenciador de Dispositivos → Portas (COM e LPT).</p>
                </div>
              )}
              {config.conexao === "webserial" && (
                <button type="button" disabled={!webSerialDisponivel()} onClick={() => escolherPortaWebSerial().then(() => setLeitura({ estado: "parado", aviso: "Porta escolhida." })).catch((err) => setLeitura({ estado: "erro", mensagem: err.message }))}
                  className="min-h-11 w-full rounded-xl border-2 border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text)] disabled:opacity-40">
                  {webSerialDisponivel() ? "Escolher porta da balança" : "Este navegador não acessa a balança"}
                </button>
              )}
              {config.conexao !== "simulada" && (
                <div>
                  <label className={rotulo} htmlFor="balanca-velocidade">Velocidade da porta</label>
                  <select id="balanca-velocidade" value={config.velocidade} onChange={(e) => salvar({ velocidade: Number(e.target.value) })} className={caixaInput}>
                    {VELOCIDADES_TOLEDO.map((v) => <option key={v} value={v}>{v}{v === 2400 ? " (padrão de fábrica)" : ""}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className={rotulo} htmlFor="balanca-tara">Peso do prato vazio (tara)</label>
                <div className="flex gap-2">
                  <input id="balanca-tara" readOnly value={`${kgParaTexto(config.taraKg)} kg`} className={`${caixaInput} bg-[var(--pp-bg)]`} data-testid="tara-atual" />
                  <button type="button" onClick={pesarTara} className="min-h-11 shrink-0 rounded-xl border-2 border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text)]">Pesar prato vazio</button>
                  {config.taraKg > 0 && <button type="button" onClick={() => salvar({ taraKg: 0 })} className="min-h-11 shrink-0 rounded-xl border-2 border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-muted)]">Zerar</button>}
                </div>
                <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Ponha um prato vazio na balança e clique em "Pesar prato vazio". Esse peso é descontado de cada prato.</p>
              </div>
              {leitura.estado === "erro" && <p className="text-[12px] font-semibold text-[var(--pp-danger)]" role="alert">{leitura.mensagem}</p>}
              {leitura.estado === "parado" && leitura.aviso && <p className="text-[12px] font-semibold text-[#1F7A3D]">{leitura.aviso}</p>}
            </div>
          )}
        </div>

        <div className="flex gap-2 border-t border-[var(--pp-border)] px-4 py-3 sm:px-5">
          {tela === "pesar" ? (
            <>
              <button type="button" onClick={() => pesar()} disabled={leitura.estado === "lendo" || !produto}
                className="min-h-12 flex-1 rounded-xl border-2 border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text)] disabled:opacity-40">
                Pesar de novo
              </button>
              <button type="button" onClick={lancar} disabled={leitura.estado !== "ok" || processando} data-testid="lancar-prato"
                className="btn-laranja min-h-12 flex-[2] rounded-xl text-sm font-semibold disabled:opacity-50">
                {processando ? "Lançando…" : "Lançar na conta (Enter)"}
              </button>
            </>
          ) : (
            <button type="button" onClick={irParaPesagem} disabled={!config.ativa}
              className="btn-laranja min-h-12 flex-1 rounded-xl text-sm font-semibold disabled:opacity-50">
              {config.ativa ? "Pronto, ir para a pesagem" : "Ligue a balança para continuar"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
