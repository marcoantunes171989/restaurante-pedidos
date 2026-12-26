// Relatório de estoque derivado das vendas do período: valor e giro, cobertura,
// reposição sugerida, capital parado e a lista de produtos com busca, filtros,
// ordenação e detalhe de cada um.
import { useEffect, useState } from "react";
import { AlertTriangle, Clock, Download, Package, Printer, Receipt, Repeat, SlidersHorizontal, Snowflake, Wallet } from "lucide-react";
import { BarraDeAcoes, BotaoAcao, Cartao, Composicao, Dado, GradeIndicadores, Indicador, Paginador, Ranking, Vazio } from "../../components/graficos/Graficos.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { ehPago, intervaloAnterior, mediana, pedidosNoIntervalo, rotuloComparacao, variacaoPct } from "../../lib/relatorios/analiseVendas.js";
import { baixarCsv } from "../../lib/relatorios/exportacao.js";
import { ModalDetalheProdutoEstoque } from "./cupomVisual.jsx";
import { ESTOQUE_STATUS } from "./coresDosEmblemas.js";
import { BadgeEstoque } from "./emblemas.jsx";
import { CAMPO_FILTRO, ROTULO_FILTRO } from "./estilosDosRelatorios.js";
import { DropdownSelect } from "./menusFlutuantes.jsx";
import {
  CABECALHO_DO_CSV_DE_ESTOQUE, COLUNAS_DO_ESTOQUE, COR_DA_SITUACAO_DO_ESTOQUE, FILTROS_DO_ESTOQUE_VAZIOS, custoDasVendas, diasDoPeriodo, emDias,
  filtrarProdutosDoEstoque, htmlDoEstoque, linhasDoCsvDeEstoque, linhasDoEstoque, moedaOuTraco, ordenarProdutosDoEstoque, resumoDoEstoque, unidadesVendidas,
} from "./estoqueAnalise.js";

const POR_PAGINA = 10;
const CLASSE_DO_SELETOR = `${CAMPO_FILTRO} flex items-center justify-between text-left`;
const COLUNAS_ORDENADAS_PARA_CIMA = ["nome", "categoria", "status", "cobertura"];
const SITUACOES_NO_GRAFICO = ["critico", "atencao", "excesso", "semMovimento", "normal", "semControle"];
const DETALHE_DA_SITUACAO = { excesso: "Mais de 90 dias de cobertura", critico: "Estoque zerado", atencao: "No mínimo ou abaixo" };
const soDigitos = (texto) => texto.replace(/[^\d]/g, "");

function PainelDeFiltros({ filtros, definir, limpar, ativos, categorias }) {
  return (
    <div className="pp-anim-fade mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
      <div>
        <label className={ROTULO_FILTRO}>Categoria</label>
        <DropdownSelect ariaLabel="Categoria" valor={filtros.categoria} onSelecionar={(v) => definir("categoria", v)} className={CLASSE_DO_SELETOR}
          opcoes={[{ valor: "todas", rotulo: "Todas" }, ...categorias.map((c) => ({ valor: c, rotulo: c }))]} />
      </div>
      <div>
        <label className={ROTULO_FILTRO}>Situação</label>
        <DropdownSelect ariaLabel="Situação" valor={filtros.status} onSelecionar={(v) => definir("status", v)} className={CLASSE_DO_SELETOR}
          opcoes={[{ valor: "todos", rotulo: "Todas" }, ...Object.keys(ESTOQUE_STATUS).map((s) => ({ valor: s, rotulo: ESTOQUE_STATUS[s].label }))]} />
      </div>
      <div><label htmlFor="relatorio-estoque-estoque-de" className={ROTULO_FILTRO}>Estoque de</label><input id="relatorio-estoque-estoque-de" value={filtros.min} onChange={(e) => definir("min", soDigitos(e.target.value))} placeholder="0" inputMode="numeric" className={CAMPO_FILTRO} /></div>
      <div><label htmlFor="relatorio-estoque-estoque-ate" className={ROTULO_FILTRO}>Estoque até</label><input id="relatorio-estoque-estoque-ate" value={filtros.max} onChange={(e) => definir("max", soDigitos(e.target.value))} placeholder="999" inputMode="numeric" className={CAMPO_FILTRO} /></div>
      {ativos && (
        <button type="button" onClick={limpar} className="col-span-2 text-left text-xs font-semibold text-[#012E46] underline lg:col-span-4">Limpar filtros</button>
      )}
    </div>
  );
}

