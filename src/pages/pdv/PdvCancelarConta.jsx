import { useEffect, useRef, useState } from "react";
import { Ban } from "lucide-react";
import { formatCurrency } from "./pdvHelpers";
import { Janela } from "../../components/caixa/ui.jsx";
import { CAMPO, botao, chip } from "../../components/caixa/estilos.js";

// ════════════════════════════════════════════════════════════════════════
//  Cancelar conta (comanda) pelo caixa — passo 1: o motivo.
//  Passo 2 é o PIN do supervisor (PdvSenhaSupervisor), o mesmo do cancelar item;
//  só depois o caixa cancela os pedidos da conta. Nada é cancelado aqui.
// ════════════════════════════════════════════════════════════════════════

const MOTIVOS = ["Desistência do cliente", "Erro no lançamento", "Comanda aberta por engano", "Teste"];

export default function PdvCancelarConta({ titulo = "", total = 0, qtdPedidos = 1, exigePin = true, onContinuar, onFechar }) {
  const [motivo, setMotivo] = useState("");
  const [outro, setOutro] = useState("");
  const ref = useRef(null);
  const final = motivo === "Outro" ? outro.trim() : motivo;

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onFechar?.(); }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onFechar]);

  return (
    <Janela fecharNoFundo={false} titulo="Cancelar conta" testid="modal-cancelar-conta" camada="z-[125]" onFechar={onFechar} icone={<Ban size={18} aria-hidden="true" className="text-[var(--pp-danger)]" />}
      subtitulo={<><b className="font-semibold text-[var(--pp-text)]">{titulo}</b> · {qtdPedidos > 1 ? `${qtdPedidos} pedidos · ` : ""}{formatCurrency(total)}</>}
      rodape={(
        <div className="flex gap-2">
          <button type="button" onClick={onFechar} className={botao("secundario", "medio", "flex-1")}>Voltar</button>
          <button type="button" disabled={!final} onClick={() => onContinuar?.(final)} data-testid="continuar-cancelar-conta"
            className={botao("perigo", "medio", "flex-[2] !bg-[var(--pp-danger)] !text-white")}>
            {exigePin ? "Continuar — PIN do supervisor" : "Cancelar conta"}
          </button>
        </div>
      )}>
      <p className="text-[13px] text-[var(--pp-text-muted)]">Todos os itens saem da venda e o cancelamento fica registrado.</p>
      <div>
        <p className="mb-1.5 text-[13px] font-medium text-[var(--pp-text-muted)]">Motivo</p>
        <div className="flex flex-wrap gap-1.5">
          {[...MOTIVOS, "Outro"].map((m) => (
            <button key={m} type="button" onClick={() => { setMotivo(m); if (m === "Outro") setTimeout(() => ref.current?.focus(), 0); }} aria-pressed={motivo === m} className={chip(motivo === m)}>{m}</button>
          ))}
        </div>
        {motivo === "Outro" && (
          <input ref={ref} aria-label="Escreva o motivo" value={outro} onChange={(e) => setOutro(e.target.value.slice(0, 120))} placeholder="Escreva o motivo" data-testid="motivo-outro" className={`mt-2 ${CAMPO}`} />
        )}
      </div>
    </Janela>
  );
}
