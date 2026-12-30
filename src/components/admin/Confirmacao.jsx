import { useCallback, useState } from "react";
import ModalCentral from "../ModalCentral.jsx";
import { PrimeButton } from "../Prime.jsx";

// Pergunta antes de uma ação que não se desfaz. Com `campo`, pede também um texto (ex.: motivo do bloqueio);
// `campo.obrigatorio` só libera o botão depois de preenchido; `campo.valido(texto)`, quando o texto serve.
// `escolha: { rotulo, opcoes: [[id, texto]] }` acrescenta opções; vale a primeira até a pessoa mudar.
// Usa a janela central: aberta por cima do detalhe, só ela responde ao Esc.
export default function Confirmacao({ titulo, mensagem, confirmar, desistir = "Cancelar", perigo = true, campo = null, escolha = null, camada, onConfirmar, onFechar }) {
  const [texto, setTexto] = useState(campo?.inicial || "");
  const [opcao, setOpcao] = useState(escolha?.opcoes[0][0]);
  const travado = (!!campo?.obrigatorio && !texto.trim()) || (!!campo?.valido && !campo.valido(texto));
  const aceitar = () => { onFechar(); onConfirmar(texto.trim(), opcao); };
  // A janela foca o botão de fechar ao abrir; o campo pede o foco logo depois.
  const focar = useCallback((el) => { if (el) setTimeout(() => el.focus(), 0); }, []);
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} tamanho="md" onFechar={onFechar} camada={camada}
      rodape={(
        <div className="flex justify-end gap-2">
          <PrimeButton variante="ghost" onClick={onFechar}>{desistir}</PrimeButton>
          <PrimeButton data-testid="acesso-confirmar" disabled={travado} variante={perigo ? "danger" : "blue"} onClick={aceitar}>{confirmar}</PrimeButton>
        </div>
      )}>
      <p className="text-sm leading-6 text-[var(--pp-text-body)]">{mensagem}</p>
      {escolha && (
        <fieldset className="mt-3">
          <legend className="text-xs font-semibold text-[var(--pp-text-muted)]">{escolha.rotulo}</legend>
          {escolha.opcoes.map(([id, rotulo]) => (
            <label key={id} className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm text-[var(--pp-text)] has-[:checked]:border-[#012E46]">
              <input type="radio" name="escolha" value={id} checked={opcao === id} onChange={() => setOpcao(id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
              {rotulo}
            </label>
          ))}
        </fieldset>
      )}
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
