// Tela cheia do tablet de mesa: vitrine de produtos, ofertas, carrinho,
// acompanhamento da conta e seleção da mesa. Toda a regra de negócio vive em
// ./tabletLogica.js; aqui ficam estado, efeitos e a montagem da tela.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Clock, Gift, SearchX, Star, Tag, Wallet } from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import TabletCartPanel from "../components/tablet/TabletCartPanel";
import { TabletCategorySidebar, TabletCategoryStrip } from "../components/tablet/TabletCategoryNav";
import TabletMenuHeader from "../components/tablet/TabletMenuHeader";
import TabletMobileCartBar from "../components/tablet/TabletMobileCartBar";
import TabletOrderTrackingDrawer from "../components/tablet/TabletOrderTrackingDrawer";
import TabletProductCard from "../components/tablet/TabletProductCard";
import TabletTableAccess from "../components/tablet/TabletTableAccess";
import { obterDeviceIdEstavel } from "../lib/accessControl/deviceInfo.js";
import { infoAparelhoAtual } from "../lib/deviceLifecycle";
import { formatCurrency } from "../lib/formatCurrency.js";
import { temFoto } from "../lib/fallbackImage.js";
import { pontosPor } from "../lib/fidelidade";
import { rotuloNumeroPedido } from "../lib/numeroPedido";
import { registrarDispositivo } from "../lib/supabase";
import { isValidCommand } from "./comanda";
import { ProdutoModal } from "./ProdutoModal";
import { entrarTelaCheia, sairTelaCheia } from "./telaCheia";
import {
  agruparPorComanda,
  etapaMaisAvancada,
  iconeCategoria,
  melhorPromocaoDoProduto,
  mesasComPedidoEmAberto,
  mesasEmUsoPorOutros,
  montarCombos,
  nomesDeCategoriaPorId,
  produtoPersonalizavel,
  produtosEmDestaque,
  situacaoDaConta,
  validadeDaOferta,
  noCarrinhoDoProduto,
} from "./tabletLogica";

// A mesa do tablet não é mais gravada no aparelho (ver efeito de limpeza abaixo).
const FOLGA_DO_TITULO_PX = 60;
const TEMPO_DA_ROLAGEM_MS = 900;
// Produto que não está à venda hoje não ocupa o lugar de destaque.
const aVendaHoje = (item) => item.disponivelHoje !== false;
const GRADE_DE_PRODUTOS =
  "grid grid-cols-1 gap-4 lg:gap-4 lg:[grid-template-columns:repeat(auto-fill,minmax(360px,1fr))]";

function iconeDaOferta(promo) {
  if (promo.tipo === "combo") return Gift;
  if (promo.tipo === "horario") return Clock;
  if (promo.tipo === "destaque") return Star;
  if (promo.tipo === "valor") return Wallet;
  return Tag;
}

