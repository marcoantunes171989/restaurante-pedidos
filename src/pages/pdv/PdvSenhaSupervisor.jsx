import { useEffect, useRef, useState } from "react";

/**
 * Autorização de supervisor por PIN (seção 4.3/7 da V3) — usada tanto para
 * desconto/acréscimo acima do limite quanto para cancelar item. O PDV é quem
 * decide O QUE autorizar; este modal só pede e confirma o PIN (`onConfirmar`
 * recebe o PIN digitado e decide se chama a RPC — ver src/lib/supervisorPdv.js).
 */
export default function PdvSenhaSupervisor({ titulo = "Autorização do supervisor", descricao, erro = "", processando = false, onConfirmar, onFechar }) {
  const [pin, setPin] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);

  const pode = /^[0-9]{4,8}$/.test(pin);
  const confirmar = (e) => {
    e?.preventDefault();
    if (!pode || processando) return;
    onConfirmar?.(pin);
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFechar?.(); } }}>
      <form onSubmit={confirmar} role="dialog" aria-modal="true" aria-labelledby="senha-supervisor-titulo" className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-2xl" data-testid="modal-senha-supervisor">
        <h2 id="senha-supervisor-titulo" className="text-lg font-semibold text-[var(--pp-text)]">{titulo}</h2>
        {descricao && <p className="mt-1 text-sm text-[var(--pp-text-body)]">{descricao}</p>}
        <input
          ref={ref}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          inputMode="numeric"
          type="password"
          autoComplete="off"
          aria-label="PIN do supervisor"
          placeholder="PIN do supervisor"
          className="mt-3 min-h-12 w-full rounded-xl border-2 border-[#012E46] px-3 text-center text-xl font-semibold tracking-[0.4em] tabular-nums text-[var(--pp-text)] outline-none"
        />
        {erro && (
          <p role="alert" data-testid="senha-supervisor-erro" className="mt-2 text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onFechar} className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">Cancelar</button>
          <button type="submit" disabled={!pode || processando} data-testid="senha-supervisor-confirmar" className="btn-laranja min-h-11 rounded-2xl text-sm font-semibold text-[#012E46] disabled:opacity-50">
            {processando ? "Verificando…" : "Autorizar"}
          </button>
        </div>
      </form>
    </div>
  );
}
