import { useRef, useState } from "react";
import { Janela } from "../../components/caixa/ui.jsx";
import { botao } from "../../components/caixa/estilos.js";

/**
 * Autorização de supervisor por PIN (seção 4.3/7 da V3) — usada tanto para
 * desconto/acréscimo acima do limite quanto para cancelar item. O PDV é quem
 * decide O QUE autorizar; este modal só pede e confirma o PIN (`onConfirmar`
 * recebe o PIN digitado e decide se chama a RPC — ver src/lib/supervisorPdv.js).
 */
export default function PdvSenhaSupervisor({ titulo = "Autorização do supervisor", descricao, erro = "", processando = false, onConfirmar, onFechar }) {
  const [pin, setPin] = useState("");
  const ref = useRef(null);

  const pode = /^[0-9]{4,8}$/.test(pin);
  const confirmar = (e) => {
    e?.preventDefault();
    if (!pode || processando) return;
    onConfirmar?.(pin);
  };

  return (
    <div className="contents" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <Janela fecharNoFundo={false} titulo={titulo} subtitulo={descricao} testid="modal-senha-supervisor" camada="z-[130]" onFechar={onFechar}
        rodape={(
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onFechar} className={botao("secundario")}>Cancelar</button>
            <button type="submit" form="form-pin" disabled={!pode || processando} data-testid="senha-supervisor-confirmar" className={botao("destaque", "medio", "btn-laranja")}>
              {processando ? "Verificando…" : "Autorizar"}
            </button>
          </div>
        )}>
        <form id="form-pin" onSubmit={confirmar}>
          <input ref={ref} autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" type="password" autoComplete="off"
            aria-label="PIN do supervisor" placeholder="PIN do supervisor"
            className="min-h-14 w-full rounded-xl border-2 border-[#012E46] px-3 text-center text-2xl font-semibold tracking-[0.4em] tabular-nums text-[var(--pp-text)] outline-none" />
          {erro && <p role="alert" data-testid="senha-supervisor-erro" className="mt-2 text-[13px] font-semibold text-[var(--pp-danger)]">{erro}</p>}
        </form>
      </Janela>
    </div>
  );
}
