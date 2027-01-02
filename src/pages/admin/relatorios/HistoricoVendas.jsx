import { useEffect, useState } from "react";
import { AvisoErro, Carregando, Vazio } from "../../../components/graficos/Graficos.jsx";
import { CABECALHO_VENDAS, CANAIS, buscarVendas, dataHora, intervaloIso, linhaCsvDaVenda, mensagemDoHistorico, textoDaNota, textoDasFormas, todasAsLinhas } from "../../../lib/relatorios/historicos.js";
import { inteiro, reais } from "../../../components/painel/valores.js";
import { abrirPdf, baixarExcel } from "../../../components/painel/exportar.js";
import { plural } from "../../../components/painel/formatos.js";
import Pesquisa from "../../../components/painel/Pesquisa.jsx";
import DetalheDaVenda from "./DetalheDaVenda.jsx";
import { useConsulta } from "./useConsulta.js";

const PRIMEIRAS = 20;
const A_CADA_VEZ = 40;
const DINHEIRO = ["Subtotal", "Taxa de serviço", "Acréscimo", "Desconto", "Desconto de cupom", "Total", "Custo"];

const COLUNAS = [
  { id: "quando", titulo: "Quando", de: (v) => dataHora(v.quando) },
  { id: "cliente", titulo: "Cliente", de: (v) => v.cliente || "Sem nome" },
  { id: "pedidos", titulo: "Pedido", de: (v) => (v.pedidos || []).join(", ") },
  { id: "canal", titulo: "Canal", de: (v) => CANAIS[v.canal] || v.canal },
  { id: "formas", titulo: "Pagamento", de: (v) => `${textoDasFormas(v.formas)}${v.cupom ? `, cupom ${v.cupom}` : ""}` },
  { id: "nota", titulo: "Nota fiscal", de: (v) => textoDaNota(v.notas?.[0]) },
  { id: "situacao", titulo: "Situação", de: (v) => (v.estorno ? "Estornada" : "Válida"), ruim: (v) => !!v.estorno },
  { id: "total", titulo: "Total", tipo: "reais", de: (v) => Number(v.total) || 0, forte: true },
];
/** No Excel vai o registro completo. */
const COLUNAS_DO_EXCEL = CABECALHO_VENDAS.map((titulo, i) => ({ id: titulo, titulo, tipo: DINHEIRO.includes(titulo) ? "reais" : titulo === "Itens" ? "quantidade" : "texto", de: (v) => linhaCsvDaVenda(v)[i] }));

/** Cada pagamento como o banco gravou, com detalhe e estorno. `abas`: a troca para a lista de pedidos. */
export default function HistoricoVendas({ supabase, lojaId, lojaNome = "", periodo, ini, fim, datas = "", abas }) {
  const [digitado, setDigitado] = useState("");
  const [busca, setBusca] = useState("");
  const [forma, setForma] = useState("");
  const [quantas, setQuantas] = useState(PRIMEIRAS);
  const [vendaAberta, setVendaAberta] = useState(null);

  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    const espera = setTimeout(() => { setBusca(digitado); setQuantas(PRIMEIRAS); }, 400);
    return () => clearTimeout(espera);
  }, [digitado]);

  const filtro = () => ({ lojaId, ...intervaloIso(periodo, ini, fim), busca, forma });
  const { dados, erro, carregando, atualizar } = useConsulta(
    () => (lojaId == null ? Promise.resolve(null) : buscarVendas(supabase, { ...filtro(), porPagina: quantas })),
    JSON.stringify([lojaId, periodo, ini, fim, busca, forma, quantas]),
  );

  async function exportar(formato) {
    const linhas = await todasAsLinhas((p) => buscarVendas(supabase, { ...filtro(), ...p }));
    const pares = [["Período", datas], ...(busca ? [["Busca", busca]] : []), ...(forma ? [["Pagamento", forma]] : []), ["Encontrados", plural(linhas.length, ["pagamento", "pagamentos"])], ["Recebido, sem estornos", reais(Number(dados.resumo?.valor) || 0)]];
    if (formato === "PDF") return abrirPdf({ titulo: "Pagamentos", loja: lojaNome, pares, colunas: COLUNAS, linhas });
    return baixarExcel("Pagamentos", [{ nome: "Pagamentos", colunas: COLUNAS_DO_EXCEL, linhas }], [["Empresa", lojaNome], ...pares]);
  }

  if (lojaId == null) return <Vazio titulo="Escolha uma empresa." dica="O histórico é consultado por estabelecimento." />;
  if (erro || dados?.ausente || !dados) {
    return (
      <section className="dp-cartao rs-pesquisa">
        <div className="rs-barra">{abas}</div>
        {erro ? <AvisoErro mensagem={mensagemDoHistorico(erro)} onTentar={atualizar} /> : dados ? <Vazio titulo="Pagamentos ainda não disponíveis." dica="Aparecem depois da atualização do banco de dados." /> : <Carregando rotulo="Carregando os pagamentos…" />}
      </section>
    );
  }

  const r = dados.resumo || {};
  const linhas = dados.linhas || [];
  const total = Number(dados.total) || 0;
  const apoio = [
    `${plural(Number(r.vendas) || 0, ["pagamento", "pagamentos"])}, ${reais(Number(r.valor) || 0)} recebidos`,
    r.estornadas > 0 && `${inteiro(r.estornadas)} estornada(s) fora dos totais: ${reais(Number(r.valorEstornado) || 0)}`,
    r.semCusto > 0 && `${inteiro(r.semCusto)} venda(s) sem custo cadastrado`,
  ].filter(Boolean).join(". ");

  return (
    <>
      <Pesquisa titulo="Pagamentos recebidos" apoio={apoio} colunas={COLUNAS} linhas={linhas} exportar={exportar} abas={abas} carregando={carregando}
        busca={digitado} buscar={setDigitado} rotuloDaBusca="Buscar venda" dicaDaBusca="Cliente, produto ou pedido" filtros={(dados.formas || []).length ? [{ id: "forma", titulo: "Pagamento", todos: "todos", opcoes: dados.formas, valor: forma, mudar: (v) => { setForma(v); setQuantas(PRIMEIRAS); } }] : []}
        limpar={digitado || forma ? () => { setDigitado(""); setForma(""); } : undefined} prefixoDeTeste="venda-" abrir={(v) => setVendaAberta(v.id)} vazio="Nenhum pagamento neste filtro. Mude o período ou a busca."
        noCelular={(v) => ({ nome: v.cliente || "Sem nome", detalhe: `${v.estorno ? "Estornada, " : ""}${dataHora(v.quando)}, ${textoDasFormas(v.formas)}`, ruim: !!v.estorno })}
        mostrando={`${linhas.length} de ${inteiro(total)}`} verMais={linhas.length < total ? () => setQuantas(quantas + A_CADA_VEZ) : undefined} />
      {vendaAberta != null && <DetalheDaVenda supabase={supabase} vendaId={vendaAberta} onFechar={() => setVendaAberta(null)} onMudou={atualizar} />}
    </>
  );
}
