import { CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../Lista.jsx";
// Cartão "Prontidão para PRODUÇÃO": tudo que impede ou arrisca a NFC-e com valor fiscal, numa lista só.
// Só mostra: quem liga a produção é o assistente "Ativar nota fiscal" (passo 9), e o banco confere a trava (migration 186).
export default function ProntidaoProducao({ resultado }) {
  if (!resultado) return null;
  const { itens, bloqueios, avisos, pronto, emProducao } = resultado;
  const faltam = itens.filter((i) => !i.ok);
  return (
    <section className="space-y-3" aria-labelledby="prontidao-prod" data-testid="prontidao-producao">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="prontidao-prod" className="text-lg font-semibold text-[#012E46]">Pronto para produção?</h2>
        <span data-testid="prontidao-resumo" className={`text-[13px] font-semibold ${emProducao || pronto ? "text-[var(--pp-success)]" : bloqueios ? "text-[var(--pp-danger)]" : "text-[#8A5200]"}`}>
          {emProducao ? "Já em produção" : pronto ? "Pronta" : bloqueios ? `${bloqueios} item(ns) bloqueando` : `${avisos} aviso(s)`}
        </span>
      </div>
      <p className="text-[13px] text-[var(--pp-text-muted)]">Confira antes da primeira nota com valor fiscal: em SP, número de nota perdido não se recupera.</p>
      <ul className={CLASSE_LISTA}>
        {[...faltam, ...itens.filter((i) => i.ok)].map((i) => (
          <li key={i.id} className={CLASSE_LINHA} data-testid={`prontidao-${i.id}`} data-ok={i.ok ? "true" : "false"}>
            <div className="min-w-0 flex-[1_1_16rem]">
              <p className="text-sm font-medium text-[var(--pp-text)]">{i.rotulo}</p>
              {!i.ok && i.dica && <p className="text-[13px] text-[var(--pp-text-muted)]">{i.dica}</p>}
            </div>
            <Situacao tom={i.ok ? "ok" : i.bloqueia ? "erro" : "destaque"}>{i.ok ? "Pronto" : i.bloqueia ? "Bloqueia" : "Aviso"}</Situacao>
          </li>
        ))}
      </ul>
      {faltam.length === 0 && <p className="mt-2 text-xs font-semibold text-[var(--pp-success)]">Tudo conferido. O passo 9 do assistente liga a produção (digite PRODUÇÃO para confirmar).</p>}
    </section>
  );
}
