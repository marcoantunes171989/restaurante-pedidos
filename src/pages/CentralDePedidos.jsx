import { cloneElement, useState } from "react";
import OperationalBottomNav from "../components/OperationalBottomNav";
import OrdersHeader from "../components/orders/OrdersHeader";
import OrdersSummary from "../components/orders/OrdersSummary";
import OrdersViewToggle from "../components/orders/OrdersViewToggle";
import OrdersKanban from "../components/orders/OrdersKanban";
import OrdersList from "../components/orders/OrdersList";
import OrderCard from "../components/orders/OrderCard";
import OrdersBusca from "../components/orders/OrdersBusca";
import { useBuscaPersistida } from "../lib/useBuscaPersistida";
import { pedidoCombinaBuscaCompleta } from "../lib/buscaPedido";
import { usePedidoDestacado } from "../lib/usePedidoDestacado";
import { CLASSE_SECAO_OPERACIONAL, variantePorStatus, textoContagemDePedidos } from "./operacionalComum";

/**
 * Pedidos (/operacional/pedidos), em tema claro. Os dados e as ações
 * (aceitar, entregar, mudar status) chegam prontos de OperacaoMobileView
 * (src/App.jsx); aqui só se monta a apresentação.
 */
export default function CentralDePedidos({
  usuarioNome = "",
  lojaInfo,
  onFechar,
  navItems = [],
  onNavigate,
  nivelAcesso = "",
  colunas = {}, // { novos: [], preparo: [], prontos: [] }
  listaTodos = [],
  origemDe, haTxt, numeroPedido, setoresPresentes, itensDoSetor, metaSetor,
  acaoPrincipal,
  podeCancelarPedido = false, cancelarPedido, imprimirTicketOperacional,
  blocoIfood,
}) {
  const [busca, setBusca] = useBuscaPersistida("pedidos");
  const [view, setView] = useState("kanban"); // sem persistência: o projeto não tem um padrão para isso
  const { destacadoId, destacadoRef } = usePedidoDestacado();

  // Busca completa (lib/buscaPedido): número, tipo, pagamento, cliente, telefone, itens, valor...
  const termo = busca.trim();
  const combinaComBusca = (pedido) => pedidoCombinaBuscaCompleta(pedido, termo);
  const colunasFiltradas = {
    novos: (colunas.novos || []).filter(combinaComBusca),
    preparo: (colunas.preparo || []).filter(combinaComBusca),
    prontos: (colunas.prontos || []).filter(combinaComBusca),
  };
  const listaFiltrada = listaTodos.filter(combinaComBusca);

  const renderizarCard = (pedido, variante) => {
    const destacado = pedido.id === destacadoId;
    return (
      <OrderCard
        key={pedido.id}
        cardRef={destacado ? destacadoRef : undefined}
        destacado={destacado}
        o={pedido}
        variante={variante}
        setoresNoPedido={setoresPresentes(pedido)}
        acao={acaoPrincipal(pedido)}
        origemDe={origemDe}
        haTxt={haTxt}
        numeroPedido={numeroPedido}
        itensDoSetor={itensDoSetor}
        metaSetor={metaSetor}
        context="orders"
        podeCancelar={podeCancelarPedido}
        onCancelar={cancelarPedido}
        onImprimir={imprimirTicketOperacional}
      />
    );
  };

  return (
    <div className="min-h-[100dvh] w-full pb-28" style={{ background: "var(--pp-bg)", paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto max-w-[1600px] px-4 pb-6 pt-6 md:px-6 md:pt-10 lg:px-10">
        <OrdersHeader titulo="Pedidos" usuarioNome={usuarioNome} lojaInfo={lojaInfo} onFechar={onFechar} nivelAcesso={nivelAcesso} />

        <div className="mt-6">
          <OrdersSummary
            novos={colunas.novos?.length || 0}
            preparo={colunas.preparo?.length || 0}
            prontos={colunas.prontos?.length || 0}
          />
        </div>

        <section aria-label="Fluxo de pedidos" className={CLASSE_SECAO_OPERACIONAL}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--pp-text)] md:text-xl">Fluxo de pedidos</h2>
              <p className="text-xs text-[var(--pp-text-muted)]">
                {textoContagemDePedidos({ termo, filtrados: listaFiltrada.length, total: listaTodos.length })}
              </p>
            </div>
            <OrdersViewToggle view={view} onChange={setView} />
          </div>
          <OrdersBusca valor={busca} onChange={setBusca} />
          {blocoIfood && cloneElement(blocoIfood, { busca })}

          {view === "kanban" ? (
            <OrdersKanban dataColunas={colunasFiltradas} renderCard={renderizarCard} />
          ) : (
            <OrdersList
              pedidos={listaFiltrada}
              deriveVariant={variantePorStatus}
              renderCard={renderizarCard}
              acaoPrincipal={acaoPrincipal}
              origemDe={origemDe}
              haTxt={haTxt}
              numeroPedido={numeroPedido}
              setoresPresentes={setoresPresentes}
              metaSetor={metaSetor}
              itensDoSetor={itensDoSetor}
              context="orders"
              podeCancelar={podeCancelarPedido}
              onCancelar={cancelarPedido}
              onImprimir={imprimirTicketOperacional}
              vazioTitulo="Nenhum pedido ativo."
            />
          )}
        </section>
      </div>

      <OperationalBottomNav items={navItems} active="pedidos" onNavigate={onNavigate} />
    </div>
  );
}
