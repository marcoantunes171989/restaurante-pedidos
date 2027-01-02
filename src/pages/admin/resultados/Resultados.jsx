import { useEffect, useMemo, useState } from "react";
import { AvisoErro, Carregando, SituacaoDados } from "../../../components/graficos/Graficos.jsx";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import { TURNOS_PADRAO, buscarTurnos } from "../../../lib/turnosDoDia.js";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";
import { enviadasSemResposta } from "../../../lib/relatorios/historicos.js";
import { useConsulta } from "../relatorios/useConsulta.js";
import { montarBase } from "./base.js";
import { baixarExcel } from "../../../components/painel/exportar.js";
import Painel from "./Painel.jsx";
import { Alternar } from "../../../components/painel/Pesquisa.jsx";
import TabelaDaTela from "./TabelaDaTela.jsx";
import HistoricoVendas from "../relatorios/HistoricoVendas.jsx";
import MovimentacoesEstoque from "../relatorios/MovimentacoesEstoque.jsx";
import JanelasDaLinha from "./JanelasDaLinha.jsx";
import { MONTAR, folhasDoFechamento } from "./telas/index.js";
import "../../../components/painel/estilos/base.css";
import "../../../components/painel/estilos/pesquisa.css";

/** A segunda lista de algumas telas, lida do banco. */
const OUTRA_LISTA = {
  cupom: { primeira: "Pedidos", nome: "Pagamentos", Lista: HistoricoVendas },
  estoque: { primeira: "Situação", nome: "Movimentações", Lista: MovimentacoesEstoque },
};

/** Uma tela de Resultados. A troca de tela é do App: `mudarDeTela(aba)`. */
export default function Resultados({ aba, telas, mudarDeTela, filtroDaTela: f, filtroInicial, abrir, podeAbrir, orders, products, pesquisas, pdvs, lojaInfo, supabase, dados }) {
  const { periodo, ini, fim } = f;
  const lojaId = lojaInfo?.id ?? null;
  const [lista, setLista] = useState("primeira");
  const [linha, setLinha] = useState(null);
  const [fechamento, setFechamento] = useState({ gerando: false, erro: "" });
  const [turnos, setTurnos] = useState(TURNOS_PADRAO);
  useEffect(() => {
    let ativo = true;
    buscarTurnos(supabase, lojaId).catch(() => null).then((t) => { if (ativo && t) setTurnos(t); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);

  const base = useMemo(() => montarBase({ orders, products, pesquisas, pdvs, turnos, periodo, ini, fim }), [orders, products, pesquisas, pdvs, turnos, periodo, ini, fim]);
  const semResposta = useConsulta(() => (aba === "satisfacao" && lojaId != null ? enviadasSemResposta(supabase, lojaId) : Promise.resolve(null)), `${aba}:${lojaId}`).dados;
  const tela = useMemo(() => MONTAR[aba](base, pesquisas, semResposta || undefined), [aba, base, pesquisas, semResposta]);
  const loja = lojaInfo?.nome || "Restaurante";
  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim);
  const sobre = (semPeriodo) => [["Empresa", loja], semPeriodo ? ["Situação", "de agora"] : ["Período", base.datas === rotulo ? rotulo : `${base.datas} (${rotulo.toLowerCase()})`]];
  const chave = `${periodo}:${ini}:${fim}`;
  const outra = OUTRA_LISTA[aba];
  const abas = outra && <Alternar rotulo="Lista" valor={lista} mudar={(v) => { setLista(v); setLinha(null); }} opcoes={[["primeira", outra.primeira], ["outra", outra.nome]]} />;

  async function baixarFechamento() {
    setFechamento({ gerando: true, erro: "" });
    try {
      await baixarExcel("Fechamento", folhasDoFechamento(base, pesquisas, telas.map((t) => t.id)), sobre());
      setFechamento({ gerando: false, erro: "" });
    } catch {
      setFechamento({ gerando: false, erro: "Não foi possível gerar o fechamento. Tente de novo." });
    }
  }

  return (
    <div className="-m-4 min-h-full sm:-m-5 lg:-m-6">
      <div className="dp rs">
        <div className={`dp-pagina${linha?.aoLado ? " rs-aberto" : ""}`}>
          <header className="dp-cabeca">
            <div>
              <h1>{tela.titulo}</h1>
              <p className="dp-apoio">{base.datas}{base.datasDeAntes && ` comparado com ${base.datasDeAntes}`}</p>
            </div>
            <div className="rs-controles">
              <select className="rs-filtro rs-trocar pp-controle-livre" aria-label="Trocar de tela" value={aba} onChange={(e) => mudarDeTela(e.target.value)}>
                {telas.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <FiltroPeriodo valor={periodo} onMudar={f.setPeriodo} ini={ini} fim={fim} onIni={f.setIni} onFim={f.setFim} />
              {aba === "geral" && <button type="button" className="rs-bt rs-principal" onClick={baixarFechamento} disabled={fechamento.gerando}>{fechamento.gerando ? "Gerando" : "Baixar fechamento"}</button>}
            </div>
          </header>
          {periodo === "periodo" && !!ini && !!fim && ini > fim && <p className="dp-aviso-periodo dp-ruim" role="alert">A data inicial está depois da data final.</p>}
          {fechamento.erro && <p className="dp-aviso-periodo dp-ruim" role="alert">{fechamento.erro}</p>}
          {dados.erro && <div className="dp-aviso-erro"><AvisoErro mensagem={dados.erro} onTentar={dados.atualizar} /></div>}
          {dados.carregando && orders.length === 0 ? <Carregando /> : (
            <>
              <Painel dados={tela} semBase={base.semBase} chave={chave} podeAbrir={podeAbrir} abrir={abrir} />
              <div className="rs-corpo">
                {lista === "outra"
                  ? <outra.Lista key={lojaId} supabase={supabase} lojaId={lojaId} lojaNome={loja} products={products} periodo={periodo} ini={ini} fim={fim} datas={base.datas} abas={abas} />
                  : <TabelaDaTela key={chave} aba={aba} tabela={tela.tabela} filtroInicial={filtroInicial} sobre={sobre} abas={abas} abrirLinha={(l) => setLinha({ tipo: tela.tabela.abre, valor: l, aoLado: ["pedido", "cliente", "resposta"].includes(tela.tabela.abre) })} aberta={linha?.valor.id} />}
                {linha && <JanelasDaLinha linha={linha} fechar={() => setLinha(null)} base={base} tela={tela} lojaInfo={lojaInfo} abrirProdutos={podeAbrir({ tela: "products" }) ? () => abrir({ tela: "products" }) : undefined} />}
              </div>
              <div className="dp-atualizado"><SituacaoDados dados={dados} /></div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
