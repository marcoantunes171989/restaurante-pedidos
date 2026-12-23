import { useEffect, useMemo, useState } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { ehDominioProducao } from "../../lib/ehDominioProducao.js";
import { ambienteNfceDaLoja } from "../../lib/fiscal/emissaoPdv.js";
import { lerNotasDesde } from "../../lib/fiscal/notasFiscais.js";
import { buscarMetas } from "../../lib/metaFaturamento.js";
import { PERIODOS } from "../../lib/periodos.js";
import { fetchLancamentosCompletos, fetchLojaFiscalEmitente } from "../../lib/supabase.js";
import DashboardGrafico from "./dashboard/DashboardGrafico.jsx";
import { janelaDoPeriodo, montarDadosDoDashboard } from "./dashboard/dadosDoDashboard.js";
import { useFiltroDePeriodo } from "./indicadoresGerenciais.js";
import "./dashboard/secoesDoDashboard.css";

const CARREGANDO = { situacao: "carregando" };
const SEM_LOJA_FINANCEIRO = { situacao: "ok", lancamentos: [] };
const SEM_LOJA_FISCAL = { situacao: "ok", notas: [], ambiente: "producao" };
const SEM_LOJA_METAS = { situacao: "ok", valores: [] };

/** Resultado da busca, só enquanto a chave pedida for a mesma (trocar de loja ou período não mostra dado velho). */
function useBusca(chave, buscar) {
  const [resposta, setResposta] = useState({ chave: null });
  useEffect(() => {
    if (!chave) return undefined;
    let vivo = true;
    buscar()
      .then((dado) => { if (vivo) setResposta({ chave, dado }); })
      .catch(() => { if (vivo) setResposta({ chave, dado: { situacao: "erro" } }); });
    return () => { vivo = false; };
    // A chave resume tudo o que muda a busca.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  return resposta.chave === chave ? resposta.dado : CARREGANDO;
}

// Em homologação as notas de teste contam; na produção, só as que valem.
async function buscarNotas(supabase, lojaId, desde) {
  const emitente = ehDominioProducao() ? null : await fetchLojaFiscalEmitente(lojaId);
  const ambiente = ambienteNfceDaLoja(emitente) === "homologacao" ? "homologacao" : "producao";
  const { notas, coberto } = await lerNotasDesde(supabase, lojaId, desde);
  return { situacao: coberto ? "ok" : "incompleto", notas, ambiente };
}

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

  // "Tudo" não tem começo: as notas são lidas até acabar.
  const desde = useMemo(
    () => (periodo === "tudo" || (periodo === "periodo" && !ini) ? null : janelaDoPeriodo({ periodo, ini, fim })[0]),
    [periodo, ini, fim],
  );

  const lancamentos = useBusca(temLoja && temFinanceiro ? `fin:${lojaId}` : "", async () => ({ situacao: "ok", lancamentos: await fetchLancamentosCompletos(lojaId) }));
  const notas = useBusca(temLoja && temFiscal ? `fis:${lojaId}:${desde ? desde.getTime() : "tudo"}` : "", () => buscarNotas(supabase, lojaId, desde));
  // Banco ainda sem a migration 367 devolve null: o cartão fica como "não cadastrada".
  const metasLidas = useBusca(temLoja ? `meta:${lojaId}` : "", async () => ({ situacao: "ok", valores: (await buscarMetas(supabase, lojaId)) || [] }));
  const metas = temLoja ? metasLidas : SEM_LOJA_METAS;
  const financeiro = temLoja && temFinanceiro ? lancamentos : SEM_LOJA_FINANCEIRO;
  const fiscal = temLoja && temFiscal ? notas : SEM_LOJA_FISCAL;

  const resumo = useMemo(
    () => montarDadosDoDashboard({ orders, products, periodo, ini, fim, lojaNome, financeiro, fiscal, metas }),
    [orders, products, periodo, ini, fim, lojaNome, financeiro, fiscal, metas],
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
