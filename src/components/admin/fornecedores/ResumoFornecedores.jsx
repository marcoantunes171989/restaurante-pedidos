// Fornecedores → Resumo: quem se compra mais, quanto se deve e quanto foi pago. A mesma leitura e as mesmas contas de Contas a Pagar.
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { carregarFornecedores } from "../../../lib/fornecedoresApi.js";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { intervaloDoResumo, resumoDosFornecedores } from "../../../lib/resumoDosFornecedores.js";
import { completarSeries, fetchLancamentosCompletos } from "../../../lib/supabase.js";
import { useLarguraMinima } from "../../../lib/useDetalheAoLado.js";
import { CarregandoTexto } from "../../Estados.jsx";
import FiltroPeriodo from "../../FiltroPeriodo.jsx";
import { CLASSE_LISTA, Numeros } from "../../Lista.jsx";
import Paginacao from "../../Paginacao.jsx";
import { EmptyState } from "../../Prime.jsx";

const POR_PAGINA = 50;
const VERMELHO = "#DC2626";
const COLUNAS = [["comprado", "Comprado"], ["pago", "Pago"], ["aPagar", "A pagar"], ["vencido", "Vencido"], ["semana", "Próximos 7 dias"]];
const dinheiro = (centavos) => formatCurrency(centavos / 100);

const Aviso = ({ papel = "alert", children }) => <p role={papel} className="rounded-xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.10)] px-4 py-2.5 text-sm font-semibold text-[#012E46]">{children}</p>;

