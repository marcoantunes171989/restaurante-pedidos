import { useMemo } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { buscarMetas } from "../../lib/metaFaturamento.js";
import { PERIODOS } from "../../lib/periodos.js";
import { fetchLancamentosCompletos } from "../../lib/supabase.js";
import DashboardPainel from "./dashboard/DashboardPainel.jsx";
import { janelaDoPeriodo, montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import { buscarNotas, useAvisoDeLancamentos, useBusca, useDepoisDeParar, useRelogio } from "./dashboard/useDadosAoVivo.js";
import { useFiltroDePeriodo } from "./indicadoresGerenciais.js";

const SEM_LOJA_FINANCEIRO = { situacao: "ok", lancamentos: [] };
const SEM_LOJA_FISCAL = { situacao: "ok", notas: [], ambiente: "producao" };
const SEM_LOJA_METAS = { situacao: "ok", valores: [] };

function CamposDeData({ filtro }) {
  const trocadas = !!filtro.ini && !!filtro.fim && filtro.ini > filtro.fim;
  return (
    <div className="dp-datas">
      <label>Data inicial <input type="date" value={filtro.ini} max={filtro.fim || undefined} onChange={(e) => filtro.setIni(e.target.value)} /></label>
      <label>Data final <input type="date" value={filtro.fim} min={filtro.ini || undefined} onChange={(e) => filtro.setFim(e.target.value)} /></label>
      {trocadas && <p className="dp-ruim" role="alert">A data inicial está depois da data final.</p>}
    </div>
  );
}

// Dashboard da loja em abas: resumo, vendas, dinheiro e notas fiscais. Aqui ficam o período e a leitura dos dados.
export default function DashboardGerencial({ orders = [], products = [], supabase = null, lojaId = null, temFinanceiro = true, temFiscal = true }) {
  const filtro = useFiltroDePeriodo("30");
  const { periodo, setPeriodo, ini, fim } = filtro;
  const dados = useDadosVendas();
  const temLoja = !!supabase && lojaId != null;

  // Relógios: o do minuto vira o dia sozinho; os outros pedem releitura do que não chega por aviso.
  const minuto = useRelogio(60000);
  const doisMinutos = useRelogio(120000);
  const cincoMinutos = useRelogio(300000);
  const vendas = useDepoisDeParar(dados.atualizadoEm?.getTime() ?? 0, 4000);
  const avisoFinanceiro = useAvisoDeLancamentos(temFinanceiro ? supabase : null, lojaId);
  const hoje = new Date(minuto).toDateString();

  // "Tudo" não tem começo: as notas são lidas até acabar.
  const desde = useMemo(
    () => (periodo === "tudo" || (periodo === "periodo" && !ini) ? null : janelaDoPeriodo({ periodo, ini, fim, agora: new Date(hoje) })[0]),
    [periodo, ini, fim, hoje],
  );

  const lancamentos = useBusca(temLoja && temFinanceiro ? `fin:${lojaId}` : "", `${avisoFinanceiro}:${cincoMinutos}`,
    async () => ({ situacao: "ok", lancamentos: await fetchLancamentosCompletos(lojaId) }));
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
  const periodos = useMemo(
    () => PERIODOS.map((p) => ({ rotulo: p.rotulo, ativo: p.id === periodo, escolher: () => setPeriodo(p.id) })),
    [periodo, setPeriodo],
  );

  const carregando = dados.carregando && orders.length === 0;
  const abas = ["geral", "vendas", temFinanceiro && "financeiro", temFiscal && "fiscal"].filter(Boolean);

  return (
    <div className="-m-4 min-h-full sm:-m-5 lg:-m-6">
      <DashboardPainel dados={temFinanceiro ? resumo : { ...resumo, indicadores: { ...resumo.indicadores, resultado: null } }} periodos={periodos} abas={abas}
        carregando={carregando && <Carregando />}
        abaixoDoTopo={(
          <>
            {periodo === "periodo" && <CamposDeData filtro={filtro} />}
            {dados.erro && <div className="dp-aviso-erro"><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
          </>
        )} />
    </div>
  );
}
