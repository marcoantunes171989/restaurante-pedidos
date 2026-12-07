/**
 * Linha de mensagens (seção 3.5 da especificação PDV Premium V3): faixa
 * laranja fixa com o próximo passo do operador e, quando houver, alertas
 * em tempo real (NFC-e em contingência, vendas sem nota…). `frase` é o
 * mesmo par { negrito, texto } de pdvAcaoPrincipal.frasePasso.
 */
export default function PdvLinhaMensagens({ frase, alertas = [] }) {
  return (
    <div
      data-testid="linha-mensagens"
      className="flex min-h-[30px] shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-[#F7D9BB] bg-[#FFF7EF] px-3 py-1 text-[12px] text-[#012E46]"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      {frase && (
        <p className="min-w-0 flex-1" data-testid="linha-mensagens-frase">
          <b>{frase.negrito}</b> {frase.texto}
        </p>
      )}
      {alertas.filter(Boolean).map((texto, i) => (
        <span key={i} data-testid="linha-mensagens-alerta" className="shrink-0 font-black text-[var(--pp-laranja)]">
          ⚠ {texto}
        </span>
      ))}
    </div>
  );
}
