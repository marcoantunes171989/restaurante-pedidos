// Chave liga/desliga de "Ativo/Inativo" das listas do administrativo.
export default function ChaveSituacao({ ligada, rotulo, onAlternar, textos = ["Ativo", "Inativo"], desabilitada = false, dica }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} aria-label={rotulo} onClick={onAlternar} disabled={desabilitada} title={dica}
      className="flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)] disabled:cursor-not-allowed disabled:opacity-40">
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition ${ligada ? "bg-[#012E46]" : "bg-[#D0D5DD]"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ligada ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className="w-12 text-left">{ligada ? textos[0] : textos[1]}</span>
    </button>
  );
}
