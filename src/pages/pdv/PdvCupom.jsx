import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";
import { Janela, Tecla, Total } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";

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
    <div className="contents" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela fecharNoFundo={false} titulo="Cupom de desconto" tecla="F7" testid="modal-cupom" camada="z-[120]" subtitulo={[mesa, pedidoRef || null].filter(Boolean).join(" · ")} onFechar={onFechar}
        rodape={(
          <div className="space-y-2">
            <Total rotulo={<>Novo total <span className="font-normal">(antes {formatCurrency(totalSemCupom)} · taxa recalculada)</span></>} valor={formatCurrency(ehValido ? novoTotal : totalSemCupom)} />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onFechar} className={botao("secundario")}>Cancelar <Tecla className="hidden sm:inline">Esc</Tecla></button>
              <button type="submit" form="form-cupom" disabled={!pode} data-testid="cupom-confirmar" style={{ backgroundColor: "#F38525" }} className={botao("destaque", "medio", "flex-wrap")}>
                {processando ? "Aplicando…" : "Aplicar cupom"} <Tecla className="hidden sm:inline">Enter</Tecla>
              </button>
            </div>
            {cupomAtual && onRemover && <button type="button" onClick={onRemover} className={botao("perigo", "medio", "w-full")}>Remover cupom atual</button>}
          </div>
        )}>
        <form id="form-cupom" onSubmit={confirmar}>
        <label className="mt-3 block">
          <span className="mb-1 block text-[13px] font-medium text-[var(--pp-text-muted)]">Código do cupom</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={inputRef}
              autoFocus
              value={codigo}
              onChange={(e) => mudarCodigo(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); validarAgora(); } }}
              placeholder="Ex.: BEMVINDO10"
              autoComplete="off"
              data-testid="cupom-codigo"
              className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-[#012E46] px-3 text-lg font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none"
            />
            <button
              type="button"
              onClick={validarAgora}
              style={{ backgroundColor: "var(--pp-primary-text)" }}
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white sm:shrink-0"
            >
              Validar <kbd className="hidden rounded bg-white/15 px-1.5 sm:inline py-0.5 text-[10px] font-semibold">Enter</kbd>
            </button>
          </div>
        </label>
        {ehValido && (
          <div className="mt-3 rounded-2xl border border-[#BFE3CB] bg-[#F2FBF5] p-3 sm:p-4" data-testid="cupom-valido">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#1F7A3D]">
                <CheckCircle2 size={18} aria-hidden="true" /> Cupom válido · {resumoCupom(statusUi)}
              </p>
              {statusUi.descricao && <p className="text-xs font-semibold text-[var(--pp-text-muted)]">Campanha: {statusUi.descricao}</p>}
            </div>
            <p className="mt-1.5 text-xs text-[var(--pp-text-body)]">
              {[textoValidade(statusUi), textoMinimo(statusUi, totalSemCupom), textoUsos(statusUi), textoCanal(statusUi)].filter(Boolean).join(" · ")}
            </p>
          </div>
        )}
        {!ehValido && estadoVisivel && (() => {
          const tom = TOM_ERRO[["minimo", "ainda_nao", "horario", "canal"].includes(statusUi.status) ? "aviso" : "erro"];
          return (
            <div className={`mt-3 flex items-start gap-2 rounded-2xl border p-3 ${tom.bg} ${tom.border}`} data-testid="cupom-invalido">
              <XCircle size={18} className={`mt-0.5 shrink-0 ${tom.icone}`} aria-hidden="true" />
              <p className={`text-sm font-semibold ${tom.texto}`}>{statusUi.motivo || "Cupom inválido."}</p>
            </div>
          );
        })()}

        </form>
      </Janela>
    </div>
  );
}
