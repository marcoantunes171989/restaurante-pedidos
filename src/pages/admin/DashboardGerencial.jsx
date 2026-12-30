import { useMemo } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { buscarMetas } from "../../lib/metaFaturamento.js";
import { completarSeries, fetchLancamentosCompletos } from "../../lib/supabase.js";
import DashboardPainel from "./dashboard/DashboardPainel.jsx";
import { janelaDoPeriodo, montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import { buscarNotas, useAvisoDeLancamentos, useBusca, useDepoisDeParar, useRelogio } from "./dashboard/useDadosAoVivo.js";
import { useFiltroDePeriodo } from "./indicadoresGerenciais.js";

const SEM_LOJA_FINANCEIRO = { situacao: "ok", lancamentos: [] };
const SEM_LOJA_FISCAL = { situacao: "ok", notas: [], ambiente: "producao" };
const SEM_LOJA_METAS = { situacao: "ok", valores: [] };

// Dashboard da loja em abas: resumo, vendas, dinheiro e notas fiscais. Aqui ficam o período e a leitura dos dados.
export default function DashboardGerencial({ orders = [], products = [], supabase = null, lojaId = null, temFinanceiro = true, temFiscal = true }) {
  const filtro = useFiltroDePeriodo("30");
  const { periodo, ini, fim } = filtro;
  const dados = useDadosVendas();
  const temLoja = !!supabase && lojaId != null;

  // Relógios: o do minuto vira o dia sozinho; os outros pedem releitura do que não chega por aviso.
  const minuto = useRelogio(60000);
  const doisMinutos = useRelogio(120000);
  const cincoMinutos = useRelogio(300000);
  const vendas = useDepoisDeParar(dados.atualizadoEm?.getTime() ?? 0, 4000);
  const avisoFinanceiro = useDepoisDeParar(useAvisoDeLancamentos(temFinanceiro ? supabase : null, lojaId), 1500); // 60 parcelas criadas de uma vez são uma leitura só
  const hoje = new Date(minuto).toDateString();

  // "Tudo" não tem começo: as notas são lidas até acabar.
  const desde = useMemo(
    () => (periodo === "tudo" || (periodo === "periodo" && !ini) ? null : janelaDoPeriodo({ periodo, ini, fim, agora: new Date(hoje) })[0]),
    [periodo, ini, fim, hoje],
  );

  const lancamentos = useBusca(temLoja && temFinanceiro ? `fin:${lojaId}` : "", `${avisoFinanceiro}:${cincoMinutos}`,
    async () => { await completarSeries(lojaId); return { situacao: "ok", lancamentos: await fetchLancamentosCompletos(lojaId) }; });
  const notas = useBusca(temLoja && temFiscal ? `fis:${lojaId}:${desde ? desde.getTime() : "tudo"}` : "", `${vendas}:${doisMinutos}`,
    (anterior) => buscarNotas(supabase, lojaId, desde, anterior));
  // Banco ainda sem a migration 367 devolve null: o cartão fica como "não cadastrada".
  const metasLidas = useBusca(temLoja ? `meta:${lojaId}` : "", cincoMinutos, async () => ({ situacao: "ok", valores: (await buscarMetas(supabase, lojaId)) || [] }));
  const metas = temLoja ? metasLidas : SEM_LOJA_METAS;
  const financeiro = temLoja && temFinanceiro ? lancamentos : SEM_LOJA_FINANCEIRO;
  const fiscal = temLoja && temFiscal ? notas : SEM_LOJA_FISCAL;
  const atualizadoEm = Math.max(dados.atualizadoEm?.getTime() ?? 0, lancamentos.em ?? 0, notas.em ?? 0);

  const resumo = useMemo(
    () => montarDadosDoDashboard({ orders, products, periodo, ini, fim, financeiro, fiscal, metas, atualizadoEm, agora: new Date(Math.max(minuto, atualizadoEm)) }),
    [orders, products, periodo, ini, fim, financeiro, fiscal, metas, atualizadoEm, minuto],
  );
  const carregando = dados.carregando && orders.length === 0;
  const abas = ["geral", "vendas", temFinanceiro && "financeiro", temFiscal && "fiscal"].filter(Boolean);

  return (
    <div className="-m-4 min-h-full sm:-m-5 lg:-m-6">
      <DashboardPainel dados={temFinanceiro ? resumo : { ...resumo, indicadores: { ...resumo.indicadores, resultado: null } }} filtro={filtro} abas={abas}
        carregando={carregando && <Carregando />}
        abaixoDoTopo={(
          <>
            {periodo === "periodo" && !!ini && !!fim && ini > fim && <p className="dp-datas dp-ruim" role="alert">A data inicial está depois da data final.</p>}
            {dados.erro && <div className="dp-aviso-erro"><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
          </>
        )} />
    </div>
  );
}
