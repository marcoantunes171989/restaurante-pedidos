// Aba "Controle" da tela Convênio: o que precisa de ação (cobrar, faturar,
// rever limite) e a posição de cada empresa conveniada.
import { formatCurrency } from "../../../lib/formatCurrency";
import { pendenciasDaEmpresa, resumoDaEmpresa, situacaoDaEmpresa } from "../../../lib/convenioControle";
import { BarraDeLimite, SeloSituacao } from "./EmpresasConvenioAdmin";

const PENDENCIAS = {
  vencido: { texto: (v) => `${v} vencido sem pagamento`, acao: "Cobrar", cor: "text-red-700" },
  a_faturar: { texto: (v) => `${v} de ciclo encerrado ainda sem faturar`, acao: "Faturar", cor: "text-amber-700" },
  sem_limite: { texto: (v) => `limite esgotado (${v} em uso): novas vendas são recusadas`, acao: "Faturar", cor: "text-red-700" },
  perto_limite: { texto: (v) => `perto do limite (${v} em uso)`, acao: "Ver vendas", cor: "text-amber-700" },
};
const BOTAO = "rounded-lg border border-[var(--pp-border)] px-2.5 py-1 text-[11px] font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]";
const dataBr = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

export default function ControleConvenio({ empresas, titulos, fechamentos, clientes, hoje, onVerTitulos, onVerClientes, onCadastrarEmpresa }) {
  const linhas = empresas.map((e) => {
    const resumo = resumoDaEmpresa(e, titulos, fechamentos, hoje);
    return { e, resumo, situacao: situacaoDaEmpresa(e, resumo), pendencias: pendenciasDaEmpresa(e, resumo) };
  });
  const pendencias = linhas
    .flatMap(({ e, pendencias: lista }) => lista.map((p) => ({ ...p, empresa: e })))
    .sort((a, b) => Object.keys(PENDENCIAS).indexOf(a.tipo) - Object.keys(PENDENCIAS).indexOf(b.tipo) || b.valor - a.valor);

  if (empresas.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--pp-border)] p-6 text-center text-[13px] text-[var(--pp-text-muted)]">
        <p>Nenhuma empresa conveniada cadastrada ainda.</p>
        {onCadastrarEmpresa && <button type="button" onClick={onCadastrarEmpresa} className={`mt-3 ${BOTAO}`}>Cadastrar empresa</button>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
        <h3 className="mb-2 text-sm font-semibold text-[var(--pp-text)]">Pendências · {pendencias.length}</h3>
        {pendencias.length === 0 ? (
          <p className="text-[13px] text-emerald-700">Nada pendente: sem valores vencidos, sem ciclo por faturar e sem limite no fim.</p>
        ) : (
          <ul className="divide-y divide-[var(--pp-border)]">
            {pendencias.map((p) => (
              <li key={`${p.empresa.id}-${p.tipo}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <p className="min-w-0 text-[13px] text-[var(--pp-text)]">
                  <span className="font-semibold">{p.empresa.razaoSocial}</span>
                  <span className={`ml-1.5 ${PENDENCIAS[p.tipo].cor}`}>· {PENDENCIAS[p.tipo].texto(formatCurrency(p.valor))}</span>
                </p>
                <button type="button" onClick={() => onVerTitulos(p.empresa)} className={BOTAO}>{PENDENCIAS[p.tipo].acao}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Posição por empresa</h3>
          {onCadastrarEmpresa && <button type="button" onClick={onCadastrarEmpresa} className={BOTAO}>Cadastro de empresas</button>}
        </div>
        <div className="space-y-2">
          {linhas.map(({ e, resumo, situacao }) => (
            <div key={e.id} className="grid gap-2 rounded-xl border border-[var(--pp-border)] p-3 text-[12px] sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-[var(--pp-text)]">{e.razaoSocial}</p>
                <SeloSituacao situacao={situacao} />
              </div>
              <div><BarraDeLimite resumo={resumo} /></div>
              <div className="text-[var(--pp-text-muted)]">
                <p>A receber {formatCurrency(resumo.aReceber)}</p>
                <p>{resumo.proximoFechamento ? `Próximo fechamento ${dataBr(resumo.proximoFechamento)}` : `Prazo de ${e.prazoDias} dias`}</p>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => onVerTitulos(e)} className={BOTAO}>Vendas e fechamento</button>
                <button type="button" onClick={() => onVerClientes(e)} className={BOTAO}>
                  Clientes ({clientes.filter((c) => c.empresaConvenioId === e.id).length})
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
