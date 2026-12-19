// Janelas (modais) que o caixa abre por cima da venda: incluir produto, nova venda, pesagem por
// comanda, cliente, juntar/transferir/separar mesa, histórico, ajuda, convênio, identificação,
// divisão da conta e observações. Quem decide qual abrir é o CashierPdv (`janelaAtual`); aqui
// só se escolhe o componente certo e se liga cada handler.
import { formatCurrency } from "./pdvHelpers";
import { linhasDaDivisao, lerObsInterna, parcelaDaDivisao, refObsConta, salvarObsInterna } from "./pdvCaixaApoio";
import PdvAjuda from "./PdvAjuda";
import PdvDespachar from "./PdvDespachar.jsx";
import PdvExcluirItem from "./PdvExcluirItem";
import PdvNovaVenda from "./PdvNovaVenda";
import PdvPesagemComanda from "./PdvPesagemComanda";
import PdvReceberDividido from "./PdvReceberDividido";
import PdvVincularConvenio from "./PdvVincularConvenio";
import ModalIdentificarCliente from "./PdvIdentificarCliente";
import {
  ModalCliente,
  ModalHistoricoMesa,
  ModalIncluirProduto,
  ModalJuntarMesas,
  ModalObservacoes,
  ModalSepararItens,
  ModalTransferirMesa,
} from "./PdvModais";