// Faixa horizontal "Ofertas de hoje".
function FaixaDeOfertas({ promocoes, resumoDesconto, aoClicar }) {
  return (
    <div className="mb-5">
      <p className="mb-2 flex items-center gap-1.5 text-base font-semibold text-[var(--client-text-primary)]">
        <Tag aria-hidden="true" size={18} className="text-[var(--client-offer)]" /> Ofertas de hoje
      </p>
      <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
        {promocoes.map((promo) => {
          const Icone = iconeDaOferta(promo);
          const validade = validadeDaOferta(promo);
          return (
            <button
              key={promo.id}
              type="button"
              onClick={() => aoClicar(promo)}
              className="group flex min-w-[210px] max-w-[min(20rem,85vw)] shrink-0 items-center gap-3 rounded-xl border border-[var(--client-offer-border)] bg-[var(--client-offer-soft)] px-3.5 py-3 text-left transition active:scale-[0.97] hover:brightness-95"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--client-offer)] text-[var(--client-info)]">
                <Icone aria-hidden="true" size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="pp-cabe text-sm font-semibold text-[var(--client-text-primary)]">{promo.nome}</p>
                <p className="pp-cabe text-xs font-semibold text-[var(--client-offer-hover)]">{resumoDesconto(promo)}</p>
                {validade && (
                  <p className="pp-cabe text-xs font-semibold text-[var(--client-text-muted)]">{validade}</p>
                )}
              </div>
              <ChevronRight
                aria-hidden="true"
                size={16}
                className="shrink-0 text-[var(--client-text-muted)] transition group-hover:translate-x-0.5"
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Cartões de combo (pacote de preço fechado, adiciona todos os produtos de uma vez).
const SecaoDeCombos = ({ combos, referencia, aoAdicionar }) => (
  <div ref={referencia} className="mb-5 grid gap-3 scroll-mt-4 sm:grid-cols-2 lg:grid-cols-3">
    {combos.map((combo) => (
      <div
        key={combo.promo.id}
        className="flex flex-col rounded-xl border border-[var(--client-offer-border)] bg-[var(--client-offer-soft)] p-4"
      >
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--client-offer)] text-[var(--client-info)]">
            <Gift aria-hidden="true" size={17} />
          </span>
          <div className="min-w-0">
            <p className="pp-cabe text-sm font-semibold text-[var(--client-text-primary)]">{combo.promo.nome}</p>
            <p className="text-xs font-semibold text-[var(--client-offer-hover)]">Combo</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-[var(--client-text-secondary)]">
          {combo.itens.map((it) => it.name).join(" + ")}
        </p>
        <div className="mt-2 flex items-end justify-between">
          <div className="leading-none">
            {combo.precoCombo < combo.somaOriginal && (
              <p className="text-xs font-semibold text-[var(--client-text-muted)] line-through">
                {formatCurrency(combo.somaOriginal)}
              </p>
            )}
            <p className="text-lg font-semibold text-[var(--client-offer-hover)]">{formatCurrency(combo.precoCombo)}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => aoAdicionar(combo)}
          className="mt-3 flex h-11 w-full items-center justify-center rounded-xl btn-petroleo text-sm font-semibold text-white transition active:scale-95"
        >
          Adicionar combo
        </button>
      </div>
    ))}
  </div>
);

function VitrineVazia() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <SearchX aria-hidden="true" size={44} className="text-[var(--client-text-muted)]" />
      <p className="text-base font-semibold text-[var(--client-text-primary)]">Nenhum produto encontrado</p>
      <p className="text-sm text-[var(--client-text-muted)]">Chame um atendente para ajudar com o seu pedido</p>
    </div>
  );
}

function CabecalhoDaSecao({ titulo, quantidade }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <h2 className="min-w-0 text-xl font-semibold text-[var(--client-text-primary)]">
        {titulo}
      </h2>
      <span className="shrink-0 text-xs font-semibold text-[var(--client-text-muted)]">
        {quantidade} {quantidade === 1 ? "item" : "itens"}
      </span>
    </div>
  );
}

// Seções da vitrine: "Destaques da casa" (se houver) e uma por categoria.
// Destaque é vitrine adicional: o produto continua na categoria de origem.
// Em telas <1024px é 1 produto por linha; de lg em diante vira grade
// auto-fill, porque o card horizontal precisa de bastante largura.
function VitrineDeProdutos({ itens, categoriasVisiveis, renderizarCard }) {
  const destaques = produtosEmDestaque(itens.filter(aVendaHoje));
  return (
    <div className="space-y-8">
      {destaques.length > 0 && (
        <section id="cat-Todos" data-cat-section="Todos" className="scroll-mt-4">
          <CabecalhoDaSecao titulo="Destaques da casa" quantidade={destaques.length} />
          <div className={GRADE_DE_PRODUTOS}>
            {destaques.map((item) => renderizarCard(item))}
          </div>
        </section>
      )}
      {categoriasVisiveis
        .filter((categoria) => categoria !== "Todos")
        .map((categoria) => {
          const daCategoria = itens.filter((i) => i.category === categoria);
          if (daCategoria.length === 0) return null;
          return (
            <section
              key={categoria}
              id={`cat-${categoria}`}
              data-cat-section={categoria}
              className="scroll-mt-4"
            >
              <CabecalhoDaSecao titulo={categoria} quantidade={daCategoria.length} />
              <div className={GRADE_DE_PRODUTOS}>{daCategoria.map((item) => renderizarCard(item))}</div>
            </section>
          );
        })}
    </div>
  );
}

