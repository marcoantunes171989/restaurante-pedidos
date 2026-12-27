import { BLOCOS, GLOSSARIO, rotuloDaTela } from "../../../lib/fiscal/comoFunciona";
import { PrimeButton } from "../../Prime.jsx";

// ════════════════════════════════════════════════════════════
//  Como funciona (grupo Fiscal) — guia só de leitura do processo fiscal.
//  O conteúdo vem de lib/fiscal/comoFunciona.js; os nomes das telas vêm do menu,
//  então a ajuda acompanha o menu. Nada aqui grava nem consulta o banco.
// ════════════════════════════════════════════════════════════


/** @param {{ onIr?: (tela:string)=>void }} p  onIr navega para uma tela do menu. */
export default function ComoFuncionaFiscal({ onIr = () => {} }) {
  return (
    <div className="space-y-3" data-testid="como-funciona-fiscal">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--pp-border)] bg-[#F3F7F9] px-4 py-3">
        <p className="min-w-0 flex-[1_1_12rem] text-[13px] text-[var(--pp-text-body)]">
          <b className="text-[var(--pp-text)]">Em dúvida do que fazer agora?</b> O <b>Painel Fiscal</b> mostra, em ordem, o que ainda falta para emitir nota.
        </p>
        <PrimeButton variante="ghost" compacto onClick={() => onIr("painel-fiscal")}>Abrir {rotuloDaTela("painel-fiscal")}</PrimeButton>
      </section>

      {BLOCOS.map((b) => (
        <section key={b.id} className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" aria-labelledby={`cf-${b.id}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 id={`cf-${b.id}`} className="text-base font-semibold tracking-tight text-[#012E46]">{b.numero}. {b.titulo}</h3>
            <span className="rounded-full bg-[var(--pp-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--pp-text-muted)]">{b.quem}</span>
          </div>
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">{b.resumo}</p>
          <ol className="mt-3 space-y-2">
            {b.passos.map((p, i) => {
              const rot = p.tela ? rotuloDaTela(p.tela) : null;
              return (
                <li key={p.id} className="rounded-xl border border-[var(--pp-border)] px-3 py-2">
                  <div className="flex flex-wrap items-start gap-2">
                    <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#012E46] text-xs font-semibold text-white">{i + 1}</span>
                    <div className="min-w-0 flex-[1_1_12rem]">
                      <p className="text-[13px] font-semibold text-[var(--pp-text)]">{p.titulo}</p>
                      <p className="text-xs text-[var(--pp-text-muted)]">{p.texto}</p>
                    </div>
                    {rot && <PrimeButton variante="ghost" compacto onClick={() => onIr(p.tela)}>Abrir {rot}</PrimeButton>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5" aria-labelledby="cf-glossario">
        <h3 id="cf-glossario" className="text-base font-semibold tracking-tight text-[#012E46]">Glossário</h3>
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {GLOSSARIO.map((g) => (
            <div key={g.termo}>
              <dt className="text-xs font-semibold text-[var(--pp-text)]">{g.termo}</dt>
              <dd className="text-xs text-[var(--pp-text-muted)]">{g.texto}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
