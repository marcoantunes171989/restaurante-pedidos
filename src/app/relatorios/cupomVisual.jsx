// Visualização de uma venda nos relatórios: linha do tempo do pedido, janela
// completa de leitura do cupom e detalhe de um produto da aba Estoque.
import { Printer, MessageCircle } from "lucide-react";
import PainelDetalhe from "../../components/ModalCentral.jsx";
import { BotaoAcao, Dado } from "../../components/graficos/Graficos.jsx";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { comandaVisivel, rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { ajustePedido, canalDoPedido, taxaPedido } from "../../lib/relatorios/analiseVendas.js";
import { orderTotal, totalComTaxa } from "../pedidoUtil";
import { custoDoPedido } from "./cupomAnalise.js";
import { statusMap } from "../statusPedido";
import { BadgeAnomalia, BadgeEstoque } from "./emblemas.jsx";
import { ESTOQUE_STATUS } from "./coresDosEmblemas.js";
import { minutosEntreISO } from "./tempoEContato.js";
import { GradeDeFatos } from "./fatos.jsx";
import { PrimeButton } from "../../components/Prime.jsx";

const VERDE_ETAPA = "#15803D";
const PETROLEO_ETAPA = "#012E46";
const VERMELHO_ETAPA = "#DC2626";
const CINZA_TRILHO = "var(--pp-border)";

const horaCurta = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataHoraLonga = (iso) => new Date(iso).toLocaleString("pt-BR");

// Criado → Enviado à cozinha → Em preparo → Finalizado → Pago. "Enviado à
// cozinha" reaproveita o instante de "Criado": o modelo de dados só registra
// preparoEmISO e prontoEmISO além da criação.
function etapasDaVenda(pedido, cancelado) {
  const pago = cancelado ? pedido.updatedAtISO : (pedido.paymentStatus === "paid" ? pedido.updatedAtISO : null);
  return [
    { chave: "criado", rotulo: "Pedido criado", quando: pedido.createdAtISO },
    { chave: "cozinha", rotulo: "Enviado à cozinha", quando: pedido.createdAtISO },
    { chave: "preparo", rotulo: "Em preparo", quando: pedido.preparoEmISO },
    { chave: "pronto", rotulo: "Finalizado", quando: pedido.prontoEmISO },
    { chave: "pago", rotulo: cancelado ? "Cancelado" : "Pago", quando: pago },
  ];
}

export function TimelineVenda({ pedido }) {
  const cancelado = pedido.status === "cancelled";
  const etapas = etapasDaVenda(pedido, cancelado);
  const ultima = etapas.length - 1;
  const ultimoAlcancado = etapas.reduce((acc, e, i) => (e.quando ? i : acc), -1);
  const tempoTotal = minutosEntreISO(pedido.createdAtISO, pedido.updatedAtISO);

  return (
    <div>
      <div className="flex items-start">
        {etapas.map((e, i) => {
          const feita = !!e.quando;
          const atual = i === ultimoAlcancado && i < ultima;
          const anterior = etapas[i - 1];
          const delta = feita && anterior?.quando ? minutosEntreISO(anterior.quando, e.quando) : null;
          const cor = cancelado && e.chave === "pago" ? VERMELHO_ETAPA : atual ? PETROLEO_ETAPA : feita ? VERDE_ETAPA : CINZA_TRILHO;
          const trilhoAntes = i === 0 ? "transparent" : (feita ? VERDE_ETAPA : CINZA_TRILHO);
          const trilhoDepois = i === ultima ? "transparent" : (feita && etapas[i + 1]?.quando ? VERDE_ETAPA : CINZA_TRILHO);
          return (
            <div key={e.chave} className="flex flex-1 flex-col items-center text-center">
              <div className="flex w-full items-center">
                <div className="h-0.5 flex-1" style={{ background: trilhoAntes }} />
                <span className="h-3 w-3 shrink-0 rounded-full ring-4" style={{ background: cor, "--tw-ring-color": `${cor}26` }} />
                <div className="h-0.5 flex-1" style={{ background: trilhoDepois }} />
              </div>
              <p className="mt-1.5 px-1 text-xs font-semibold leading-tight" style={{ color: feita ? "var(--pp-text)" : "var(--pp-text-muted)" }}>{e.rotulo}</p>
              <p className="text-xs text-[var(--pp-text-muted)]">{e.quando ? horaCurta(e.quando) : "—"}</p>
              {delta != null && <p className="text-xs font-semibold text-[#012E46]">+{formatarDuracaoMin(delta)}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2 text-xs">
        <span className="text-[var(--pp-text-muted)]">Status atual: <b className="text-[var(--pp-text)]">{statusMap[pedido.status]?.label || pedido.status}</b></span>
        <span className="text-[var(--pp-text-muted)]">Tempo total: <b className="text-[var(--pp-text)]">{tempoTotal != null ? formatarDuracaoMin(tempoTotal) : "—"}</b></span>
      </div>
    </div>
  );
}

const TITULO_DE_BLOCO = "mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const LINHA_DE_VALOR = "flex justify-between gap-3 px-3 py-2";

function LinhaDeValor({ rotulo, children }) {
  return <div className={LINHA_DE_VALOR}><dt className="text-[var(--pp-text-muted)]">{rotulo}</dt><dd className="tabular-nums text-[var(--pp-text)]">{children}</dd></div>;
}

function ItemDoCupom({ it }) {
  const detalhe = "text-xs text-[var(--pp-text-muted)]";
  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-sm font-semibold text-[var(--pp-text)] [overflow-wrap:anywhere]">{it.quantity}× {it.name}</span>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-[#012E46]">{formatCurrency(it.price * it.quantity)}</span>
      </div>
      <p className={detalhe}>{formatCurrency(it.price)} cada</p>
      {it.removedIngredients?.length > 0 && <p className={detalhe}>Sem: {it.removedIngredients.join(", ")}</p>}
      {it.extraIngredients?.length > 0 && <p className={detalhe}>Adicionais: {it.extraIngredients.join(", ")}</p>}
      {it.observation && <p className={detalhe}>Obs.: {it.observation}</p>}
    </li>
  );
}

// Somente leitura: a reimpressão fica em CupomNaoFiscalModal; aqui há atalhos.
export function ModalVisualizarCupom({ pedido, lojaInfo, custoPorNome, anomalias = [], acao, onFechar, onReimprimir, onEnviar }) {
  const subtotal = orderTotal(pedido);
  const total = totalComTaxa(pedido);
  const taxa = taxaPedido(pedido);
  const ajuste = ajustePedido(pedido);
  const { vendido, custo, completo } = custoDoPedido(pedido, custoPorNome);
  const temCusto = custo > 0;
  const lucroBruto = vendido - custo;
  const margemPct = vendido > 0 ? (lucroBruto / vendido) * 100 : 0;
  const registros = [
    pedido.status === "cancelled" && ["Cancelado", pedido.cancelReason || "Motivo não informado"],
    acao?.reimpresso && ["Reimpresso por", `${acao.reimpresso.por} · ${dataHoraLonga(acao.reimpresso.quando)}`],
    acao?.enviado && ["Enviado por", `${acao.enviado.por} · ${dataHoraLonga(acao.enviado.quando)}`],
  ].filter(Boolean);
  const numero = rotuloNumeroPedidoDia(pedido);

  return (
    <PainelDetalhe aberto={!!pedido} colunas={2} ariaLabel={`Cupom · ${numero}`} onFechar={onFechar}
      titulo={`Cupom · ${numero}`}
      subtitulo={`${lojaInfo?.nome || "Restaurante"} · ${pedido.createdAtISO ? dataHoraLonga(pedido.createdAtISO) : pedido.createdAt}`}
      rodape={<div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <BotaoAcao icone={Printer} onClick={onReimprimir}>Imprimir</BotaoAcao>
        <BotaoAcao icone={MessageCircle} onClick={onEnviar}>Enviar</BotaoAcao>
      </div>}>
      {anomalias.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {anomalias.map((a, i) => <BadgeAnomalia key={i} cor={a.cor}>{a.texto}</BadgeAnomalia>)}
        </div>
      )}

      <TimelineVenda pedido={pedido} />

      <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--pp-border)] p-3 sm:grid-cols-3">
        <Dado rotulo="Cliente">{pedido.customer || "Não identificado"}</Dado>
        <Dado rotulo="Mesa">{pedido.table || "Balcão"}</Dado>
        <Dado rotulo="Comanda">{comandaVisivel(pedido.command) || "—"}</Dado>
        <Dado rotulo="Pagamento">{pedido.pagamentoForma || "Não informado"}</Dado>
        <Dado rotulo="Canal">{canalDoPedido(pedido)}</Dado>
      </dl>

      <section>
        <p className={TITULO_DE_BLOCO}>Itens</p>
        <ul className="divide-y divide-[#F1F4F6] rounded-xl border border-[var(--pp-border)]">
          {pedido.items.map((it, i) => <ItemDoCupom key={i} it={it} />)}
        </ul>
      </section>

      <section>
        <p className={TITULO_DE_BLOCO}>Valores</p>
        <dl className="divide-y divide-[#F1F4F6] rounded-xl border border-[var(--pp-border)] text-sm">
          <LinhaDeValor rotulo="Subtotal">{formatCurrency(subtotal)}</LinhaDeValor>
          {taxa > 0 && <LinhaDeValor rotulo="Taxa de serviço">{formatCurrency(taxa)}</LinhaDeValor>}
          {ajuste !== 0 && <LinhaDeValor rotulo={ajuste < 0 ? "Desconto" : "Acréscimo"}>{formatCurrency(ajuste)}</LinhaDeValor>}
          <div className="flex justify-between gap-3 bg-[rgba(1,46,70,0.035)] px-3 py-2.5 font-semibold text-[#012E46]"><dt>Total</dt><dd className="text-base tabular-nums">{formatCurrency(total)}</dd></div>
          {temCusto && (
            <div className={LINHA_DE_VALOR}><dt className="text-[var(--pp-text-muted)]">{completo ? "Lucro estimado" : "Lucro estimado (só itens com custo)"}</dt><dd className="shrink-0 font-semibold tabular-nums" style={{ color: lucroBruto >= 0 ? "#15803D" : VERMELHO_ETAPA }}>{formatCurrency(lucroBruto)} · {margemPct.toFixed(0)}%</dd></div>
          )}
        </dl>
      </section>

      {registros.length > 0 && (
        <section>
          <p className={TITULO_DE_BLOCO}>Registros</p>
          <dl className="grid gap-3 rounded-xl border border-[var(--pp-border)] p-3 sm:grid-cols-2">
            {registros.map(([r, v]) => <Dado key={r} rotulo={r}>{v}</Dado>)}
          </dl>
        </section>
      )}
    </PainelDetalhe>
  );
}

// Detalhe do produto da aba Estoque (abre ao clicar na linha): só os campos já
// calculados por linha, sem nenhuma consulta nova.
export function ModalDetalheProdutoEstoque({ produto, onFechar, onAbrirCadastro }) {
  if (!produto) return null;
  const l = produto;
  const un = (n) => `${n} un.`;
  const fatos = [
    ["Estoque anterior", l.controla ? un(l.anterior) : "—"], ["Vendido no período", un(l.vendido)],
    ["Estoque atual", l.controla ? un(l.posterior) : "—"], ["Estoque mínimo", l.controla ? un(l.minimo) : "—"],
    ["Custo unitário", l.custoUnit == null ? "—" : formatCurrency(l.custoUnit)], ["Valor em estoque", l.valorEstoque == null ? "—" : formatCurrency(l.valorEstoque)],
    ["Cobertura estimada", l.cobertura != null ? `${l.cobertura.toFixed(1)} dia(s)` : "—"], ["Status", ESTOQUE_STATUS[l.status]?.label || l.status],
  ];
  return (
    <PainelDetalhe aberto={!!produto} tamanho="md" ariaLabel={`Detalhe do produto ${l.nome}`} titulo={l.nome}
      badges={<BadgeEstoque status={l.status} />} subtitulo={l.categoria || "Sem categoria"}
      onFechar={onFechar}
      rodape={<div className="flex justify-end"><PrimeButton onClick={onAbrirCadastro} className="w-full sm:w-auto">Abrir cadastro do produto</PrimeButton></div>}>
      <GradeDeFatos fatos={fatos} grade="grid grid-cols-2 gap-3 sm:grid-cols-4" fundo="bg-[rgba(1,46,70,0.04)]" valorComDica={false} />
    </PainelDetalhe>
  );
}
