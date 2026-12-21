// Painel lateral com o perfil completo de um cliente (CRM): score de
// relacionamento, resumo, contato, preferências, oportunidades e histórico.
// Só usa campos calculados a partir dos pedidos já carregados; cidade,
// aniversário e observações não existem no cadastro e aparecem como "—".
import { useEffect, useRef, useState } from "react";
import { Copy, MessageCircle, Users } from "lucide-react";
import PainelDetalhe from "../../components/ModalCentral.jsx";
import { DICA_PROXIMA_ACAO } from "../../lib/estilosAdmin.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { rotuloNumeroPedidoDia } from "../../lib/numeroPedido.js";
import { statusMap } from "../statusPedido";
import { BadgeCliente, IconAcaoCliente } from "./emblemas.jsx";
import { CLIENTE_STATUS, CLIENTE_TIER, SCORE_CLASSIFICACAO_CORES } from "./coresDosEmblemas.js";
import { telefoneValidoParaBadgeE } from "./tempoEContato.js";
import { GradeDeFatos, NotaDeRodape, TituloDeSecao } from "./fatos.jsx";

function proximaAcaoRecomendada(c) {
  if (c.status === "inativo") return "Enviar oferta de reativação";
  if (c.status === "risco") return "Fazer contato antes que o cliente fique inativo";
  if (c.classificacao === "vip") return "Manter relacionamento próximo — cliente âncora";
  if (c.status === "novo") return "Dar boas-vindas e incentivar a segunda compra";
  return "Nenhuma ação urgente identificada";
}

function iniciaisDe(nome) {
  return nome.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function ScoreDeRelacionamento({ c, cor }) {
  const classeDoCartao = "rounded-2xl border border-[var(--pp-border)] bg-[rgba(1,46,70,0.04)] p-4";
  return (
    <div className={classeDoCartao}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Score de relacionamento</p>
        {c.scoreClassificacao && <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: `${cor}1A`, color: cor }}>{c.scoreClassificacao}</span>}
      </div>
      {c.score == null ? (
        <p className="mt-2 text-xs text-[var(--pp-text-muted)]">Sem dados suficientes para calcular o score (nenhuma compra paga registrada).</p>
      ) : (
        <>
          <div className="mt-2 flex items-end gap-2">
            <span className="text-2xl font-semibold text-[var(--pp-text)]">{c.score}</span>
            <span className="mb-1 text-xs text-[var(--pp-text-muted)]">/ 100</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--pp-border)]">
            <div className="h-full rounded-full transition-all" style={{ width: `${c.score}%`, background: cor }} />
          </div>
          <p className="mt-1.5 text-[10px] text-[var(--pp-text-muted)]">Baseado em recência, recorrência, ticket e valor acumulado — dados reais deste cliente.</p>
        </>
      )}
    </div>
  );
}

