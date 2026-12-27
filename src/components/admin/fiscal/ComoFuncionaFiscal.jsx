import { BLOCOS, GLOSSARIO, rotuloDaTela } from "../../../lib/fiscal/comoFunciona";
import { PrimeButton } from "../../Prime.jsx";
import { AcaoDaLinha, CLASSE_LINHA, CLASSE_LISTA } from "../../Lista.jsx";

// ════════════════════════════════════════════════════════════
//  Como funciona (grupo Fiscal) — guia só de leitura do processo fiscal.
//  O conteúdo vem de lib/fiscal/comoFunciona.js; os nomes das telas vêm do menu,
//  então a ajuda acompanha o menu. Nada aqui grava nem consulta o banco.
// ════════════════════════════════════════════════════════════


/** @param {{ onIr?: (tela:string)=>void }} p  onIr navega para uma tela do menu. */
export default function ComoFuncionaFiscal({ onIr = () => {} }) {
  return (
    <div className="space-y-6" data-testid="como-funciona-fiscal">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-[1_1_16rem] text-sm text-[var(--pp-text)]">Em dúvida do que fazer agora? O Painel Fiscal mostra, em ordem, o que falta para emitir nota.</p>
        <PrimeButton onClick={() => onIr("painel-fiscal")}>Abrir {rotuloDaTela("painel-fiscal")}</PrimeButton>
      </div>

      {BLOCOS.map((b) => (
        <section key={b.id} className="space-y-3" aria-labelledby={`cf-${b.id}`}>
          <div>
            <h2 id={`cf-${b.id}`} className="text-lg font-semibold text-[#012E46]">{b.numero}. {b.titulo}</h2>
            <p className="text-[13px] text-[var(--pp-text-muted)]">{b.resumo} {b.quem && <>Quem faz: {b.quem}.</>}</p>
          </div>
          <ol className={CLASSE_LISTA}>
            {b.passos.map((p) => {
              const rot = p.tela ? rotuloDaTela(p.tela) : null;
              return (
                <li key={p.id} className={CLASSE_LINHA}>
                  <div className="min-w-0 flex-[1_1_16rem]">
                    <p className="text-sm font-medium text-[var(--pp-text)]">{p.titulo}</p>
                    <p className="text-[13px] text-[var(--pp-text-muted)]">{p.texto}</p>
                  </div>
                  {rot && <AcaoDaLinha className="max-sm:-ml-2.5" onClick={() => onIr(p.tela)}>Abrir {rot}</AcaoDaLinha>}
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <section className="space-y-3" aria-labelledby="cf-glossario">
        <h2 id="cf-glossario" className="text-lg font-semibold text-[#012E46]">Glossário</h2>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {GLOSSARIO.map((g) => (
            <div key={g.termo}>
              <dt className="text-sm font-medium text-[var(--pp-text)]">{g.termo}</dt>
              <dd className="text-[13px] text-[var(--pp-text-muted)]">{g.texto}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