export default function PdvJanelasDaConta(props) {
  const {
    acaoEmAndamento,
    ajudaVisivel,
    caixaAberto,
    categories,
    clienteIdentificado,
    clientes,
    comandaNovaVenda,
    comandasRegistradas,
    confirmarJuntada,
    confirmarSeparacao,
    confirmarTransferencia,
    contaAtual,
    contaDaComanda,
    criarNovaVendaCompleta,
    criarVendaAvulsa,
    definirAjudaVisivel,
    definirItemParaExcluir,
    definirJanela,
    despachoConta,
    edicaoBloqueada,
    empresasConvenio,
    fecharModal,
    fidelidadeLigada,
    incluirProduto,
    itemParaExcluir,
    itensDaConta,
    janelaAtual,
    lancarPesagemNaComanda,
    lojaInfo,
    mesas,
    mesasOcupadasNums,
    mesasParaJuntar,
    nomeOperadorTela,
    notify,
    numeroCaixaTela,
    pedidosDoHistorico,
    pedirAutorizacaoSupervisor,
    pedirPesagemDoProduto,
    prefixoDaLoja,
    products,
    salvarCliente,
    temProdutoPorPeso,
    vincularClienteAoConvenio,
  } = props;
  return (
    <>
    {janelaAtual === "incluir" && (
      <ModalIncluirProduto
        clienteIdentificado={clienteIdentificado}
        comandasRegistradas={comandasRegistradas}
        exigeComanda={edicaoBloqueada}
        fidelidadeAtiva={fidelidadeLigada}
        lojaId={lojaInfo?.id}
        prefixoLoja={prefixoDaLoja}
        processando={acaoEmAndamento}
        products={products}
        onFechar={fecharModal}
        onIncluir={incluirProduto}
        onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "incluir")}
      />
    )}
    {janelaAtual === "novaVendaBalcao" && (
      <PdvNovaVenda
        caixaAbertoDesde={caixaAberto?.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}
        caixaNumero={numeroCaixaTela}
        categories={categories}
        comandasRegistradas={comandasRegistradas}
        contaDaComanda={contaDaComanda}
        lojaId={lojaInfo?.id}
        operadorNome={nomeOperadorTela}
        prefixoLoja={prefixoDaLoja}
        processando={acaoEmAndamento}
        products={products}
        onAbrirAtalhos={() => definirAjudaVisivel(true)}
        onAbrirPedidosAbertos={() => definirJanela(null)}
        onAbrirPesagemComanda={temProdutoPorPeso ? () => definirJanela("pesagemComanda") : undefined}
        onCriar={criarNovaVendaCompleta}
        onFechar={fecharModal}
      />
    )}
    {janelaAtual === "pesagemComanda" && (
      <PdvPesagemComanda
        categories={categories}
        comandasRegistradas={comandasRegistradas}
        contaDaComanda={contaDaComanda}
        lojaId={lojaInfo?.id}
        prefixoLoja={prefixoDaLoja}
        processando={acaoEmAndamento}
        products={products}
        onFechar={fecharModal}
        onLancarNaComanda={lancarPesagemNaComanda}
        onReceberAgora={({ command, items }) => criarNovaVendaCompleta({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items, observacao: "", finalizarComo: "receber" })}
      />
    )}
    {janelaAtual === "novaVenda" && (
      <ModalIncluirProduto
        avisoComandaPersonalizado="Informe a comanda do cliente."
        clienteIdentificado={false}
        comandaInicial={comandaNovaVenda}
        comandasRegistradas={comandasRegistradas}
        exigeComanda
        fidelidadeAtiva={false}
        lojaId={lojaInfo?.id}
        prefixoLoja={prefixoDaLoja}
        processando={acaoEmAndamento}
        products={products}
        subtituloPersonalizado="Escolha o primeiro produto para abrir a venda"
        tituloPersonalizado="Nova comanda"
        onFechar={fecharModal}
        onIncluir={criarVendaAvulsa}
        onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "novaComanda")}
      />
    )}
    {janelaAtual === "cliente" && contaAtual && (
      <ModalCliente
        cliente={contaAtual.cliente}
        salvando={acaoEmAndamento}
        telefone={contaAtual.telefone}
        onFechar={fecharModal}
        onSalvar={salvarCliente}
      />
    )}
    {janelaAtual === "despachar" && despachoConta.despachaveis.length > 0 && (
      <PdvDespachar pedidos={despachoConta.despachaveis} notify={notify} onFechar={fecharModal} />
    )}

    {janelaAtual === "juntar" && contaAtual && (
      <ModalJuntarMesas
        candidatas={mesasParaJuntar}
        comandasAtuais={contaAtual.comandas || []}
        mesaAtual={contaAtual.mesa}
        processando={acaoEmAndamento}
        totalAtual={contaAtual.total}
        onConfirmar={confirmarJuntada}
        onFechar={fecharModal}
      />
    )}

    {janelaAtual === "transferir" && contaAtual && (
      <ModalTransferirMesa
        mesaAtual={contaAtual.mesa}
        mesas={mesas}
        mesasOcupadas={mesasOcupadasNums}
        processando={acaoEmAndamento}
        onConfirmar={confirmarTransferencia}
        onFechar={fecharModal}
      />
    )}
    {janelaAtual === "separar" && contaAtual && (
      <ModalSepararItens
        itens={itensDaConta}
        mesaAtual={contaAtual.mesa}
        mesas={mesas}
        mesasOcupadas={mesasOcupadasNums}
        processando={acaoEmAndamento}
        onConfirmar={confirmarSeparacao}
        onFechar={fecharModal}
      />
    )}
    {itemParaExcluir && (
      <PdvExcluirItem
        item={itemParaExcluir}
        removendo={acaoEmAndamento}
        onExcluir={() => pedirAutorizacaoSupervisor({ tipo: "excluirItem" })}
        onFechar={() => definirItemParaExcluir(null)}
      />
    )}
    {janelaAtual === "historico" && contaAtual && (
      <ModalHistoricoMesa
        mesa={contaAtual.mesa}
        pedidos={pedidosDoHistorico}
        onFechar={fecharModal}
      />
    )}
    {ajudaVisivel && (
      <JanelaAjuda {...props} />
    )}
    {janelaAtual === "convenio" && contaAtual && (
      <PdvVincularConvenio
        clientes={clientes}
        empresasConvenio={empresasConvenio}
        nomeInicial={contaAtual.cliente}
        salvando={acaoEmAndamento}
        telefoneInicial={contaAtual.telefone}
        onConfirmar={vincularClienteAoConvenio}
        onFechar={fecharModal}
      />
    )}
    {janelaAtual === "identificar" && contaAtual && (
      <JanelaIdentificarCliente {...props} />
    )}
    {janelaAtual === "dividir" && contaAtual && (
      <JanelaDividirConta {...props} />
    )}
    {janelaAtual === "observacoes" && contaAtual && (
      <JanelaObservacoes {...props} />
    )}
    </>
  );
}