function PedidoDoHistorico({ p, onAbrirCupom }) {
  const itens = p.pedidoObj?.items?.reduce((s, it) => s + it.quantity, 0) || 0;
  const canalMesa = p.pedidoObj?.table || (p.pedidoObj?.command ? "QR Code" : "Balcão");
  const quando = p.quando;
  const horario = quando ? quando.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const classeDoCupom = "rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-xs";
  return (
    <div className={classeDoCupom}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-semibold text-[var(--pp-text)]" title={quando ? quando.toLocaleString("pt-BR") : ""}>{horario} · Cupom · {rotuloNumeroPedidoDia(p)}</span>
        <span className="shrink-0 font-semibold text-[var(--pp-text)]">{formatCurrency(p.valor)}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--pp-text-muted)]">
        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold ${statusMap[p.status]?.chip}`}>{statusMap[p.status]?.label}</span>
        <span>{canalMesa}</span>
        <span>{itens} item(ns)</span>
        <span>{p.pedidoObj?.pagamentoForma || "Não informado"}</span>
        {onAbrirCupom && (
          <button onClick={() => onAbrirCupom(p.pedidoObj)} title="Ver cupom" aria-label="Ver detalhe deste cupom"
            className="ml-auto rounded-lg border border-[var(--pp-border)] px-2 py-1 text-[10px] font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.06)]">Ver cupom</button>
        )}
      </div>
    </div>
  );
}

export function ClientePerfilPainel({ cliente, onFechar, onWhatsApp, onCopiarTelefone, onAbrirCupom, onExportarHistorico }) {
  const contatoRef = useRef(null);
  const historicoRef = useRef(null);
  const [verTodosPedidos, setVerTodosPedidos] = useState(false);
  useEffect(() => { if (!cliente) setVerTodosPedidos(false); }, [cliente]);

  if (!cliente) return null;
  const c = cliente;
  const corScore = c.score != null ? (SCORE_CLASSIFICACAO_CORES[c.scoreClassificacao] || "var(--pp-text-muted)") : "#CBD5E1";
  const todosPedidos = c.ultimosPedidos || [];
  const pedidosExibidos = verTodosPedidos ? todosPedidos : todosPedidos.slice(0, 5);
  const telefoneOk = telefoneValidoParaBadgeE(c.telefone);
  const semTelefone = "Sem telefone válido cadastrado";

  const resumo = [
    ["Total de pedidos", `${c.totalPedidosVida}`], ["Faturamento acumulado", formatCurrency(c.faturamentoTotal)],
    ["Ticket médio", formatCurrency(c.ticketMedioVida)], ["Última compra", c.ultima ? c.ultima.toLocaleDateString("pt-BR") : "—"],
    ["Frequência de compra", c.frequenciaMensal != null ? `${c.frequenciaMensal.toFixed(1)}/mês` : "—"], ["Dias sem comprar", c.diasSemComprar != null ? `${c.diasSemComprar} dia(s)` : "—"],
    ["Tempo médio de permanência", c.tempoMedioPermanencia != null ? formatarDuracaoMin(c.tempoMedioPermanencia) : "—"], ["Canal predominante", c.canalPredominante || "—"],
    ["Mesa mais utilizada", c.mesaFavorita || "—"], ["Forma de pagamento favorita", c.formaPagamentoFavorita || "—"],
  ];
  const contato = [
    ["Telefone", c.telefone || "—"], ["WhatsApp", c.telefone || "—"],
    ["Aniversário", "—"], ["Cidade", "—"],
    ["Data de cadastro", "—"], ["Maior compra", formatCurrency(c.maiorCompra)],
  ];
  const preferencias = [
    ["Produto favorito", c.produtoFavorito || "—"], ["Categoria favorita", c.categoriaFavorita || "—"],
    ["Horário preferido", c.horarioPreferido || "—"], ["Combinação mais comprada", c.parFavorito || "—"],
    ["Observações", "—"],
  ];
  const oportunidades = [
    c.status === "risco" && ["Apto para campanha", "Sim — em risco, ainda recuperável"],
    ["Ticket vs. média geral", c.ticketMedioVida > 0 ? (c.ticketMedioVida > c.ticketPeriodo ? "Acima da média" : "Dentro/abaixo da média") : "—"],
    c.diasSemComprar != null && c.diasSemComprar > 30 && ["Sem retorno", `${c.diasSemComprar} dia(s)`],
    c.produtoFavorito && ["Produto p/ oferta", c.produtoFavorito],
    c.horarioPreferido && ["Melhor horário p/ contato", c.horarioPreferido],
  ].filter(Boolean);

  return (
    <PainelDetalhe aberto={!!cliente} ariaLabel={`Perfil de ${c.cliente}`} onFechar={onFechar} colunas={2} tamanho="xl"
      icone={<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#012E46]/10 text-base font-semibold text-[#012E46]" aria-hidden="true">{iniciaisDe(c.cliente)}</span>}
      titulo={<span title={c.cliente}>{c.cliente}</span>}
      badges={<>
        {c.classificacao === "vip" && <BadgeCliente mapa={CLIENTE_TIER} chave="vip" />}
        <BadgeCliente mapa={CLIENTE_STATUS} chave={c.status} />
        {c.frequente && <BadgeCliente mapa={{ frequente: { label: "Frequente", cor: "#2F9E52" } }} chave="frequente" />}
      </>}
      acoes={<>
        <IconAcaoCliente icone={<MessageCircle className="h-4 w-4" />} label={c.telefone ? "Enviar WhatsApp" : semTelefone} disabled={!telefoneOk} onClick={() => onWhatsApp(c)} />
        <IconAcaoCliente icone={<Copy className="h-4 w-4" />} label={c.telefone ? "Copiar telefone" : semTelefone} disabled={!telefoneOk} onClick={() => onCopiarTelefone(c)} />
        <IconAcaoCliente icone={<Users className="h-4 w-4" />} label="Ver dados de cadastro" onClick={() => contatoRef.current?.scrollIntoView({ block: "nearest" })} />
      </>}
    >
      <ScoreDeRelacionamento c={c} cor={corScore} />

      <div>
        <TituloDeSecao>Resumo do cliente</TituloDeSecao>
        <GradeDeFatos fatos={resumo} />
      </div>

      <div ref={contatoRef}>
        <TituloDeSecao>Dados de contato</TituloDeSecao>
        <GradeDeFatos fatos={contato} />
        <NotaDeRodape>Aniversário, cidade e data de cadastro não existem no cadastro do cliente hoje (só nome e telefone) — aparecem como "—".</NotaDeRodape>
      </div>

      <div>
        <TituloDeSecao>Preferências</TituloDeSecao>
        <GradeDeFatos fatos={preferencias} />
        <NotaDeRodape>Não há campo de observações no cadastro do cliente — sem estrutura existente para adicionar uma nota aqui.</NotaDeRodape>
      </div>

      <div>
        <TituloDeSecao>Insights e oportunidades</TituloDeSecao>
        <GradeDeFatos fatos={oportunidades} valorComDica={false} />
        <p className={DICA_PROXIMA_ACAO}>Próxima ação recomendada: {proximaAcaoRecomendada(c)}</p>
      </div>

      <div ref={historicoRef}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Histórico de pedidos</p>
          {onExportarHistorico && (
            <button onClick={() => onExportarHistorico(c)} className="text-[11px] font-semibold text-[#012E46] transition hover:text-[#012E46]">Exportar</button>
          )}
        </div>
        {todosPedidos.length === 0 ? (
          <p className="text-xs text-[var(--pp-text-muted)]">Nenhum pedido encontrado.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              {pedidosExibidos.map((p, i) => <PedidoDoHistorico key={i} p={p} onAbrirCupom={onAbrirCupom} />)}
            </div>
            {!verTodosPedidos && todosPedidos.length > 5 && (
              <button onClick={() => setVerTodosPedidos(true)} className="mt-2 w-full rounded-xl border border-[var(--pp-border)] py-2 text-xs font-semibold text-[#012E46] transition hover:bg-[rgba(1,46,70,0.06)]">Ver todos ({todosPedidos.length})</button>
            )}
          </>
        )}
      </div>
    </PainelDetalhe>
  );
}
