import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";

// ════════════════════════════════════════════════════════════════════════
//  Cupom de desconto (F7) — mockup do usuário, 04/12/2026. Mostra tudo que
//  a migration 275 passou a devolver no sucesso de cupom_validar: validade,
//  consumo mínimo (com o valor desta conta), quantidade de usos e canal.
//  Não mostra "desconto máximo": esse campo não existe em tab_cupons — o
//  único teto real já é o valor da própria conta, aplicado no desconto.
// ════════════════════════════════════════════════════════════════════════

function dataBr(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR");
}

function resumoCupom({ tipo, valor }) {
  if (tipo === "valor") return `${formatCurrency(Number(valor) || 0)} de desconto`;
  return `${String(valor ?? 0).replace(".", ",")}% de desconto nos produtos`;
}

function textoValidade({ inicioEm, fimEm }) {
  if (inicioEm && fimEm) return `Ativo e dentro da validade (${dataBr(inicioEm)} a ${dataBr(fimEm)})`;
  if (fimEm) return `Ativo e dentro da validade (até ${dataBr(fimEm)})`;
  if (inicioEm) return `Ativo desde ${dataBr(inicioEm)}`;
  return "Ativo e sem validade definida";
}

function textoMinimo({ minimoCompra }, totalSemCupom) {
  if (!minimoCompra) return "Sem pedido mínimo";
  return `Pedido mínimo ${formatCurrency(minimoCompra)} (pedido: ${formatCurrency(totalSemCupom)})`;
}

function textoUsos({ quantidadeTotal, restantes }) {
  if (quantidadeTotal == null) return "Sem limite de usos";
  const usados = Math.max(0, Number(quantidadeTotal) - (Number(restantes) || 0));
  return `Usos: ${usados} de ${quantidadeTotal} disponíveis`;
}

function textoCanal({ canal }) {
  if (canal === "interno") return "Vale para Salão e Mesa";
  if (canal === "externo") return "Vale para Delivery e Retirada";
  return "Vale para Salão, Balcão e Retirada";
}

const TOM_ERRO = {
  erro: { bg: "bg-[#FDEEEE]", border: "border-[#F3C8C8]", texto: "text-[#A4262C]", icone: "text-[#A4262C]" },
  aviso: { bg: "bg-[#FFFBEB]", border: "border-[#F5DFA3]", texto: "text-[#8A5200]", icone: "text-[#8A5200]" },
};

