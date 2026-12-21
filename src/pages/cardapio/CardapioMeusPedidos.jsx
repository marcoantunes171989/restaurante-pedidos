import { useState } from "react";
import { numeroPedidoDigitos, rotuloComanda, rotuloMesa } from "../../lib/numeroPedido";
import { formatCurrency } from "../../App";
import { textoDoPercentual } from "../../lib/parametrosCaixa";
import { useScrollLock } from "../../lib/scrollLock";
import { resumoDoItem } from "../../lib/resumoDoItem";
import { CxCabecalhoInterno } from "../../components/cardapio/CxBase.jsx";
import LinhaTempoOperacional from "../../components/cardapio/LinhaTempoOperacional.jsx";
import {
  CkIconCarteira, CkIconPresente, CkIconPin, CkIconChat, CkIconSpinner, CkIconWifiOff, CkIconAlerta, CkIconCheck, CkIconRepetir,
} from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";
import CardapioRastreioEntregador from "./CardapioRastreioEntregador.jsx";

const numeroDoPedido = (o) => numeroPedidoDigitos(o);
const hora = (iso) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const totalDoPedido = (o) => (o.items || []).reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0);
const ROTULO_MODO = { entrega: "Entrega", retirada: "Retirada", local: "No local", mesa: "Mesa" };
const PROGRESSO = { received: 10, preparing: 30, ready: 62, delivered: 100 };
const PROGRESSO_EM_ROTA = 80;
// "Hoje, 19:42" ou "02/12, 20:10" — só com a data real do pedido; sem ela, só a hora.
function quando(o) {
  const d = o.createdAtISO ? new Date(o.createdAtISO) : null;
  if (!d || Number.isNaN(d.getTime())) return o.createdAt || "";
  const hoje = new Date();
  const mesmoDia = d.getFullYear() === hoje.getFullYear() && d.getMonth() === hoje.getMonth() && d.getDate() === hoje.getDate();
  return `${mesmoDia ? "Hoje" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${hora(o.createdAtISO)}`;
}
function tituloEFrase(o, modo, rotulo, emRota) {
  if (emRota) return ["Saiu para entrega", o.entregadorNome ? `Com ${o.entregadorNome}. Seu pedido está a caminho.` : "Seu pedido está a caminho."];
  if (o.status === "delivered") return [modo === "retirada" ? "Pedido retirado" : "Pedido entregue", "Bom apetite!"];
  if (o.status === "ready") return [rotulo, modo === "retirada" ? "Pode vir buscar. Seu pedido está no balcão." : modo === "entrega" ? "Seu pedido está pronto para sair para entrega." : "Seu pedido está pronto e será servido."];
  if (o.status === "preparing") return ["Em preparação", "A cozinha está preparando seu pedido."];
  return ["Pedido recebido", "Aguardando a cozinha iniciar o preparo."];
}

function Itens({ pedido }) {
  return (pedido.items || []).map((it, i) => {
    const det = resumoDoItem(it, "");
    return (
      <div key={i} className="cx-ck-item">
        <span className="cx-ck-item-qtd">{it.quantity}x</span>
        <div className="cx-ck-item-info"><p>{it.name}</p>{det && <p className="cx-ck-item-det">{det}</p>}</div>
        <span className="cx-ck-item-preco">{formatCurrency(it.price * it.quantity)}</span>
      </div>
    );
  });
}

function FalarComLoja({ url, className = "" }) {
  if (!url) return null;
  return <a className={`cx-sec ${className}`} href={url} target="_blank" rel="noopener noreferrer"><CkIconChat width={18} height={18} /> Falar com a loja</a>;
}

