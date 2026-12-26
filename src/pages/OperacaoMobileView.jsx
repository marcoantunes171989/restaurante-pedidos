import { useMemo, useState } from "react";
import { Bell, Bike, CalendarCheck, CheckCircle2, ChefHat, ClipboardList, Clock, CreditCard, Hourglass, Receipt, TrendingUp, Utensils, Wallet, Wine } from "lucide-react";
import CentralDePedidos from "./CentralDePedidos";
import OpEntregas from "./operacional/OpEntregas";
import OperationalBottomNav from "../components/OperationalBottomNav";
import { OperationalBrandLogo } from "../components/BrandLogo";
import preguicoso from "../components/preguicoso.jsx";
import BlocoDoIfood from "../components/ifood/BlocoDoIfood.jsx";
import { useParametrosCaixa } from "../hooks/useParametrosCaixa";
import { supabase } from "../lib/supabase";
import { formatCurrency } from "../lib/formatCurrency.js";
import { formatarDuracaoMin } from "../lib/duracaoMin.js";
import { OP_MODULOS, OP_MODULO_ENTREGAS } from "../lib/modulosOperacionais.js";
import { numeroPedidoDigitos } from "../lib/numeroPedido";
import { taxaDaMesa, totalDoPedido } from "../lib/parametrosCaixa";
import { abrirCupomTermico, htmlPedidoProducao } from "./pdv/pdvCuponsTermicos";
import { somaDosItens } from "../lib/valorDoItem.js";

// Telas de cada módulo: baixadas só no primeiro uso.
const CentralDoCaixa = preguicoso(() => import("./CentralDoCaixa"));
const CentralDaCozinha = preguicoso(() => import("./CentralDaCozinha"));
const CentralDoBar = preguicoso(() => import("./CentralDoBar"));
const OperationalCentral = preguicoso(() => import("./OperationalCentral"));

const PERMS_PADRAO = { pedidos: true, cozinha: true, bar: true, caixa: true, total: true };
const ICONE_MODULO = { pedidos: ClipboardList, cozinha: ChefHat, bar: Wine, caixa: CreditCard, entregas: Bike };
const COR_MODULO = { pedidos: "#F38525", cozinha: "#f38525", bar: "#012E46", caixa: "#16a34a", entregas: "#012E46" };
const TITULO_ABA = { central: "Central Operacional", pedidos: "Pedidos", cozinha: "Cozinha", bar: "Bar", entregas: "Entregas" };

// ── Regras puras sobre pedidos e setores ────────────────────────────────────────────────

const dataBR = (iso) => new Date(iso).toLocaleDateString("pt-BR");
const hojeBR = () => new Date().toLocaleDateString("pt-BR");
const criadoEm = (o) => new Date(o.createdAtISO || 0);
const maisAntigoPrimeiro = (a, b) => criadoEm(a) - criadoEm(b);
const somar = (lista, valorDe) => lista.reduce((s, x) => s + valorDe(x), 0);

const ehExterno = (o) => o.table === "Externo" || /^EXT-/.test(o.command || "");
const bloqueadoPorPagamento = (o) => ehExterno(o) && o.paymentStatus !== "paid";

// Origem: iFood (migration 345), WhatsApp (pedido feito na conversa, migration 247), Delivery (externo) ou Mesa / QR.
function origemDe(o) {
  if (o.origem === "ifood") return { l: "iFood", ic: "🛍️" };
  if (o.origem === "whatsapp") return { l: "WhatsApp", ic: "💬" };
  if (ehExterno(o)) return { l: "Delivery", ic: "🛵" };
  return { l: "Mesa / QR", ic: "🍽️" };
}

const barLike = (nome) => /bar|bebida|drink/i.test(nome);
const iconeSetor = (nome) => (barLike(nome) ? "🍹" : /sobremesa|doce|sweet|confeit/i.test(nome) ? "🍰" : "👨‍🍳");
const metaSetor = (nome) => ({ label: nome, ic: iconeSetor(nome) });
const normSetor = (s) => String(s || "").trim().toLowerCase();

// Nomes sem repetição (ignorando caixa e espaços), na ordem em que aparecem.
function nomesUnicos(setoresLista) {
  const vistos = new Set();
  const nomes = [];
  setoresLista.forEach((s) => {
    const chave = normSetor(s.nome);
    if (chave && !vistos.has(chave)) { vistos.add(chave); nomes.push(s.nome); }
  });
  return nomes;
}

