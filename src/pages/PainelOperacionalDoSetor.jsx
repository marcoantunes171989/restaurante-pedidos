import { useState } from "react";
import { usePedidoDestacado } from "../lib/usePedidoDestacado";
import { useBuscaPersistida } from "../lib/useBuscaPersistida";
import { pedidoCombinaBuscaCompleta } from "../lib/buscaPedido";
import OrdersHeader from "../components/orders/OrdersHeader";
import OrdersBusca from "../components/orders/OrdersBusca.jsx";
import OrdersKanban from "../components/orders/OrdersKanban";
import OrdersSummary from "../components/orders/OrdersSummary.jsx";
import OrdersList from "../components/orders/OrdersList.jsx";
import OrdersViewToggle from "../components/orders/OrdersViewToggle";
import OperationalBottomNav from "../components/OperationalBottomNav";
import OrderCard from "../components/orders/OrderCard";
import { CLASSE_SECAO_OPERACIONAL, textoContagemDePedidos, variantePorStatus } from "./operacionalComum";

// Textos de coluna vazia, iguais para Cozinha e Bar e diferentes dos de
// Pedidos ("Nada pronto no momento", sem ponto final).
const COLUNAS_DO_SETOR = [
  ["novo", "novos", "Novos", "Nenhum pedido novo"],
  ["preparo", "preparo", "Em preparo", "Nenhum pedido em preparo"],
  ["pronto", "prontos", "Prontos", "Nada pronto no momento"],
].map(([key, dataKey, titulo, vazio]) => ({ key, dataKey, titulo, vazio }));

