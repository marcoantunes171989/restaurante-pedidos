// Aba "Controle" da tela Convênio: o que precisa de ação (cobrar, faturar,
// rever limite) e a posição de cada empresa conveniada.
import { formatCurrency } from "../../../lib/formatCurrency";
import { pendenciasDaEmpresa, resumoDaEmpresa, situacaoDaEmpresa } from "../../../lib/convenioControle";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../../components/Lista.jsx";
import { EmptyState, PrimeButton } from "../../../components/Prime.jsx";
import { BarraDeLimite, SeloSituacao } from "./EmpresasConvenioAdmin";

const PENDENCIAS = {
  vencido: { texto: (v) => `${v} vencido sem pagamento`, acao: "Cobrar", cor: "text-[var(--pp-danger)]" },
  a_faturar: { texto: (v) => `${v} de ciclo encerrado ainda sem faturar`, acao: "Faturar", cor: "text-[#8A5200]" },
  sem_limite: { texto: (v) => `limite esgotado (${v} em uso): novas vendas são recusadas`, acao: "Faturar", cor: "text-[var(--pp-danger)]" },
  perto_limite: { texto: (v) => `perto do limite (${v} em uso)`, acao: "Ver vendas", cor: "text-[#8A5200]" },
};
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
      <EmptyState titulo="Nenhuma empresa de convênio cadastrada" dica="Cadastre a empresa para vender a prazo para os funcionários dela."
        acao={onCadastrarEmpresa && <PrimeButton onClick={onCadastrarEmpresa}>Cadastrar empresa</PrimeButton>} />
    );
  }

  return (
    <div className="space-y-5">
      <section aria-label="Pendências" className="space-y-3">
        <h2 className="text-lg font-semibold text-[#012E46]">O que precisa de ação</h2>
        {pendencias.length === 0 ? (
          <Situacao tom="ok">Nada vencido, nada por faturar e nenhum limite no fim.</Situacao>
        ) : (
          <ul className={CLASSE_LISTA}>
            {pendencias.map((p) => (
              <li key={`${p.empresa.id}-${p.tipo}`} className={CLASSE_LINHA}>
                <div className="min-w-0 flex-[1_1_16rem]">
                  <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{p.empresa.razaoSocial}</p>
                  <p className={`text-[13px] ${PENDENCIAS[p.tipo].cor}`}>{PENDENCIAS[p.tipo].texto(formatCurrency(p.valor))}</p>
                </div>
                <PrimeButton compacto variante="ghost" onClick={() => onVerTitulos(p.empresa)}>{PENDENCIAS[p.tipo].acao}</PrimeButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Situação por empresa" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#012E46]">Situação por empresa</h2>
          {onCadastrarEmpresa && <AcaoDaLinha onClick={onCadastrarEmpresa}>Cadastro de empresas</AcaoDaLinha>}
        </div>
        <ul className={CLASSE_LISTA}>
          {linhas.map(({ e, resumo, situacao }) => (
            <li key={e.id} className={CLASSE_LINHA}>
              <div className="min-w-0 flex-[1_1_13rem]">
                <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{e.razaoSocial}</p>
                <SeloSituacao situacao={situacao} />
              </div>
              <div className="w-full sm:w-48"><BarraDeLimite resumo={resumo} /></div>
              <div className="text-[13px] text-[var(--pp-text-muted)] sm:w-48">
                <p>A receber <b className="font-semibold tabular-nums text-[#012E46]">{formatCurrency(resumo.aReceber)}</b></p>
                <p>{resumo.proximoFechamento ? `Fecha em ${dataBr(resumo.proximoFechamento)}` : `Prazo de ${e.prazoDias} dias`}</p>
              </div>
              <AcoesDaLinha>
                <AcaoDaLinha onClick={() => onVerTitulos(e)} aria-label={`Fechamento de ${e.razaoSocial}`}>Fechamento</AcaoDaLinha>
                <AcaoDaLinha onClick={() => onVerClientes(e)} aria-label={`Clientes de ${e.razaoSocial}`}>Clientes ({clientes.filter((c) => c.empresaConvenioId === e.id).length})</AcaoDaLinha>
              </AcoesDaLinha>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