// Setor de um item sem vínculo cadastrado: heurística pela categoria do produto.
function setorPelaCategoria(categoria) {
  if (/bebida|drink|suco|refri/i.test(categoria)) return "Bar";
  if (/sobremesa|doce|bolo|sweet/i.test(categoria)) return "Sobremesa";
  return "Cozinha";
}

const minutosDesde = (o) => (o.createdAtISO ? Math.max(0, Math.floor((Date.now() - new Date(o.createdAtISO).getTime()) / 60000)) : null);
function haTxt(o) {
  const m = minutosDesde(o);
  if (m == null) return "";
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  return `há ${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

// Telefone mascarado: oculta tudo menos os 4 últimos dígitos (privacidade na operação).
function telMascarado(t) {
  const d = String(t || "").replace(/\D/g, "");
  return d.length >= 4 ? `****-${d.slice(-4)}` : "";
}

// Botão principal do cartão do pedido, conforme a etapa.
function montarAcaoPrincipal(o, { updateOrderStatus, marcarEntregue }) {
  if (o.status === "received") return { l: "Aceitar", fn: () => updateOrderStatus(o.id, "preparing"), c: "bg-[#F38525] text-[#182230]" };
  if (o.status === "preparing") return { l: "Marcar pronto", fn: () => updateOrderStatus(o.id, "ready"), c: "bg-[#16A34A] text-white" };
  if (o.status !== "ready") return null;
  if (bloqueadoPorPagamento(o)) {
    return { l: o.origem === "ifood" ? "Despache pelo Caixa" : "🔒 Aguardando pagamento", fn: null, c: "bg-[#F3F4F6] text-[#98A2B3]", disabled: true };
  }
  return { l: "Entregue", fn: () => marcarEntregue(o.id), c: "bg-[#012E46] text-white" };
}

// Número curto do pedido: o da loja (servidor, migration 247); pedido antigo sem número usa a contagem do dia.
function numerarPedidos(orders) {
  const porDia = {};
  const mapa = {};
  orders.filter((o) => o.createdAtISO)
    .sort((a, b) => new Date(a.createdAtISO) - new Date(b.createdAtISO))
    .forEach((o) => {
      const dia = dataBR(o.createdAtISO);
      porDia[dia] = (porDia[dia] || 0) + 1;
      mapa[o.id] = Number(o.numero) > 0 ? Number(o.numero) : porDia[dia];
    });
  return mapa;
}

// Soma dos itens, sem taxas.
const subtotalDoPedido = (order) => somaDosItens(order.items);

const rotuloAcesso = (perms, liberados) => (perms.total ? "Acesso total" : (liberados.map((m) => m.label).join(" · ") || "Sem acesso"));

// Operação mobile: Central, Pedidos, Cozinha, Bar, Venda PDV (caixa) e Entregas, conforme o acesso do usuário.
export default function OperacaoMobileView({ fiscalVendaPdv = null, orders = [], updateOrderStatus, marcarEntregue, confirmarRetirada = async () => {}, marcarSetorPronto = async () => {}, baixarComandas, products = [], setores = [], formasPagamento = [], lojaInfo, perms = PERMS_PADRAO, usuarioNome = "", tabInicial = null, onTabChange = null, onFechar = null, cancelarPedido, podeCancelarPedido = false, fidCaixa = null, clientes = [], currentUser = null, operadorCaixaAtual = null, empresasConvenio = [], impressoras = [] }) {
  // Módulos liberados para este usuário (ordem fixa)
  const liberados = [...OP_MODULOS.filter((m) => perms[m.id]), ...(perms.entregas ? [OP_MODULO_ENTREGAS] : [])];
  // "Central" só entra na barra de baixo quando há mais de um módulo.
  const navItems = liberados.length > 1 ? [{ id: "central", label: "Central" }, ...liberados] : liberados;
  const permitido = (t) => t === "central" || perms[t] === true;
  const tabValida = (t) => t && permitido(t);
  // Tela inicial: a rota (tabInicial) manda. Sem ela: acesso a TODOS os módulos → Central; senão o primeiro módulo do usuário.
  const temTodos = OP_MODULOS.every((m) => perms[m.id]);
  const tabPadrao = temTodos ? "central" : (liberados[0]?.id || "central");
  const [tab, setTabState] = useState(tabValida(tabInicial) ? tabInicial : tabPadrao);
  const setTab = (t) => { setTabState(t); onTabChange?.(t); };
  // Sincroniza com a rota (voltar/avançar do navegador → /operacional/:sub): só quando a rota muda.
  const [rotaAnterior, setRotaAnterior] = useState(tabInicial);
  if (rotaAnterior !== tabInicial) {
    setRotaAnterior(tabInicial);
    if (tabValida(tabInicial) && tabInicial !== tab) setTabState(tabInicial);
  }
  const [filtroCentral, setFiltroCentral] = useState("todos"); // todos | cozinha | bar

  // ── Setores: o do item é o setor CADASTRADO do produto; sem vínculo, vale a categoria ──
  const setorPorNome = useMemo(() => { const m = {}; products.forEach((p) => { if (p.setorId != null) m[p.name] = p.setorId; }); return m; }, [products]);
  const catPorNome = useMemo(() => { const m = {}; products.forEach((p) => { m[p.name] = p.category; }); return m; }, [products]);
  const setorNomePorId = useMemo(() => { const m = {}; setores.forEach((s) => { if (s.id != null) m[s.id] = s.nome; }); return m; }, [setores]);
  // Ordem dos setores = ordem de cadastro (só ativos), sem repetir nome.
  const ordemSetores = useMemo(() => nomesUnicos(setores.filter((s) => s.ativo !== false)), [setores]);
  const setorDoItem = (it) => {
    const sid = setorPorNome[it.name];
    const nome = sid != null ? (setorNomePorId[sid] || "") : "";
    return nome || setorPelaCategoria(catPorNome[it.name] || "");
  };
  const itensDoSetor = (o, setor) => (o.items || []).filter((it) => setorDoItem(it) === setor);
  const qtdItens = (o, setor) => somar(itensDoSetor(o, setor), (it) => it.quantity);
  // Setores presentes no pedido: os cadastrados na ordem de cadastro, depois os extras.
  const setoresPresentes = (o) => {
    const presentes = [...new Set((o.items || []).map(setorDoItem))];
    return [...ordemSetores.filter((n) => presentes.includes(n)), ...presentes.filter((n) => !ordemSetores.includes(n))];
  };
  const setorPronto = (o, s) => (o.setorStatus || {})[s] === "ready";

  // O fluxo operacional independe do pagamento: o pedido fica na Cozinha/Bar/Pedidos até ser ENTREGUE.
  const ativos = orders.filter((o) => o.status !== "cancelled" && o.status !== "delivered");
  // Contas do Caixa: aparecem logo e saem só quando pagas E retiradas (iFood só depois de pago).
  const contas = orders.filter((o) => o.status !== "cancelled" && !(o.paymentStatus === "paid" && o.status === "delivered") && !(o.origem === "ifood" && o.paymentStatus !== "paid"));
  const contasAbertas = contas.filter((o) => o.paymentStatus !== "paid"); // badge da Central
  const numeroPedido = useMemo(() => numerarPedidos(orders), [orders]);
  const { parametros: parametrosCaixa } = useParametrosCaixa(supabase, lojaInfo?.id ?? null);
  const totalCom = (o) => totalDoPedido(o, parametrosCaixa.taxaServico);
  const novos = ativos.filter((o) => o.status === "received");
  const emPreparo = ativos.filter((o) => o.status === "preparing");
  const prontos = ativos.filter((o) => o.status === "ready");
  const nivelAcesso = rotuloAcesso(perms, liberados);
  const faturadoHoje = () => {
    const hoje = hojeBR();
    return somar(orders.filter((o) => o.paymentStatus === "paid" && o.createdAtISO && dataBR(o.createdAtISO) === hoje), totalCom);
  };

  const acaoPrincipal = (o) => montarAcaoPrincipal(o, { updateOrderStatus, marcarEntregue });

  // Comanda operacional (Pedidos/Cozinha/Bar): cupom térmico de produção, um ticket por setor.
  async function imprimirTicketOperacional(pedido, contexto, setoresNoPedido = []) {
    const numero = numeroPedido[pedido.id] ?? "";
    const numeroImpresso = numero || numeroPedidoDigitos(pedido);
    const setoresAlvo = setoresNoPedido.length ? setoresNoPedido : setoresPresentes(pedido);
    const lista = setoresAlvo.length ? setoresAlvo : ["Cozinha"];
    lista.forEach((setorNome, i) => {
      const itens = itensDoSetor(pedido, setorNome);
      if (!itens.length && lista.length > 1) return;
      const tituloSetor = setorNome || (contexto === "bar" ? "Bar" : "Cozinha");
      setTimeout(() => {
        abrirCupomTermico(
          `${tituloSetor} · Pedido Nº ${numeroImpresso}`,
          htmlPedidoProducao({
            lojaInfo,
            setor: tituloSetor,
            pedidoNumero: numeroImpresso,
            mesa: pedido.table || "",
            comanda: pedido.command || "",
            atendimento: pedido.table === "Externo" || /^Externo/i.test(pedido.table || "") ? "Delivery / Retirada" : "Salão",
            entradaISO: pedido.createdAtISO || null,
            itens: itens.length ? itens : (pedido.items || []),
            prioridade: pedido.prioritario === true,
            observacaoGeral: pedido.observation || pedido.observacao || "",
          }),
        );
      }, i * 350);
    });
  }

  // ── Central Operacional: KPIs e contagens vêm dos pedidos já carregados ──
  if (tab === "central") {
    const mesasAbertas = new Set(ativos.filter((o) => !ehExterno(o)).map((o) => o.table)).size;
    const faturamentoTurno = faturadoHoje();
    // Mesmas definições do Caixa (CentralDoCaixa): "aguardando pagamento" = não paga e ainda não pronta;
    // "contas em aberto" = todas as contas que ainda pedem ação do caixa; "total a receber" = soma das não pagas.
    const aguardandoPagamento = contas.filter((o) => o.paymentStatus !== "paid" && o.status !== "ready").length;
    const totalReceberCentral = somar(contasAbertas, totalCom);
    const qtdPorTipoSetor = (bar) => somar(ativos, (o) => somar((o.items || []).filter((it) => barLike(setorDoItem(it)) === bar), (it) => it.quantity));
    const contagemModulo = { pedidos: ativos.length, cozinha: qtdPorTipoSetor(false), bar: qtdPorTipoSetor(true), caixa: contasAbertas.length };
    const modulosReais = liberados.map((m) => ({ id: m.id, label: m.label, desc: m.desc, icon: ICONE_MODULO[m.id], tint: COR_MODULO[m.id], count: contagemModulo[m.id] }));
    // info/warning/success seguem a semântica de status de pedido (docs/design-tokens.md); os outros ficam neutros.
    const kpisReais = [
      { label: "Mesas abertas", value: String(mesasAbertas), icon: Utensils, variant: "neutral" },
      { label: "Novos", value: String(novos.length), icon: Bell, variant: "info" },
      { label: "Em preparo", value: String(emPreparo.length), icon: Clock, variant: "warning" },
      { label: "Prontos", value: String(prontos.length), icon: CheckCircle2, variant: "success" },
      { label: "Aguardando pagamento", value: String(aguardandoPagamento), icon: Hourglass, variant: "warning" },
      { label: "Contas em aberto", value: String(contas.length), icon: Receipt, variant: "neutral" },
    ];
    const kpisFinanceirosReais = [
      { label: "Total a receber", value: formatCurrency(totalReceberCentral), icon: Wallet },
      { label: "Faturado hoje", value: formatCurrency(faturamentoTurno), icon: CalendarCheck },
      { label: "Turno atual", value: formatCurrency(faturamentoTurno), icon: TrendingUp },
    ];
    return (
      <OperationalCentral
        user={usuarioNome || lojaInfo?.nome || "Operador"}
        role={nivelAcesso}
        active={tab}
        modules={modulosReais}
        kpis={kpisReais}
        kpisFinanceiro={kpisFinanceirosReais}
        navItems={navItems}
        onOpen={(id) => setTab(id)}
        onExit={onFechar}
      />
    );
  }

  // ── Central de Pedidos: a lógica fica aqui; a tela só recebe os arrays prontos ──
  if (tab === "pedidos" && permitido("pedidos")) {
    const setoresChip = nomesUnicos(setores.filter((s) => s.ativo !== false && products.some((p) => p.setorId === s.id && p.active !== false)));
    const setorFiltrado = (filtroCentral !== "todos" && filtroCentral !== "caixa") ? filtroCentral : null;
    // Fila em ordem cronológica fixa (o mais antigo no topo) para ninguém "pular" a vez.
    const porSetorEOrdem = (arr) => arr
      .filter((o) => (setorFiltrado ? itensDoSetor(o, setorFiltrado).length > 0 : true))
      .sort(maisAntigoPrimeiro);
    const hoje = hojeBR();
    const pedidosHoje = orders.filter((o) => o.createdAtISO && dataBR(o.createdAtISO) === hoje).length;
    const temposPreparo = emPreparo.map(minutosDesde).filter((m) => m != null);
    const mediaPreparo = temposPreparo.length ? Math.round(somar(temposPreparo, (m) => m) / temposPreparo.length) : null;
    return (
      <CentralDePedidos
        blocoIfood={<BlocoDoIfood modo="pedidos" lojaId={lojaInfo?.id} orders={orders} produtos={products} />}
        usuarioNome={usuarioNome}
        lojaInfo={lojaInfo}
        onFechar={onFechar}
        navItems={navItems}
        onNavigate={(id) => setTab(id)}
        nivelAcesso={nivelAcesso}
        setoresChip={setoresChip}
        filtroCentral={filtroCentral}
        onFiltroChange={setFiltroCentral}
        qtdSetorAtivos={(nome) => somar(ativos, (o) => qtdItens(o, nome))}
        colunas={{
          novos: porSetorEOrdem(novos),
          preparo: porSetorEOrdem(emPreparo),
          prontos: porSetorEOrdem(prontos),
          pgto: porSetorEOrdem(contasAbertas),
        }}
        listaTodos={porSetorEOrdem(ativos)}
        trendNovos={`${pedidosHoje} hoje`}
        trendPreparo={mediaPreparo != null ? `tempo médio ${formatarDuracaoMin(mediaPreparo)}` : "sem pedidos em preparo"}
        valorAguardando={somar(contasAbertas, totalCom)}
        origemDe={origemDe}
        haTxt={haTxt}
        telMascarado={telMascarado}
        numeroPedido={numeroPedido}
        setoresPresentes={setoresPresentes}
        itensDoSetor={itensDoSetor}
        metaSetor={metaSetor}
        totalCom={totalCom}
        acaoPrincipal={acaoPrincipal}
        podeCancelarPedido={podeCancelarPedido}
        cancelarPedido={cancelarPedido}
        imprimirTicketOperacional={imprimirTicketOperacional}
      />
    );
  }

  // ── Caixa (Venda PDV): formas de pagamento, baixa de comandas e retirada vêm das props ──
  if (tab === "caixa" && permitido("caixa")) {
    return (
      <CentralDoCaixa
        blocoIfood={<BlocoDoIfood modo="caixa" lojaId={lojaInfo?.id} orders={orders} produtos={products} formasPagamento={formasPagamento} ctxFiscal={fiscalVendaPdv?.ctx} impressoras={impressoras} onMarcarPronto={perms.cozinha ? (id) => updateOrderStatus(id, "ready") : undefined} />}
        usuarioNome={usuarioNome}
        lojaInfo={lojaInfo}
        onFechar={onFechar}
        navItems={navItems}
        onNavigate={(id) => setTab(id)}
        nivelAcesso={nivelAcesso}
        contas={contas}
        totalCom={totalCom}
        taxaDe={(o) => taxaDaMesa(parametrosCaixa.taxaServico, o.table)}
        formasPagamento={formasPagamento}
        baixarComandas={baixarComandas}
        confirmarRetirada={confirmarRetirada}
        haTxt={haTxt}
        numeroPedido={numeroPedido}
        telMascarado={telMascarado}
        faturadoHoje={faturadoHoje()}
        fidCaixa={fidCaixa}
        subtotalDe={subtotalDoPedido}
        supabase={supabase}
        emitenteFiscal={fiscalVendaPdv?.emitente ?? null}
        configFiscalVenda={fiscalVendaPdv?.config}
        ctxFiscal={fiscalVendaPdv?.ctx}
        produtos={products}
        clientes={clientes}
        currentUser={currentUser}
        operadorCaixaAtual={operadorCaixaAtual}
        empresasConvenio={empresasConvenio}
        impressoras={impressoras}
      />
    );
  }

  // ── Cozinha e Bar: telas próprias (tema claro); cada uma vê só os itens do seu setor ──
  if ((tab === "cozinha" || tab === "bar") && permitido(tab)) {
    const ehBar = tab === "bar";
    const naTabSetor = ehBar ? barLike : (nome) => !barLike(nome);
    const porSetorEOrdem = (arr) => arr.filter((o) => setoresPresentes(o).some(naTabSetor)).sort(maisAntigoPrimeiro);
    const propsComuns = {
      usuarioNome, lojaInfo, onFechar, navItems, onNavigate: (id) => setTab(id), nivelAcesso,
      colunas: { novos: porSetorEOrdem(novos), preparo: porSetorEOrdem(emPreparo), prontos: porSetorEOrdem(prontos) },
      listaTodos: porSetorEOrdem(ativos),
      origemDe, haTxt, numeroPedido, itensDoSetor, metaSetor, setorPronto,
      setoresPresentes, setoresPresentesSetor: (o) => setoresPresentes(o).filter(naTabSetor),
      bloqueadoPorPagamento,
      onIniciarPreparo: (id) => updateOrderStatus(id, "preparing"),
      onMarcarSetorPronto: (id, sk, setoresDoPedido) => marcarSetorPronto(id, sk, setoresDoPedido),
      onBaixarEntregue: (id) => marcarEntregue(id),
      context: ehBar ? "bar" : "kitchen",
      podeCancelarPedido, cancelarPedido, imprimirTicketOperacional,
    };
    return ehBar ? <CentralDoBar {...propsComuns} /> : <CentralDaCozinha {...propsComuns} />;
  }

  // ── Demais casos: cabeçalho simples, aviso de acesso negado e Entregas ──
  const titulo = TITULO_ABA[tab] || "Venda PDV";
  return (
    <div className="tema-claro-area fixed inset-0 z-[60] w-full max-w-[100vw] overflow-x-hidden overflow-y-auto bg-[#F7F8FA]" data-theme="light" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(env(safe-area-inset-bottom) + 76px)" }}>
    <div className="mx-auto w-full max-w-md px-4 pt-4 sm:max-w-2xl sm:px-6 lg:max-w-4xl">
      <div className="mb-4 flex items-center gap-3 rounded-3xl border border-[#E5E7EB] bg-white p-4 shadow-[0_8px_24px_rgba(16,24,40,.06)]">
        <OperationalBrandLogo />
        <div className="min-w-0 flex-1"><p className="page-title text-base font-semibold text-[#182230]">{titulo}</p><p className="pp-cabe text-xs text-[#667085]">{lojaInfo?.nome || "Operação da loja"}{usuarioNome ? ` · ${usuarioNome}` : ""}</p></div>
        {onFechar && <button onClick={onFechar} className="min-h-[44px] shrink-0 rounded-2xl border border-[#FDA4AF] bg-[#FFF1F2] px-3.5 text-xs font-semibold text-[#B42318] transition hover:bg-[#FEE2E2]">✕ Sair</button>}
      </div>

      {/* Acesso não autorizado (guard por módulo) */}
      {!permitido(tab) && (
        <div className="rounded-[2rem] border border-[#FDA4AF] bg-[#FFF1F2] p-6 text-center">
          <p className="text-3xl">🔒</p>
          <p className="mt-2 page-title text-lg font-semibold text-[#182230]">Acesso não autorizado</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-[#475467]">Você não possui permissão para acessar este módulo. Entre em contato com o administrador do estabelecimento.</p>
          <button onClick={() => setTab("central")} className="button-primary mt-4 min-h-[44px] px-5 py-2.5 text-sm">Voltar para a Central</button>
        </div>
      )}

      {tab === "entregas" && permitido("entregas") && <OpEntregas />}

      <OperationalBottomNav items={navItems} active={tab} onNavigate={(id) => setTab(id)} />
    </div>
    </div>
  );
}
