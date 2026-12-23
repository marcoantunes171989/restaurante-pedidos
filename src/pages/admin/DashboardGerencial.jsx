import { useMemo } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { buscarMetas } from "../../lib/metaFaturamento.js";
import { PERIODOS } from "../../lib/periodos.js";
import { fetchLancamentosCompletos } from "../../lib/supabase.js";
import DashboardGrafico from "./dashboard/DashboardGrafico.jsx";
import { janelaDoPeriodo, montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import { buscarNotas, useAvisoDeLancamentos, useBusca, useDepoisDeParar, useRelogio } from "./dashboard/useDadosAoVivo.js";
import { useFiltroDePeriodo } from "./indicadoresGerenciais.js";
import "./dashboard/secoesDoDashboard.css";

const SEM_LOJA_FINANCEIRO = { situacao: "ok", lancamentos: [] };
const SEM_LOJA_FISCAL = { situacao: "ok", notas: [], ambiente: "producao" };
const SEM_LOJA_METAS = { situacao: "ok", valores: [] };

const estiloData = { font: "inherit", fontSize: "13px", minHeight: "44px", padding: "0 12px", border: "1px solid #E5E7EB", borderRadius: "10px", background: "#fff", color: "#012E46" };

function CamposDeData({ filtro }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "12px", padding: "12px 32px 0" }}>
      {[["De", filtro.ini, filtro.setIni], ["Até", filtro.fim, filtro.setFim]].map(([rotulo, valor, mudar]) => (
        <label key={rotulo} style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: "600" }}>
          {rotulo}
          <input type="date" value={valor} onChange={(e) => mudar(e.target.value)} style={estiloData} />
        </label>
      ))}
    </div>
  );
}

// Painel gráfico da loja: visão geral, gerencial, financeiro e fiscal.
export default function DashboardGerencial({ orders = [], products = [], lojaNome = "", supabase = null, lojaId = null, temFinanceiro = true, temFiscal = true }) {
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
    () => montarDadosDoDashboard({ orders, products, periodo, ini, fim, lojaNome, financeiro, fiscal, metas, atualizadoEm, agora: new Date(Math.max(minuto, atualizadoEm)) }),
    [orders, products, periodo, ini, fim, lojaNome, financeiro, fiscal, metas, atualizadoEm, minuto],
  );
  const periodos = useMemo(
    () => PERIODOS.map((p) => ({ rotulo: p.rotulo, ativo: p.id === periodo, escolher: () => setPeriodo(p.id) })),
    [periodo, setPeriodo],
  );

  const carregando = dados.carregando && orders.length === 0;
  const classes = ["dg-moldura -m-4 min-h-full sm:-m-5 lg:-m-6", carregando && "dg-carregando", !temFinanceiro && "dg-sem-financeiro", !temFiscal && "dg-sem-fiscal"].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <DashboardGrafico dados={resumo} periodos={periodos} abaixoDoTopo={(
        <>
          {periodo === "periodo" && <CamposDeData filtro={filtro} />}
          {dados.erro && <div style={{ padding: "12px 32px 0" }}><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
          {carregando && <Carregando />}
        </>
      )} />
    </div>
  );
}
