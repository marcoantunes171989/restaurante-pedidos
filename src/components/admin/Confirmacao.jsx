import { useCallback, useState } from "react";
import ModalCentral from "../ModalCentral.jsx";

const BTN = "inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-[13px] font-semibold transition disabled:opacity-50";

// Pergunta antes de uma ação que não se desfaz. Com `campo`, pede também um texto (ex.: motivo do bloqueio);
// `campo.obrigatorio` só libera o botão depois de preenchido; `campo.valido(texto)`, quando o texto serve.
// Usa a janela central: aberta por cima do detalhe, só ela responde ao Esc.
export default function Confirmacao({ titulo, mensagem, confirmar, desistir = "Cancelar", perigo = true, campo = null, camada, onConfirmar, onFechar }) {
  const [texto, setTexto] = useState(campo?.inicial || "");
  const travado = (!!campo?.obrigatorio && !texto.trim()) || (!!campo?.valido && !campo.valido(texto));
  const aceitar = () => { onFechar(); onConfirmar(texto.trim()); };
  // A janela foca o botão de fechar ao abrir; o campo pede o foco logo depois.
  const focar = useCallback((el) => { if (el) setTimeout(() => el.focus(), 0); }, []);
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} tamanho="md" onFechar={onFechar} camada={camada}
      rodape={(
        <div className="flex justify-end gap-2">
          <button type="button" className={`${BTN} border border-[var(--pp-border)] bg-white text-[#012E46]`} onClick={onFechar}>{desistir}</button>
          <button type="button" data-testid="acesso-confirmar" disabled={travado} className={`${BTN} text-white ${perigo ? "bg-[#C81E4A] hover:bg-[#A8183E]" : "bg-[#012E46] hover:bg-[#0B4561]"}`}
            onClick={aceitar}>{confirmar}</button>
        </div>
      )}>
      <p className="text-sm leading-6 text-[var(--pp-text-body)]">{mensagem}</p>
      {/* Formulário: o Enter confirma pelo próprio navegador, sem depender de atalho de teclado. */}
      {campo && (
        <form onSubmit={(e) => { e.preventDefault(); if (!travado) aceitar(); }}>
          <label className="mt-3 block text-xs font-semibold text-[var(--pp-text-muted)]">
            {campo.rotulo}
            <input name="motivo" ref={focar} type={campo.tipo || "text"} value={texto} onChange={(e) => setTexto(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]" />
          </label>
        </form>
      )}
    </ModalCentral>
  );
}
