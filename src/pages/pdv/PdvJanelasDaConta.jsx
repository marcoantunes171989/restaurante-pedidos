// Janelas (modais) que o caixa abre por cima da venda: incluir produto, nova venda, pesagem por
// comanda, cliente, juntar/transferir/separar mesa, histórico, ajuda, convênio, identificação,
// divisão da conta e observações. Quem decide qual abrir é o CashierPdv (`janelaAtual`); aqui
// só se escolhe o componente certo e se liga cada handler.
import { formatCurrency } from "./pdvHelpers";
import { linhasDaDivisao, lerObsInterna, parcelaDaDivisao, refObsConta, salvarObsInterna } from "./pdvCaixaApoio";
import PdvAjuda from "./PdvAjuda";
import PdvDespachar from "./PdvDespachar.jsx";
import PdvExcluirItem from "./PdvExcluirItem";
import PdvIncluirNaConta from "./PdvIncluirNaConta";
import PdvOpcoesItem from "./PdvOpcoesItem";
import PdvNovaVenda from "./PdvNovaVenda";
import PdvPesagemComanda from "./PdvPesagemComanda";
import PdvReceberDividido from "./PdvReceberDividido";
import PdvVincularConvenio from "./PdvVincularConvenio";
import { ModalCliente, ModalHistoricoMesa, ModalIncluirProduto, ModalJuntarMesas, ModalObservacoes, ModalSepararItens, ModalTransferirMesa } from "./PdvModais";
import ModalIdentificarCliente from "./PdvIdentificarCliente";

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
    destinoFixo,
    despachoConta,
    edicaoBloqueada,
    empresasConvenio,
    fecharModal,
    fidelidadeLigada,
    gruposOpcoes,
    opcoes,
    lancamentoPorRodada,
    aceitaCozinha,
    lancarItensNaConta,
    itemEditando,
    definirItemEditando,
    salvarEdicaoItem,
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
    {janelaAtual === "incluir" && lancamentoPorRodada && (
      <PdvIncluirNaConta
        products={products}
        grupos={gruposOpcoes}
        opcoes={opcoes}
        rotuloConta={props.nomeDaConta || contaAtual?.mesa || ""}
        permiteCozinha={aceitaCozinha}
        fidelidadeAtiva={fidelidadeLigada}
        clienteIdentificado={clienteIdentificado}
        processando={acaoEmAndamento}
        onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "incluir")}
        onEnviarCozinha={(itens, o) => lancarItensNaConta(itens, { ...o, cozinha: true })}
        onIncluirNaConta={(itens, o) => lancarItensNaConta(itens, { ...o, cozinha: false })}
        onFechar={fecharModal}
      />
    )}
    {itemEditando && (
      <PdvOpcoesItem
        produto={itemEditando.produto}
        grupos={gruposOpcoes}
        opcoes={opcoes}
        inicial={itemEditando.inicial}
        titulo={`Editar ${itemEditando.produto.name}`}
        aviso="Ajuste de conta: não gera novo ticket de cozinha. Se o item já foi preparado, avise a cozinha."
        rotuloConfirmar="Salvar alterações"
        processando={acaoEmAndamento}
        onConfirmar={salvarEdicaoItem}
        onFechar={() => definirItemEditando(null)}
      />
    )}
    {janelaAtual === "incluir" && !lancamentoPorRodada && (
      <ModalIncluirProduto
        onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "incluir")}
        onFechar={fecharModal}
        onIncluir={incluirProduto}
        products={products}
        processando={acaoEmAndamento}
        prefixoLoja={prefixoDaLoja}
        lojaId={lojaInfo?.id}
        fidelidadeAtiva={fidelidadeLigada}
        exigeComanda={edicaoBloqueada}
        clienteIdentificado={clienteIdentificado}
        comandasRegistradas={comandasRegistradas}
      />
    )}
    {janelaAtual === "novaVendaBalcao" && (
      <PdvNovaVenda
        grupos={gruposOpcoes}
        opcoes={opcoes}
        onFechar={fecharModal}
        onCriar={criarNovaVendaCompleta}
        onAbrirPesagemComanda={temProdutoPorPeso && !destinoFixo ? () => definirJanela("pesagemComanda") : undefined}
        destinoFixo={destinoFixo}
        onAbrirPedidosAbertos={() => definirJanela(null)}
        onAbrirAtalhos={() => definirAjudaVisivel(true)}
        products={products}
        processando={acaoEmAndamento}
        prefixoLoja={prefixoDaLoja}
        operadorNome={nomeOperadorTela}
        lojaId={lojaInfo?.id}
        contaDaComanda={contaDaComanda}
        comandasRegistradas={comandasRegistradas}
        mesas={mesas}
        categories={categories}
        caixaNumero={numeroCaixaTela}
        caixaAbertoDesde={caixaAberto?.abertoEmISO ? new Date(caixaAberto.abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : ""}
      />
    )}
    {janelaAtual === "pesagemComanda" && (
      <PdvPesagemComanda
        onReceberAgora={({ command, items }) => criarNovaVendaCompleta({ table: "Balcão", command, customer: "Cliente", clienteTelefone: null, items, observacao: "", finalizarComo: "receber" })}
        onLancarNaComanda={lancarPesagemNaComanda}
        onFechar={fecharModal}
        products={products}
        processando={acaoEmAndamento}
        prefixoLoja={prefixoDaLoja}
        lojaId={lojaInfo?.id}
        contaDaComanda={contaDaComanda}
        comandasRegistradas={comandasRegistradas}
        categories={categories}
      />
    )}
    {janelaAtual === "novaVenda" && (
      <ModalIncluirProduto
        onPesarProduto={(produto, { comanda }) => pedirPesagemDoProduto(produto, comanda, "novaComanda")}
        onIncluir={criarVendaAvulsa}
        onFechar={fecharModal}
        tituloPersonalizado="Nova comanda"
        subtituloPersonalizado="Escolha o primeiro produto para abrir a venda"
        products={products}
        processando={acaoEmAndamento}
        prefixoLoja={prefixoDaLoja}
        lojaId={lojaInfo?.id}
        fidelidadeAtiva={false}
        exigeComanda
        comandasRegistradas={comandasRegistradas}
        comandaInicial={comandaNovaVenda}
        clienteIdentificado={false}
        avisoComandaPersonalizado="Informe a comanda do cliente."
      />
    )}
    {janelaAtual === "cliente" && contaAtual && (
      <ModalCliente
        onFechar={fecharModal}
        onSalvar={salvarCliente}
        telefone={contaAtual.telefone}
        cliente={contaAtual.cliente}
        salvando={acaoEmAndamento}
      />
    )}
    {janelaAtual === "despachar" && despachoConta.despachaveis.length > 0 && (
      <PdvDespachar pedidos={despachoConta.despachaveis} notify={notify} onFechar={fecharModal} />
    )}

    {janelaAtual === "juntar" && contaAtual && (
      <ModalJuntarMesas
        onFechar={fecharModal}
        onConfirmar={confirmarJuntada}
        totalAtual={contaAtual.total}
        processando={acaoEmAndamento}
        mesaAtual={contaAtual.mesa}
        comandasAtuais={contaAtual.comandas || []}
        candidatas={mesasParaJuntar}
      />
    )}

    {janelaAtual === "transferir" && contaAtual && (
      <ModalTransferirMesa
        onConfirmar={confirmarTransferencia}
        onFechar={fecharModal}
        mesasOcupadas={mesasOcupadasNums}
        processando={acaoEmAndamento}
        mesaAtual={contaAtual.mesa}
        mesas={mesas}
      />
    )}
    {janelaAtual === "separar" && contaAtual && (
      <ModalSepararItens
        onConfirmar={confirmarSeparacao}
        onFechar={fecharModal}
        mesasOcupadas={mesasOcupadasNums}
        processando={acaoEmAndamento}
        mesaAtual={contaAtual.mesa}
        mesas={mesas}
        itens={itensDaConta}
      />
    )}
    {itemParaExcluir && (
      <PdvExcluirItem
        onFechar={() => definirItemParaExcluir(null)}
        onExcluir={() => pedirAutorizacaoSupervisor({ tipo: "excluirItem" })}
        removendo={acaoEmAndamento}
        item={itemParaExcluir}
      />
    )}
    {janelaAtual === "historico" && contaAtual && (
      <ModalHistoricoMesa mesa={contaAtual.mesa} pedidos={pedidosDoHistorico} onFechar={fecharModal} />
    )}
    {ajudaVisivel && (
      <JanelaAjuda {...props} />
    )}
    {janelaAtual === "convenio" && contaAtual && (
      <PdvVincularConvenio
        onFechar={fecharModal}
        onConfirmar={vincularClienteAoConvenio}
        telefoneInicial={contaAtual.telefone}
        salvando={acaoEmAndamento}
        nomeInicial={contaAtual.cliente}
        empresasConvenio={empresasConvenio}
        clientes={clientes}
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
    taxaServico: taxaPct,
    pontosPorReal,
    valorPorPonto,
    fidelidadeAtiva: fidelidadeLigada,
    totalMesas: mesasDoPainel.length,
    formasPagamento: formasAtivas,
    nomeLoja: lojaInfo?.nome,
  };
  return <PdvAjuda contexto={contexto} onFechar={() => definirAjudaVisivel(false)} />;
}

function JanelaIdentificarCliente({ clientesComPontos, contaAtual, pontosPorReal, acaoEmAndamento, identificarCliente, fecharModal }) {
  return (
    <ModalIdentificarCliente
      onConfirmar={identificarCliente}
      onFechar={fecharModal}
      salvando={acaoEmAndamento}
      telefoneInicial={contaAtual.telefone}
      nomeInicial={contaAtual.cliente}
      pontosPorReal={pontosPorReal}
      clientes={clientesComPontos}
    />
  );
}

/** Identificador único de uma parcela lançada na tela de divisão (nunca vai ao banco com esse nome). */
const novoIdDeParcela = () => `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function JanelaDividirConta({
  contaAtual, nomeOperadorTela, numeroCaixaTela, valorACobrar, totalRecebido, itensDaConta, demonstrativoAtual, taxaPct, taxaRemovida,
  formasDoCaixa, pagamentosDaConta, setPagamentosPorConta, notify, pedirEstornoPagamento, imprimirPreContaPorParte,
  pagamentoParcialDisponivel, guardarParcelasEmAberto, definirJanela, fecharModal,
  recusarNaDivisao,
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
      onFechar={fecharModal}
      onDeixarParteEmAberto={deixarParteEmAberto}
      onEmitirUmaNfcePorParte={() => notify("error", "Emitir uma NFC-e por parte ainda não está disponível — a conta fecha numa nota só, no F12/Fechar.")}
      onImprimirPreContaPorParte={imprimirPreContaPorParte}
      onEstornarPagamento={(id) => pedirEstornoPagamento(id)}
      onLancarPagamento={lancarPagamento}
      recusarPagamento={recusarNaDivisao}
      pagamentos={pagamentosDaConta}
      formasPagamento={formasDoCaixa}
      itens={linhasDaDivisao(itensDaConta, demonstrativoAtual.abertos, { taxaPct, taxaRemovida })}
      recebido={totalRecebido}
      total={valorACobrar}
      caixaNumero={numeroCaixaTela}
      operadorNome={nomeOperadorTela}
      mesa={contaAtual.mesa || "Balcão"}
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
      onSalvar={salvarObservacao}
      onFechar={fecharModal}
      valorInicial={lerObsInterna(lojaInfo?.id, refObsConta(contaAtual))}
      mesa={contaAtual.mesa}
      obsItens={obsItens}
    />
  );
}