// ════════════════════════════════════════════════════════════
//  "Meus pedidos" e acompanhamento (visual "Premium").
//  Lista os pedidos em andamento e os anteriores; ao abrir um pedido,
//  mostra a linha do tempo e os detalhes (ou o aviso de cancelado).
//  A conta (total, pontos e pedido de fechamento ao caixa) continua aqui.
//  Só apresentação: os dados e as ações vêm prontos do CardapioPublico;
//  o único estado próprio é qual pedido está aberto na tela.
// ════════════════════════════════════════════════════════════
export default function CardapioMeusPedidos({
  loja, meusPedidos, anteriores = [], pedidosOffline, onFechar, urlFalarComLoja = "", onPedirDeNovo, podeCancelar, onCancelarPedido,
  modoExterno, currentTable, comanda,
  statusGeralConta, tomStatusGeral, contaAbertaEm, totalMesa, pagamentoPosteriorConta,
  fidRegraPub, pontosGanharConta, clienteIdentificado, saldoPontos, saldoReais = 0,
  setoresDoPedido, modoEntregaPedido, statusClienteLabel, pedidoEmRota = () => false,
  resumoMesa, taxaPct, subtotal,
  contaSolicitada, contaPaga, podeFechar,
  usarPontos, onUsarPontosChange, solicitando, onSolicitarFechamento,
}) {
  useScrollLock();
  // Com um único pedido em andamento, a tela já abre nele (é o que o cliente quer ver).
  const [abertoId, setAbertoId] = useState(() => (meusPedidos.length === 1 ? meusPedidos[0].id : null));
  const aberto = abertoId != null ? [...meusPedidos, ...anteriores].find((o) => o.id === abertoId) : null;
  const nomeLoja = loja?.nome || "";

  // ── Um pedido aberto: acompanhamento ou cancelado ──────────
  if (aberto) {
    const modo = modoEntregaPedido(aberto, modoExterno);
    const rotulo = statusClienteLabel(aberto, modo);
    const total = totalDoPedido(aberto);
    const qtd = (aberto.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0);
    const pagamento = aberto.pagamentoForma ? [aberto.pagamentoForma, aberto.pagamentoTrocoPara ? `troco para ${formatCurrency(aberto.pagamentoTrocoPara)}` : ""].filter(Boolean).join(" · ") : "";
    const detalhes = (
      <section className="cx-card cx-ck-bloco">
        <div className="cx-row"><h2 className="cx-display cx-h2 cx-h2--menor">Detalhes do pedido</h2><span className="cx-ck-ajuda">{qtd} {qtd === 1 ? "item" : "itens"}</span></div>
        <Itens pedido={aberto} />
        <div className="cx-ck-fio" />
        {aberto.enderecoEntrega && <div className="cx-ok-item"><CkIconPin width={20} height={20} /><p>{aberto.enderecoEntrega}</p></div>}
        {pagamento && <div className="cx-ok-item"><CkIconCarteira width={20} height={20} /><p>{pagamento}</p></div>}
        <div className="cx-row cx-ok-total"><span>Total</span><span>{formatCurrency(total)}</span></div>
      </section>
    );
    const cabecalho = <CxCabecalhoInterno loja={nomeLoja} titulo={`Pedido Nº ${numeroDoPedido(aberto)}`} onVoltar={() => setAbertoId(null)} rotuloVoltar="Voltar para meus pedidos" />;

    if (aberto.status === "cancelled") {
      return (
        <div className="cx cx-tela cx-tela--sobre">
          {cabecalho}
          <div className="cx-tela-rolo">
            <div className="cx-corpo">
              <div className="cx-card cx-mp-cancelado" role="status">
                <CkIconAlerta width={22} height={22} style={{ flexShrink: 0 }} />
                <div><p><b>Pedido cancelado</b></p>{aberto.cancelReason && <p>Motivo: {aberto.cancelReason}</p>}</div>
              </div>
              {detalhes}
              <button type="button" className="cx-cta" onClick={onFechar}>Fazer novo pedido</button>
              <FalarComLoja url={urlFalarComLoja} />
            </div>
          </div>
        </div>
      );
    }

    const emRota = pedidoEmRota(aberto, modo);
    const [titulo, frase] = tituloEFrase(aberto, modo, rotulo, emRota);
    const horaPronto = hora(aberto.prontoEmISO);
    const horaSaida = hora(aberto.saiuEntregaEmISO);
    const horaEntregue = hora(aberto.entregueClienteEmISO);
    const [capTopo, horaTopo] = horaEntregue ? ["Entregue às", horaEntregue]
      : emRota && horaSaida ? ["Saiu às", horaSaida]
      : aberto.status === "ready" && horaPronto ? ["Pronto desde", horaPronto]
      : ["Pedido feito às", aberto.createdAt];
    return (
      <div className="cx cx-tela cx-tela--sobre">
        {cabecalho}
        <div className="cx-tela-rolo">
          <div className="cx-mp-grade">
          <div className="cx-mp-topo">
            <p className="cx-mp-topo-cap">{capTopo}</p>
            <p className="cx-display cx-mp-topo-hora">{horaTopo}</p>
            <div className="cx-mp-barra" role="img" aria-label={`Progresso do pedido: ${titulo}`}><div style={{ width: `${emRota ? PROGRESSO_EM_ROTA : (PROGRESSO[aberto.status] ?? 10)}%` }} /></div>
            <p className="cx-mp-topo-titulo" role="status" aria-live="polite">{titulo}</p>
            <p className="cx-mp-topo-frase">{frase}</p>
          </div>
          <div className="cx-bv-corpo cx-mp-corpo">
            <section className="cx-card cx-mp-linha">
              <LinhaTempoOperacional status={aberto.status} setorStatus={aberto.setorStatus} setoresPedido={setoresDoPedido(aberto)} modo={modo} emRota={emRota}
                horas={{ recebido: aberto.createdAt, preparo: hora(aberto.preparoEmISO), pronto: horaPronto, rota: horaSaida }} />
            </section>
            {emRota && aberto.codigoEntrega && (
              <section className="cx-card cx-mp-codigo" aria-label="Código de entrega">
                <p className="cx-cap">CÓDIGO DE ENTREGA</p>
                <p className="cx-mp-codigo-num">{aberto.codigoEntrega}</p>
                <p className="cx-ck-ajuda">Informe ao entregador ao receber o pedido.</p>
              </section>
            )}
            {emRota && !aberto.entregueClienteEmISO && aberto.clienteTelefone && (
              <CardapioRastreioEntregador lojaId={loja?.id ?? aberto.lojaId} telefone={aberto.clienteTelefone} pedidoId={aberto.id} />
            )}
            <div className="cx-mp-lado">{detalhes}</div>
            {onCancelarPedido && podeCancelar?.(aberto) && (
              <button type="button" className="cx-sec cx-mp-cancelar" onClick={() => onCancelarPedido(aberto)}>Cancelar pedido</button>
            )}
            {aberto.status === "delivered" && onPedirDeNovo && (
              <button type="button" className="cx-cta cx-mp-denovo" onClick={() => onPedirDeNovo(aberto)}><CkIconRepetir width={18} height={18} /> Pedir de novo</button>
            )}
            <FalarComLoja url={urlFalarComLoja} className="cx-mp-falar" />
          </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Lista: em andamento, anteriores e a conta ──────────────
  const cartao = (o, andamento) => {
    const modo = modoEntregaPedido(o, modoExterno);
    return (
      <article key={o.id} className="cx-card cx-mp-card">
        <div className="cx-row">
          <p className="cx-mp-num">Pedido Nº {numeroDoPedido(o)}</p>
          <span className={`cx-mp-selo cx-mp-selo--${pedidoEmRota(o, modo) ? "rota" : o.status}`} role={andamento ? "status" : undefined} aria-live={andamento ? "polite" : undefined}>{statusClienteLabel(o, modo)}</span>
        </div>
        <p className="cx-mp-itens">{(o.items || []).map((i) => `${i.quantity}x ${i.name}`).join(", ")}</p>
        <div className="cx-row"><span className="cx-ck-ajuda">{[quando(o), ROTULO_MODO[modo]].filter(Boolean).join(" · ")}</span><b className="cx-mp-valor">{formatCurrency(totalDoPedido(o))}</b></div>
        {andamento
          ? <button type="button" className="cx-cta cx-mp-acomp" onClick={() => setAbertoId(o.id)} aria-label={`Acompanhar pedido ${numeroDoPedido(o)}`}>Acompanhar</button>
          : (
            <div className="cx-mp-acoes">
              <button type="button" className="cx-sec" onClick={() => setAbertoId(o.id)} aria-label={`Ver detalhes do pedido ${numeroDoPedido(o)}`}>Ver detalhes</button>
              {o.status !== "cancelled" && onPedirDeNovo && <button type="button" className="cx-sec" onClick={() => onPedirDeNovo(o)} aria-label={`Pedir de novo o pedido ${numeroDoPedido(o)}`}>Pedir de novo</button>}
            </div>
          )}
      </article>
    );
  };
  const semNada = meusPedidos.length === 0 && anteriores.length === 0;
  const rotuloDoFechamento = solicitando ? "Enviando…" : contaSolicitada ? "Reenviar solicitação ao caixa" : "Solicitar fechamento da conta";
  const tituloConta = contaSolicitada ? "Fechamento solicitado" : contaPaga ? "Pagamento confirmado" : podeFechar ? "Fechamento disponível" : "Conta em aberto";
  const frasesDaConta = [
    [contaSolicitada, "O caixa foi notificado e dará continuidade ao pagamento."],
    [contaPaga, "O pagamento desta conta já foi confirmado pelo caixa."],
    [podeFechar, "Todos os pedidos foram entregues — você já pode solicitar o fechamento."],
    [pagamentoPosteriorConta, "Você pagará somente após o consumo, no fechamento da conta."],
  ];
  const fraseConta = frasesDaConta.find(([vale]) => vale)?.[1]
    ?? "Acompanhe o preparo — o fechamento fica disponível quando todos os pedidos forem entregues.";

  return (
    <div className="cx cx-tela cx-tela--sobre">
      <CxCabecalhoInterno loja={nomeLoja} titulo={!modoExterno && currentTable ? rotuloMesa(currentTable) : "Meus pedidos"} onVoltar={onFechar} rotuloVoltar="Voltar ao cardápio" />
      <div className="cx-tela-rolo">
        <div className="cx-corpo">
          {pedidosOffline && !semNada && (
            <p className="cx-ck-alerta cx-mp-offline"><CkIconWifiOff width={16} height={16} /> Atualização em tempo real indisponível — tentando reconectar…</p>
          )}

          {saldoPontos > 0 && (
            <div className="cx-card cx-cart-pontos">
              <CkIconPresente width={22} height={22} style={{ flexShrink: 0 }} />
              <div><p className="cx-mp-pontos-titulo">{saldoPontos.toLocaleString("pt-BR")} pontos de fidelidade</p>{saldoReais > 0 && <p className="cx-ck-ajuda">Equivalem a {formatCurrency(saldoReais)}.</p>}</div>
            </div>
          )}

          {semNada ? (
            <div className="cx-card cx-cart-vazio">
              {pedidosOffline ? (
                // Consulta com falha: não afirmar que "não há pedido", pois ele pode existir e apenas não ter sido consultado.
                <div role="alert" data-testid="acompanhamento-indisponivel">
                  <p className="cx-mp-vazio-titulo"><CkIconWifiOff width={16} height={16} /> Não foi possível consultar seus pedidos agora.</p>
                  <p>Seu pedido pode já ter sido enviado. Estamos tentando de novo automaticamente; se persistir, fale com o estabelecimento.</p>
                </div>
              ) : (
                <div><p className="cx-mp-vazio-titulo">Nenhum pedido para acompanhar ainda.</p><p>Seus pedidos aparecerão aqui assim que forem enviados.</p></div>
              )}
              <button type="button" className="cx-sec" onClick={onFechar}>Voltar ao cardápio</button>
            </div>
          ) : (
            <>
              {meusPedidos.length > 0 && (
                <>
                  <h2 className="cx-display cx-h2 cx-h2--menor">Em andamento</h2>
                  {meusPedidos.map((o) => cartao(o, true))}
                </>
              )}

              {meusPedidos.length > 0 && (
                <section className="cx-card cx-ck-bloco" aria-label="Conta">
                  <div className="cx-row">
                    <div>
                      <h2 className="cx-display cx-h2 cx-h2--menor">{!modoExterno && currentTable ? `Conta · ${rotuloMesa(currentTable)}` : "Sua conta"}</h2>
                      {!modoExterno && comanda && <p className="cx-ck-ajuda">{rotuloComanda(comanda)}</p>}
                    </div>
                    {statusGeralConta && <span className={`cx-mp-selo cx-mp-selo--tom-${tomStatusGeral}`}>{statusGeralConta}</span>}
                  </div>
                  <div className="cx-mp-conta-info">
                    <CkIconCarteira width={20} height={20} style={{ flexShrink: 0 }} />
                    <p><b>{tituloConta}</b>{fraseConta}</p>
                  </div>
                  <div className="cx-totais">
                    <div><span>Pedidos</span><span>{meusPedidos.length}{contaAbertaEm ? ` · aberta às ${contaAbertaEm}` : ""}</span></div>
                    <div><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                    {resumoMesa.taxa > 0 && <div><span>Taxa de serviço ({textoDoPercentual(taxaPct)}%)</span><span>{formatCurrency(resumoMesa.taxa)}</span></div>}
                    <div className="cx-total"><span>{contaPaga ? "Total pago" : "Total em aberto"}</span><span>{formatCurrency(totalMesa)}</span></div>
                  </div>
                  {fidRegraPub && pontosGanharConta > 0 && (
                    <p className="cx-pontos-nota">
                      {clienteIdentificado ? "Você ganhará" : "Esta conta gera"} {pontosGanharConta.toLocaleString("pt-BR")} pontos.
                      {clienteIdentificado
                        ? (saldoPontos > 0 ? ` Seu saldo passará a ${(saldoPontos + pontosGanharConta).toLocaleString("pt-BR")} pontos no fechamento.` : "")
                        : " Informe seu telefone ao pedir para acumular estes pontos."}
                    </p>
                  )}
                  {!contaPaga && saldoPontos > 0 && (
                    <label className="cx-ck-marcar cx-mp-usar-pontos">
                      <input type="checkbox" checked={usarPontos} onChange={(e) => onUsarPontosChange(e.target.checked)} />
                      <span className={`cx-ck ${usarPontos ? "cx-s" : ""}`} aria-hidden="true">{usarPontos && <CkIconCheck width={12} height={12} strokeWidth={3.5} />}</span>
                      <span><b>Usar meus pontos nesta conta</b><span className="cx-ck-ajuda">Ao solicitar o fechamento, o caixa aplica o desconto dos seus {saldoPontos.toLocaleString("pt-BR")} pontos.</span></span>
                    </label>
                  )}
                  {!contaPaga && (
                    <>
                      <button type="button" className="cx-cta" onClick={onSolicitarFechamento} disabled={!podeFechar || solicitando} aria-disabled={!podeFechar || solicitando} aria-busy={solicitando}>
                        {solicitando && <CkIconSpinner />}
                        {rotuloDoFechamento}
                      </button>
                      {!podeFechar && <p className="cx-nota">Disponível quando todos os pedidos forem entregues.</p>}
                    </>
                  )}
                </section>
              )}

              {anteriores.length > 0 && (
                <>
                  <h2 className="cx-display cx-h2 cx-h2--menor">Anteriores</h2>
                  {anteriores.map((o) => cartao(o, false))}
                </>
              )}
              <FalarComLoja url={urlFalarComLoja} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
