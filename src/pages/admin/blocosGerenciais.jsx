// Blocos comuns ao Dashboard e à Análise Gerencial: indicadores com detalhes,
// pendências e painéis de apoio. Um só lugar, para as duas telas não divergirem.
import { Armchair, Banknote, CircleCheck, ClipboardList, Clock, HandCoins, Receipt, ShoppingBag, Wallet, XCircle } from "lucide-react";
import { Cartao, Composicao, GraficoTendencia, Indicador, LinkCartao, Ranking, Vazio } from "../../components/graficos/Graficos.jsx";
import { CORES } from "../../components/graficos/cores.js";
import { variacaoPct } from "../../lib/relatorios/analiseVendas.js";
import { formatCurrency as moeda } from "../pdv/pdvHelpers.js";
import { decimal, inteiro } from "./indicadoresGerenciais.js";

const PRIORIDADE = {
  alta: { rotulo: "Alta", fundo: "rgba(200,30,74,0.08)", cor: "#C81E4A" },
  media: { rotulo: "Média", fundo: "rgba(243,133,37,0.12)", cor: "#F38525" },
  baixa: { rotulo: "Baixa", fundo: "rgba(1,46,70,0.06)", cor: "#012E46" },
};

export function Titulo({ children }) {
  return <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]">{children}</h2>;
}

function MiniEstatistica({ rotulo, valor }) {
  return (
    <div className="rounded-xl bg-[rgba(1,46,70,0.035)] px-3 py-2">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="text-base font-semibold text-[#012E46]">{valor}</dd>
    </div>
  );
}

/** Lista "O que fazer agora": pendências em ordem de urgência, cada uma com sua etiqueta de prioridade. */
function ListaDePrioridades({ acoes, irParaRelatorio }) {
  if (acoes.length === 0) return <Vazio titulo="Nenhuma pendência." dica="Sem contas, estoque ou quedas para tratar." />;
  return (
    <ul className="space-y-2">
      {acoes.map((acao) => {
        const nivel = PRIORIDADE[acao.prio];
        return (
          <li key={acao.id} className="rounded-xl border border-[var(--pp-border)] p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-semibold leading-snug text-[#012E46]">{acao.titulo}</p>
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase" style={{ background: nivel.fundo, color: nivel.cor }}>{nivel.rotulo}</span>
            </div>
            <p className="mt-0.5 text-xs leading-snug text-[var(--pp-text-muted)]">{acao.texto}</p>
            {acao.destino && <LinkCartao onClick={() => irParaRelatorio(acao.destino)}>Ver relatório</LinkCartao>}
          </li>
        );
      })}
    </ul>
  );
}

// Quantos produtos aparecem de uma vez no cartão "Repor estoque".
const LIMITE_REPOSICAO = 5;
const emEstoque = (produto) => Number(produto.estoque) || 0;

/** Cartão "Repor estoque": os produtos mais críticos, zerados primeiro. */
function ListaDeReposicao({ reposicao }) {
  if (reposicao.length === 0) {
    return <p className="text-sm text-[var(--pp-text-muted)]">Nenhum produto com estoque controlado precisa de reposição.</p>;
  }
  const restantes = reposicao.length - LIMITE_REPOSICAO;
  return (
    <ul className="divide-y divide-[#F1F4F6]">
      {reposicao.slice(0, LIMITE_REPOSICAO).map((produto) => {
        const zerado = emEstoque(produto) <= 0;
        return (
          <li key={produto.id ?? produto.name} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
            <span className="min-w-0 truncate font-semibold text-[var(--pp-text)]">{produto.name}</span>
            <span className="shrink-0 font-semibold" style={{ color: zerado ? "#C81E4A" : "#F38525" }}>
              {zerado ? "Zerado" : `${produto.estoque} un.`}
            </span>
          </li>
        );
      })}
      {restantes > 0 && <li className="pt-1.5 text-xs text-[var(--pp-text-muted)]">+{restantes} produto(s) no relatório de estoque</li>}
    </ul>
  );
}

