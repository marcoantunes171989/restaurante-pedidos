import { useEffect, useMemo, useState } from "react";
import { AvisoErro, Carregando } from "../../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../../components/graficos/contextoDados.js";
import { completarSeries, fetchLancamentosCompletos } from "../../lib/supabase.js";
import { TURNOS_PADRAO, buscarTurnos } from "../../lib/turnosDoDia.js";
import AnalisePainel from "./analise/AnalisePainel.jsx";
import { montarAnalise } from "./analise/dadosDaAnalise.js";
import { useBusca } from "./dashboard/useDadosAoVivo.js";
import { useFiltroDePeriodo } from "./useFiltroDePeriodo.js";

// Análise Gerencial: o período escolhido contra o anterior. Aqui ficam o período e a leitura dos dados;
// `telaLiberada`, `irPara` e `irParaRelatorio` são do menu. A situação do momento fica no Dashboard.
export default function AnaliseGerencial({ orders = [], products = [], supabase = null, lojaId = null, temFinanceiro = true, telaLiberada = () => false, irPara, irParaRelatorio }) {
  const filtro = useFiltroDePeriodo("7");
  const { periodo, ini, fim } = filtro;
  const dados = useDadosVendas();
  const comFinanceiro = temFinanceiro && !!supabase && lojaId != null;
  const financeiro = useBusca(comFinanceiro ? `fin:${lojaId}` : "", 0, async () => { await completarSeries(lojaId); return { situacao: "ok", lancamentos: await fetchLancamentosCompletos(lojaId) }; });

  // Falha na leitura dos turnos não derruba a tela: valem os horários padrão.
  const [turnos, setTurnos] = useState(TURNOS_PADRAO);
  useEffect(() => {
    let ativo = true;
    buscarTurnos(supabase, lojaId).catch(() => null).then((t) => { if (ativo) setTurnos(t || TURNOS_PADRAO); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  const lancamentos = comFinanceiro && financeiro.situacao === "ok" ? financeiro.lancamentos : null;
  const analise = useMemo(
    () => montarAnalise({ orders, products, periodo, ini, fim, turnos, lancamentos, comFinanceiro }),
    [orders, products, periodo, ini, fim, turnos, lancamentos, comFinanceiro],
  );
  const abrir = (destino) => { const [tela, sub] = destino.split(":"); if (sub) irParaRelatorio(sub); else irPara(tela); };

  return (
    <div className="-m-4 min-h-full sm:-m-5 lg:-m-6">
      <AnalisePainel dados={analise} filtro={filtro} podeAbrir={(destino) => telaLiberada(destino.split(":")[0])} abrir={abrir}
        carregando={dados.carregando && orders.length === 0 && <Carregando />}
        abaixoDoTopo={(
          <>
            {periodo === "periodo" && !!ini && !!fim && ini > fim && <p className="dp-aviso-periodo dp-ruim" role="alert">A data inicial está depois da data final.</p>}
            {dados.erro && <div className="dp-aviso-erro"><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
            {financeiro.situacao === "erro" && <div className="dp-aviso-erro"><AvisoErro mensagem="Não foi possível carregar as despesas. O valor que sobrou fica em branco até recarregar a página." /></div>}
          </>
        )} />
    </div>
  );
}