export default function TabletCliente({
  promocoes = [],
  categoriasDb = [],
  economiaCart = 0,
  onAdicionarCombo = () => {},
  onRemoverComboItem = () => {},
  gruposOpcoes = [],
  opcoes = [],
  resumoDesconto,
  products,
  categories,
  filteredItems,
  setSelectedCategory,
  cart,
  tableNumber,
  setTableNumber,
  customerName,
  setCustomerName,
  commandCode,
  setCommandCode,
  addToCart,
  removeFromCart,
  addConfiguredToCart,
  subtotal,
  serviceFee,
  total,
  taxaPercentual = 10,
  handleSendOrder,
  requestBill,
  message,
  onAbrirScanner,
  currentTableOrders = [],
  currentTableCancelled = [],
  cancelarPedidoTablet = () => {},
  currentTableSubtotal = 0,
  currentTableTotal = 0,
  lojaInfo,
  mesas = [],
  dispositivos = [],
  orders = [],
  fidCaixa = null,
}) {
  const [verConta, setVerConta] = useState(false);
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);
  const [produtoDetalhe, setProdutoDetalhe] = useState(null);
  const [trocarMesaAberto, setTrocarMesaAberto] = useState(false);
  const [mesaManual, setMesaManual] = useState("");
  const [confirmarConta, setConfirmarConta] = useState(false);
  const [cancelandoPedido, setCancelandoPedido] = useState(null);
  const [enviandoPedido, setEnviandoPedido] = useState(false);
  const enviandoPedidoRef = useRef(false);
  const combosRef = useRef(null);
  const mesaComPedidoRef = useRef(null);

  // Categoria em destaque no menu lateral (scroll-spy): não filtra os produtos,
  // só indica qual grupo está visível enquanto o cliente rola.
  const [categoriaAtiva, setCategoriaAtiva] = useState("Todos");
  const areaRef = useRef(null);
  const travaDoToqueRef = useRef(0); // até quando ignorar a rolagem causada pelo próprio toque
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const acompanhar = () => {
      if (Date.now() < travaDoToqueRef.current) return;
      const secoes = Array.from(area.querySelectorAll("[data-cat-section]"));
      if (!secoes.length) return;
      const topo = area.getBoundingClientRect().top;
      const passaram = secoes.filter((secao) => secao.getBoundingClientRect().top - topo <= FOLGA_DO_TITULO_PX);
      // No fim da lista a última categoria nunca chega ao topo: vale ela.
      const noFim = area.scrollTop > 0 && area.scrollHeight - area.scrollTop - area.clientHeight <= 4;
      const atual = noFim ? secoes[secoes.length - 1] : passaram[passaram.length - 1] || secoes[0];
      setCategoriaAtiva(atual.getAttribute("data-cat-section"));
    };
    const quadro = requestAnimationFrame(acompanhar);
    area.addEventListener("scroll", acompanhar, { passive: true });
    return () => {
      cancelAnimationFrame(quadro);
      area.removeEventListener("scroll", acompanhar);
    };
  }, [filteredItems, categories]);

  function irParaCategoria(categoria) {
    travaDoToqueRef.current = Date.now() + TEMPO_DA_ROLAGEM_MS;
    setCategoriaAtiva(categoria);
    document.getElementById(`cat-${categoria}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Só aparecem no menu lateral as categorias com produto visível; "Todos"
  // (Destaques) só se houver produto realmente marcado como destaque.
  const temDestaquesReais = filteredItems.filter(aVendaHoje).some((i) => (i.isFeatured && i.showOnHome !== false) || i.badge);
  const categoriasVisiveis = categories.filter((c) =>
    c === "Todos" ? temDestaquesReais : filteredItems.some((i) => i.category === c),
  );
  // Vitrine da tela de acesso: destaque cadastrado e com imagem própria.
  const produtosDestaqueAcesso = useMemo(
    () =>
      filteredItems
        .filter((i) => i.isFeatured && i.showOnHome !== false && temFoto(i.imageUrl) && aVendaHoje(i))
        .sort((a, b) => (a.featuredOrder ?? 0) - (b.featuredOrder ?? 0))
        .slice(0, 6),
    [filteredItems],
  );

  // A mesa do tablet vive SÓ em memória (estado do app): nada vai para
  // localStorage/sessionStorage/IndexedDB, para que fechar e reabrir sempre
  // peça a mesa de novo. A chave de versões antigas é limpa ao entrar aqui.
  useEffect(() => {
    try {
      localStorage.removeItem("pp_tablet_mesa");
    } catch {
      /* localStorage indisponível */
    }
  }, []);

  // A associação inicial da mesa é fail-closed: só entra no atendimento depois
  // que app_dispositivo_registrar confirmar. Se a RPC falhar, o erro sobe até
  // TabletTableAccess, que mantém o usuário na seleção com a mensagem visível.
  const definirMesaTablet = async (numero) => {
    const { versao, standalone, plataforma } = infoAparelhoAtual();
    await registrarDispositivo({
      deviceId: obterDeviceIdEstavel(),
      versao,
      lojaId: lojaInfo?.id ?? null,
      plataforma,
      standalone,
      mesa: numero,
    });
    setTableNumber(String(numero));
    setTrocarMesaAberto(false);
  };

  const mesaSelecionada = mesas.find((m) => String(m.numero) === String(tableNumber)) || null;
  // Após o login, em qualquer aparelho, é obrigatório escolher a mesa.
  const precisaMesa = !(tableNumber && Number(tableNumber) > 0);

  const meuDeviceId = obterDeviceIdEstavel();
  const mesasOcupadas = useMemo(
    () => mesasEmUsoPorOutros(dispositivos, meuDeviceId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dispositivos, meuDeviceId],
  );
  const mesasComPedidoAberto = useMemo(() => mesasComPedidoEmAberto(orders), [orders]);

  // Sai da tela cheia ao desmontar o tablet.
  useEffect(() => () => sairTelaCheia(), []);
  // Modo quiosque: esconde o selo "Versão" do topo enquanto o tablet está aberto.
  useEffect(() => {
    document.body.dataset.ppKiosk = "1";
    window.dispatchEvent(new Event("pp-kiosk-change"));
    return () => {
      delete document.body.dataset.ppKiosk;
      window.dispatchEvent(new Event("pp-kiosk-change"));
    };
  }, []);
  // Trava a rolagem da página atrás do overlay (no celular o fundo rolava e
  // deixava uma área vazia fora da tela fixa).
  useEffect(() => {
    const overflowHtml = document.documentElement.style.overflow;
    const overflowBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = overflowHtml;
      document.body.style.overflow = overflowBody;
    };
  }, []);
  // Mantém SEMPRE em tela cheia: a cada interação, se saiu (ESC/botão), reativa.
  // No iOS a API não existe (no-op); lá vale usar o app na Tela de Início.
  useEffect(() => {
    const reativar = () => {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) entrarTelaCheia();
    };
    window.addEventListener("pointerdown", reativar);
    window.addEventListener("keydown", reativar);
    return () => {
      window.removeEventListener("pointerdown", reativar);
      window.removeEventListener("keydown", reativar);
    };
  }, []);
  // Ao QUITAR a conta (a mesma mesa que tinha pedidos em aberto zera e não há
  // cancelados a exibir), volta ao início para o próximo cliente: limpa
  // comanda e cliente e fecha a conta, mantendo a mesa fixa do tablet.
  useEffect(() => {
    if (currentTableOrders.length > 0) {
      mesaComPedidoRef.current = tableNumber;
    } else if (
      mesaComPedidoRef.current &&
      mesaComPedidoRef.current === tableNumber &&
      currentTableCancelled.length === 0
    ) {
      mesaComPedidoRef.current = null;
      setCommandCode("");
      setCustomerName("");
      setVerConta(false);
      setCarrinhoAberto(false);
    }
  }, [currentTableOrders.length, currentTableCancelled.length, tableNumber]);

  const totalCartItems = cart.reduce((soma, i) => soma + i.quantity, 0);
  const comandaValida = isValidCommand(commandCode);
  const temPedidoNaMesa = currentTableOrders.length > 0 && currentTableTotal > 0;
  // Só a mesa é obrigatória; o nome do cliente é opcional.
  const dadosCompletos = tableNumber && Number(tableNumber) > 0;
  const podeEscanear = cart.length > 0 && dadosCompletos;
  // Fechar a conta exige pedido na mesa e todos entregues; reenviar é possível
  // quando a conta já foi solicitada (caixa fechado/perdido).
  const podeFecharConta = currentTableOrders.length > 0 && currentTableOrders.every((o) => o.status === "delivered");
  const contaSolicitada = currentTableOrders.length > 0 && currentTableOrders.some((o) => o.paymentStatus === "requested");
  const temConta = currentTableOrders.length > 0 || currentTableCancelled.length > 0;
  const porComanda = agruparPorComanda(currentTableOrders);
  const { status: statusConta, tom: tomConta } = situacaoDaConta(currentTableOrders);
  const etapaConta = etapaMaisAvancada(currentTableOrders);

  // Promoções do tablet já chegam filtradas (loja + ativa + vigente).
  const nomePorIdCategoria = nomesDeCategoriaPorId(categoriasDb);
  const combos = montarCombos(promocoes, products);
  const abrirProduto = (item) => {
    const promo = melhorPromocaoDoProduto(item, promocoes, nomePorIdCategoria);
    setProdutoDetalhe(
      promo
        ? { ...item, price: promo.preco, precoOriginal: promo.original, economiaUnit: promo.original - promo.preco }
        : item,
    );
  };
  // Combo rola até os cartões; oferta de categoria filtra por ela; senão limpa o filtro.
  const aoClicarOferta = (promo) => {
    if (promo.tipo === "combo") {
      combosRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const nomeCategoria = promo.categoriaId != null ? nomePorIdCategoria[promo.categoriaId] : null;
    if (nomeCategoria && (categories || []).includes(nomeCategoria)) {
      setSelectedCategory(nomeCategoria);
      return;
    }
    setSelectedCategory("Todos");
  };
  const renderizarCard = (item) => (
    <TabletProductCard
      key={item.id}
      item={item}
      promo={melhorPromocaoDoProduto(item, promocoes, nomePorIdCategoria)}
      etiqueta={(item.isFeatured && (item.featuredLabel || "Destaque")) || item.badge}
      noCarrinho={noCarrinhoDoProduto(cart, item.id)}
      indisponivel={item.disponivelHoje === false}
      personalizavel={produtoPersonalizavel(item, gruposOpcoes)}
      onAbrir={abrirProduto}
      onRemover={removeFromCart}
    />
  );

  // Envio: trava duplo clique/toque e expõe o estado de carregamento. O
  // handleSendOrder valida tudo e só limpa o carrinho se der certo; aqui só
  // cuidamos do feedback e de abrir o acompanhamento quando o pedido é aceito.
  async function enviarPedidoTablet() {
    if (enviandoPedidoRef.current || cart.length === 0) return;
    enviandoPedidoRef.current = true;
    setEnviandoPedido(true);
    const sucesso = await handleSendOrder();
    enviandoPedidoRef.current = false;
    setEnviandoPedido(false);
    if (sucesso) {
      setCarrinhoAberto(false);
      setVerConta(true);
    }
  }

  // O painel do carrinho aparece fixo (desktop) e na gaveta (celular).
  const propsDoCarrinho = {
    cart,
    subtotal,
    serviceFee,
    total,
    taxaPercentual,
    economiaCart,
    message,
    mesaSelecionada,
    tableNumber,
    dadosCompletos,
    onTrocarMesa: () => setTrocarMesaAberto(true),
    customerName,
    setCustomerName,
    commandCode,
    comandaValida,
    onAbrirScanner,
    podeEscanear,
    addToCart,
    removeFromCart,
    onRemoverComboItem,
    onEnviar: enviarPedidoTablet,
    enviando: enviandoPedido,
    podeFecharConta,
    contaSolicitada,
    onFecharConta: () => setConfirmarConta(true),
    temPedidoNaMesa,
    lojaInfo,
    pontosGanhar: fidCaixaPontos(fidCaixa, total),
    orderStage: etapaConta,
    hasActiveOrder: temPedidoNaMesa,
    statusConta,
    tomConta,
  };
  const pontosDaConta = fidCaixaPontos(fidCaixa, currentTableTotal);

  return (
    <div
      data-theme="light"
      className="tema-claro-area fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--client-background)]"
      style={{
        height: "100dvh",
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
      }}
    >
      <TabletMenuHeader
        lojaInfo={lojaInfo}
        mesaAtual={mesaSelecionada}
        tableNumber={tableNumber}
        dadosCompletos={dadosCompletos}
        temConta={temConta}
        statusConta={statusConta}
        tomConta={tomConta}
        onAbrirConta={() => setVerConta(true)}
        totalCartItems={totalCartItems}
        onAbrirCarrinhoMobile={() => setCarrinhoAberto(true)}
      />

      {/* Corpo: categorias, vitrine e carrinho */}
      <div className="flex flex-1 overflow-hidden">
        <TabletCategorySidebar
          categorias={categoriasVisiveis}
          categoriaAtiva={categoriaAtiva}
          onSelecionar={irParaCategoria}
          iconeCategoria={iconeCategoria}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TabletCategoryStrip
            categorias={categoriasVisiveis}
            categoriaAtiva={categoriaAtiva}
            onSelecionar={irParaCategoria}
            iconeCategoria={iconeCategoria}
          />

          <div ref={areaRef} className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
            {promocoes.length > 0 && (
              <FaixaDeOfertas promocoes={promocoes} resumoDesconto={resumoDesconto} aoClicar={aoClicarOferta} />
            )}
            {combos.length > 0 && (
              <SecaoDeCombos combos={combos} referencia={combosRef} aoAdicionar={onAdicionarCombo} />
            )}
            {filteredItems.length === 0 && combos.length === 0 ? (
              <VitrineVazia />
            ) : (
              <VitrineDeProdutos
                itens={filteredItems}
                categoriasVisiveis={categoriasVisiveis}
                renderizarCard={renderizarCard}
              />
            )}
          </div>
        </main>

        {/* Carrinho fixo (desktop e tablet na horizontal) */}
        <aside className="hidden w-[340px] shrink-0 flex-col border-l border-[var(--client-border)] lg:flex xl:w-[360px]">
          <TabletCartPanel {...propsDoCarrinho} onAbrirAcompanhamento={() => setVerConta(true)} />
        </aside>
      </div>

      {/* Barra do carrinho (tablet na vertical e celular) */}
      <TabletMobileCartBar
        totalCartItems={totalCartItems}
        total={total}
        onAbrir={() => setCarrinhoAberto(true)}
      />

      {/* Gaveta do carrinho (tablet na vertical e celular) */}
      {carrinhoAberto && (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-[rgba(1,46,70,0.45)] sm:items-center sm:p-4 lg:hidden"
          onClick={() => setCarrinhoAberto(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[92dvh] max-h-[92dvh] w-full sm:h-auto flex-col overflow-hidden rounded-t-xl sm:max-w-lg sm:rounded-xl"
          >
            <TabletCartPanel
              {...propsDoCarrinho}
              onAbrirAcompanhamento={() => {
                setCarrinhoAberto(false);
                setVerConta(true);
              }}
              onFechar={() => setCarrinhoAberto(false)}
            />
          </div>
        </div>
      )}

      {/* Acompanhamento dos pedidos e conta da mesa */}
      {verConta && (
        <TabletOrderTrackingDrawer
          tableNumber={tableNumber}
          porComanda={porComanda}
          currentTableCancelled={currentTableCancelled}
          currentTableSubtotal={currentTableSubtotal}
          currentTableTotal={currentTableTotal}
          taxaPercentual={taxaPercentual}
          podeFecharConta={podeFecharConta}
          contaSolicitada={contaSolicitada}
          orderStage={etapaConta}
          statusConta={statusConta}
          tomConta={tomConta}
          pontosConta={pontosDaConta}
          onSolicitarFechamento={() => {
            setVerConta(false);
            setConfirmarConta(true);
          }}
          onCancelarPedido={(pedido) => setCancelandoPedido(pedido)}
          onFechar={() => setVerConta(false)}
        />
      )}

      {/* Detalhes e personalização do produto */}
      {produtoDetalhe && (
        <ProdutoModal
          produto={produtoDetalhe}
          grupos={gruposOpcoes}
          opcoes={opcoes}
          onFechar={() => setProdutoDetalhe(null)}
          onAdicionar={(itemConfigurado) => {
            addConfiguredToCart(itemConfigurado);
            setProdutoDetalhe(null);
          }}
        />
      )}

      {/* Confirmação do envio da conta ao caixa */}
      {confirmarConta && (
        <ConfirmModal
          perigo={false}
          tema="claro"
          textoCancelar="Voltar"
          titulo={contaSolicitada ? "Reenviar conta ao caixa?" : "Enviar conta ao caixa?"}
          mensagem={
            contaSolicitada
              ? "A conta desta mesa já foi enviada. Deseja reenviar a solicitação ao caixa (ex.: caso o caixa tenha fechado)?"
              : "A conta será enviada ao caixa para conferência e fechamento. Deseja confirmar o envio?"
          }
          confirmar={contaSolicitada ? "Sim, reenviar" : "Sim, enviar ao caixa"}
          onConfirmar={() => {
            setConfirmarConta(false);
            requestBill();
          }}
          onCancelar={() => setConfirmarConta(false)}
        />
      )}

      {/* Confirmação do cancelamento de pedido pelo cliente */}
      {cancelandoPedido && (
        <ConfirmModal
          perigo={true}
          tema="claro"
          textoCancelar="Voltar"
          titulo="Cancelar este pedido?"
          mensagem={`Deseja cancelar o ${rotuloNumeroPedido(cancelandoPedido)}? Isso só é possível enquanto o pedido está na fila ou em preparo.`}
          confirmar="Sim, cancelar pedido"
          onConfirmar={() => {
            cancelarPedidoTablet(cancelandoPedido.id);
            setCancelandoPedido(null);
          }}
          onCancelar={() => setCancelandoPedido(null)}
        />
      )}

      {/* Seleção da mesa: obrigatória após o login, ou ao trocar de mesa */}
      {(precisaMesa || trocarMesaAberto) && (
        <TabletTableAccess
          lojaInfo={lojaInfo}
          mesas={mesas}
          mesasOcupadasPorDispositivo={mesasOcupadas}
          mesasComPedidoAberto={mesasComPedidoAberto}
          tableNumber={tableNumber}
          podeFechar={!precisaMesa}
          onFechar={() => setTrocarMesaAberto(false)}
          onConfirmar={definirMesaTablet}
          produtosDestaque={produtosDestaqueAcesso}
          mesaManual={mesaManual}
          setMesaManual={setMesaManual}
        />
      )}
    </div>
  );
}

// Pontos de fidelidade projetados sobre um valor (0 se o programa estiver
// inativo). Usa a mesma regra do caixa e do smartphone, em tempo real.
function fidCaixaPontos(fidCaixa, valor) {
  const valorPorPonto = Number(fidCaixa?.valorPorPonto) || 0;
  const ativo = !!fidCaixa?.ativo && valorPorPonto > 0;
  return ativo ? pontosPor(valor, valorPorPonto) : 0;
}