// Os cartões mostram nome e valor. Comparativo, minigráfico e linha de detalhe
// só entram com comDetalhes (tela Análise Gerencial).
export function IndicadoresDeOperacao({ indicadores, comDetalhes = false }) {
  const { atual, anterior, mesas, comparadoA } = indicadores;
  const extra = (props) => (comDetalhes ? props : {});
  return (
    <>
      <Indicador rotulo="Em aberto" valor={inteiro(atual.emAberto.qtd)} icone={ClipboardList} alerta={atual.emAberto.qtd > 0}
        {...extra({ detalhe: atual.emAberto.qtd ? `${moeda(atual.emAberto.valor)} a receber` : "Nenhum pedido pendente" })} />
      <Indicador rotulo="Aguardando pagamento" valor={inteiro(atual.aguardando.qtd)} icone={Wallet} alerta={atual.aguardando.qtd > 0}
        {...extra({ detalhe: atual.aguardando.qtd ? `${moeda(atual.aguardando.valor)} no caixa` : "Nenhuma conta pedida" })} />
      <Indicador rotulo="Mesas abertas" valor={inteiro(mesas)} icone={Armchair} {...extra({ detalhe: mesas ? "Neste momento" : "Salão livre" })} />
      <Indicador rotulo="Cancelados" valor={inteiro(atual.cancelados.qtd)} icone={XCircle}
        {...extra({
          detalhe: atual.cancelados.qtd ? `${moeda(atual.cancelados.valor)} não vendidos` : "Nenhum no período",
          variacao: anterior ? variacaoPct(atual.cancelados.qtd, anterior.cancelados.qtd) : null, comparadoA, inverter: true,
        })} />
    </>
  );
}

export function IndicadoresDeResultado({ indicadores, comDetalhes = false }) {
  const { atual, extras, comparadoA, delta, serieDe, lucroLiquido } = indicadores;
  const extra = (props) => (comDetalhes ? props : {});
  return (
    <>
      <Indicador rotulo="Faturamento" valor={moeda(atual.faturamento)} icone={Banknote}
        {...extra({
          variacao: delta("faturamento"), comparadoA, serie: serieDe((p) => p.valor),
          detalhe: atual.taxa > 0 ? `Inclui ${moeda(atual.taxa)} de taxa de serviço` : null,
        })} />
      <Indicador rotulo="Pedidos pagos" valor={inteiro(atual.qtdPagos)} icone={CircleCheck}
        {...extra({
          variacao: delta("qtdPagos"), comparadoA, serie: serieDe((p) => p.qtd),
          detalhe: atual.totalPedidos ? `de ${inteiro(atual.totalPedidos)} pedido(s) no período` : null,
        })} />
      <Indicador rotulo="Ticket médio" valor={atual.ticket == null ? "—" : moeda(atual.ticket)} icone={Receipt}
        {...extra({ variacao: delta("ticket"), comparadoA, serie: serieDe((p) => (p.qtd ? p.valor / p.qtd : 0)) })} />
      <Indicador rotulo="Itens por pedido" valor={decimal(atual.itensPorPedido)} icone={ShoppingBag}
        {...extra({
          variacao: delta("itensPorPedido"), comparadoA,
          detalhe: atual.itens ? `${inteiro(atual.itens)} item(ns) vendidos` : null,
        })} />
      <Indicador rotulo="Lucro líquido" valor={extras.carregando || lucroLiquido == null ? "—" : moeda(lucroLiquido)} icone={HandCoins}
        {...extra({ detalhe: atual.margem == null ? "Cadastre o custo dos produtos" : "Margem bruta menos despesas pagas" })} />
    </>
  );
}