export default function PdvCupom({
  mesa = "",
  pedidoRef = "",
  statusUi = { status: "vazio" },
  totalSemCupom = 0,
  cupomAtual = null,
  processando = false,
  onValidar,
  onAplicar,
  onRemover,
  onFechar,
}) {
  const [codigo, setCodigo] = useState(cupomAtual?.codigo || "");
  const debounceRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select?.(); }, []);
  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

  function mudarCodigo(valor) {
    const v = String(valor || "").toUpperCase().replace(/\s/g, "");
    setCodigo(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onValidar?.(v), 380);
  }

  function validarAgora() {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    onValidar?.(codigo);
  }

  const ehValido = statusUi.status === "valido";
  const desconto = ehValido ? Number(statusUi.desconto) || 0 : 0;
  const novoTotal = Math.max(0, Math.round((totalSemCupom - desconto) * 100) / 100);
  const pode = ehValido && !processando;
  const estadoVisivel = !["vazio", "digitando", "validando"].includes(statusUi.status);

  function confirmar(e) {
    e?.preventDefault();
    if (!pode) return;
    onAplicar?.(codigo);
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}
    >
      <form
        onSubmit={confirmar}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cupom-titulo"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-2xl"
        data-testid="modal-cupom"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 id="cupom-titulo" className="text-base font-semibold text-[var(--pp-text)]">Cupom de desconto</h2>
            <kbd className="rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white">F7</kbd>
          </div>
          {(mesa || pedidoRef) && (
            <p className="pt-1 text-sm font-semibold text-[var(--pp-text-muted)]">
              {[mesa, pedidoRef ? `Pedido #${pedidoRef}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--pp-text-muted)]">Código do cupom</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              value={codigo}
              onChange={(e) => mudarCodigo(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); validarAgora(); } }}
              placeholder="Ex.: BEMVINDO10"
              autoComplete="off"
              data-testid="cupom-codigo"
              className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-[var(--pp-primary-text)] px-3 text-lg font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none"
            />
            <button
              type="button"
              onClick={validarAgora}
              style={{ backgroundColor: "var(--pp-primary-text)" }}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white sm:shrink-0"
            >
              Validar <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold">Enter</kbd>
            </button>
          </div>
        </label>
        <p className="mt-2 text-xs text-[var(--pp-text-muted)]">
          O código é conferido no cadastro de cupons do estabelecimento. Também aceita leitura do QR Code do cupom.
        </p>

        {ehValido && (
          <div className="mt-3 rounded-2xl border border-[#BFE3CB] bg-[#F2FBF5] p-3 sm:p-4" data-testid="cupom-valido">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#1F7A3D]">
                <CheckCircle2 size={18} aria-hidden="true" /> Cupom válido · {resumoCupom(statusUi)}
              </p>
              {statusUi.descricao && <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Campanha: {statusUi.descricao}</p>}
            </div>
            <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm text-[var(--pp-text)] sm:grid-cols-2">
              <li className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1F7A3D]" aria-hidden="true" /> {textoValidade(statusUi)}</li>
              <li className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1F7A3D]" aria-hidden="true" /> {textoMinimo(statusUi, totalSemCupom)}</li>
              <li className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1F7A3D]" aria-hidden="true" /> {textoUsos(statusUi)}</li>
              <li className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1F7A3D]" aria-hidden="true" /> {textoCanal(statusUi)}</li>
              <li className="flex items-start gap-1.5"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#1F7A3D]" aria-hidden="true" /> 1 cupom por pedido</li>
            </ul>
          </div>
        )}
        {!ehValido && estadoVisivel && (() => {
          const tom = TOM_ERRO[["minimo", "ainda_nao", "horario", "canal"].includes(statusUi.status) ? "aviso" : "erro"];
          return (
            <div className={`mt-3 flex items-start gap-2 rounded-2xl border p-3 ${tom.bg} ${tom.border}`} data-testid="cupom-invalido">
              <XCircle size={18} className={`mt-0.5 shrink-0 ${tom.icone}`} aria-hidden="true" />
              <p className={`text-sm font-bold ${tom.texto}`}>{statusUi.motivo || "Cupom inválido."}</p>
            </div>
          );
        })()}

        <div className="mt-4 space-y-1 border-t border-dashed border-[var(--pp-border)] pt-3 text-sm">
          <div className="flex items-center justify-between text-[var(--pp-text-body)]">
            <span>Total sem cupom</span>
            <span className="font-bold">{formatCurrency(totalSemCupom)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--pp-text-body)]">Cupom {codigo || cupomAtual?.codigo || ""}</span>
            <span className="font-semibold text-[var(--pp-primary-text)]">{ehValido ? `– ${formatCurrency(desconto)}` : "—"}</span>
          </div>
          <div className="flex items-end justify-between pt-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Novo total <span className="font-semibold normal-case">(taxa de serviço recalculada)</span></span>
            <span className="text-2xl font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(ehValido ? novoTotal : totalSemCupom)}</span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
            Cancelar <kbd className="rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold">Esc</kbd>
          </button>
          <button
            type="submit"
            disabled={!pode}
            data-testid="cupom-confirmar"
            style={{ backgroundColor: "#F38525" }}
            className="flex min-h-11 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-[#012E46] disabled:opacity-50"
          >
            {processando ? "Aplicando…" : "Aplicar cupom"} <kbd className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-semibold">Enter</kbd>
          </button>
        </div>
        {cupomAtual && onRemover && (
          <button type="button" onClick={onRemover} className="mt-3 w-full text-center text-xs font-bold text-[var(--pp-danger)] underline">
            Remover cupom atual
          </button>
        )}
      </form>
    </div>
  );
}
