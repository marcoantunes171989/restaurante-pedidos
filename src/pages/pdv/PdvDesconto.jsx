import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { numeroParaMoeda, formatCurrency } from "./pdvHelpers";
import { Janela, LinhaResumo, Tecla, Total } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";
import { emCentavos, limiteEmReais, textoDoLimite } from "../../lib/parametrosCaixa";

// ════════════════════════════════════════════════════════════════════════
//  Desconto (F5) — mockup do usuário, 04/12/2026. "Aplicar sobre" tem 3
//  opções (Conta/Item/Parte) mas o sistema hoje só guarda UM desconto por
//  conta inteira — nada por item nem por parte da divisão. Por decisão
//  explícita (nesta tarefa): a tela já mostra os 3 botões, mas só "Conta"
//  aplica de verdade; Item/Parte ficam visíveis e escolhíveis, avisando que
//  ainda não têm efeito, até existir a lógica de cálculo/fiscal certa para
//  cada um (reduzir só uma linha, ou só a parte de um pagamento dividido).
// ════════════════════════════════════════════════════════════════════════

const MOTIVOS = [
  "Item com demora na entrega",
  "Reclamação do cliente",
  "Erro no pedido",
  "Cortesia da casa",
  "Cliente fidelizado",
  "Outro (digitar motivo)",
];

const VALORES_RAPIDOS = [2, 5, 10, 20];

// textoDoLimite já devolve "até X% da compra" quando a empresa não configurou limite
// (só nesse caso) — sem este guard, "até {textoDoLimite(...)}" duplicava o "até".
function textoLimiteComAte(limite) {
  const t = textoDoLimite(limite);
  return t.startsWith("até") ? t : `até ${t}`;
}
const PERCENTUAIS_RAPIDOS = [5, 10, 15, 20];