export function PaineisGerenciais({ indicadores, clientes, irParaProdutos, irParaRelatorio }) {
  const { periodo, extras, temExtras, serie, topProdutos, reposicao, identificados, acoes, estoque, financeiro, fiscal } = indicadores;
  return (
    <>
      <div className="grid gap-3 xl:grid-cols-3 xl:items-start">
        <Cartao className="xl:col-span-2" titulo="Evolução do faturamento"
          descricao={serie.granularidade === "hora" ? "Hora a hora" : serie.granularidade === "mes" ? "Mês a mês" : "Dia a dia"}
          acao={<LinkCartao onClick={() => irParaRelatorio("geral")}>Análise completa</LinkCartao>}>
          <GraficoTendencia pontos={serie.pontos} temAnterior={serie.temAnterior}
            rotuloAnterior={periodo === "hoje" ? "Ontem" : "Período anterior"}
            rotuloAtual={periodo === "hoje" ? "Hoje" : "Período atual"} />
        </Cartao>

        <Cartao titulo="O que fazer agora" descricao="Em ordem de urgência">
          <ListaDePrioridades acoes={acoes} irParaRelatorio={irParaRelatorio} />
        </Cartao>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Cartao className="lg:col-span-2" titulo="Produtos que mais faturam" descricao="Cinco primeiros do período"
          acao={<LinkCartao onClick={() => irParaRelatorio("vendas")}>Ranking completo</LinkCartao>}>
          <Ranking vazio="Nenhuma venda no período."
            itens={topProdutos.map((p) => ({
              chave: p.nome,
              rotulo: p.nome,
              valor: p.valor,
              detalhe: `${inteiro(p.qtd)} un. · ${p.participacao.toFixed(0)}% das vendas`,
            }))} />
        </Cartao>

        <div className="flex min-w-0 flex-col gap-3">
          <Cartao titulo="Repor estoque" descricao="Zerados ou abaixo do mínimo"
            acao={<LinkCartao onClick={irParaProdutos}>Abrir cardápio</LinkCartao>}>
            <ListaDeReposicao reposicao={reposicao} />
          </Cartao>
          <Cartao titulo="Clientes no período" acao={<LinkCartao onClick={() => irParaRelatorio("clientes")}>Ver clientes</LinkCartao>}>
            <p className="flex items-baseline gap-2">
              <span className="text-xl font-semibold tabular-nums text-[#012E46]">{inteiro(identificados)}</span>
              <span className="text-xs text-[var(--pp-text-muted)]">identificado(s) · {inteiro(clientes.length)} cadastrado(s)</span>
            </p>
          </Cartao>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Cartao titulo="Financeiro" descricao="Lançamentos da empresa (contas a pagar e a receber)">
          {!temExtras ? (
            <Vazio titulo="Indisponível nesta tela." dica="" compactoAltura />
          ) : extras.carregando ? (
            <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
          ) : (
            <dl className="grid grid-cols-2 gap-2">
              <MiniEstatistica rotulo="A receber" valor={moeda(financeiro.aReceber)} />
              <MiniEstatistica rotulo="A pagar" valor={moeda(financeiro.aPagar)} />
            </dl>
          )}
        </Cartao>

        <Cartao titulo="Estoque" descricao={`${estoque.controlados} produto(s) com controle de estoque`}
          acao={<LinkCartao onClick={() => irParaRelatorio("estoque")}>Ver relatório</LinkCartao>}>
          <dl className="grid grid-cols-2 gap-2">
            <MiniEstatistica rotulo="Valor em estoque" valor={moeda(estoque.valorTotal)} />
            <MiniEstatistica rotulo="Unidades" valor={inteiro(estoque.unidades)} />
          </dl>
          {estoque.valorParado > 0 && (
            <p className="mt-2 text-xs text-[var(--pp-laranja)]">{moeda(estoque.valorParado)} em estoque parado (sem venda no período).</p>
          )}
        </Cartao>

        <Cartao titulo="Documentos fiscais" descricao="NF-e, NFC-e e venda balcão autorizadas no período">
          {!temExtras ? (
            <Vazio titulo="Indisponível nesta tela." dica="" compactoAltura />
          ) : extras.carregando ? (
            <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
          ) : (
            <Composicao vazio="Nenhum documento fiscal no período."
              partes={[
                { rotulo: "NF-e", valor: fiscal.nfe.valor, cor: CORES.petroleo, detalhe: `${inteiro(fiscal.nfe.qtd)} emitida(s)` },
                { rotulo: "NFC-e", valor: fiscal.nfce.valor, cor: CORES.laranja, detalhe: `${inteiro(fiscal.nfce.qtd)} emitida(s)` },
                { rotulo: "Venda Balcão", valor: fiscal.balcao.valor, cor: CORES.rampa[0], detalhe: `${inteiro(fiscal.balcao.qtd)} venda(s)` },
              ]} />
          )}
        </Cartao>
      </div>

      <p className="flex items-center justify-center gap-1.5 pb-2 text-center text-[11px] text-[var(--pp-text-muted)]">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Faturamento conta somente pedidos pagos.
      </p>
    </>
  );
}