function CabecalhoDoFluxo({ titulo, contagem, children }) {
  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-3"
    >
      <div>
        <h2 className="text-lg font-semibold text-[var(--pp-text)] md:text-xl">{titulo}</h2>
        <p className="text-xs text-[var(--pp-text-muted)]">{contagem}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * Tela operacional de um setor (Cozinha ou Bar), em tema claro. Toda a
 * lógica (contadores, iniciar preparo, marcar pronto, baixa, tempo real)
 * chega pronta de OperacaoMobileView (src/App.jsx); aqui só se monta a
 * apresentação. `config` traz o que muda entre os setores: textos, chave da
 * busca e item ativo do menu.
 */
export default function PainelOperacionalDoSetor(props) {
  const {
    config,
    lojaInfo,
    usuarioNome = "",
    onNavigate,
    onFechar,
    nivelAcesso = "",
    navItems = [],
    listaTodos = [],
    colunas = {}, // { novos: [], preparo: [], prontos: [] }
    origemDe, haTxt, numeroPedido, itensDoSetor, metaSetor, setorPronto,
    setoresPresentes, // todos os setores do pedido (inclusive de outro setor): usado na mutação
    setoresPresentesSetor, // só os setores deste painel: usado para exibir os blocos do card
    bloqueadoPorPagamento,
    onBaixarEntregue, onMarcarSetorPronto, onIniciarPreparo,
    context, podeCancelarPedido = false, cancelarPedido, imprimirTicketOperacional,
  } = props;
  const [busca, setBusca] = useBuscaPersistida(config.chaveBusca);
  const [view, setView] = useState("kanban");
  const { destacadoId, destacadoRef } = usePedidoDestacado();

  // Ação do card conforme a fase: devolve dado cru (acao / mensagemRodape),
  // quem estiliza é o OrderCard.
  const acaoPara = (pedido, variante, setoresNoPedido) => {
    if (variante === "novo") {
      return { acao: { l: "Aceitar para preparação", fn: () => onIniciarPreparo(pedido.id) } };
    }
    if (variante === "preparo") {
      const todos = setoresPresentes(pedido);
      const setorTerminou = setoresNoPedido.length > 0 && setoresNoPedido.every((s) => setorPronto(pedido, s));
      const aguardandoOutroSetor = setorTerminou && todos.length > setoresNoPedido.length;
      if (aguardandoOutroSetor) {
        // Nomes dos outros setores do pedido que ainda não terminaram.
        const setoresAguardando = todos
          .filter((s) => !setoresNoPedido.includes(s) && !setorPronto(pedido, s))
          .map((s) => metaSetor(s)?.label)
          .filter(Boolean);
        return { mensagemRodape: config.mensagemAguardandoOutroSetor, setoresAguardando };
      }
      return {}; // a ação real é por setor, dentro do card
    }
    // pronto
    if (bloqueadoPorPagamento(pedido)) return { acao: { l: "Aguardando pagamento", fn: null, disabled: true } };
    return { acao: { l: "Baixa / entregue", fn: () => onBaixarEntregue(pedido.id) } };
  };

  const termo = busca.trim();
  const combinaComBusca = (pedido) => pedidoCombinaBuscaCompleta(pedido, termo);
  const filtrar = (lista) => (lista || []).filter(combinaComBusca);
  const colunasFiltradas = { novos: filtrar(colunas.novos), preparo: filtrar(colunas.preparo), prontos: filtrar(colunas.prontos) };
  const listaFiltrada = listaTodos.filter(combinaComBusca);

  const contagemTexto = textoContagemDePedidos({ termo, filtrados: listaFiltrada.length, total: listaTodos.length });

  const renderizarCard = (pedido, variante) => {
    const setoresNoPedido = setoresPresentesSetor(pedido);
    const { acao, mensagemRodape, setoresAguardando } = acaoPara(pedido, variante, setoresNoPedido);
    const destacado = pedido.id === destacadoId;
    return (
      <OrderCard
        key={pedido.id}
        cardRef={destacado ? destacadoRef : undefined}
        destacado={destacado}
        o={pedido}
        variante={variante}
        setoresNoPedido={setoresNoPedido}
        acao={acao}
        mensagemRodape={mensagemRodape}
        setoresAguardando={setoresAguardando}
        origemDe={origemDe}
        haTxt={haTxt}
        numeroPedido={numeroPedido}
        itensDoSetor={itensDoSetor}
        metaSetor={metaSetor}
        setorPronto={setorPronto}
        onMarcarPronto={(setor) => onMarcarSetorPronto(pedido.id, setor, setoresPresentes(pedido))}
        context={context}
        podeCancelar={podeCancelarPedido}
        onCancelar={cancelarPedido}
        onImprimir={imprimirTicketOperacional}
      />
    );
  };

  return (
    <div
      className="min-h-[100dvh] w-full pb-28"
      style={{ background: "var(--pp-bg)", paddingTop: "env(safe-area-inset-top)" }}
    >
      <div
        className="mx-auto max-w-[1600px] px-4 pb-6 pt-6 md:px-6 md:pt-10 lg:px-10"
      >
        <OrdersHeader titulo={config.titulo} usuarioNome={usuarioNome} lojaInfo={lojaInfo} onFechar={onFechar} nivelAcesso={nivelAcesso} />

        <div className="mt-6">
          <OrdersSummary novos={colunas.novos?.length || 0} preparo={colunas.preparo?.length || 0} prontos={colunas.prontos?.length || 0} />
        </div>

        <section aria-label={config.tituloFluxo} className={CLASSE_SECAO_OPERACIONAL}>
          <CabecalhoDoFluxo titulo={config.tituloFluxo} contagem={contagemTexto}>
            <OrdersViewToggle view={view} onChange={setView} />
          </CabecalhoDoFluxo>
          <OrdersBusca valor={busca} onChange={setBusca} />

          {view === "kanban" && (
            <OrdersKanban dataColunas={colunasFiltradas} renderCard={renderizarCard} colunasConfig={COLUNAS_DO_SETOR} />
          )}
          {view !== "kanban" && (
            <OrdersList
              pedidos={listaFiltrada}
              deriveVariant={variantePorStatus}
              renderCard={renderizarCard}
              acaoPrincipal={(pedido) => acaoPara(pedido, variantePorStatus(pedido), setoresPresentesSetor(pedido)).acao}
              origemDe={origemDe}
              haTxt={haTxt}
              numeroPedido={numeroPedido}
              setoresPresentes={setoresPresentesSetor}
              metaSetor={metaSetor}
              itensDoSetor={itensDoSetor}
              context={context}
              podeCancelar={podeCancelarPedido}
              onCancelar={cancelarPedido}
              onImprimir={imprimirTicketOperacional}
              vazioTitulo={config.vazioDaLista}
            />
          )}
        </section>
      </div>

      <OperationalBottomNav items={navItems} active={config.menuAtivo} onNavigate={onNavigate} />
    </div>
  );
}