/** Central de Ajuda do PDV, com o contexto da loja que ela cita no texto. */
function JanelaAjuda({ lojaInfo, formasAtivas, fidelidadeLigada, pontosPorReal, valorPorPonto, mesasDoPainel, taxaPct, definirAjudaVisivel }) {
  const contexto = {
    nomeLoja: lojaInfo?.nome,
    formasPagamento: formasAtivas,
    fidelidadeAtiva: fidelidadeLigada,
    pontosPorReal,
    valorPorPonto,
    totalMesas: mesasDoPainel.length,
    taxaServico: taxaPct,
  };
  return <PdvAjuda contexto={contexto} onFechar={() => definirAjudaVisivel(false)} />;
}

function JanelaIdentificarCliente({ clientesComPontos, contaAtual, pontosPorReal, acaoEmAndamento, identificarCliente, fecharModal }) {
  return (
    <ModalIdentificarCliente
      clientes={clientesComPontos}
      nomeInicial={contaAtual.cliente}
      pontosPorReal={pontosPorReal}
      salvando={acaoEmAndamento}
      telefoneInicial={contaAtual.telefone}
      onConfirmar={identificarCliente}
      onFechar={fecharModal}
    />
  );
}

/** Identificador único de uma parcela lançada na tela de divisão (nunca vai ao banco com esse nome). */
const novoIdDeParcela = () => `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function JanelaDividirConta({
  contaAtual, nomeOperadorTela, numeroCaixaTela, valorACobrar, totalRecebido, itensDaConta, demonstrativoAtual, taxaPct, taxaRemovida,
  formasDoCaixa, pagamentosDaConta, setPagamentosPorConta, notify, pedirEstornoPagamento, imprimirPreContaPorParte,
  pagamentoParcialDisponivel, guardarParcelasEmAberto, definirJanela, fecharModal,
}) {
  const lancarPagamento = (lancamento) => {
    const { forma, valor } = lancamento;
    const parcela = parcelaDaDivisao(lancamento, { itens: itensDaConta, abertos: demonstrativoAtual.abertos, id: novoIdDeParcela() });
    setPagamentosPorConta((cur) => ({ ...cur, [contaAtual.key]: [...(cur[contaAtual.key] || []), parcela] }));
    notify("success", `${forma} · ${formatCurrency(valor)} recebido.`);
  };
  const deixarParteEmAberto = pagamentoParcialDisponivel
    ? guardarParcelasEmAberto
    : () => { definirJanela(null); notify("error", "O banco ainda não guarda pagamento parcial (migration 324)."); };
  return (
    <PdvReceberDividido
      mesa={contaAtual.mesa || "Balcão"}
      operadorNome={nomeOperadorTela}
      caixaNumero={numeroCaixaTela}
      total={valorACobrar}
      recebido={totalRecebido}
      itens={linhasDaDivisao(itensDaConta, demonstrativoAtual.abertos, { taxaPct, taxaRemovida })}
      formasPagamento={formasDoCaixa}
      pagamentos={pagamentosDaConta}
      onLancarPagamento={lancarPagamento}
      onEstornarPagamento={(id) => pedirEstornoPagamento(id)}
      onImprimirPreContaPorParte={imprimirPreContaPorParte}
      onEmitirUmaNfcePorParte={() => notify("error", "Emitir uma NFC-e por parte ainda não está disponível — a conta fecha numa nota só, no F12/Fechar.")}
      onDeixarParteEmAberto={deixarParteEmAberto}
      onFechar={fecharModal}
    />
  );
}

function JanelaObservacoes({ contaAtual, lojaInfo, obsItens, notify, definirJanela, fecharModal }) {
  const salvarObservacao = (texto) => {
    salvarObsInterna(lojaInfo?.id, refObsConta(contaAtual), texto);
    notify("success", "Observação interna salva.");
    definirJanela(null);
  };
  return (
    <ModalObservacoes
      mesa={contaAtual.mesa}
      obsItens={obsItens}
      valorInicial={lerObsInterna(lojaInfo?.id, refObsConta(contaAtual))}
      onSalvar={salvarObservacao}
      onFechar={fecharModal}
    />
  );
}
