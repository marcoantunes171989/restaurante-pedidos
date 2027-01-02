// Uma entrega da tela Entregadores, que abre para os produtos e o trajeto.
import { useState } from "react";
import { formatarMinutos } from "../../../lib/entregadoresApi";
import { formatarQuantidade, hora, itensDoPedido, numeroDoPedido, produtosAgrupados, temposDaEntrega, valorDaEntrega } from "../../../lib/relatorios/analiseEntregas.js";
import { reais } from "../../../components/painel/valores.js";
import { Botao, Itens, Linha } from "../../../components/painel/Pecas.jsx";
import TrajetoEntrega from "./TrajetoEntrega.jsx";

const dataCurta = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const pagamentoDaEntrega = (o) => (o.paymentStatus === "paid" ? "Pago" : o.pagamentoForma ? `Cobrar em ${o.pagamentoForma}` : "Cobrar na entrega");
const itensDe = (o) => itensDoPedido(o).map((i) => [`${formatarQuantidade(i.quantidade)} ${i.nome}`, reais(i.valor), i.obs]);

/** Pedido que está com o entregador agora. Passou de 45 minutos, o tempo fica vermelho. */
export function EntregaNaRua({ pedido: o, agora }) {
  const [aberta, setAberta] = useState(false);
  const min = temposDaEntrega(o, agora).emRotaHa ?? 0;
  return (
    <>
      <Linha data-testid="linha-entrega" lado={[Math.round(min), Math.round(min) === 1 ? "minuto" : "minutos", min >= 45]} titulo={`${o.customer || "Cliente"}, pedido ${numeroDoPedido(o)}`} situacao={o.entregadorNome || "Sem entregador"} texto={`Saiu às ${hora(o.saiuEntregaEmISO)}. ${pagamentoDaEntrega(o)}`} valor={reais(valorDaEntrega(o))}>
        <Botao variante="ghost" aria-expanded={aberta} aria-label={`${aberta ? "Fechar" : "Ver"} itens do pedido ${numeroDoPedido(o)}`} onClick={() => setAberta(!aberta)}>{aberta ? "Fechar" : "Ver itens"}</Botao>
      </Linha>
      {aberta && <li className="ge-aberta"><Itens itens={itensDe(o)} /></li>}
    </>
  );
}

/** As entregas de um entregador no período: cada uma abre os itens e o caminho percorrido (migration 308). */
export function EntregasDoPeriodo({ entregas }) {
  const [aberta, setAberta] = useState(null);
  const [quantas, setQuantas] = useState(8);
  const somados = produtosAgrupados(entregas).slice(0, 8);
  return (
    <>
      <div><h3>Entregas</h3>
        <ul className="op-itens ge-itens">
          {entregas.slice(0, quantas).map((o) => {
            const n = numeroDoPedido(o), t = temposDaEntrega(o), abriu = aberta === o.id;
            return (
              <li key={o.id} data-testid="linha-entrega">
                <span><button type="button" className="rs-link" aria-expanded={abriu} aria-label={`Pedido ${n}, ${o.customer || "cliente"}`} onClick={() => setAberta(abriu ? null : o.id)}>Pedido {n}</button><span className="dp-detalhe">{o.customer || "Cliente"}. {dataCurta(o.saiuEntregaEmISO)}, saiu às {hora(o.saiuEntregaEmISO)}{o.entregueClienteEmISO ? ` e chegou em ${formatarMinutos(t.rota)}` : ", sem o código do cliente"}</span></span>
                <span>{reais(valorDaEntrega(o))}</span>
                {abriu && <div className="ge-trajeto"><Itens itens={itensDe(o)} /><TrajetoEntrega pedidoId={o.id} /></div>}
              </li>
            );
          })}
        </ul>
        {entregas.length > quantas && <Botao variante="ghost" onClick={() => setQuantas(quantas + 20)}>Ver mais</Botao>}
      </div>
      {somados.length > 0 && <Itens itens={somados.map((p) => [p.nome, formatarQuantidade(p.quantidade)])} />}
    </>
  );
}
