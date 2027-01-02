import { useState } from "react";
import { CupomNaoFiscalModal } from "../../../app/relatorios/CupomNaoFiscalModal.jsx";
import { CuponsProdutoModal } from "../../../app/relatorios/CuponsProdutoModal.jsx";
import { ModalDetalheComanda } from "../../../app/relatorios/DetalheDaComanda.jsx";
import { ModalDetalheProdutoEstoque, ModalVisualizarCupom } from "../../../app/relatorios/cupomVisual.jsx";
import { mapaDeCustos } from "../../../app/relatorios/cupomAnalise.js";
import { historicoDoCliente, horariosDePermanencia, mediaDePreparoDosPedidos } from "../../../app/relatorios/permanenciaAnalise.js";
import { ClientePerfilPainel } from "../../../app/relatorios/perfilCliente.jsx";
import { chaveDoCliente } from "../../../lib/chaveDoCliente.js";
import { mediaDe } from "./base.js";
import Detalhe from "./Detalhe.jsx";
import { baixarExcel } from "../../../components/painel/exportar.js";
import { detalheDoCliente } from "./telas/clientes.js";
import { detalheDoPedido, montarPedidos } from "./telas/pedidos.js";

const digitos = (telefone) => { const d = String(telefone || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); return d.length === 10 || d.length === 11 ? d : ""; };

function Atendimento({ comanda, base, tela, ...acoes }) {
  const lista = tela.tabela.linhas;
  const media = (campo) => mediaDe(lista.map((c) => c[campo]).filter((v) => v != null)) ?? 0;
  return (
    <ModalDetalheComanda comanda={comanda} mediaGeralMinutos={media("minutos")} mediaTicketGeral={media("ticketMedio")} mediaItensGeral={media("itens")} mediaPreparoGeral={mediaDePreparoDosPedidos(base.pagos)}
      mediaTempoAtePagamentoGeral={media("tempoAtePagamento") || null} horarioReferencia={horariosDePermanencia(lista).maisDemorado} custoPorNome={mapaDeCustos(base.products)}
      historicoCliente={historicoDoCliente(base.orders, chaveDoCliente(comanda.pedidos[0]))} {...acoes} />
  );
}

/** O que abre ao escolher uma linha: o painel ao lado (pedido, cliente, resposta) ou uma janela (produto, atendimento). */
export default function JanelasDaLinha({ linha: { tipo, valor }, fechar, base, tela, lojaInfo, abrirProdutos }) {
  const [cupom, setCupom] = useState(null); // imprimir e enviar
  const [completo, setCompleto] = useState(null); // ver tudo de um pedido
  const [perfil, setPerfil] = useState(null);
  const pedido = tipo === "pedido" ? valor : tipo === "resposta" ? valor.pedido : null;
  const telefone = tipo === "cliente" ? digitos(valor.telefone) : "";
  const chamar = (c) => window.open(`https://wa.me/55${digitos(c.telefone)}?text=${encodeURIComponent(`Olá, ${c.cliente}. Tudo bem? Aqui é da ${lojaInfo?.nome || "loja"}.`)}`, "_blank", "noopener");
  const levarAoCupom = () => { setCupom(completo); setCompleto(null); };
  function exportarHistorico(c) {
    const { colunas } = montarPedidos(base).tabela;
    baixarExcel(`Pedidos de ${c.cliente}`, [{ nome: "Pedidos", colunas, linhas: base.orders.filter((o) => chaveDoCliente(o) === c.chave) }], [["Cliente", c.cliente]]);
  }

  return (
    <>
      {pedido && <Detalhe dados={detalheDoPedido(pedido)} fechar={fechar} acoes={[["Imprimir ou enviar", () => setCupom(pedido)], ["Ver completo", () => setCompleto(pedido)]]} />}
      {tipo === "cliente" && <Detalhe dados={detalheDoCliente(valor, base.orders)} fechar={fechar} acoes={[...(telefone ? [["Chamar no WhatsApp", () => chamar(valor)]] : []), ["Ver perfil completo", () => setPerfil(valor)]]} />}
      {tipo === "cupons" && <CuponsProdutoModal nome={valor.nome} cupons={base.pagos.filter((o) => o.items.some((it) => it.name === valor.nome))} lojaInfo={lojaInfo} onFechar={fechar} />}
      {tipo === "produto" && <ModalDetalheProdutoEstoque produto={valor} onFechar={fechar} onAbrirCadastro={abrirProdutos} />}
      {tipo === "atendimento" && <Atendimento comanda={valor} base={base} tela={tela} onFechar={fechar} onVerCupom={setCompleto} onImprimirCompartilhar={setCupom} />}
      {perfil && <ClientePerfilPainel cliente={perfil} onFechar={() => setPerfil(null)} onWhatsApp={chamar} onCopiarTelefone={(c) => navigator.clipboard?.writeText(c.telefone).catch(() => {})} onAbrirCupom={setCompleto} onExportarHistorico={exportarHistorico} />}
      {completo && <ModalVisualizarCupom pedido={completo} lojaInfo={lojaInfo} custoPorNome={mapaDeCustos(base.products)} onFechar={() => setCompleto(null)} onReimprimir={levarAoCupom} onEnviar={levarAoCupom} />}
      {cupom && <CupomNaoFiscalModal pedido={cupom} lojaInfo={lojaInfo} onFechar={() => setCupom(null)} />}
    </>
  );
}