function Nome({ f, onVerContas }) {
  return (
    <>
      <button type="button" aria-label={`${f.nome}${f.inativo ? " (inativo)" : ""}: ver contas a pagar`} onClick={() => onVerContas({ fornecedor: String(f.id), situacao: f.aPagar ? "pendente" : "todos" })}
        className="pp-controle-livre flex min-h-11 w-full min-w-0 items-center gap-2 text-left text-sm font-semibold text-[#012E46] hover:underline xl:min-h-9">
        {f.posicao && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums ${f.posicao === 1 ? "bg-[var(--pp-destaque)]" : "bg-[#F2F4F7]"}`}>{f.posicao}º</span>}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere] xl:flex-initial">{f.nome}{f.inativo && " (inativo)"}</span>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
      {f.semData > 0 && <span className="block text-xs text-[var(--pp-text-muted)]">Mais {dinheiro(f.semData)} sem data da compra</span>}
    </>
  );
}
const Valor = ({ f, coluna }) => (
  <span className={`whitespace-nowrap tabular-nums ${f[coluna] ? "font-semibold" : "text-[var(--pp-text-muted)]"}`} style={coluna === "vencido" && f.vencido ? { color: VERMELHO } : undefined}>{dinheiro(f[coluna])}</span>
);

function Lista({ linhas, onVerContas }) {
  const larga = useLarguraMinima(1280); // com o menu aberto, abaixo disso a tabela espremeria o nome
  if (!larga) {
    return (
      <ul className={CLASSE_LISTA} aria-label="Resumo por fornecedor">
        {linhas.map((f) => (
          <li key={f.id} data-testid="resumo-fornecedor" className="px-4 py-2.5">
            <Nome f={f} onVerContas={onVerContas} />
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-3 md:grid-cols-5">
              {COLUNAS.map(([id, nome]) => <div key={id} className="min-w-0"><dt className="text-xs text-[var(--pp-text-muted)]">{nome}</dt><dd><Valor f={f} coluna={id} /></dd></div>)}
            </dl>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--pp-border)] bg-white">
      <table className="pp-tabela" aria-label="Resumo por fornecedor">
        <thead><tr><th>Fornecedor</th>{COLUNAS.map(([id, nome]) => <th key={id} className="whitespace-nowrap text-right">{nome}</th>)}</tr></thead>
        <tbody>
          {linhas.map((f) => (
            <tr key={f.id} data-testid="resumo-fornecedor">
              <td><Nome f={f} onVerContas={onVerContas} /></td>
              {COLUNAS.map(([id]) => <td key={id} className="text-right"><Valor f={f} coluna={id} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ResumoFornecedores({ lojaId, periodo: { id, ini, fim }, onPeriodo, onVerContas }) {
  const [lido, setLido] = useState(null);
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    let vivo = true;
    // As contas que se repetem são criadas antes de ler, como em Contas a Pagar: sem isso os totais não bateriam.
    const lerContas = async () => { const series = await completarSeries(lojaId); return { series, contas: await fetchLancamentosCompletos(lojaId) }; };
    Promise.all([carregarFornecedores(lojaId), lerContas()])
      .then(([forn, contas]) => ({ ...forn, ...contas }), () => ({ situacao: "falhou" }))
      .then((r) => { if (vivo) setLido({ ...r, lojaId }); });
    return () => { vivo = false; };
  }, [lojaId]);

  const dados = lido?.lojaId === lojaId ? lido : null; // de outra empresa não vale
  const resumo = useMemo(() => (dados?.situacao === "ok"
    ? resumoDosFornecedores({ contas: dados.contas, fornecedores: dados.lista, compras: dados.compras, intervalo: intervaloDoResumo(id, ini, fim) }) : null), [dados, id, ini, fim]);

  if (!dados) return <CarregandoTexto rotulo="Carregando o resumo…" />;
  if (dados.situacao === "ausente") return <Aviso>Falta uma atualização do banco para usar o resumo. As contas seguem normais.</Aviso>;
  if (!resumo) return <Aviso>Não foi possível carregar o resumo. Recarregue a página.</Aviso>;

  const { total, linhas } = resumo;
  const paginas = Math.max(1, Math.ceil(linhas.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const mudar = (campo) => (v) => { onPeriodo((p) => ({ ...p, [campo]: v })); setPagina(1); };
  return (
    <div className="space-y-5">
      {dados.series === "falhou" && <Aviso papel="status">As próximas contas que se repetem não puderam ser criadas agora. Recarregue a página para tentar de novo.</Aviso>}
      <Numeros rotulo="Em aberto hoje" itens={[
        { rotulo: "A pagar", valor: dinheiro(total.aPagar) },
        { rotulo: "Vencido", valor: dinheiro(total.vencido), cor: total.vencido > 0 ? VERMELHO : null },
        { rotulo: "Próximos 7 dias", valor: dinheiro(total.semana) },
      ]} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 text-[13px] text-[var(--pp-text-muted)] lg:flex-[1_1_20rem]">Comprado conta a compra inteira no dia em que foi feita. Pago conta o que saiu no período. Por isso os dois podem ser diferentes.</p>
          <FiltroPeriodo className="w-full lg:w-auto" valor={id} onMudar={mudar("id")} ini={ini} fim={fim} onIni={mudar("ini")} onFim={mudar("fim")} />
        </div>
        <Numeros rotulo="No período" itens={[{ rotulo: "Comprado", valor: dinheiro(total.comprado) }, { rotulo: "Pago", valor: dinheiro(total.pago) }]} />
      </div>
      {total.semData > 0 && (
        <Aviso papel="status">
          {total.comprasSemData === 1 ? "1 compra parcelada está sem a data da compra" : `${total.comprasSemData} compras parceladas estão sem a data da compra`}: {dinheiro(total.semData)} fora de Comprado. Para incluir, edite uma parcela em Contas a Pagar e informe a data.
        </Aviso>
      )}
      {linhas.length === 0 ? <EmptyState titulo="Nada para mostrar" dica="Não há conta em aberto, nem compra ou pagamento no período. Mude o período ou lance uma conta a pagar." />
        : <Lista linhas={linhas.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA)} onVerContas={onVerContas} />}
      <Paginacao pagina={atual} totalPaginas={paginas} total={linhas.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="fornecedores" />
    </div>
  );
}
