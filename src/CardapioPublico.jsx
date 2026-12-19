import { useEffect, useMemo, useRef, useState } from "react";
import { useDadosDoCardapioPublico } from "./hooks/useDadosDoCardapioPublico";
import {
  // gravações do cliente (caminho legado + RPCs públicas)
  upsertCliente,
  criarChamado,
  rpcCriarPedidoPublicoV2,
  rpcUpsertClientePublico,
  rpcSolicitarContaPublico,
  rpcSaldoFidelidade,
  rpcFidelidadeRegra,
  rpcCriarChamadoPublico,
  rpcPesquisaSatisfacao,
  inserirPesquisaSatisfacao,
  rpcStatusMesa,
  rpcCancelarPedidoPublico,
  supabase,
} from "./lib/supabase";
import { ENDERECO_VAZIO, problemaDoEndereco, enderecoEmLinha, lojaPedeEndereco, criarPedidoEntrega, lerEnderecoSalvo, guardarEnderecoSalvo, apagarEnderecoSalvo } from "./lib/enderecoEntrega";
import { cardapioViaRpc } from "./lib/authMode";
import { produtoEhSimples, itemDeCarrinho, montarItensParaRepetir } from "./lib/repetirPedido";
import { resumoDosPedidos, textoDoPercentual, valorDaTaxa } from "./lib/parametrosCaixa";
import { useTaxaPublica } from "./hooks/useTaxaPublica";
import { pontosPor, reaisDosPontos } from "./lib/fidelidade";
import { nomeLembrado, lembrarNome } from "./lib/nomeNoAparelho";
import {
  CATEGORIA_TODOS,
  agruparProdutosPorCategoria,
  montarListaCategorias,
} from "./lib/cardapioCategorias";
import { useCategoriaAtivaNoScroll } from "./hooks/useCategoriaAtivaNoScroll";
import {
  CATEGORIA_DESTAQUES,
  motionOk,
  parseMoedaBR,
  semAcento,
  modoEntregaPedido,
  pedidoEmRota,
  statusClienteLabel,
  lerSetLS,
  salvarSetLS,
  SURVEY_PEND_KEY,
  SURVEY_DONE_KEY,
  melhorPromocaoDoProduto,
  montarCombosVigentes,
  montarItensDoCombo,
  descreverValidadeOferta,
  resumoStatusDaConta,
  traduzirErroDoPedido,
  mensagemCancelamento,
} from "./lib/cardapioPublicoRegras";
import {
  limparObservacaoDoPedido,
  montarItensDoPedido,
  validarPagamentoAgora,
  validarPedidoExterno,
  validarPedidoMesa,
  montarPedidoExterno,
  montarPedidoMesa,
  montarPedidoConfirmado,
} from "./lib/montarPedidoPublico";
import SatisfactionSurvey from "./components/SatisfactionSurvey";
import { numeroPedidoDigitos, rotuloNumeroPedido, rotuloComanda, rotuloMesa, comandaVisivel } from "./lib/numeroPedido";
import {
  formatCurrency,
  isValidCommand,
  promocaoVigente,
  promoResumoDesconto,
  qrMesaEnabled,
  externalOrderingEnabled,
} from "./App";
import { fallbackImage } from "./lib/fallbackImage.js";
import { LogoPP } from "./components/BrandLogo";
import { normalizarFuncionamento, avaliarDisponibilidadeCanal, MOTIVO } from "./lib/horarioFuncionamentoService";
import { criarUrlPedidoWhatsApp, numeroWhatsAppValido, normalizarNumeroWhatsApp } from "./lib/whatsappPedido";
import CardapioBoasVindas from "./pages/cardapio/CardapioBoasVindas.jsx";
import CardapioProduto from "./pages/cardapio/CardapioProduto.jsx";
import CardapioCarrinho from "./pages/cardapio/CardapioCarrinho.jsx";
import CardapioCheckout from "./pages/cardapio/CardapioCheckout.jsx";
import CardapioPedidoConfirmado from "./pages/cardapio/CardapioPedidoConfirmado.jsx";
import CardapioLojaFechada from "./pages/cardapio/CardapioLojaFechada.jsx";
import CardapioProdutoCard from "./pages/cardapio/CardapioProdutoCard.jsx";
import { CxDialogo, CxAvisoTela, CxCabecalhoInterno } from "./components/cardapio/CxBase.jsx";
import CardapioMeusPedidos from "./pages/cardapio/CardapioMeusPedidos.jsx";
import "./styles/cardapio-premium.css";
import {
  CkIconTag,
  CkIconRelogio, CkIconSpinner,
  CkIconCarteira, CkIconSino,
  CkIconCarrinho, CkIconAjuda, CkIconLimpeza,
  CkIconCompartilhar, CkIconBusca, CkIconMais, CkIconQr, CkIconCadeado,
} from "./components/cardapio/CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Cardápio digital PÚBLICO (cliente, externo) — ver + pedir + acompanhar
//  URL: /cardapio?e=PREFIXO[&mesa=NN][&c=COMANDA]
// ════════════════════════════════════════════════════════════
// Máscara de WhatsApp: 11987654321 → (11) 98765-4321 (progressiva, até 11 dígitos)
function mascararTelefone(valor) {
  const n = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (n.length <= 2) return n;
  if (n.length <= 6) return `(${n.slice(0, 2)}) ${n.slice(2)}`;
  if (n.length <= 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
}
// Primeira letra de cada palavra do nome em maiúscula (preserva acentos/espaços)
function capitalizarNome(valor) {
  return String(valor || "").replace(/(^|\s)([\p{L}])/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

// Chave (YYYY-MM-DD) e rótulo legível do DIA de um pedido — usados para separar
// a consulta da comanda por data (mesmo critério do Controle de Comandas).
function diaKeyConsulta(iso) {
  if (!iso) return "sem-data";
  const d = new Date(iso); if (isNaN(d.getTime())) return "sem-data";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function rotuloDiaConsulta(iso) {
  if (!iso) return "Sem data";
  const d = new Date(iso); if (isNaN(d.getTime())) return "Sem data";
  const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
  const longo = d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const rotulo = longo.charAt(0).toUpperCase() + longo.slice(1);
  if (mesmoDia(d, hoje)) return `Hoje · ${rotulo}`;
  if (mesmoDia(d, ontem)) return `Ontem · ${rotulo}`;
  return rotulo;
}

// Converte o código de motivo (regra central) em mensagem amigável (a UI traduz).
function mensagemCanalIndisponivel(disp, modoExterno) {
  if (!disp) return "Pedido indisponível no momento.";
  if (disp.motivo === MOTIVO.CANAL_DESABILITADO) {
    return modoExterno
      ? "Cardápio externo desativado pelo Modo de Uso da empresa."
      : "Atendimento interno está desativado para esta empresa.";
  }
  if (disp.motivo === MOTIVO.FORA_HORARIO) {
    const p = disp.proximaAbertura;
    return "Fechado para novos pedidos no momento." + (p ? ` Próxima abertura: ${p.emDias === 0 ? "hoje" : p.diaRotulo} às ${p.hora}.` : "");
  }
  return "Pedido indisponível no momento.";
}
// Layout por largura (desktop a partir de 1024px) — só decide QUAIS blocos
// renderizar; medidas e cores continuam no CSS.
function useLarguraMinima(px) {
  const consulta = `(min-width: ${px}px)`;
  const [atende, setAtende] = useState(() => { try { return window.matchMedia(consulta).matches; } catch { return false; } });
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia(consulta); } catch { return undefined; }
    const ouvir = () => setAtende(mq.matches);
    ouvir();
    mq.addEventListener?.("change", ouvir);
    return () => mq.removeEventListener?.("change", ouvir);
  }, [consulta]);
  return atende;
}
export default function CardapioPublico() {
  // -- Parâmetros da URL -----------------------------------------------------
  const params = new URLSearchParams(window.location.search);
  const prefixo = (params.get("e") || "").toUpperCase();
  const mesaURL = (params.get("mesa") || "").replace(/\D/g, "").slice(0, 2);
  // `mid` (mesa id, migration 066): identificador persistente da mesa, imune a
  // renumeração. Os QR Codes novos levam os dois; os antigos (só `mesa=NN`)
  // continuam valendo pelo plano B do número.
  const midURL = (params.get("mid") || "").replace(/\D/g, "");
  const comURL = (params.get("c") || "").toUpperCase();
  // Consulta somente leitura por comanda (QR do relatório da comanda). A flag
  // é exclusiva desse fluxo: nenhum link de mesa ou externo a usa, então ela
  // nunca afeta a criação de pedidos.
  const consultaComanda = (params.get("consulta") || "") === "1" && !!comURL;

  // -- Carrinho ----------------------------------------------------------------
  // Sobrevive a navegação e F5, separado por empresa e mesa (o link externo
  // cai em "ext"), para não vazar entre mesas ou empresas no mesmo navegador.
  // Usa sessionStorage, e não localStorage: some quando a aba fecha, o que
  // serve a um QR físico escaneado por muitos clientes diferentes.
  const cartKey = `pp_cart_${prefixo}_${mesaURL || "ext"}`;
  const [cart, setCart] = useState(() => {
    try {
      const salvo = JSON.parse(sessionStorage.getItem(cartKey) || "[]");
      return Array.isArray(salvo) ? salvo : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(cartKey, JSON.stringify(cart));
    } catch {
      /* Persistência entre recargas é best-effort; o carrinho segue em memória. */
    }
  }, [cart, cartKey]);

  // -- Identificação e escolhas básicas ------------------------------------
  const [detalhe, setDetalhe] = useState(null);
  const [mesa, setMesa] = useState(mesaURL);
  const [comanda, setComanda] = useState(comURL);
  const [cliente, setCliente] = useState("");
  const [telefone, setTelefone] = useState("");
  const [observacaoPedido, setObservacaoPedido] = useState("");
  // Link geral (divulgação) = pedido externo (delivery ou retirada).
  const modoExterno = !mesaURL;

  // Empresa, catálogo e pedidos acompanhados (ver o hook).
  const {
    loja, produtos, categorias, promocoes, gruposOpcoes, opcoes, setores,
    orders, setOrders, pedidosOffline, pedidosSync,
  } = useDadosDoCardapioPublico({ prefixo, mesaURL, modoExterno, consultaComanda, comanda, telefone });

  // Gaveta aberta: null | 'carrinho' | 'checkout' | 'confirmado' | 'conta'.
  const [aba, setAba] = useState(null);
  // Taxa de serviço da empresa (recarrega quando a gaveta muda).
  const taxaPct = useTaxaPublica(supabase, loja?.id ?? null, aba);

  // -- Telas e janelas abertas pelo cliente --------------------------------
  // QR do cardápio (botão "Ver QR"): data URL gerada sob demanda.
  const [qrModal, setQrModal] = useState(null);
  // Pesquisa de satisfação ao concluir: { pedidoId, mesa, origem }.
  const [survey, setSurvey] = useState(null);
  const [enviando, setEnviando] = useState(false);
  // Dados da tela "Pedido recebido".
  const [pedidoConfirmado, setPedidoConfirmado] = useState(null);
  // Cancelamento pelo cliente: pedido aguardando a confirmação dele.
  const [pedidoCancelar, setPedidoCancelar] = useState(null);
  const [cancelando, setCancelando] = useState(false);
  // true quando o banco deste ambiente ainda não tem a função (migration 286).
  const [cancelamentoIndisponivel, setCancelamentoIndisponivel] = useState(false);
  // Trava síncrona contra clique duplo (ver enviar()).
  const enviandoRef = useRef(false);
  const [msg, setMsg] = useState(null);

  // Tela de boas-vindas (premium) como ENTRADA tanto no QR da mesa quanto no
  // link geral. O cliente vê a marca e os destaques e toca "Ver cardápio" para
  // entrar. Os blocos exclusivos de mesa (ex.: "Precisa de algo?") já ficam
  // condicionados a !modoExterno && mesa.
  const [etapa, setEtapa] = useState("welcome"); // welcome | fechada | cardapio

  // -- Escolhas do pedido (config_externo) ---------------------------------
  const [tipoPedido, setTipoPedido] = useState(""); // pedido externo: local | retirada | entrega
  const [formaPagto, setFormaPagto] = useState(""); // pix | cartao | dinheiro
  // Endereço de entrega (migration 207): só quando a loja pede; fica na
  // memória da página, não no aparelho, salvo se o cliente pedir.
  const [endereco, setEndereco] = useState(ENDERECO_VAZIO);
  const [salvarEndereco, setSalvarEndereco] = useState(false);
  // Id da loja que pede o endereço.
  const [lojaComEndereco, setLojaComEndereco] = useState(null);
  // Relógio que reavalia aberto/fechado ao vivo.
  const [agora, setAgora] = useState(() => new Date());

  // -- Confirmações obrigatórias antes de remover/limpar/fechar ------------
  const [comboRemover, setComboRemover] = useState(null); // item de combo
  const [itemRemover, setItemRemover] = useState(null); // item avulso (não combo)
  const [confirmarLimpar, setConfirmarLimpar] = useState(false); // esvaziar o carrinho
  const [confirmarFechamento, setConfirmarFechamento] = useState(false); // pedir/reenviar a conta

  // Troco: só é perguntado com pagamento em dinheiro.
  const [trocoResposta, setTrocoResposta] = useState(""); // "" | "sim" | "nao"
  const [trocoValor, setTrocoValor] = useState(""); // valor em espécie, em texto

  // -- Fidelidade -----------------------------------------------------------
  // Saldo de pontos do cliente identificado (null = desconhecido).
  const [saldoPontos, setSaldoPontos] = useState(null);
  // Intenção de pagar com pontos no fechamento (quem efetiva é o caixa).
  const [usarPontos, setUsarPontos] = useState(false);
  // Regra de pontos vigente (leitura pública; null = sem programa ou sem RPC).
  const [fidRegraPub, setFidRegraPub] = useState(null);

  // -- Solicitação de conta e chamados de mesa ------------------------------
  const [solicitando, setSolicitando] = useState(false);
  const solicitandoRef = useRef(false); // trava síncrona, como enviandoRef
  // Tipo do chamado em andamento (garcom | ajuda | limpeza); "" se nenhum.
  const [chamando, setChamando] = useState("");
  const chamandoRef = useRef(false); // trava síncrona, como enviandoRef

  // -- Preferências do aparelho ----------------------------------------------
  const [escalaA11y, setEscalaA11y] = useState(() => {
    try {
      const salva = Number(localStorage.getItem("pedidoPrime:a11yEscala"));
      return salva >= 1 && salva <= 1.2 ? salva : 1;
    } catch {
      return 1;
    }
  });
  // Notificações do navegador ("Notificações e novidades"): avisam quando o
  // pedido fica pronto. O estado reflete a permissão real do cliente.
  const [notifOn, setNotifOn] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted",
  );

  // -- Mesa ocupada (QR por mesa) -------------------------------------------
  // O status vem do backend (pub_status_mesa, migration 067), nunca de cache
  // ou estado local. statusMesa: null = checando; { ocupada, numero, nome } =
  // resolvido.
  const [statusMesa, setStatusMesa] = useState(null);
  const [ocupacaoConfirmada, setOcupacaoConfirmada] = useState(false); // respondeu "Sim"
  const [ocupacaoRecusada, setOcupacaoRecusada] = useState(false); // respondeu "Não": bloqueia

  // Toda abertura ou atualização da tela começa no topo, com "Todos" ativo, e
  // nunca restaura a última categoria nem a posição de rolagem. A restauração
  // nativa do navegador é desligada (senão um F5 poderia reabrir no meio da
  // rolagem e brigar com o catAtivaId inicial) e o topo é forçado uma vez.
  useEffect(() => {
    try {
      if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    } catch {
      /* scrollRestoration pode não existir neste navegador */
    }
    // Quem rola de verdade é #root, não a window: html, body e #root têm
    // overflow-x hidden global (index.css) e o CSS converte o eixo Y ausente
    // em "auto", o que faz de #root o contêiner de rolagem real. Na montagem a
    // raiz da tela ainda pode nem ter renderizado (o 1º paint é o skeleton),
    // então o zero vai direto pelo id.
    try {
      document.getElementById("root")?.scrollTo(0, 0);
    } catch {
      /* o elemento pode não existir neste ciclo de montagem */
    }
    window.scrollTo(0, 0);
  }, []);

  // Relógio: reavalia aberto/fechado a cada 30s (fecha sozinho no horário).
  useEffect(() => {
    const intervalo = setInterval(() => setAgora(new Date()), 30000);
    return () => clearInterval(intervalo);
  }, []);

  // Avisos (toast) somem sozinhos depois de 2s.
  useEffect(() => {
    if (!msg) return;
    const espera = setTimeout(() => setMsg(null), 2000);
    return () => clearTimeout(espera);
  }, [msg]);

  // QR por mesa (recurso local: Interno ou Ambos) e link/pedido externo
  // (Externo ou Ambos) são regras INDEPENDENTES: o QR de mesa nunca depende de
  // o cardápio externo estar habilitado. A regra é centralizada em App.jsx e
  // usada também pelo admin (CardapioExternoAdmin) e pelo backend
  // (pub_validar_pedido_mesa, migration 065).
  const podeMesa = loja && qrMesaEnabled(loja.modoUso);
  const podeExterno = loja && externalOrderingEnabled(loja.modoUso);
  const canalPermitido = loja && (mesaURL ? podeMesa : podeExterno);

  // "Mesa existente e ativa" (tab_mesas): protege contra QR obsoleto, mesa
  // removida ou um `?mesa=NN` digitado sem mesa cadastrada. Não se aplica ao
  // canal externo (sem mesaURL).
  // O `mid` (id persistente, migration 066) vem direto da URL do QR impresso e
  // segue como p_mesa_id para pub_status_mesa e pub_criar_pedido_v2 (security
  // definer), sem leitura de tabela no cliente: quem confirma que o id é desta
  // loja é sempre o backend. Sem `mid` (QR antigo), a resolução cai no número.
  // Com `mid`, o NÚMERO pode mudar depois (app_atualizar_mesa não restringe
  // renumeração); por isso `mesa` (estado) é ressincronizado com o número
  // canônico devolvido por pub_status_mesa, em vez de ficar preso ao número da
  // URL.
  const mesaIdURL = midURL ? Number(midURL) : null;
  // statusMesa === null = ainda checando (isso nunca bloqueia); depois de
  // resolvido, existência e atividade vêm de pub_status_mesa.
  const mesaValida = !mesaURL || statusMesa === null || (!!statusMesa.existe && !!statusMesa.ativa);

  // Status ao vivo da mesa (ocupada = tem pedido aberto, não pago nem
  // cancelado, migration 067). Vem direto do backend: pub_status_mesa resolve
  // a mesa por id ou número e loja, sem ler tab_mesas no cliente. Só vale para
  // o canal mesa, com o modo permitido.
  useEffect(() => {
    let vivo = true;
    if (!mesaURL || !loja || !podeMesa) return;
    rpcStatusMesa({ lojaId: loja.id, mesaNumero: Number(mesaURL), mesaId: mesaIdURL }).then((status) => {
      if (vivo) setStatusMesa(status);
    });
    return () => {
      vivo = false;
    };
  }, [mesaURL, loja, podeMesa, mesaIdURL]);

  // QR com `mid` e mesa renumerada depois de impresso: pub_status_mesa resolve
  // por id e devolve o número canônico ATUAL (`numero`). Sem este efeito,
  // `mesa` ficaria presa ao número antigo da URL, e pub_criar_pedido_v2
  // receberia p_mesa_id (atual) com p_mesa_numero (antigo) divergentes; a RPC
  // (119) rejeita esse par com "Mesa não encontrada ou inativa" e um cliente
  // legítimo, numa mesa válida apenas renumerada, seria barrado sem motivo.
  // Ao ressincronizar `mesa`, currentTable, chamados e pub_criar_pedido_v2
  // (todos derivados dela) usam o número atual, sem reimprimir o QR. Só se
  // aplica com `mid`: sem ele não existe "número canônico" separado.
  useEffect(() => {
    if (!mesaIdURL || !statusMesa?.existe || statusMesa.numero == null) return;
    setMesa((atual) => (String(atual) === String(statusMesa.numero) ? atual : String(statusMesa.numero)));
    /* eslint-disable-next-line */
  }, [mesaIdURL, statusMesa]);

  // Regras do pedido externo (aba "Pedido externo", config_externo).
  const cfgExt = loja?.configExterno || {};
  const aceitaExterno = cfgExt.aceitaPedidoExterno !== false; // por padrão aceita
  const opcoesEntrega = [
    cfgExt.consumoLocal !== false && { id: "local", label: "Consumir no local" },
    cfgExt.retirada !== false && { id: "retirada", label: "Retirada no balcão" },
    cfgExt.entrega === true && { id: "entrega", label: "Entrega (delivery)" },
  ].filter(Boolean);
  // Pedido mínimo em reais (0 = sem mínimo).
  const minimoExterno = parseMoedaBR(cfgExt.pedidoMinimo);
  const usarPedidoWhatsapp =
    modoExterno && cfgExt.pedidoViaWhatsapp === true && numeroWhatsAppValido(cfgExt.whatsappNumero);
  const pedeEnderecoAgora =
    modoExterno && tipoPedido === "entrega" && loja?.id != null && lojaComEndereco === loja.id;
  const lojaIdEndereco = modoExterno && cfgExt.entrega === true ? loja?.id : null;
  useEffect(() => {
    if (lojaIdEndereco == null) return undefined;
    let vivo = true;
    lojaPedeEndereco(supabase, lojaIdEndereco).then((pede) => {
      if (!vivo) return;
      setLojaComEndereco(pede ? lojaIdEndereco : null);
      // Endereço que o cliente pediu para guardar neste aparelho já vem preenchido.
      const salvo = pede ? lerEnderecoSalvo(lojaIdEndereco) : null;
      if (salvo) {
        setEndereco(salvo);
        setSalvarEndereco(true);
      }
    });
    return () => {
      vivo = false;
    };
  }, [lojaIdEndereco]);

  // Horário de funcionamento: FONTE ÚNICA = loja.funcionamento (migration
  // 110), com o legado config_externo.horarios como plano B no canal externo.
  // O serviço de domínio avalia no fuso da loja; a tela não recalcula. O QR de
  // mesa é o canal INTERNO; o link de divulgação é o EXTERNO.
  const funcLoja = useMemo(
    () => normalizarFuncionamento(loja?.funcionamento, cfgExt.horarios),
    [loja?.funcionamento, cfgExt.horarios],
  );
  const canalAtual = modoExterno ? "externo" : "interno";
  // REGRA CENTRAL: modo de uso, horário e bloqueio numa única decisão de domínio.
  const disp = useMemo(
    () => avaliarDisponibilidadeCanal({ modoUso: loja?.modoUso, funcionamento: funcLoja, canal: canalAtual, agora }),
    [loja?.modoUso, funcLoja, canalAtual, agora],
  );
  const abertoAgora = disp.abertoPorHorario;
  // Bloqueio de NOVO pedido = canal indisponível (canal desabilitado, fora do
  // horário...).
  const bloqueioHorario = !disp.disponivel;

  // Promoções vigentes AGORA, reavaliadas pelo relógio (happy hour liga e
  // desliga sozinha).
  const promosVigentes = useMemo(() => promocoes.filter((p) => promocaoVigente(p, agora)), [promocoes, agora]);
  const catNomePorId = useMemo(() => {
    const mapa = {};
    categorias.forEach((c) => {
      mapa[c.id] = c.nome;
    });
    return mapa;
  }, [categorias]);
  // Melhor desconto aplicável a um produto: { preco, original, label, nome } ou null.
  const promoDoProduto = (item) => melhorPromocaoDoProduto(item, promosVigentes, catNomePorId, formatCurrency);
  // Combos vigentes: preço fechado, produtos definidos e preço distribuído
  // proporcionalmente entre eles.
  const combosVigentes = useMemo(
    () => montarCombosVigentes(promosVigentes, produtos),
    [promosVigentes, produtos],
  );

  function adicionarCombo(combo) {
    if (bloqueioHorario) {
      setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) });
      return;
    }
    setCart((c) => [...c, ...montarItensDoCombo(combo)]);
    setMsg({ t: "success", m: `Combo "${combo.promo.nome}" adicionado!` });
  }
  // Toda remoção pede confirmação antes de tirar o item do carrinho. Item de
  // combo leva ao aviso de "desfazer o combo" (os demais itens voltam ao preço
  // normal); item avulso, a uma confirmação simples.
  function pedirRemover(item) {
    if (item.comboId) {
      setComboRemover(item);
      return;
    }
    setItemRemover(item);
  }
  function desfazerCombo(item) {
    setCart((c) =>
      c
        .filter((i) => i._uid !== item._uid) // sai o item escolhido
        .map((i) =>
          i.comboId === item.comboId
            ? { ...i, price: Number(i.precoOriginal) || i.price, economiaUnit: 0, comboId: undefined, comboNome: undefined } // os demais voltam ao normal
            : i,
        ),
    );
    setComboRemover(null);
    setMsg({ t: "success", m: "Combo desfeito — itens restantes voltaram ao preço normal." });
  }
  // Formas de pagamento permitidas (aba "Pagamento", config_externo).
  const formasPagto = [
    cfgExt.pagPix !== false && { id: "pix", label: "PIX", icon: "📱" },
    cfgExt.pagCartao !== false && { id: "cartao", label: "Cartão", icon: "💳" },
    cfgExt.pagDinheiro !== false && { id: "dinheiro", label: "Dinheiro" },
  ].filter(Boolean);
  // Momento do pagamento, conforme o tipo de pedido e os toggles da empresa.
  const momentoPagto = !modoExterno
    ? "No caixa"
    : tipoPedido === "entrega"
      ? "Na entrega"
      : tipoPedido === "retirada"
        ? "Na retirada"
        : tipoPedido === "local"
          ? "Após o consumo, no fechamento da conta"
          : cfgExt.pagOnline
            ? "Online"
            : "No atendimento";
  // Pedido externo: garante que haja sempre uma opção de recebimento válida.
  useEffect(() => {
    if (!modoExterno) return;
    if (opcoesEntrega.length === 0) {
      if (tipoPedido) setTipoPedido("");
      return;
    }
    if (!opcoesEntrega.some((o) => o.id === tipoPedido)) setTipoPedido(opcoesEntrega[0].id);
    /* eslint-disable-next-line */
  }, [loja?.id, modoExterno, cfgExt.consumoLocal, cfgExt.retirada, cfgExt.entrega]);
  // Garante também uma forma de pagamento válida selecionada.
  useEffect(() => {
    if (formasPagto.length === 0) {
      if (formaPagto) setFormaPagto("");
      return;
    }
    if (!formasPagto.some((f) => f.id === formaPagto)) setFormaPagto(formasPagto[0].id);
    /* eslint-disable-next-line */
  }, [loja?.id, cfgExt.pagPix, cfgExt.pagCartao, cfgExt.pagDinheiro]);
  // Troca de "como deseja receber" (ex.: local ↔ retirada), chamada direto
  // pelo clique do radiogroup e não por efeito. Consumo no local não pede
  // pagamento agora: a forma escolhida (e o troco, que depende dela) é limpa na
  // hora, para não sobrar uma seleção "fantasma" se o cliente voltar para
  // retirada ou entrega. A troca fica imediata e previsível.
  function escolherTipoPedido(id) {
    setTipoPedido(id);
    if (modoExterno && id === "local") {
      setFormaPagto("");
      setTrocoResposta("");
      setTrocoValor("");
    }
  }
  // Troca de forma de pagamento: troco só faz sentido em dinheiro, então
  // pergunta e valor são limpos no clique, e não por efeito.
  function escolherFormaPagto(id) {
    setFormaPagto(id);
    if (id !== "dinheiro") {
      setTrocoResposta("");
      setTrocoValor("");
    }
  }

  // Agrupamento e lista de categorias: lógica pura em
  // src/lib/cardapioCategorias.js (testável sem DOM nem rolagem; ver
  // cardapioCategorias.test.js).
  const grupos = useMemo(() => agruparProdutosPorCategoria(produtos, categorias), [produtos, categorias]);
  // Busca (só no front): filtra por nome e descrição mantendo o agrupamento.
  const [busca, setBusca] = useState("");
  const termoBusca = semAcento(busca.trim());
  const gruposVisiveis = useMemo(() => {
    if (!termoBusca) return grupos;
    const casaComBusca = (p) =>
      semAcento(p.name).includes(termoBusca) || semAcento(p.description).includes(termoBusca);
    return grupos
      .map((g) => ({ ...g, produtos: g.produtos.filter(casaComBusca) }))
      .filter((g) => g.produtos.length > 0);
  }, [grupos, termoBusca]);
  const destaquesCasa = useMemo(
    () =>
      produtos
        .filter((p) => p.isFeatured && p.disponivel !== false)
        .sort((a, b) => (Number(a.featuredOrder) || 0) - (Number(b.featuredOrder) || 0)),
    [produtos],
  );
  // Lista que alimenta a navegação e a sincronização de rolagem: as categorias
  // visíveis e, fora da busca, a seção "Destaques" no começo.
  const gruposNav = useMemo(
    () =>
      !termoBusca && destaquesCasa.length > 0
        ? [{ id: CATEGORIA_DESTAQUES, nome: "Destaques", produtos: destaquesCasa }, ...gruposVisiveis]
        : gruposVisiveis,
    [gruposVisiveis, destaquesCasa, termoBusca],
  );
  // Chips da barra de categorias, sem o chip "Todos".
  const cats = useMemo(
    () => montarListaCategorias(gruposNav).filter((c) => c.id !== CATEGORIA_TODOS),
    [gruposNav],
  );
  // Layout por largura: desktop a partir de 1024px.
  const ehDesktop = useLarguraMinima(1024);

  // Categoria ativa, refs de rolagem e alturas medidas do topo: ver o hook.
  const {
    refDaSecao, refDoChip, topoRef, headerRef, catBarRef, catScrollRef, raizRef,
    headerH, catBarH, catAtivaId, selecionarCategoria,
  } = useCategoriaAtivaNoScroll({ gruposNav, loja, etapa, ehDesktop });
  // Ofertas: o clique leva ao combo ou à categoria da promoção.
  const combosRef = useRef(null);
  const validadeOferta = descreverValidadeOferta;
  const clicarOferta = (promo) => {
    if (promo.tipo === "combo") {
      combosRef.current?.scrollIntoView({ behavior: motionOk() ? "smooth" : "auto", block: "center" });
      return;
    }
    const nomeCategoria = promo.categoriaId != null ? catNomePorId[promo.categoriaId] : null;
    const grupoAlvo = nomeCategoria ? gruposNav.find((g) => g.nome === nomeCategoria) : null;
    // Sempre passa por selecionarCategoria, inclusive no plano B do topo: é a
    // única fonte de verdade da categoria ativa, sem caminho paralelo que role
    // a tela sem atualizar catAtivaId.
    selecionarCategoria(grupoAlvo ? grupoAlvo.id : CATEGORIA_TODOS);
  };

  // Favoritos do cliente (mesma chave e persistência do ProdutoModal). Recalcula
  // quando o modal (detalhe) abre ou fecha, para o coração marcado lá refletir
  // no card sem recarregar: o produto fica sinalizado na lista em vez de o
  // coração ser um beco sem saída.
  const favSet = useMemo(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`pedidoPrime:favoritos:${loja?.id || "geral"}`) || "[]"));
    } catch {
      return new Set();
    }
  }, [loja?.id, detalhe]);

  // Abre o modal do produto; com promoção, já no preço promocional (carrinho e
  // total refletem o desconto). O lojaId faz a chave de favoritos do
  // ProdutoModal casar com a lida acima (mesma loja).
  const abrirProduto = (item, promo) =>
    setDetalhe(
      promo
        ? {
            ...item,
            lojaId: item.lojaId ?? loja?.id,
            price: promo.preco,
            precoOriginal: promo.original,
            economiaUnit: promo.original - promo.preco,
          }
        : { ...item, lojaId: item.lojaId ?? loja?.id },
    );
  const renderProduto = (item) => {
    const promo = promoDoProduto(item);
    return (
      <CardapioProdutoCard
        key={item.id}
        item={item}
        promo={promo}
        favorito={favSet.has(item.id)}
        semAdicionar={bloqueioHorario}
        onAbrir={() => abrirProduto(item, promo)}
      />
    );
  };

  // Compartilha o link do cardápio pelo menu nativo do aparelho; sem ele,
  // copia o link.
  const compartilhar = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: loja?.nome || "Cardápio", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMsg({ t: "success", m: "Link do cardápio copiado." });
    } catch {
      /* compartilhamento cancelado pelo cliente */
    }
  };
  // "Ver QR": gera o QR do link deste cardápio para o cliente compartilhar a mesa.
  const abrirQr = async () => {
    try {
      const QRCode = (await import("qrcode")).default;
      const imagem = await QRCode.toDataURL(window.location.href, {
        width: 600,
        margin: 1,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      setQrModal(imagem);
    } catch {
      /* falha de geração só impede a abertura do modal do QR */
    }
  };

  const telDig = telefone.replace(/\D/g, "");
  // Preenche o nome de quem já informou este telefone NESTE aparelho. O banco não
  // devolve nome a partir de telefone para quem não tem login (migration 216).
  useEffect(() => {
    if (!modoExterno || !loja || telDig.length < 10) return;
    const t = setTimeout(() => {
      const nome = nomeLembrado(loja.id, telDig);
      if (nome) setCliente(capitalizarNome(nome));
    }, 500);
    return () => clearTimeout(t);
  }, [telDig, modoExterno, loja?.id]);

  // Fidelidade: saldo de pontos do cliente identificado (leitura pública). Só
  // aparece se a RPC existir (migration 073) e houver saldo. O débito real é
  // efetivado pelo caixa no fechamento (segurança — identidade é só o telefone).
  useEffect(() => {
    if (!loja) return;
    let vivo = true;
    const t = setTimeout(async () => {
      if (telDig.length < 10) { if (vivo) { setSaldoPontos(null); setUsarPontos(false); } return; }
      const s = await rpcSaldoFidelidade({ lojaId: loja.id, telefone: telDig });
      if (vivo) setSaldoPontos(s);
    }, 600);
    return () => { vivo = false; clearTimeout(t); };
  }, [telDig, loja?.id]);

  // Fidelidade: regra de pontos vigente (ganho + resgate), leitura pública. Serve
  // para mostrar ao cliente quantos pontos ele ganha na compra. Tolerante: se a
  // RPC (migration 074) não existir, fica null e a UI de pontos-a-ganhar some.
  useEffect(() => {
    if (!loja) return;
    let vivo = true;
    rpcFidelidadeRegra({ lojaId: loja.id }).then((r) => { if (vivo) setFidRegraPub(r && r.ativo ? r : null); }).catch(() => {});
    return () => { vivo = false; };
  }, [loja?.id]);

  // Mantém a regra de pontos FRESCA enquanto o cliente decide (carrinho/conta):
  // re-lê ao abrir a gaveta e a cada 60s. O cardápio anônimo não recebe realtime
  // da tabela de regras, então este refresh replica em (quase) tempo real as
  // alterações feitas no painel de Fidelidade — afetando os pedidos ainda abertos.
  useEffect(() => {
    if (!loja || (aba !== "carrinho" && aba !== "conta")) return;
    let vivo = true;
    const carregar = () => rpcFidelidadeRegra({ lojaId: loja.id }).then((r) => { if (vivo) setFidRegraPub(r && r.ativo ? r : null); }).catch(() => {});
    carregar();
    const iv = setInterval(carregar, 60000);
    return () => { vivo = false; clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, loja?.id]);

  // Cadastra/atualiza o cliente do estabelecimento assim que NOME + TELEFONE
  // forem informados (sem esperar o pedido) — alimenta o CRM da empresa.
  useEffect(() => {
    if (!modoExterno || !loja || telDig.length < 10 || cliente.trim().length < 2) return;
    const t = setTimeout(async () => {
      lembrarNome(loja.id, telDig, cliente);
      try { await (cardapioViaRpc() ? rpcUpsertClientePublico({ lojaId: loja.id, nome: cliente.trim(), telefone: telDig }) : upsertCliente({ nome: cliente.trim(), telefone: telDig, lojaId: loja.id })); }
      catch { /* falha aqui não impede o restante */ }
    }, 900);
    return () => clearTimeout(t);
  }, [telDig, cliente, modoExterno, loja?.id]);

  // Acessibilidade: aplica a escala de texto à raiz do documento (font-size em %),
  // fazendo os textos em rem crescerem junto. Restaura ao desmontar para não
  // "vazar" a escala para outras telas do app. Persiste a escolha do cliente.
  useEffect(() => {
    const html = document.documentElement;
    html.style.fontSize = escalaA11y > 1 ? `${Math.round(escalaA11y * 100)}%` : "";
    try { localStorage.setItem("pedidoPrime:a11yEscala", String(escalaA11y)); } catch { /* storage indisponível */ }
    return () => { html.style.fontSize = ""; };
  }, [escalaA11y]);

  const cicloAcessibilidade = () => {
    setEscalaA11y((v) => {
      const prox = v >= 1.2 ? 1 : Math.round((v + 0.1) * 10) / 10;
      setMsg({ t: "success", m: prox > 1 ? `Texto ampliado (${Math.round(prox * 100)}%) para facilitar a leitura.` : "Tamanho do texto normal." });
      return prox;
    });
  };

  const alternarNotificacoes = async () => {
    if (typeof Notification === "undefined") { setMsg({ t: "error", m: "Seu navegador não suporta notificações." }); return; }
    if (Notification.permission === "granted") { setNotifOn((v) => { setMsg({ t: "success", m: v ? "Notificações pausadas." : "Notificações ativadas — avisaremos quando seu pedido ficar pronto." }); return !v; }); return; }
    if (Notification.permission === "denied") { setMsg({ t: "error", m: "Notificações bloqueadas nas configurações do navegador." }); return; }
    try {
      const p = await Notification.requestPermission();
      if (p === "granted") { setNotifOn(true); setMsg({ t: "success", m: "Notificações ativadas — avisaremos quando seu pedido ficar pronto." }); }
      else setMsg({ t: "error", m: "Sem permissão para notificar. Você pode ativar nas configurações." });
    } catch { setMsg({ t: "error", m: "Não foi possível ativar as notificações agora." }); }
  };

  const currentTable = mesa ? `Mesa ${String(mesa).padStart(2, "0")}` : "";
  // O pedido só deixa de ser acompanhado quando estiver CONCLUÍDO: pago E entregue/retirado.
  // Enquanto faltar uma das duas, continua aparecendo com o status do estágio atual.
  const concluido = (o) => o.paymentStatus === "paid" && o.status === "delivered";
  const meusPedidos = modoExterno
    ? orders.filter((o) => telDig && o.clienteTelefone === telDig && o.status !== "cancelled" && !concluido(o))
    : orders.filter((o) => o.table === currentTable && o.command === comanda && o.status !== "cancelled" && !concluido(o));
  // Pedidos já encerrados (cancelados ou concluídos) do mesmo cliente/comanda — só leitura, na lista "Anteriores".
  const pedidosAnteriores = (modoExterno
    ? orders.filter((o) => telDig && o.clienteTelefone === telDig)
    : orders.filter((o) => o.table === currentTable && o.command === comanda)
  ).filter((o) => o.status === "cancelled" || concluido(o));
  // Conversa com a loja pelo WhatsApp, quando ela cadastrou um número válido.
  const urlFalarComLoja = numeroWhatsAppValido(cfgExt.whatsappNumero) ? `https://wa.me/${normalizarNumeroWhatsApp(cfgExt.whatsappNumero)}` : "";
  // Notificação do navegador quando um pedido acompanhado fica PRONTO (só se o
  // cliente ativou em "Notificações e novidades"). Dispara uma vez por pedido.
  const prontoNotifRef = useRef(new Set());
  useEffect(() => {
    if (!notifOn || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const o of meusPedidos) {
      if (o.status === "ready" && !prontoNotifRef.current.has(o.id)) {
        prontoNotifRef.current.add(o.id);
        try { new Notification("Seu pedido está pronto!", { body: `${loja?.nome || "Pedido"}${currentTable ? " · " + currentTable : ""}`, tag: `pp-pronto-${o.id}` }); } catch { /* notificação indisponível */ }
      }
    }
  }, [meusPedidos, notifOn, loja?.nome, currentTable]);
  // Pesquisa de Satisfação SÓ no fim: quando um pedido feito por este aparelho CONCLUIR
  // (pago + retirado/entregue). Mostra uma vez por pedido.
  // Guarda os pedidos pendentes vistos AINDA ATIVOS nesta sessão — só eles podem
  // abrir a pesquisa ao concluir (evita disparar por um pedido antigo já concluído
  // carregado do banco ao digitar a comanda). É um ref (não reinicia por re-render).
  const pendVistosAtivosRef = useRef(new Set());
  useEffect(() => {
    // A pesquisa NÃO deve abrir para um pedido que já chegou concluído (ex.: ao
    // DIGITAR A COMANDA, `orders` recarrega e pode trazer um pedido antigo, de
    // outra sessão, já pago+entregue). Só pesquisamos um pedido cujo CICLO
    // acompanhamos NESTA sessão: registramos os pendentes vistos ainda ATIVOS e
    // só disparamos quando um deles TRANSICIONA para concluído sob nossos olhos.
    // (+ não interromper: adia enquanto gaveta/modal aberto — aba/detalhe.)
    if (survey || aba || detalhe) return;
    const pend = lerSetLS(SURVEY_PEND_KEY);
    if (pend.size === 0) return;
    const done = lerSetLS(SURVEY_DONE_KEY);
    const concl = (o) => o.paymentStatus === "paid" && o.status === "delivered";
    for (const o of orders) {
      if (pend.has(o.id) && !done.has(o.id) && !concl(o)) pendVistosAtivosRef.current.add(o.id);
    }
    const alvo = orders.find((o) => pend.has(o.id) && !done.has(o.id) && concl(o) && pendVistosAtivosRef.current.has(o.id));
    if (alvo) setSurvey({ pedidoId: alvo.id, mesa: alvo.table, origem: (alvo.table === "Externo" || /^EXT-/.test(alvo.command || "")) ? "externo" : "mesa" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, survey, aba, detalhe]);
  const resumoMesa = resumoDosPedidos(meusPedidos, taxaPct); // mesma conta do caixa
  const subtotal = resumoMesa.subtotal;
  const totalMesa = resumoMesa.total;
  const totalCart = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  // Taxa de entrega (Cardápio externo › Entrega e retirada): cobrada no total do pedido de entrega — o servidor
  // guarda o mesmo valor no pedido (migration 291). Não conta para o pedido mínimo nem gera pontos.
  const taxaEntregaCfg = parseMoedaBR(cfgExt.taxaEntrega);
  const taxaEntregaCart = modoExterno && tipoPedido === "entrega" && taxaEntregaCfg > 0 ? taxaEntregaCfg : 0;
  const economiaCart = cart.reduce((s, i) => s + (Number(i.economiaUnit) || 0) * i.quantity, 0);
  const qtdCart = cart.reduce((s, i) => s + i.quantity, 0);
  // Fidelidade (incentivo): pontos que o cliente ganha nesta compra e o saldo
  // atual em R$. Só quando há regra ativa (leitura pública, migration 074).
  const valorPorPontoPub = Number(fidRegraPub?.valorPorPonto) || 0;
  const pontosPorRealPub = Number(fidRegraPub?.pontosPorReal) || 100;
  // Pontos sobre o total a pagar: o consumo no local (mesa ou pedido externo "local") soma a taxa de serviço.
  const carrinhoComTaxa = !modoExterno || tipoPedido === "local";
  const pontosGanharCart = pontosPor(totalCart + (carrinhoComTaxa ? valorDaTaxa(totalCart, taxaPct) : 0), valorPorPontoPub);
  // Pontos da CONTA — considera SOMENTE os pedidos ainda NÃO quitados (os já
  // pagos já creditaram). Recalcula a cada item adicionado/cancelado/pago e a
  // cada mudança da regra (fidRegraPub atualiza em tempo real).
  const totalAberto = resumoDosPedidos(meusPedidos.filter((o) => o.paymentStatus !== "paid"), taxaPct).total;
  const pontosGanharConta = pontosPor(totalAberto, valorPorPontoPub);
  const clienteIdentificado = telDig.length >= 10;
  const reaisEmPontosSaldo = reaisDosPontos(saldoPontos, pontosPorRealPub);
  // Visão geral da conta: texto e tom do selo derivam dos status oficiais
  // (operacional e de pagamento), nunca de um valor inventado.
  const {
    contaSolicitada,
    contaPaga,
    podeFechar,
    texto: statusGeralConta,
    tom: tomStatusGeral,
  } = resumoStatusDaConta(meusPedidos);
  // Conta "paga só depois do consumo": nenhum pedido dela declarou forma de
  // pagamento no ato (consumo no local e mesa/QR sempre ficam assim;
  // retirada ou entrega com forma escolhida, não). É dado real por pedido
  // (pagamentoForma), não um palpite pelo tipoPedido atual.
  const pagamentoPosteriorConta = meusPedidos.length > 0 && meusPedidos.every((o) => !o.pagamentoForma);
  // meusPedidos vem do mais recente para o mais antigo (mesma ordem de
  // `orders`, já ordenado pelo backend); o último da lista é o mais antigo, ou
  // seja, o horário de abertura da conta.
  const contaAbertaEm = meusPedidos.length > 0 ? meusPedidos[meusPedidos.length - 1].createdAt : null;

  // Roteamento por setor (cozinha/bar) — para o acompanhamento por setor
  const setorPorNomeProd = useMemo(() => { const m = {}; produtos.forEach((p) => { if (p.setorId != null) m[p.name] = p.setorId; }); return m; }, [produtos]);
  const setorNomePorId = useMemo(() => { const m = {}; setores.forEach((s) => { if (s.id != null) m[s.id] = s.nome; }); return m; }, [setores]);
  // Setor REAL do item: o setor CADASTRADO vinculado ao produto (mesma regra da operação).
  // Sem vínculo, cai na heurística por categoria.
  const setorDoItemCli = (it) => {
    const sid = setorPorNomeProd[it.name];
    const nome = sid != null ? (setorNomePorId[sid] || "") : "";
    if (nome) return nome;
    const cat = produtos.find((p) => p.name === it.name)?.category || "";
    if (/bebida|drink|suco|refri/i.test(cat)) return "Bar";
    if (/sobremesa|doce|bolo|sweet/i.test(cat)) return "Sobremesa";
    return "Cozinha";
  };
  const ordemSetoresCli = useMemo(() => setores.filter((s) => s.ativo !== false).map((s) => s.nome), [setores]);
  const setoresDoPedido = (o) => {
    const pres = [...new Set((o.items || []).map(setorDoItemCli))];
    return [...ordemSetoresCli.filter((n) => pres.includes(n)), ...pres.filter((n) => !ordemSetoresCli.includes(n))];
  };
  function addConfigurado(item) {
    if (bloqueioHorario) { setDetalhe(null); setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) }); return; }
    setCart((c) => [...c, { ...item, _uid: Date.now() + Math.random() }]);
    setDetalhe(null);
  }
  function removerItem(uid) { setCart((c) => c.filter((i) => i._uid !== uid)); }
  function limparCarrinho() { setCart([]); setConfirmarLimpar(false); }
  // Quantidade no carrinho: diminuir até zero cai na confirmação de remoção já
  // existente; item de combo não aumenta (o combo é um pacote fechado).
  function alterarQtd(item, delta) {
    if (delta < 0 && item.quantity <= 1) { pedirRemover(item); return; }
    if (delta > 0 && item.comboId) return;
    setCart((c) => c.map((i) => (i._uid === item._uid ? { ...i, quantity: i.quantity + delta } : i)));
  }

  // "Peça também": destaques da casa que ainda não estão no carrinho (no máximo 2).
  const sugestoesCarrinho = bloqueioHorario ? [] : destaquesCasa
    .filter((p) => !cart.some((i) => i.id === p.id))
    .slice(0, 2)
    .map((p) => { const promo = promoDoProduto(p); return { id: p.id, name: p.name, price: promo ? promo.preco : p.price, produto: p, promo }; });
  // Produto sem escolhas entra direto; o que pede escolha (ponto, adicionais…) abre a tela do produto.
  function adicionarSugestao(s) {
    if (produtoEhSimples(s.produto, gruposOpcoes)) { addConfigurado(itemDeCarrinho({ ...s.produto, lojaId: s.produto.lojaId ?? loja?.id }, s.promo)); return; }
    setAba(null);
    abrirProduto(s.produto, s.promo);
  }
  // "Pedir de novo": refaz o pedido com o cadastro de hoje e leva ao carrinho.
  function pedirDeNovo(pedido) {
    if (bloqueioHorario) { setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) }); return; }
    const { itens, faltando } = montarItensParaRepetir(pedido, { produtos, grupos: gruposOpcoes, opcoes, promoDoProduto });
    if (itens.length === 0) { setMsg({ t: "error", m: "Os itens deste pedido não estão disponíveis agora." }); return; }
    setCart((c) => [...c, ...itens.map((i, n) => ({ ...i, lojaId: i.lojaId ?? loja?.id, _uid: Date.now() + Math.random() + n }))]);
    setAba("carrinho");
    setMsg(faltando.length > 0
      ? { t: "error", m: `Não disponível agora: ${faltando.join(", ")}. Os outros itens estão no carrinho.` }
      : { t: "success", m: "Itens do pedido adicionados ao carrinho." });
  }

  // Chamados de mesa (garçom/ajuda/limpeza) — só no modo mesa (QR na mesa)
  async function chamar(tipo, rotulo) {
    if (!loja || chamandoRef.current) return;
    chamandoRef.current = true;
    setChamando(tipo);
    const args = { lojaId: loja.id, mesa: mesa ? `Mesa ${String(mesa).padStart(2, "0")}` : "", comanda: comanda || "", tipo };
    try { await (cardapioViaRpc() ? rpcCriarChamadoPublico(args) : criarChamado(args)); setMsg({ t: "success", m: `${rotulo} — a equipe foi avisada.` }); }
    catch { setMsg({ t: "error", m: "Não foi possível enviar o chamado agora." }); }
    finally { chamandoRef.current = false; setChamando(""); }
  }

  async function enviar() {
    if (cart.length === 0) return;
    // Trava síncrona contra duplo clique ou toque: "enviando" (estado) só chega
    // ao botão depois de um re-render, e a revalidação da ocupação da mesa
    // abaixo é assíncrona; sem a trava, dois toques rápidos poderiam criar dois
    // pedidos antes de o botão ser desabilitado.
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    let janelaWhatsapp = null;
    try {
      if (bloqueioHorario) return setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) });

      // Revalida a ocupação da mesa direto no backend antes de concluir, para
      // não depender de cache nem de concorrência. Se a mesa ficou ocupada
      // durante a navegação e o cliente ainda não confirmou isso, pede a
      // confirmação agora e NÃO envia (ele confirma e toca em enviar de novo).
      if (!modoExterno && statusMesa?.existe && !ocupacaoConfirmada) {
        const fresco = await rpcStatusMesa({ lojaId: loja.id, mesaNumero: Number(mesa), mesaId: mesaIdURL });
        if (fresco?.ocupada) {
          setStatusMesa(fresco);
          return;
        }
      }

      const obsPedido = limparObservacaoDoPedido(observacaoPedido);
      const { itens, itensV2 } = montarItensDoPedido(cart, obsPedido);

      const pagamento = validarPagamentoAgora({
        exigePagamentoAgora,
        formasPagto,
        formaPagto,
        trocoResposta,
        trocoValor,
        totalComEntrega: totalCart + taxaEntregaCart,
        parseMoeda: parseMoedaBR,
        formatarMoeda: formatCurrency,
      });
      if (pagamento.erro) return setMsg({ t: "error", m: pagamento.erro });
      const { formaSel, trocoParaNum } = pagamento;

      let novo;
      // 'local' | 'retirada' | 'entrega', enviado à RPC V2 (rótulo da mesa, sem
      // valor financeiro).
      let tipoEntregaSel = null;
      if (modoExterno) {
        const validacao = validarPedidoExterno({
          aceitaExterno,
          opcoesEntrega,
          tipoPedido,
          minimoExterno,
          totalCart,
          cliente,
          telefoneDigitos: telDig,
          erroEndereco: pedeEnderecoAgora ? problemaDoEndereco(endereco) : null,
          formatarMoeda: formatCurrency,
        });
        if (validacao.erro) return setMsg({ t: "error", m: validacao.erro });
        tipoEntregaSel = validacao.opcao.id;

        // Reserva a aba dentro do clique do cliente; a URL final só é aplicada
        // depois que o Pedido Prime confirmar a gravação do pedido.
        if (usarPedidoWhatsapp) janelaWhatsapp = window.open("about:blank", "_blank");
        setEnviando(true);
        lembrarNome(loja.id, telDig, cliente);
        try {
          await (cardapioViaRpc()
            ? rpcUpsertClientePublico({ lojaId: loja.id, nome: cliente.trim(), telefone: telDig })
            : upsertCliente({ nome: cliente.trim(), telefone: telDig, lojaId: loja.id }));
        } catch {
          /* falha aqui não impede o restante */
        }
        novo = montarPedidoExterno({
          opcao: validacao.opcao,
          telefoneDigitos: telDig,
          cliente,
          itens,
          lojaId: loja.id,
          formaSel,
          momentoPagto,
          trocoParaNum,
          observacao: obsPedido,
          enderecoEmLinha: pedeEnderecoAgora ? enderecoEmLinha(endereco) : null,
        });
      } else {
        const validacao = validarPedidoMesa({
          podeMesa,
          mesa,
          mesaValida,
          comanda,
          prefixoLoja: loja.prefixo,
          comandaValida: isValidCommand,
        });
        if (validacao.erro) return setMsg({ t: "error", m: validacao.erro });
        setEnviando(true);
        // Identificação opcional na mesa: com telefone válido, o cliente é
        // cadastrado e vinculado e o pedido grava clienteTelefone. É o que
        // permite acumular pontos e ver o saldo; sem telefone o pedido segue
        // anônimo (sem pontos).
        const telMesa = telDig.length >= 10 ? telDig : null;
        if (telMesa) {
          try {
            await (cardapioViaRpc()
              ? rpcUpsertClientePublico({ lojaId: loja.id, nome: cliente.trim() || "Cliente", telefone: telMesa })
              : upsertCliente({ nome: cliente.trim() || "Cliente", telefone: telMesa, lojaId: loja.id }));
          } catch {
            /* cadastro tolerante: não bloqueia o envio do pedido */
          }
        }
        novo = montarPedidoMesa({
          mesaRotulo: currentTable,
          comanda,
          cliente,
          telefoneMesa: telMesa,
          itens,
          lojaId: loja.id,
          formaSel,
          momentoPagto,
          trocoParaNum,
        });
      }

      try {
        let pedidoId = novo.id;
        const mesaNumero = modoExterno ? null : Number(mesa) || null;
        const mesaId = modoExterno ? null : mesaIdURL;
        // Único caminho de criação do pedido público (correção P0.1): a
        // segurança da gravação não depende da flag CARDAPIO_PUBLICO_VIA_RPC e
        // não existe caminho alternativo de inserção direta em tab_pedidos ou
        // tab_impressoes_cozinha pelo navegador. Preço, opções e adicionais,
        // setor, impressora, regras de config_externo (aceita pedido,
        // modalidade, pedido mínimo) e forma e momento de pagamento são
        // validados e calculados no servidor (migration 119), e a fila de
        // impressão é gravada lá dentro, na mesma transação. Se a RPC falhar, o
        // catch mostra um erro controlado ao cliente, SEM voltar ao RPC legado
        // (pub_criar_pedido, hoje fechado para anon e authenticated) e SEM
        // inserção direta pelo navegador.
        const dadosPedido = {
          lojaId: loja.id,
          canal: modoExterno ? "externo" : "interno",
          itens: itensV2,
          mesaNumero,
          mesaId,
          comanda: novo.command,
          cliente: novo.customer,
          telefone: novo.clienteTelefone || "",
          tipoEntrega: tipoEntregaSel,
          formaPagamentoId: formaSel?.id ?? null,
          trocoPara: trocoParaNum,
          observacaoPedido: obsPedido,
        };
        // Entrega com endereço (a loja pede): função própria, que cria o pedido
        // pelas mesmas regras e grava o endereço junto.
        const idGravado = pedeEnderecoAgora
          ? await criarPedidoEntrega(supabase, { ...dadosPedido, endereco })
          : await rpcCriarPedidoPublicoV2(dadosPedido);
        if (idGravado) pedidoId = idGravado;

        // A pesquisa de satisfação NÃO aparece agora, só quando o pedido
        // CONCLUIR (pago e retirado/entregue). O pedido entra como pendente.
        try {
          const pendentes = lerSetLS(SURVEY_PEND_KEY);
          pendentes.add(pedidoId);
          salvarSetLS(SURVEY_PEND_KEY, pendentes);
        } catch {
          /* o pedido já foi criado; falha aqui só adia o convite da pesquisa */
        }

        if (usarPedidoWhatsapp) {
          const urlWhatsapp = criarUrlPedidoWhatsApp(cfgExt.whatsappNumero, {
            pedido: { ...novo, lojaNome: loja.nome },
            pedidoId,
            total: totalCart + taxaEntregaCart,
            taxaEntrega: taxaEntregaCart,
            formaPagamento: formaSel?.label || "",
            momentoPagamento: momentoPagto,
            introducao: cfgExt.whatsappMensagem,
          });
          if (urlWhatsapp) {
            if (janelaWhatsapp && !janelaWhatsapp.closed) janelaWhatsapp.location.href = urlWhatsapp;
            else window.location.href = urlWhatsapp;
          }
        }

        setPedidoConfirmado(
          montarPedidoConfirmado({
            novo,
            pedidoId,
            modoExterno,
            mesaRotulo: currentTable,
            enderecoResumido: pedeEnderecoAgora ? enderecoCurto(endereco) : null,
            tipoEntregaSel,
            formaSel,
            momentoPagto,
            trocoParaNum,
            total: totalCart + taxaServicoCart + taxaEntregaCart,
            usarPedidoWhatsapp,
            avisosWhatsapp: cfgExt.avisosWhatsapp,
            formatarMoeda: formatCurrency,
          }),
        );
        setCart([]);
        setTrocoResposta("");
        setTrocoValor("");
        setObservacaoPedido("");
        setAba("confirmado");
        if (pedeEnderecoAgora && salvarEndereco) guardarEnderecoSalvo(loja.id, endereco);
        else setEndereco(ENDERECO_VAZIO);
      } catch (e) {
        if (janelaWhatsapp && !janelaWhatsapp.closed) janelaWhatsapp.close();
        console.error("Erro ao criar pedido:", e);
        setMsg({ t: "error", m: traduzirErroDoPedido(e) });
      } finally {
        setEnviando(false);
      }
    } finally {
      enviandoRef.current = false;
    }
  }

  // Grava a pesquisa de satisfação (tolerante: falha NÃO impede a finalização).
  async function salvarPesquisa({ notas, comentario }) {
    if (!survey) return;
    const dados = { pedidoId: survey.pedidoId, lojaId: loja.id, telefone: telDig || "", mesa: survey.mesa, origem: survey.origem, notas, comentario: (comentario || "").trim() };
    try { await (cardapioViaRpc() ? rpcPesquisaSatisfacao(dados) : inserirPesquisaSatisfacao(dados)); }
    catch (e) { console.error("Falha ao salvar a pesquisa de satisfação (pedido finalizado mesmo assim):", e); }
  }
  function marcarPesquisaConcluida(id) {
    if (!id) return;
    const pend = lerSetLS(SURVEY_PEND_KEY); pend.delete(id); salvarSetLS(SURVEY_PEND_KEY, pend);
    const done = lerSetLS(SURVEY_DONE_KEY); done.add(id); salvarSetLS(SURVEY_DONE_KEY, done);
  }
  // "Enviar avaliação": grava se houver nota/comentário; senão trata como sem avaliação.
  async function finalizarComPesquisa({ notas, comentario }) {
    const temNota = Object.values(notas || {}).some((v) => Number(v) > 0) || (Array.isArray(notas?.etiquetas) && notas.etiquetas.length > 0);
    const temComentario = (comentario || "").trim().length > 0;
    if (temNota || temComentario) await salvarPesquisa({ notas, comentario });
    marcarPesquisaConcluida(survey?.pedidoId);
    setSurvey(null);
    setMsg({ t: "success", m: (temNota || temComentario) ? "Obrigado pela sua avaliação!" : "Tudo certo, obrigado!" });
  }
  // Cancelamento pelo cliente (migration 286): só pedido do link, deste
  // telefone, ainda "Recebido" e não pago. A regra de verdade é a do banco;
  // aqui só se decide mostrar ou não o botão.
  const podeCancelarPedido = (pedido) =>
    modoExterno &&
    !cancelamentoIndisponivel &&
    cardapioViaRpc() &&
    pedido.status === "received" &&
    pedido.paymentStatus !== "paid" &&
    /^\s*Externo/i.test(pedido.table || "") &&
    telDig.length >= 10;
  async function confirmarCancelamento() {
    const alvo = pedidoCancelar;
    if (!alvo || cancelando) return;
    setCancelando(true);
    try {
      const resposta = await rpcCancelarPedidoPublico({ lojaId: loja.id, pedidoId: alvo.id, telefone: telDig });
      if (resposta.ok) {
        setOrders((lista) =>
          lista.map((o) =>
            o.id === alvo.id ? { ...o, status: "cancelled", cancelReason: "Cancelado pelo cliente" } : o,
          ),
        );
        setMsg({ t: "success", m: "Pedido cancelado." });
      } else if (resposta.codigo === "indisponivel") {
        setCancelamentoIndisponivel(true);
        setMsg({ t: "error", m: "O cancelamento pelo aplicativo não está disponível. Fale com a loja." });
      } else {
        setMsg({ t: "error", m: mensagemCancelamento(resposta.codigo) });
      }
    } catch (e) {
      console.error("Erro ao cancelar o pedido:", e);
      const excedeuTentativas = /Muitas tentativas/i.test(String(e?.message || ""));
      setMsg({
        t: "error",
        m: excedeuTentativas
          ? "Muitas tentativas. Aguarde alguns minutos."
          : "Não foi possível cancelar agora. Tente de novo ou fale com a loja.",
      });
    } finally {
      setCancelando(false);
      setPedidoCancelar(null);
    }
  }
  // "Finalizar sem avaliar".
  function finalizarSemPesquisa() {
    marcarPesquisaConcluida(survey?.pedidoId);
    setSurvey(null);
    setMsg({ t: "success", m: "Tudo certo, obrigado!" });
  }

  // 2º passo (depois do diálogo): solicita ou reenvia o fechamento da conta ao
  // caixa. A trava síncrona (solicitandoRef) vale contra clique duplo, como em
  // enviar()/enviandoRef: sem ela, dois toques rápidos no botão do diálogo
  // poderiam disparar duas solicitações antes de "solicitando" chegar ao botão.
  async function confirmarSolicitarConta() {
    setConfirmarFechamento(false);
    if (!podeFechar || solicitandoRef.current) return;
    solicitandoRef.current = true;
    setSolicitando(true);
    const reenvio = contaSolicitada;
    try {
      const comPontos = usarPontos && saldoPontos > 0;
      // O cardápio público (chamador anônimo) usa só a RPC pública
      // pub_solicitar_conta, nunca uma RPC interna app_*: essas exigem
      // authenticated e anon nunca recebe EXECUTE nelas (migration 132). O
      // ramo alternativo foi removido porque cardapioViaRpc() é sempre true
      // (CARDAPIO_PUBLICO_VIA_RPC é literal `true` em src/lib/authMode.js, sem
      // depender de env ou banco).
      const comandas = [...new Set(meusPedidos.map((o) => o.command).filter(Boolean))];
      await Promise.all(
        comandas.map((comandaConta) =>
          rpcSolicitarContaPublico({ lojaId: loja.id, comanda: comandaConta, usarPontos: comPontos }),
        ),
      );
      const aviso = comPontos
        ? "Fechamento solicitado — o caixa vai aplicar seus pontos."
        : reenvio
          ? "Solicitação reenviada ao caixa."
          : "Fechamento solicitado ao caixa.";
      setMsg({ t: "success", m: aviso });
    } catch {
      setMsg({ t: "error", m: "Erro ao solicitar a conta. Tente novamente." });
    } finally {
      setSolicitando(false);
      solicitandoRef.current = false;
    }
  }

  // ── Estados de carregamento/erro ───────────────────────────
  if (loja === undefined) return <CardapioSkeleton />;
  if (loja === null) return <CxAvisoTela titulo="Empresa não encontrada">Verifique o link ou o QR Code do cardápio.</CxAvisoTela>;

  // ── Consulta read-only por comanda (QR do relatório) ───────────
  // Mostra os pedidos/itens vinculados à comanda escaneada. Independe do canal
  // externo estar habilitado (é consulta, não pedido) — por isso vem antes.
  if (consultaComanda) {
    const pedidosC = orders
      .filter((o) => o.command === comanda && o.status !== "cancelled")
      .sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
    const subtotalPedido = (o) => o.items.reduce((a, i) => a + i.price * i.quantity, 0);
    const subtotalC = pedidosC.reduce((s, o) => s + subtotalPedido(o), 0);
    const { taxa: taxaC, total: totalC } = resumoDosPedidos(pedidosC, taxaPct);
    // Base dos pontos: o total a pagar; com a conta em aberto, só os pedidos ainda NÃO quitados (os pagos já creditaram).
    const totalAbertoC = resumoDosPedidos(pedidosC.filter((o) => o.paymentStatus !== "paid"), taxaPct).total;
    const itensC = pedidosC.reduce((s, o) => s + o.items.reduce((a, i) => a + (i.quantity || 0), 0), 0);
    // Agrupa os pedidos por DIA (sem agrupar por comanda) — cada dia vira uma
    // seção com seu próprio subtotal + taxa, na mesma ordem cronológica.
    const diasC = [];
    for (const o of pedidosC) {
      const k = diaKeyConsulta(o.createdAtISO);
      let g = diasC.length && diasC[diasC.length - 1].key === k ? diasC[diasC.length - 1] : null;
      if (!g) { g = { key: k, iso: o.createdAtISO, pedidos: [], subtotal: 0 }; diasC.push(g); }
      g.pedidos.push(o); g.subtotal += subtotalPedido(o);
    }
    const pagaC = pedidosC.length > 0 && pedidosC.every((o) => o.paymentStatus === "paid");
    const solicC = pedidosC.some((o) => o.paymentStatus === "requested");
    const tituloConta = pagaC ? "Pagamento confirmado" : solicC ? "Fechamento solicitado" : "Conta em aberto";
    const pontosC = valorPorPontoPub > 0 ? pontosPor(pagaC ? totalC : totalAbertoC, valorPorPontoPub) : 0;

    return (
      <div data-theme="light" className="tema-claro-area w-full max-w-full overflow-x-clip" style={{ minHeight: "100dvh" }}>
        <div className="cx cx-tela">
          <CxCabecalhoInterno loja={loja.nome} titulo={comandaVisivel(comanda) ? "Consulta da comanda" : "Consulta de pedidos"} />
          <div className="cx-corpo">
            <div className="cx-card cx-row cx-cc-codigo">
              <span className="cx-cc-comanda">{rotuloComanda(comanda) || "Seus pedidos"}</span>
              {pedidosC.length > 0 && <span className="cx-ck-ajuda">{pedidosC.length} pedido{pedidosC.length > 1 ? "s" : ""} · {itensC} {itensC === 1 ? "item" : "itens"}</span>}
            </div>

            {pedidosC.length === 0 ? (
              <div className="cx-card cx-cart-vazio">
                {pedidosSync ? (
                  <div>
                    <p className="cx-mp-vazio-titulo">Nenhum pedido nesta comanda ainda</p>
                    <p>Assim que um pedido for lançado {rotuloComanda(comanda) ? `na ${rotuloComanda(comanda)}` : "para você"}, ele aparece aqui automaticamente.</p>
                  </div>
                ) : (
                  <p className="cx-mp-vazio-titulo"><CkIconSpinner /> Buscando os pedidos da comanda…</p>
                )}
              </div>
            ) : (
              <>
                {diasC.map((dia) => (
                  <section key={dia.key} className="cx-cc-dia">
                    <div className="cx-row cx-cc-dia-cab">
                      <h2 className="cx-display cx-h2 cx-h2--menor">{rotuloDiaConsulta(dia.iso)}</h2>
                      <span className="cx-ck-ajuda">{dia.pedidos.length} pedido{dia.pedidos.length > 1 ? "s" : ""} · {formatCurrency(resumoDosPedidos(dia.pedidos, taxaPct).total)}</span>
                    </div>
                    {dia.pedidos.map((o) => (
                      <article key={o.id} className="cx-card cx-ck-bloco">
                        <div className="cx-row">
                          <div><p className="cx-mp-num">{rotuloNumeroPedido(o)}</p>{o.createdAt && <p className="cx-ck-ajuda">Realizado às {o.createdAt}</p>}</div>
                          <span className={`cx-mp-selo cx-mp-selo--${o.status}`}>{statusClienteLabel(o, modoEntregaPedido(o, true))}</span>
                        </div>
                        {o.items.map((it, idx) => (
                          <div key={idx} className="cx-ck-item">
                            <span className="cx-ck-item-qtd">{it.quantity}x</span>
                            <div className="cx-ck-item-info"><p>{it.name}</p>{it.observation && <p className="cx-ck-item-det">{it.observation}</p>}</div>
                            <span className="cx-ck-item-preco">{formatCurrency(it.price * it.quantity)}</span>
                          </div>
                        ))}
                        <div className="cx-ck-fio" />
                        <div className="cx-row cx-ck-ajuda"><span>Subtotal do pedido</span><span>{formatCurrency(subtotalPedido(o))}</span></div>
                      </article>
                    ))}
                  </section>
                ))}

                <section className="cx-card cx-ck-bloco" aria-label="Conta">
                  <div className="cx-mp-conta-info"><CkIconCarteira width={20} height={20} style={{ flexShrink: 0 }} /><p><b>{tituloConta}</b></p></div>
                  <div className="cx-totais">
                    <div><span>Subtotal</span><span>{formatCurrency(subtotalC)}</span></div>
                    {taxaC > 0 && <div><span>Taxa de serviço ({textoDoPercentual(taxaPct)}%)</span><span>{formatCurrency(taxaC)}</span></div>}
                    <div className="cx-total"><span>{pagaC ? "Total pago" : "Total"}</span><span>{formatCurrency(totalC)}</span></div>
                  </div>
                  {pontosC > 0 && <p className="cx-pontos-nota">{pagaC ? "Pontos creditados" : "Pontos desta conta"}: +{pontosC.toLocaleString("pt-BR")}</p>}
                </section>
                <p className="cx-nota">Atualiza automaticamente · Consulta somente leitura</p>
              </>
            )}
            {pedidosOffline && <p className="cx-nota cx-nota--alerta">Reconectando à atualização em tempo real…</p>}
          </div>
        </div>
      </div>
    );
  }
  if (!canalPermitido) {
    return mesaURL ? (
      <CxAvisoTela titulo="QR por mesa indisponível">
        O QR Code por mesa está disponível nos modos Interno ou Ambos.
      </CxAvisoTela>
    ) : (
      <CxAvisoTela titulo="Cardápio externo indisponível">
        Esta empresa não habilitou o cardápio digital para o cliente.
      </CxAvisoTela>
    );
  }
  if (mesaURL && !mesaValida) return <CxAvisoTela titulo="QR Code inválido">Esta mesa não foi encontrada ou está inativa. Fale com a equipe do estabelecimento.</CxAvisoTela>;
  // Nunca libera o cardápio antes de saber se a mesa está ocupada — evita
  // qualquer flash do cardápio antes do modal de confirmação aparecer.
  if (mesaURL && podeMesa && statusMesa === null) return <CxAvisoTela carregando titulo="Verificando a mesa…" />;
  // Cliente recusou a confirmação de mesa ocupada — bloqueia e orienta a
  // escanear o QR certo (não deixa seguir para o cardápio).
  if (mesaURL && ocupacaoRecusada) return <CxAvisoTela titulo="Confira o QR Code">Escaneie o QR Code afixado na sua mesa para continuar.</CxAvisoTela>;
  // Confirmação OBRIGATÓRIA de mesa ocupada — status vem sempre do backend
  // (pub_status_mesa, migration 067), nunca de cache. Só aparece quando
  // realmente ocupada (nunca para mesa disponível) e bloqueia o cardápio até
  // o cliente responder.
  if (mesaURL && statusMesa?.ocupada && !ocupacaoConfirmada) {
    const numeroFmt = String(statusMesa.numero ?? mesaURL).padStart(2, "0");
    return (
      <div data-theme="light" className="tema-claro-area" style={{ minHeight: "100dvh" }}>
        <CxDialogo titulo="Esta mesa já está ocupada." empilhado fecharNoFundo={false}
          rotuloConfirmar={`Sim, estou na Mesa Nº ${numeroFmt}`} rotuloCancelar="Não, cancelar"
          onConfirmar={() => setOcupacaoConfirmada(true)} onCancelar={() => setOcupacaoRecusada(true)}>
          Você está realmente na <b>Mesa Nº {numeroFmt}{statusMesa.nome ? ` — ${statusMesa.nome}` : ""}</b>? Ao continuar, seu pedido será adicionado aos pedidos já existentes desta mesa.
        </CxDialogo>
      </div>
    );
  }

  // ── Tela de boas-vindas (QR da mesa ou link externo) ──────────
  // Mora em src/pages/cardapio/CardapioBoasVindas.jsx (cores e tipografia nos
  // tokens --client-* oficiais).
  // Condições do pedido: só o que a loja configurou e o banco entrega ao
  // cardápio público; sem dado, a célula não aparece.
  // Endereço e telefone são dados que a loja escolhe divulgar (migration
  // 285); sem cadastro, nada aparece.
  const enderecoDaLoja = String(cfgExt.enderecoLoja || "").trim();
  const telefoneDaLoja = mascararTelefone(String(cfgExt.telefoneLoja || ""));
  const condicoes = !modoExterno ? [] : [
    tipoPedido === "entrega" && cfgExt.tempoEntregaMin && { curto: "Tempo", longo: "Tempo", valor: `${String(cfgExt.tempoEntregaMin).replace("-", "–")} min` },
    tipoPedido === "entrega" && taxaEntregaCfg > 0 && { curto: "Taxa", longo: "Taxa", valor: formatCurrency(taxaEntregaCfg) },
    minimoExterno > 0 && { curto: "Mínimo", longo: "Pedido mínimo", valor: formatCurrency(minimoExterno) },
  ].filter(Boolean);
  const lojaFechada = bloqueioHorario && disp.motivo === MOTIVO.FORA_HORARIO;
  if (etapa === "fechada" && lojaFechada) {
    return (
      <CardapioLojaFechada loja={loja} funcionamento={funcLoja} canal={canalAtual} proximaAbertura={disp.proximaAbertura}
        onVoltar={() => setEtapa("welcome")} onVerCardapio={() => setEtapa("cardapio")} />
    );
  }
  if (etapa === "welcome") {
    const lojaStatus = abertoAgora ? "aberto" : disp.motivo === MOTIVO.FORA_HORARIO ? "fechado" : null;
    const fechaHoje = abertoAgora ? (disp.intervaloAtual?.fecha || null) : null;
    return (
      <CardapioBoasVindas
        loja={loja} modoExterno={modoExterno} currentTable={currentTable}
        lojaStatus={lojaStatus} fechaHoje={fechaHoje}
        produtos={produtos} catNomePorId={catNomePorId}
        mesa={mesa} meusPedidos={meusPedidos} chamando={chamando} chamar={chamar} msg={msg}
        detalhe={detalhe} gruposOpcoes={gruposOpcoes} opcoes={opcoes} addConfigurado={addConfigurado}
        onFecharDetalhe={() => setDetalhe(null)}
        condicoes={condicoes} rodape={modoExterno ? [enderecoDaLoja, telefoneDaLoja].filter(Boolean).join(" · ") : ""}
        onAbrirCardapio={() => setEtapa(lojaFechada ? "fechada" : "cardapio")}
        onAbrirProduto={(p) => { setEtapa("cardapio"); setDetalhe(p); }}
        onAcompanharPedido={() => { setEtapa("cardapio"); setAba("conta"); }}
      />
    );
  }

  const minimoFalta = modoExterno && minimoExterno > 0 ? Math.max(0, minimoExterno - totalCart) : 0;
  // Quando a forma de pagamento é exigida já no pedido:
  //  - mesa (QR) paga no caixa e não escolhe forma no app;
  //  - consumo no local (pedido externo com tipoPedido "local") paga só no
  //    fechamento da conta, então exigir PIX, cartão ou dinheiro no ato não faz
  //    sentido (o pedido nem está "pago", só fica em aberto até o caixa
  //    fechar);
  //  - só o canal externo de retirada ou entrega pede a forma agora.
  const exigePagamentoAgora = modoExterno && tipoPedido !== "local" && formasPagto.length > 0;
  const pagtoOk =
    !exigePagamentoAgora || (formasPagto.length > 0 && formasPagto.some((f) => f.id === formaPagto));
  const podeEnviar = cart.length > 0 && pagtoOk && !bloqueioHorario && (!modoExterno || (
    aceitaExterno && opcoesEntrega.length > 0 && opcoesEntrega.some((o) => o.id === tipoPedido) && minimoFalta <= 0
  ));
  // Fechamento em passos: cada "Continuar" confere só o que é daquele passo
  // (as mesmas exigências do envio, que continua conferindo tudo no fim).
  function validarPasso(passo) {
    if (passo === "entrega") {
      if (!aceitaExterno) return "Esta empresa não está aceitando pedidos pelo cardápio no momento.";
      if (opcoesEntrega.length === 0) return "Nenhuma forma de pedido (consumo, retirada ou entrega) está disponível no momento.";
      if (!opcoesEntrega.some((o) => o.id === tipoPedido)) return "Escolha como deseja receber o pedido.";
      return pedeEnderecoAgora ? problemaDoEndereco(endereco) : null;
    }
    if (passo === "dados") {
      if (!cliente.trim()) return "Informe o seu nome.";
      if (telDig.length < 10) return "Informe um telefone válido (com DDD).";
      return null;
    }
    if (passo === "mesa") {
      if (!podeMesa) return "O QR Code por mesa está disponível nos modos Interno ou Ambos.";
      if (!mesa || Number(mesa) <= 0) return "Informe o número da mesa.";
      if (!mesaValida) return "Mesa não encontrada ou inativa. Verifique o QR Code.";
      if (!isValidCommand(comanda)) return "Escaneie o QR Code da mesa (comanda) para pedir.";
      if (comanda.split("-")[0] !== loja.prefixo) return `Comanda de outra empresa (${comanda.split("-")[0]}).`;
      return null;
    }
    return null;
  }
  const enderecoCurto = (e) => [[e.xLgr, e.nro].map((v) => String(v || "").trim()).filter(Boolean).join(", "), String(e.xBairro || "").trim()].filter(Boolean).join(" — ");
  const opcoesEntregaTela = opcoesEntrega.map((o) => ({
    ...o,
    label: o.id === "entrega" ? "Entrega" : o.label,
    desc: o.id === "entrega"
      ? ([cfgExt.tempoEntregaMin && `${String(cfgExt.tempoEntregaMin).replace("-", "–")} min`, taxaEntregaCfg > 0 && `taxa ${formatCurrency(taxaEntregaCfg)}`].filter(Boolean).join(" · ") || "Receba no endereço informado")
      : o.id === "retirada" ? "Retire no balcão do estabelecimento"
      : "Pagamento no fechamento da conta",
  }));
  // ── Tela do cardápio ("Premium") ─────────────────────────────
  const ROTULO_TIPO = { entrega: "Entrega", retirada: "Retirada", local: "No local" };
  const mostrarTabs = modoExterno && aceitaExterno && opcoesEntrega.length > 1;
  const textoStatus = !modoExterno
    ? (currentTable ? `${currentTable}${comanda ? " · " + comanda : ""}` : "Cardápio digital")
    : abertoAgora
    ? `Aberto agora${disp.intervaloAtual?.fecha ? ` · fecha às ${disp.intervaloAtual.fecha}` : ""}`
    : disp.motivo === MOTIVO.FORA_HORARIO
    ? `Fechado no momento${disp.proximaAbertura ? ` · abre ${disp.proximaAbertura.emDias === 0 ? "hoje" : disp.proximaAbertura.diaRotulo} às ${disp.proximaAbertura.hora}` : ""}`
    : "Cardápio digital";
  const qtdPorCategoria = Object.fromEntries(gruposNav.map((g) => [g.id, g.produtos.length]));
  // Ofertas sem preço fechado de combo viram cartão simples (levam à categoria).
  const promosCartao = promosVigentes.filter((p) => !combosVigentes.some((c) => c.promo.id === p.id));
  const mostrarOfertas = !termoBusca && (combosVigentes.length > 0 || promosCartao.length > 0);
  const margemRolagem = headerH + catBarH + 8;
  const taxaServicoCart = carrinhoComTaxa ? valorDaTaxa(totalCart, taxaPct) : 0;
  const detalheDoItem = (i) => [
    ...(i.selectedOptions || []).map((o) => o.nome),
    ...(i.removedIngredients || []).map((n) => `Sem ${n}`),
    ...(i.extraIngredients || []).map((n) => `+ ${n}`),
    formatCurrency(i.price),
  ].filter(Boolean).join(" · ");
  // Pedido em andamento mais recente (meusPedidos vem do mais novo para o mais antigo).
  const pedidoRecente = meusPedidos[0] || null;
  const rotuloPedido = pedidoRecente ? statusClienteLabel(pedidoRecente, modoEntregaPedido(pedidoRecente, modoExterno)) : "";
  const textoPedido = !pedidoRecente ? ""
    : meusPedidos.length > 1 ? `${meusPedidos.length} pedidos · ${rotuloPedido}`
    : `${rotuloNumeroPedido(pedidoRecente)} · ${rotuloPedido}`;
  const overlayAberto = !!(aba || detalhe || survey);
  const alturaAviso = aba ? "132px"
    : ehDesktop ? "24px"
    : `calc(env(safe-area-inset-bottom) + ${28 + (cart.length > 0 ? 68 : 0) + (pedidoRecente ? 52 : 0)}px)`;

  const campoBusca = (
    <label className="cx-busca">
      <CkIconBusca width={18} height={18} />
      <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar no cardápio" aria-label="Buscar no cardápio" />
    </label>
  );
  const tabsTipo = mostrarTabs ? (
    <div role="tablist" aria-label="Tipo de pedido" className="cx-tabs">
      {["entrega", "retirada", "local"].map((id) => opcoesEntrega.find((o) => o.id === id)).filter(Boolean).map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={tipoPedido === o.id} onClick={() => escolherTipoPedido(o.id)}
          className={`cx-tab ${tipoPedido === o.id ? "cx-on" : ""}`}>{ROTULO_TIPO[o.id] || o.label}</button>
      ))}
    </div>
  ) : null;
  const pillPedido = pedidoRecente ? (
    <button type="button" className="cx-pill" onClick={() => setAba("conta")} aria-label={`Acompanhar — ${textoPedido}`}>
      <CkIconRelogio width={18} height={18} />
      <span className="cx-pill-txt"><span className="cx-pill-longo">{textoPedido}</span><span className="cx-pill-curto">{rotuloPedido}</span></span>
      <span className="cx-pill-acao">Acompanhar ›</span>
    </button>
  ) : null;
  // Funções de mesa (QR): mesmas ações de antes, agora como ícones brancos no topo azul.
  const acoesMesa = !modoExterno && mesa ? (
    <div className="cx-topo-acoes">
      {[["garcom", CkIconSino, "Garçom", "Chamar garçom"], ["ajuda", CkIconAjuda, "Ajuda", "Pedir ajuda"], ["limpeza", CkIconLimpeza, "Limpeza", "Solicitar limpeza"]].map(([t, Icone, rotulo, aria]) => {
        const emAndamento = chamando === t;
        return (
          <button key={t} type="button" onClick={() => chamar(t, rotulo)} disabled={!!chamando} aria-busy={emAndamento} aria-label={aria} title={aria} className="cx-topo-btn cx-topo-btn--mesa">
            {emAndamento ? <CkIconSpinner /> : <Icone width={20} height={20} />}
          </button>
        );
      })}
      <button type="button" onClick={abrirQr} aria-label="Ver QR Code da mesa" title="Ver QR Code" className="cx-topo-btn cx-topo-btn--mesa"><CkIconQr width={20} height={20} /></button>
    </div>
  ) : null;

  return (
    <div ref={raizRef} data-theme="light" className="tema-claro-area min-h-screen w-full max-w-full overflow-x-clip bg-[var(--client-background)] text-[var(--client-text-primary)]" style={{ minHeight: "100dvh", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      <div className="cx cx-menu">
        {/* Sentinela do topo: quem rola é #root, não a window. */}
        <div ref={topoRef} aria-hidden="true" style={{ scrollMarginTop: 0 }} />

        {/* Topo azul: identidade + status. No celular/tablet rola junto com a
            página; no desktop fica fixo e leva a busca e o tipo de pedido. */}
        <header ref={headerRef} className={`cx-topo ${acoesMesa ? "cx-topo--mesa" : ""}`}>
          <span className="cx-topo-logo">
            {loja.logoUrl ? <img src={loja.logoUrl} alt="" /> : <LogoPP size={36} />}
          </span>
          <div className="cx-topo-id">
            <h1 className="cx-display cx-topo-nome">{loja.nome}</h1>
            <p className="cx-topo-status">
              <span className={`cx-ponto ${abertoAgora ? "" : "cx-ponto--off"}`} aria-hidden="true" />
              <span>{textoStatus}{modoExterno && enderecoDaLoja ? <span className="cx-topo-end"> · {enderecoDaLoja}</span> : null}</span>
            </p>
          </div>
          {ehDesktop && campoBusca}
          {ehDesktop && tabsTipo}
          {acoesMesa}
          {!ehDesktop && modoExterno && (
            <div className="cx-topo-acoes">
              <button type="button" onClick={compartilhar} aria-label="Compartilhar cardápio" className="cx-topo-btn"><CkIconCompartilhar width={20} height={20} /></button>
            </div>
          )}
        </header>

        {ehDesktop ? (
          (condicoes.length > 0 || (modoExterno && enderecoDaLoja)) && (
            <div className="cx-faixa">
              {condicoes.map((c) => <span key={c.longo}>{c.longo} <b>{c.valor}</b></span>)}
              {modoExterno && enderecoDaLoja && <span className="cx-faixa-fim">{enderecoDaLoja}</span>}
            </div>
          )
        ) : (
          <section aria-label="Opções do pedido" className={`cx-pedido ${tabsTipo && condicoes.length > 0 ? "" : "cx-pedido--simples"}`}>
            {tabsTipo}
            {condicoes.length > 0 && (
              <div className="cx-conds">
                {condicoes.map((c) => (
                  <div key={c.curto}><p className="cx-cond-rot">{c.curto}</p><p className="cx-cond-val">{c.valor}</p></div>
                ))}
              </div>
            )}
            {campoBusca}
          </section>
        )}

        {bloqueioHorario && (
          <div className="cx-aviso" role="status">
            <CkIconCadeado width={22} height={22} style={{ flexShrink: 0 }} />
            <div><b>{lojaFechada ? "Fechado no momento" : "Pedidos indisponíveis"}</b>{mensagemCanalIndisponivel(disp, modoExterno)}</div>
          </div>
        )}

        {/* Categorias — a única faixa fixa ao rolar (celular e tablet). */}
        {!ehDesktop && cats.length > 0 && (
          <nav ref={catBarRef} aria-label="Categorias" className="cx-cats">
            <div ref={catScrollRef} className="cx-cats-rolo cx-noscroll">
              {cats.map((categoria) => {
                const ativo = catAtivaId === categoria.id;
                return (
                  <button
                    key={categoria.id}
                    type="button"
                    ref={refDoChip(categoria.id)}
                    onClick={() => selecionarCategoria(categoria.id)}
                    aria-current={ativo ? "true" : undefined}
                    aria-pressed={ativo}
                    className={`cx-chip ${ativo ? "cx-on" : ""}`}
                  >
                    {categoria.nome}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <div className="cx-layout">
          {/* Categorias laterais (desktop) — fixas ao rolar. */}
          {ehDesktop && (
            <nav aria-label="Categorias" className="cx-catnav cx-noscroll">
              <p className="cx-catnav-titulo">CATEGORIAS</p>
              {cats.map((categoria) => {
                const ativo = catAtivaId === categoria.id;
                return (
                  <button
                    key={categoria.id}
                    type="button"
                    onClick={() => selecionarCategoria(categoria.id)}
                    aria-current={ativo ? "true" : undefined}
                    aria-pressed={ativo}
                    className={`cx-cat ${ativo ? "cx-on" : ""}`}
                  >
                    {categoria.nome}
                    <span>{qtdPorCategoria[categoria.id]}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <main className="cx-main">
            {/* Ofertas + combos num só carrossel */}
            {mostrarOfertas && (
              <section ref={combosRef} aria-labelledby="cx-t-ofertas">
                <h2 id="cx-t-ofertas" className="cx-display cx-titulo-sec"><CkIconTag width={18} height={18} /> Ofertas e combos de hoje</h2>
                <div className="cx-ofertas cx-noscroll">
                  {combosVigentes.map((c) => (
                    <article key={c.promo.id} className="cx-oferta cx-oferta--combo">
                      <div className="cx-oferta-corpo">
                        <span className="cx-selo" style={{ letterSpacing: "0.04em" }}>COMBO</span>
                        <p className="cx-oferta-nome">{c.promo.nome}</p>
                        <p className="cx-oferta-desc">{c.promo.descricao || c.itens.map((i) => i.name).join(" + ")}</p>
                      </div>
                      <div className="cx-oferta-pe">
                        <p className="cx-oferta-precos">
                          {c.precoCombo < c.somaOriginal && <><span className="cx-preco-de">{formatCurrency(c.somaOriginal)}</span>{" "}</>}
                          <span className="cx-preco-por">{formatCurrency(c.precoCombo)}</span>
                        </p>
                        <button type="button" className="cx-btn-add" disabled={bloqueioHorario} onClick={() => adicionarCombo(c)} aria-label={`Adicionar ${c.promo.nome}`}>Adicionar</button>
                      </div>
                    </article>
                  ))}
                  {promosCartao.map((p) => {
                    const validade = validadeOferta(p);
                    const resumo = promoResumoDesconto(p);
                    const texto = [p.descricao, validade && `Válido: ${validade}`].filter(Boolean).join(" · ");
                    return (
                      <button key={p.id} type="button" className="cx-oferta" onClick={() => clicarOferta(p)}>
                        {resumo && <span className="cx-selo">{resumo}</span>}
                        <span className="cx-oferta-nome">{p.nome}</span>
                        {texto && <span className="cx-oferta-desc">{texto}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Destaques da casa — também é a primeira "categoria" da navegação. */}
            {!termoBusca && destaquesCasa.length > 0 && (
              <section ref={refDaSecao(CATEGORIA_DESTAQUES)} data-cat-id={CATEGORIA_DESTAQUES} aria-labelledby="cx-t-destaques" style={{ scrollMarginTop: margemRolagem }}>
                <h2 id="cx-t-destaques" className="cx-display cx-titulo-sec">Destaques da casa</h2>
                <div className="cx-destaques cx-noscroll">
                  {destaquesCasa.map((item) => {
                    const promo = promoDoProduto(item);
                    const abrir = () => abrirProduto(item, promo);
                    return (
                      <article key={item.id} className="cx-destaque">
                        <div className="cx-destaque-media">
                          <button type="button" className="cx-destaque-foto" onClick={abrir} aria-label={`Ver ${item.name}`}>
                            <img src={item.imageUrl || fallbackImage} alt="" loading="lazy" decoding="async"
                              onError={(e) => { if (e.currentTarget.src !== fallbackImage) e.currentTarget.src = fallbackImage; }} />
                          </button>
                          <span className="cx-selo">{item.featuredLabel || "Destaque"}</span>
                          {!bloqueioHorario && <button type="button" className="cx-add" onClick={abrir} aria-label={`Adicionar ${item.name}`}><CkIconMais width={16} height={16} /></button>}
                        </div>
                        <p className="cx-destaque-nome">{item.name}</p>
                        <p className="cx-destaque-preco">{formatCurrency(promo ? promo.preco : item.price)}</p>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Cardápio agrupado por categoria — cada seção é âncora do clique e
                da sincronização de rolagem. */}
            {gruposVisiveis.length === 0 && (
              <p className="cx-vazio">{termoBusca ? `Nenhum item encontrado para “${busca.trim()}”.` : "Nenhum produto disponível."}</p>
            )}
            {gruposVisiveis.map((g) => (
              <section key={g.id} ref={refDaSecao(g.id)} id={`cat-${g.id}`} data-cat-id={g.id} className="cx-cat-sec" style={{ scrollMarginTop: margemRolagem }}>
                <div className="cx-cat-cab">
                  <h2 className="cx-display cx-cat-nome">{g.nome}</h2>
                  <span className="cx-cat-qtd">{g.produtos.length} {g.produtos.length === 1 ? "item" : "itens"}</span>
                </div>
                <div className="cx-lista">{g.produtos.map(renderProduto)}</div>
              </section>
            ))}
          </main>

          {/* Carrinho fixo à direita (desktop) */}
          {ehDesktop && (
            <aside aria-label="Seu pedido" className="cx-aside cx-noscroll">
              {pillPedido}
              <div className="cx-seu-pedido">
                <h2 className="cx-display cx-seu-pedido-titulo">Seu pedido</h2>
                {cart.length === 0 ? (
                  <p className="cx-aside-vazio">Seu carrinho está vazio. Escolha um produto para começar.</p>
                ) : cart.map((i) => (
                  <div key={i._uid} className="cx-item">
                    <div className="cx-item-info">
                      <p className="cx-item-nome">{i.name}</p>
                      <p className="cx-item-det">{detalheDoItem(i)}</p>
                    </div>
                    <div className="cx-item-qtd">
                      <button type="button" className="cx-qty" aria-label={`Diminuir ${i.name}`} onClick={() => alterarQtd(i, -1)}>−</button>
                      <span>{i.quantity}</span>
                      <button type="button" className="cx-qty" aria-label={`Aumentar ${i.name}`} disabled={!!i.comboId} onClick={() => alterarQtd(i, 1)}>+</button>
                    </div>
                  </div>
                ))}
                {cart.length > 0 && (
                  <div className="cx-totais">
                    <div><span>Subtotal</span><span>{formatCurrency(totalCart)}</span></div>
                    {taxaServicoCart > 0 && <div><span>Taxa de serviço ({textoDoPercentual(taxaPct)}%)</span><span>{formatCurrency(taxaServicoCart)}</span></div>}
                    {taxaEntregaCart > 0 && <div><span>Taxa de entrega</span><span>{formatCurrency(taxaEntregaCart)}</span></div>}
                    <div className="cx-total"><span>Total</span><span>{formatCurrency(totalCart + taxaServicoCart + taxaEntregaCart)}</span></div>
                  </div>
                )}
                {cart.length > 0 && pontosGanharCart > 0 && (
                  <p className="cx-pontos">Você ganha {pontosGanharCart.toLocaleString("pt-BR")} pontos de fidelidade com este pedido</p>
                )}
                {saldoPontos > 0 && (
                  <p className="cx-pontos">Seu saldo: {saldoPontos.toLocaleString("pt-BR")} pontos{reaisEmPontosSaldo > 0 ? ` (≈ ${formatCurrency(reaisEmPontosSaldo)})` : ""}</p>
                )}
                <button type="button" className="cx-cta" disabled={cart.length === 0} onClick={() => setAba("checkout")}>Finalizar pedido</button>
              </div>
            </aside>
          )}
        </div>

        {/* Barra flutuante (celular e tablet) — OCULTA quando qualquer overlay
            está aberto: no iOS, um position:fixed na base flutua acima do
            teclado e reapareceria sobre a gaveta ao focar um campo. */}
        {!ehDesktop && !overlayAberto && (pedidoRecente || cart.length > 0) && (
          <div className="cx-barra">
            {pillPedido}
            {cart.length > 0 && (
              <button type="button" className="cx-carrinho" onClick={() => setAba("carrinho")} aria-label={`Ver carrinho — ${qtdCart} ${qtdCart === 1 ? "item" : "itens"}, ${formatCurrency(totalCart)}`}>
                <span className="cx-carrinho-ico"><CkIconCarrinho width={24} height={24} /><span className="cx-carrinho-qtd">{qtdCart}</span></span>
                <span className="cx-carrinho-txt">Ver carrinho<span className="cx-carrinho-itens"> · {qtdCart} {qtdCart === 1 ? "item" : "itens"}</span></span>
                <span className="cx-carrinho-total">{formatCurrency(totalCart)}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mensagem */}
      {msg && (
        <div className="cx">
          <div role={msg.t === "error" ? "alert" : "status"} aria-live={msg.t === "error" ? "assertive" : "polite"} className={`cx-toast cx-toast--topo ${msg.t === "error" ? "cx-erro" : ""}`} style={{ bottom: alturaAviso }}>{msg.m}</div>
        </div>
      )}

      {/* Pesquisa de Satisfação (na finalização do pedido) */}
      {survey && <SatisfactionSurvey loja={loja.nome} onEnviar={finalizarComPesquisa} onPular={finalizarSemPesquisa} />}

      {/* Modal de produto (reutilizado) */}
      {detalhe && <CardapioProduto key={detalhe.id} produto={detalhe} grupos={gruposOpcoes} opcoes={opcoes} onFechar={() => setDetalhe(null)} onAdicionar={addConfigurado} />}

      {/* Confirmações do carrinho: remover item, desfazer combo e limpar tudo */}
      {itemRemover && (
        <CxDialogo
          titulo="Remover item?"
          perigo
          rotuloCancelar="Manter item"
          rotuloConfirmar="Remover"
          onCancelar={() => setItemRemover(null)}
          onConfirmar={() => {
            removerItem(itemRemover._uid);
            setItemRemover(null);
          }}
        >
          <b>{itemRemover.quantity}× {itemRemover.name}</b> será removido do seu pedido.
        </CxDialogo>
      )}
      {comboRemover && (
        <CxDialogo titulo="Sair do combo?" perigo rotuloCancelar="Manter combo" rotuloConfirmar="Remover"
          onCancelar={() => setComboRemover(null)} onConfirmar={() => desfazerCombo(comboRemover)}>
          Ao remover <b>{comboRemover.name}</b>, o combo <b>{comboRemover.comboNome}</b> será desfeito. Os demais itens <b>voltam ao preço normal</b>.
        </CxDialogo>
      )}
      {confirmarLimpar && (
        <CxDialogo titulo="Limpar o carrinho?" perigo rotuloCancelar="Manter itens" rotuloConfirmar="Limpar tudo"
          onCancelar={() => setConfirmarLimpar(false)} onConfirmar={limparCarrinho}>
          Todos os {qtdCart} {qtdCart === 1 ? "item" : "itens"} do seu pedido serão removidos.
        </CxDialogo>
      )}

      {/* Confirmação ao solicitar (ou reenviar) o fechamento da conta. Esta
          ação só AVISA o caixa: não marca a conta como paga nem dá baixa
          financeira, o que só acontece de verdade no caixa. */}
      {confirmarFechamento && (
        <CxDialogo titulo={contaSolicitada ? "Reenviar solicitação ao caixa?" : "Solicitar fechamento da conta?"}
          rotuloCancelar="Continuar consumindo" rotuloConfirmar={contaSolicitada ? "Reenviar" : "Solicitar"}
          onCancelar={() => setConfirmarFechamento(false)} onConfirmar={confirmarSolicitarConta}>
          {contaSolicitada ? "Confirme para avisar novamente o caixa sobre o fechamento da sua conta." : "Confirme para avisar o caixa que você deseja finalizar o atendimento."}
          <b className="cx-dlg-valor">{formatCurrency(totalMesa)}</b>
          {usarPontos && saldoPontos > 0 && <>O caixa aplica o desconto dos seus {saldoPontos.toLocaleString("pt-BR")} pontos.</>}
        </CxDialogo>
      )}

      {/* Modal "Ver QR" — QR do link deste cardápio */}
      {qrModal && (
        <div className="cx cx-dlg-fundo" onClick={() => setQrModal(null)}>
          <div className="cx-dlg cx-dlg--qr" role="dialog" aria-modal="true" aria-label="QR Code do cardápio" onClick={(e) => e.stopPropagation()}>
            <h2 className="cx-display cx-h2">{rotuloMesa(currentTable) || loja.nome}</h2>
            <img src={qrModal} alt="QR Code do cardápio" />
            <p className="cx-dlg-txt">Aponte a câmera para abrir este cardápio.</p>
            <button type="button" className="cx-sec" onClick={() => setQrModal(null)}>Fechar</button>
          </div>
        </div>
      )}

      {/* Carrinho (visual Premium) */}
      {aba === "carrinho" && (
        <CardapioCarrinho
          loja={loja} cart={cart} onVoltar={() => setAba(null)} onAlterarQtd={alterarQtd}
          onLimpar={() => setConfirmarLimpar(true)} onContinuar={() => setAba("checkout")}
          subtotal={totalCart} economia={economiaCart}
          taxaServico={taxaServicoCart} rotuloTaxaServico={`Taxa de serviço (${textoDoPercentual(taxaPct)}%)`}
          notaTaxaServico={modoExterno && taxaServicoCart > 0 && opcoesEntrega.length > 1 ? "A taxa de serviço vale só para consumo no local. Em retirada ou entrega ela não é cobrada." : ""}
          taxaEntrega={taxaEntregaCart}
          total={totalCart + taxaServicoCart + taxaEntregaCart} pontos={pontosGanharCart}
          minimo={modoExterno ? minimoExterno : 0} minimoFalta={minimoFalta} bloqueado={bloqueioHorario}
          sugestoes={sugestoesCarrinho} onAdicionarSugestao={adicionarSugestao}
        />
      )}

      {/* Fechamento do pedido em passos (visual Premium) */}
      {aba === "checkout" && (
        <CardapioCheckout
          loja={loja} modoExterno={modoExterno} validarPasso={validarPasso} onErro={(m) => setMsg({ t: "error", m })}
          onSair={() => setAba(cart.length > 0 && !ehDesktop ? "carrinho" : null)} onEditarItens={() => setAba("carrinho")}
          aceitaExterno={aceitaExterno} opcoesEntrega={opcoesEntregaTela} tipoPedido={tipoPedido} onTipoPedido={escolherTipoPedido}
          pedeEndereco={pedeEnderecoAgora} endereco={endereco} onEndereco={setEndereco} enderecoResumo={enderecoCurto(endereco)}
          salvarEndereco={salvarEndereco} onSalvarEndereco={(v) => { setSalvarEndereco(v); if (!v) apagarEnderecoSalvo(loja.id); }}
          mesaConfirmada={!!mesaURL} mesa={mesa} onMesa={(v) => setMesa(v.replace(/\D/g, "").slice(0, 2))}
          comandaFixa={!!comURL} comanda={comanda} onComanda={(v) => setComanda(v.toUpperCase())}
          telefone={mascararTelefone(telefone)} onTelefone={(v) => setTelefone(v.replace(/\D/g, "").slice(0, 11))}
          cliente={cliente} onCliente={(v) => setCliente(capitalizarNome(v))}
          observacao={observacaoPedido} onObservacao={setObservacaoPedido}
          saldoPontos={saldoPontos} saldoReais={reaisEmPontosSaldo} pontosGanhar={fidRegraPub ? pontosGanharCart : 0}
          formasPagto={formasPagto} formaPagto={formaPagto} onFormaPagto={escolherFormaPagto} exigePagamento={exigePagamentoAgora} momentoPagto={momentoPagto}
          trocoResposta={trocoResposta} onTrocoResposta={(id) => { setTrocoResposta(id); if (id === "nao") setTrocoValor(""); }}
          trocoValor={trocoValor} onTrocoValor={(v) => setTrocoValor(v.replace(/[^\d.,]/g, ""))} trocoParaNum={parseMoedaBR(trocoValor)}
          cart={cart} subtotal={totalCart} economia={economiaCart}
          taxaServico={taxaServicoCart} rotuloTaxaServico={`Taxa de serviço (${textoDoPercentual(taxaPct)}%)`}
          taxaEntrega={taxaEntregaCart} total={totalCart + taxaServicoCart + taxaEntregaCart}
          minimo={modoExterno ? minimoExterno : 0} minimoFalta={minimoFalta} bloqueado={bloqueioHorario}
          podeEnviar={podeEnviar} enviando={enviando} onEnviar={enviar} viaWhatsapp={usarPedidoWhatsapp}
        />
      )}

      {/* Pedido confirmado */}
      {aba === "confirmado" && pedidoConfirmado && (
        <CardapioPedidoConfirmado pedido={{ ...pedidoConfirmado, numero: (() => { const o = orders.find((x) => x.id === pedidoConfirmado.id); return o ? numeroPedidoDigitos(o) : pedidoConfirmado.numero; })(), hora: orders.find((o) => o.id === pedidoConfirmado.id)?.createdAt || "" }} onAcompanhar={() => setAba("conta")} onVoltar={() => setAba(null)} />
      )}

      {/* Confirmação do cancelamento pelo cliente */}
      {pedidoCancelar && (
        <CxDialogo titulo="Cancelar este pedido?" perigo rotuloCancelar="Manter pedido" rotuloConfirmar={cancelando ? "Cancelando…" : "Cancelar pedido"}
          onCancelar={() => { if (!cancelando) setPedidoCancelar(null); }} onConfirmar={confirmarCancelamento}>
          O pedido <b>{rotuloNumeroPedido(pedidoCancelar)}</b> será cancelado. Isso não pode ser desfeito.
        </CxDialogo>
      )}

      {/* Meus pedidos, acompanhamento e conta */}
      {aba === "conta" && (
        <CardapioMeusPedidos
          loja={loja} meusPedidos={meusPedidos} anteriores={pedidosAnteriores} pedidosOffline={pedidosOffline} onFechar={() => setAba(null)}
          urlFalarComLoja={urlFalarComLoja} onPedirDeNovo={pedirDeNovo}
          podeCancelar={podeCancelarPedido} onCancelarPedido={setPedidoCancelar}
          modoExterno={modoExterno} currentTable={currentTable} comanda={comanda}
          statusGeralConta={statusGeralConta} tomStatusGeral={tomStatusGeral} contaAbertaEm={contaAbertaEm} totalMesa={totalMesa} pagamentoPosteriorConta={pagamentoPosteriorConta}
          fidRegraPub={fidRegraPub} pontosGanharConta={pontosGanharConta} clienteIdentificado={clienteIdentificado} saldoPontos={saldoPontos} saldoReais={reaisEmPontosSaldo}
          setoresDoPedido={setoresDoPedido} modoEntregaPedido={modoEntregaPedido} statusClienteLabel={statusClienteLabel} pedidoEmRota={pedidoEmRota}
          resumoMesa={resumoMesa} taxaPct={taxaPct} subtotal={subtotal}
          contaSolicitada={contaSolicitada} contaPaga={contaPaga} podeFechar={podeFechar}
          usarPontos={usarPontos} onUsarPontosChange={setUsarPontos} solicitando={solicitando} onSolicitarFechamento={() => setConfirmarFechamento(true)}
        />
      )}
    </div>
  );
}

// Skeleton do primeiro carregamento — repete o formato real (cabeçalho +
// categorias + grade de cards) em vez de um spinner solto, pra reduzir a
// sensação de espera. Mesmo padrão já usado no projeto (animate-pulse +
// blocos cinza claro), sem CSS novo.
function CardapioSkeleton() {
  return (
    <div data-theme="light" className="tema-claro-area w-full max-w-full" style={{ minHeight: "100dvh" }} aria-busy="true" aria-label="Carregando cardápio">
      <div className="cx cx-tela cx-esq">
        <div className="cx-esq-topo"><span className="cx-esq-logo" /><span className="cx-esq-linha" /></div>
        <div className="cx-esq-chips">{[76, 60, 92, 68].map((w, i) => <span key={i} style={{ width: w }} />)}</div>
        <div className="cx-esq-lista">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="cx-esq-item"><div><span style={{ width: "70%" }} /><span /><span style={{ width: "40%" }} /></div><span className="cx-esq-foto" /></div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Linha do tempo do status do pedido — recebido → (cozinha / bar) → mesa → entregue
// Linha do tempo operacional foi extraída para
// src/components/cardapio/LinhaTempoOperacional.jsx.
// Indicador compacto de progresso: Pedido → Identificação → Confirmação.
// Nunca inclui "Pagamento", que pode nem existir (ver a regra do consumo
// local). Não depende só de cor: número ou check e o rótulo ficam sempre
// visíveis.