export default function PdvDesconto({
  exigePin = true, // parâmetro "Exigir PIN de supervisor" (migration 357)
  mesa = "",
  pedidoRef = "",
  subtotal = 0,
  taxaValor = 0,
  acrescimo = 0,
  descontoAtual = 0,
  motivoAtual = "",
  limite = null,
  cupom = null,
  totalAntes = 0,
  processando = false,
  onAplicar,
  onRemover,
  onFechar,
  onPedirAutorizacaoSupervisor,
}) {
  const [tipo, setTipo] = useState("valor");
  const [digitos, setDigitos] = useState(descontoAtual > 0 ? String(Math.round(descontoAtual * 100)) : "");
  const [motivo, setMotivo] = useState(MOTIVOS.includes(motivoAtual) ? motivoAtual : motivoAtual ? "Outro (digitar motivo)" : "");
  const [motivoCustom, setMotivoCustom] = useState(MOTIVOS.includes(motivoAtual) ? "" : motivoAtual);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select?.(); }, [tipo]);

  const ehConta = true; // só há desconto/acréscimo da conta inteira (por item/parte nunca existiu de verdade)
  const digitado = Number(digitos || 0) / 100;
  const valor = tipo === "percentual" ? Math.floor((emCentavos(subtotal) * Math.round(digitado * 100)) / 10000) / 100 : digitado;
  const maximo = limiteEmReais(limite, subtotal);
  const passouLimite = valor > maximo + 0.0001;
  const motivoFinal = motivo === "Outro (digitar motivo)" ? motivoCustom.trim() : motivo;
  const faltaMotivo = motivoFinal.length < 3;
  const pode = ehConta && valor > 0 && !passouLimite && !faltaMotivo;

  const novoTotalSel = ehConta ? Math.max(0, emCentavos(subtotal) + emCentavos(taxaValor) + emCentavos(acrescimo) - emCentavos(valor)) / 100 : null;
  const novoDescontoCupom = ehConta && cupom ? Math.min(Number(cupom.desconto) || 0, novoTotalSel) : Number(cupom?.desconto) || 0;
  const novoTotal = ehConta ? Math.max(0, emCentavos(novoTotalSel) - emCentavos(novoDescontoCupom)) / 100 : totalAntes;

  function aplicarValorRapido(v) {
    setDigitos(tipo === "percentual" ? String(Math.round(v * 100)) : String(Math.round(v * 100)));
  }

  function confirmar(e) {
    e?.preventDefault();
    if (!pode || processando) return;
    onAplicar?.(valor, motivoFinal);
  }

  return (
    <div className="contents" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela
        fecharNoFundo={false}
        titulo="Desconto"
        tecla="F5"
        testid="modal-desconto"
        subtitulo={[mesa, pedidoRef || null].filter(Boolean).join(" · ")}
        onFechar={onFechar}
        rodape={(
          <div className="space-y-2">
            <Total rotulo={<>Novo total <span className="font-normal">(antes {formatCurrency(totalAntes)} · cupom e taxa recalculados)</span></>} valor={formatCurrency(novoTotal)} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onFechar} className={botao("secundario")}>
                Cancelar <Tecla className="hidden sm:inline">Esc</Tecla>
              </button>
              <button type="submit" form="form-desconto" disabled={!pode || processando} data-testid="desconto-confirmar" style={{ backgroundColor: "#F38525" }} className={botao("destaque", "medio", "flex-wrap")}>
                {processando ? "Aplicando…" : "Aplicar desconto"} <Tecla className="hidden sm:inline">Enter</Tecla>
              </button>
            </div>
            {descontoAtual > 0 && onRemover && (
              <button type="button" onClick={onRemover} className={botao("perigo", "medio", "w-full")}>Remover desconto atual</button>
            )}
          </div>
        )}
      >
        <form id="form-desconto" onSubmit={confirmar}>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-[var(--pp-text-muted)]">Tipo</span>
          <div className="grid w-44 grid-cols-2 gap-1 rounded-xl bg-[var(--pp-bg)] p-1">
            {[["percentual", "%"], ["valor", "R$"]].map(([v, rotulo]) => (
              <button
                key={v}
                type="button"
                onClick={() => { setTipo(v); setDigitos(""); }}
                aria-pressed={tipo === v}
                className={`min-h-11 rounded-lg text-sm font-semibold transition ${tipo === v ? "bg-[var(--pp-primary-text)] text-white" : "text-[var(--pp-text-body)]"}`}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-2 block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--pp-text-muted)]">
            Valor do desconto
          </span>
          <div className="flex items-stretch gap-2">
            <div className="flex-1 rounded-xl border-2 border-[#012E46] px-3 py-2">
              <input
                ref={inputRef}
                autoFocus
                value={digitos === "" ? "" : (tipo === "percentual" ? digitado.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : numeroParaMoeda(digitado))}
                onChange={(e) => setDigitos(e.target.value.replace(/\D/g, "").slice(0, tipo === "percentual" ? 4 : 9))}
                inputMode="numeric"
                placeholder={tipo === "percentual" ? "0" : "0,00"}
                aria-label={`Valor do desconto${tipo === "percentual" ? " em percentual" : ""}`}
                data-testid="desconto-valor"
                className="w-full bg-transparent text-right text-3xl font-semibold tabular-nums text-[#012E46] outline-none"
              />
            </div>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {(tipo === "percentual" ? PERCENTUAIS_RAPIDOS : VALORES_RAPIDOS).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => aplicarValorRapido(v)}
                className="min-h-11 rounded-xl border border-[#E5E7EB] bg-white text-sm font-semibold text-[#012E46] hover:border-[#012E46]/40"
              >
                {tipo === "percentual" ? `${v}%` : `R$ ${v}`}
              </button>
            ))}
          </div>
        </label>

        <label className="mt-4 block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--pp-text-muted)]">
            Motivo (obrigatório)
          </span>
          <select
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            data-testid="desconto-motivo"
            className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
          >
            <option value="" disabled>Selecione o motivo…</option>
            {MOTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          {motivo === "Outro (digitar motivo)" && (
            <input
              value={motivoCustom}
              onChange={(e) => setMotivoCustom(e.target.value.slice(0, 120))}
              placeholder="Descreva o motivo"
              autoComplete="off"
              className="mt-2 min-h-11 w-full rounded-xl border border-[var(--pp-border)] px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary-text)]"
            />
          )}
        </label>

        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#8A5200]">
          <Lock size={12} className="shrink-0" aria-hidden="true" />
          <span>Seu limite: <b>{textoLimiteComAte(limite)}</b>. {exigePin ? "Acima disso, pede a senha do supervisor." : "Acima disso, fica registrado no seu nome."}</span>
        </p>

        {passouLimite && typeof onPedirAutorizacaoSupervisor === "function" && (
          <button
            type="button"
            data-testid="desconto-pedir-autorizacao"
            onClick={() => onPedirAutorizacaoSupervisor(valor, motivoFinal)}
            className="mt-2 w-full rounded-xl border border-[var(--pp-primary-text)]/30 bg-[var(--pp-primary-text)]/5 px-3 py-2 text-xs font-semibold text-[var(--pp-primary-text)]"
          >
            Acima do limite — pedir autorização do supervisor (PIN)
          </button>
        )}

        {cupom && <LinhaResumo rotulo={`Cupom ${cupom.codigo}`} valor={`– ${formatCurrency(Number(cupom.desconto) || 0)}`} />}
        </form>
      </Janela>
    </div>
  );
}
