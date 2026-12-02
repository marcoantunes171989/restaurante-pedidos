const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// Seletor de dias da semana (0=domingo..6=sábado), mesma convenção de
// tab_promocoes.dias_semana / tab_produtos.dias_disponibilidade. Extraído do
// bloco antes inline em PromocaoModal para ser reaproveitado também no
// cadastro/edição de produto (disponibilidade por dia da semana).
export default function SeletorDiasSemana({ selecionados = [], onToggle, legenda = "Nenhum selecionado = todos os dias." }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {DIAS.map((d, i) => (
          <button key={i} type="button" onClick={() => onToggle(i)}
            className={`h-11 w-12 rounded-xl border text-xs font-semibold transition ${selecionados.includes(i) ? "border-[#F38525] bg-[#F38525] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.04)]"}`}>{d}</button>
        ))}
      </div>
      {legenda && <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">{legenda}</p>}
    </div>
  );
}