function ListaEmCartoes({ itens, aoAbrir }) {
  return (
    <ul className="grid gap-2 md:grid-cols-2 xl:hidden">
      {itens.map((l) => (
        <li key={l.nome} className="min-w-0">
          <button type="button" onClick={() => aoAbrir(l)} className="block h-full w-full rounded-xl border border-[var(--pp-border)] p-3 text-left transition hover:bg-[rgba(1,46,70,0.04)]">
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#012E46] [overflow-wrap:anywhere]">{l.nome}</span>
                <span className="block text-[11px] text-[var(--pp-text-muted)]">{l.categoria}</span>
              </span>
              <BadgeEstoque status={l.status} />
            </span>
            <dl className="mt-2 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
              <Dado rotulo="Atual">{l.controla ? l.posterior : "—"}</Dado>
              <Dado rotulo="Vendido">{l.vendido}</Dado>
              <Dado rotulo="Cobertura">{emDias(l.cobertura)}</Dado>
            </dl>
          </button>
        </li>
      ))}
    </ul>
  );
}

function TabelaDeProdutos({ itens, ordenacao, aoOrdenar, aoAbrir }) {
  const sentidoDaColuna = (campo) => (ordenacao.campo === campo ? (ordenacao.dir === "asc" ? "ascending" : "descending") : "none");
  const seta = (campo) => (ordenacao.campo === campo ? (ordenacao.dir === "desc" ? " ▼" : " ▲") : "");
  const apagada = "px-2 py-2.5 text-[var(--pp-text-muted)]";
  return (
    <table className="hidden w-full border-collapse text-[13px] xl:table">
      <thead className="text-[10px] uppercase tracking-wider text-[var(--pp-text-muted)]">
        <tr>
          {COLUNAS_DO_ESTOQUE.map(([campo, rotulo]) => (
            <th key={campo} aria-sort={sentidoDaColuna(campo)} className="border-b border-[var(--pp-border)] px-2 py-2 text-left">
              <button type="button" onClick={() => aoOrdenar(campo)} className="font-semibold uppercase hover:text-[#012E46]">{rotulo}{seta(campo)}</button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {itens.map((l) => (
          <tr key={l.nome} onClick={() => aoAbrir(l)} className="cursor-pointer border-b border-[var(--pp-border)] hover:bg-[rgba(1,46,70,0.04)]">
            <td className="px-2 py-2.5"><button type="button" className="text-left font-semibold text-[#012E46]">{l.nome}</button></td>
            <td className={apagada}>{l.categoria}</td>
            <td className="px-2 py-2.5 font-semibold text-[#012E46]">{l.vendido}</td>
            <td className="px-2 py-2.5 font-semibold text-[var(--pp-text)]">{l.controla ? l.posterior : "—"}</td>
            <td className={apagada}>{l.controla ? l.minimo : "—"}</td>
            <td className={apagada}>{emDias(l.cobertura)}</td>
            <td className={apagada}>{l.giro == null ? "—" : `${l.giro.toFixed(2).replace(".", ",")}×`}</td>
            <td className={apagada}>{moedaOuTraco(l.custoUnit)}</td>
            <td className="px-2 py-2.5 text-[var(--pp-text)]">{moedaOuTraco(l.valorEstoque)}</td>
            <td className="px-2 py-2.5"><BadgeEstoque status={l.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RelatorioEstoque({ orders, products, filtrados, periodo, ini, fim, lojaInfo, irParaProdutos }) {
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState({ campo: "vendido", dir: "desc" });
  const [filtros, setFiltros] = useState(FILTROS_DO_ESTOQUE_VAZIOS);
  const [somenteCriticos, setSomenteCriticos] = useState(false);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [detalhe, setDetalhe] = useState(null);
  const [pagina, setPagina] = useState(1);

  const pagos = filtrados.filter(ehPago);
  const vendido = unidadesVendidas(pagos);
  const vendidoAntes = unidadesVendidas(pedidosNoIntervalo(orders, intervaloAnterior(periodo, ini, fim)).filter(ehPago));
  const temAnterior = Object.keys(vendidoAntes).length > 0;
  const dias = diasDoPeriodo(pagos, periodo, ini, fim);

  const linhas = linhasDoEstoque(products, vendido, dias);
  const { controladas, unidades, valorTotal, parado, giroGeral, semCusto } = resumoDoEstoque(linhas);
  const temCusto = products.some((p) => Number(p.cost) > 0);
  const cmv = custoDasVendas(vendido, products);
  const coberturaMediana = mediana(controladas.filter((l) => l.cobertura != null).map((l) => l.cobertura));

  const menorCobertura = controladas.filter((l) => l.cobertura != null).sort((a, b) => a.cobertura - b.cobertura).slice(0, 6);
  const reposicao = controladas.filter((l) => (l.status === "critico" || l.status === "atencao") && l.minimo > l.posterior)
    .sort((a, b) => b.mediaDia - a.mediaDia || (b.minimo - b.posterior) - (a.minimo - a.posterior)).slice(0, 8);
  const imobilizado = controladas.filter((l) => l.valorEstoque > 0).sort((a, b) => b.valorEstoque - a.valorEstoque).slice(0, 6);
  const demandaDobrou = linhas.filter((l) => (vendidoAntes[l.nome] || 0) > 0 && l.vendido > vendidoAntes[l.nome] * 2);

  const categorias = Array.from(new Set(linhas.map((l) => l.categoria))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const ordenadas = ordenarProdutosDoEstoque(filtrarProdutosDoEstoque(linhas, { busca, filtros, somenteCriticos }), ordenacao);
  const totalPaginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = ordenadas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  useEffect(() => { setPagina(1); }, [periodo, ini, fim, busca, filtros, somenteCriticos, ordenacao]);

  const definirFiltro = (chave, valor) => setFiltros((cur) => (cur[chave] === valor ? cur : { ...cur, [chave]: valor }));
  const limparFiltros = () => setFiltros({ ...FILTROS_DO_ESTOQUE_VAZIOS });
  const ativos = filtros.categoria !== "todas" || filtros.status !== "todos" || !!filtros.min || !!filtros.max;
  const ordenarPor = (campo) => setOrdenacao((o) => (o.campo === campo ? { campo, dir: o.dir === "desc" ? "asc" : "desc" } : { campo, dir: "desc" }));

  function exportarCsv() {
    baixarCsv(`relatorio-estoque-${periodo}.csv`, CABECALHO_DO_CSV_DE_ESTOQUE, linhasDoCsvDeEstoque(ordenadas));
  }
  function exportarPdf() {
    const html = htmlDoEstoque(ordenadas, lojaInfo?.nome, valorTotal);
    const janela = window.open("", "_blank", "width=1000,height=1000");
    if (!janela) return;
    janela.document.write(html);
    janela.document.close();
  }

  const partesDaSituacao = SITUACOES_NO_GRAFICO.map((s) => ({
    rotulo: ESTOQUE_STATUS[s].label, valor: linhas.filter((l) => l.status === s).length, cor: COR_DA_SITUACAO_DO_ESTOQUE[s], detalhe: DETALHE_DA_SITUACAO[s] ?? null,
  })).filter((p) => p.valor > 0);
  const comControle = controladas.length > 0;

  return (
    <div className="space-y-3">
      <BarraDeAcoes>
        <BotaoAcao icone={Download} onClick={exportarCsv} disabled={!ordenadas.length}>Exportar CSV</BotaoAcao>
        <BotaoAcao icone={Printer} onClick={exportarPdf} disabled={!ordenadas.length}>PDF / Imprimir</BotaoAcao>
        <BotaoAcao icone={AlertTriangle} ativo={somenteCriticos} perigo aria-pressed={somenteCriticos} onClick={() => setSomenteCriticos((v) => !v)}>Somente críticos</BotaoAcao>
        <BotaoAcao icone={Package} onClick={irParaProdutos}>Cadastro de produtos</BotaoAcao>
      </BarraDeAcoes>

      <GradeIndicadores colunas={6}>
        <Indicador rotulo="Unidades em estoque" valor={comControle ? unidades.toLocaleString("pt-BR") : "—"} icone={Package}
          detalhe={`${controladas.length} de ${linhas.length} produto(s) com controle`} />
        <Indicador rotulo="Valor em estoque" valor={temCusto && comControle ? formatCurrency(valorTotal) : "—"} icone={Wallet}
          detalhe={comControle ? "Estoque × custo cadastrado" : "Ligue o controle de estoque no produto"} />
        <Indicador rotulo="Custo do que vendeu" valor={temCusto ? formatCurrency(cmv) : "—"} icone={Receipt}
          variacao={temAnterior ? variacaoPct(cmv, custoDasVendas(vendidoAntes, products)) : null} comparadoA={rotuloComparacao(periodo)} inverter
          detalhe={temCusto ? "Unidades vendidas × custo" : "Cadastre o custo dos produtos"} />
        <Indicador rotulo="Cobertura típica" valor={emDias(coberturaMediana)} icone={Clock} detalhe="Mediana, no ritmo do período" />
        <Indicador rotulo="Giro no período" valor={giroGeral == null ? "—" : `${giroGeral.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}×`} icone={Repeat}
          detalhe="Saídas ÷ estoque médio" />
        <Indicador rotulo="Capital parado" valor={temCusto && comControle ? formatCurrency(parado) : "—"} icone={Snowflake} alerta={parado > 0} detalhe="Estoque sem nenhuma venda" />
      </GradeIndicadores>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Situação do estoque" descricao="Produtos ativos por situação">
          <Composicao formatar={(v) => `${v} produto(s)`} vazio="Nenhum produto cadastrado." partes={partesDaSituacao} />
        </Cartao>
        <Cartao titulo="Reposição sugerida" descricao="Quanto falta para voltar ao mínimo">
          <Ranking vazio="Nenhum produto abaixo do mínimo." formatar={(v) => v} destacarPrimeiro={false}
            itens={reposicao.map((l) => ({ chave: l.nome, rotulo: l.nome, valor: l.minimo - l.posterior, texto: `+${l.minimo - l.posterior} un.`, detalhe: `Tem ${l.posterior} · mínimo ${l.minimo} · sai ${l.mediaDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/dia` }))} />
        </Cartao>
        <Cartao titulo="Menor cobertura" descricao="Dias que o estoque dura no ritmo do período">
          <Ranking vazio="Sem vendas de produtos com estoque controlado." destacarPrimeiro={false} formatar={(v) => v}
            maximo={Math.max(1, ...menorCobertura.map((l) => l.cobertura))}
            itens={menorCobertura.map((l) => ({ chave: l.nome, rotulo: l.nome, valor: l.cobertura, texto: l.cobertura < 1 ? "menos de 1 dia" : emDias(l.cobertura), cor: l.cobertura < 7 ? "#C81E4A" : "#012E46", detalhe: `${l.posterior} un. em estoque` }))} />
        </Cartao>
        <Cartao titulo="Maior valor imobilizado" descricao="Onde o dinheiro do estoque está">
          <Ranking vazio="Sem estoque com custo cadastrado."
            itens={imobilizado.map((l) => ({ chave: l.nome, rotulo: l.nome, valor: l.valorEstoque, detalhe: `${l.posterior} un. × ${formatCurrency(l.custoUnit)}${l.vendido === 0 ? " · sem venda no período" : ""}` }))} />
        </Cartao>
      </div>

      {demandaDobrou.length > 0 && (
        <p className="rounded-2xl border border-[#F38525] bg-white px-4 py-3 text-xs leading-relaxed text-[var(--pp-text-body)]">
          <b className="text-[#012E46]">Saída mais que dobrou</b> em relação a {rotuloComparacao(periodo)}: {demandaDobrou.map((l) => `${l.nome} (${vendidoAntes[l.nome]} → ${l.vendido})`).join(", ")}. Confira se a demanda subiu ou se houve erro de baixa.
        </p>
      )}

      <Cartao titulo="Produtos" descricao={`${ordenadas.length} produto(s) · estoque anterior = atual + vendido no período (não considera reposições)`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto ou categoria" aria-label="Buscar produto ou categoria" className={`${CAMPO_FILTRO} min-w-0 flex-1`} />
          <BotaoAcao icone={SlidersHorizontal} ativo={mostrarFiltros || ativos} aria-expanded={mostrarFiltros} onClick={() => setMostrarFiltros((v) => !v)}>Filtros{ativos ? " •" : ""}</BotaoAcao>
        </div>
        {mostrarFiltros && <PainelDeFiltros filtros={filtros} definir={definirFiltro} limpar={limparFiltros} ativos={ativos} categorias={categorias} />}

        {visiveis.length === 0 ? (
          <Vazio titulo={linhas.length ? "Nenhum produto encontrado." : "Nenhum produto cadastrado."} dica={linhas.length ? "Ajuste a busca ou os filtros." : ""} />
        ) : (
          <>
            <label className="mb-2 block xl:hidden">
              <span className={ROTULO_FILTRO}>Ordenar por</span>
              <select value={ordenacao.campo} onChange={(e) => setOrdenacao({ campo: e.target.value, dir: COLUNAS_ORDENADAS_PARA_CIMA.includes(e.target.value) ? "asc" : "desc" })} className={CAMPO_FILTRO}>
                {COLUNAS_DO_ESTOQUE.map(([campo, rotulo]) => <option key={campo} value={campo}>{rotulo}</option>)}
              </select>
            </label>
            <ListaEmCartoes itens={visiveis} aoAbrir={setDetalhe} />
            <TabelaDeProdutos itens={visiveis} ordenacao={ordenacao} aoOrdenar={ordenarPor} aoAbrir={setDetalhe} />
          </>
        )}
        <Paginador pagina={paginaAtual} total={ordenadas.length} porPagina={POR_PAGINA} onMudar={setPagina} rotulo="produto(s)" />
        {semCusto > 0 && <p className="mt-3 text-[11px] text-[var(--pp-text-muted)]">{semCusto} produto(s) sem custo cadastrado ficam fora do valor em estoque e do custo do vendido.</p>}
      </Cartao>

      {detalhe && (
        <ModalDetalheProdutoEstoque produto={detalhe} onFechar={() => setDetalhe(null)}
          onAbrirCadastro={() => { setDetalhe(null); irParaProdutos(); }} />
      )}
    </div>
  );
}
