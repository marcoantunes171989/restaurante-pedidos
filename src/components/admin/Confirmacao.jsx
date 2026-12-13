import { useState } from "react";
import ModalCentral from "../ModalCentral.jsx";

const BTN = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[13px] font-semibold transition disabled:opacity-50";

// Pergunta antes de uma ação que não se desfaz. Com `campo`, pede também um texto (ex.: motivo do bloqueio);
// `campo.obrigatorio` só libera o botão depois de preenchido.
// Usa a janela central: aberta por cima do detalhe, só ela responde ao Esc.
export default function Confirmacao({ titulo, mensagem, confirmar, perigo = true, campo = null, onConfirmar, onFechar }) {
  const [texto, setTexto] = useState(campo?.inicial || "");
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} tamanho="md" onFechar={onFechar}
      rodape={(
        <div className="flex justify-end gap-2">
          <button type="button" className={`${BTN} border border-[var(--pp-border)] bg-white text-[#012E46]`} onClick={onFechar}>Cancelar</button>
          <button type="button" data-testid="acesso-confirmar" disabled={!!campo?.obrigatorio && !texto.trim()} className={`${BTN} text-white ${perigo ? "bg-[#C81E4A] hover:bg-[#A8183E]" : "bg-[#012E46] hover:bg-[#0B4561]"}`}
            onClick={() => { onFechar(); onConfirmar(texto.trim()); }}>{confirmar}</button>
        </div>
      )}>
      <p className="text-sm leading-6 text-[var(--pp-text-body)]">{mensagem}</p>
      {campo && (
        <label className="mt-3 block text-xs font-semibold text-[var(--pp-text-muted)]">
          {campo.rotulo}
          <input name="motivo" value={texto} onChange={(e) => setTexto(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
        </label>
      )}
    </ModalCentral>
  );
}
