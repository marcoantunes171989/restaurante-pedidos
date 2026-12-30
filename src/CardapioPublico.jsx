import { useState, useRef, useMemo, useEffect } from "react";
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
import { mesmoTelefone } from "./lib/chaveDoCliente";
import { reprecarCarrinho } from "./lib/reprecarCarrinho";
import { cadastrarClienteSemBloquear, fecharJanelaReservada, irParaWhatsapp, marcarPesquisaPendente } from "./components/cardapio/envioDoPedido";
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
import { fotoDoProduto, imagemSemFoto } from "./lib/fallbackImage.js";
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
import { somaDosItens } from "./lib/valorDoItem.js";
import {
  CkIconTag,
  CkIconRelogio, CkIconSpinner,
  CkIconCarteira, CkIconSino,
  CkIconCarrinho, CkIconAjuda, CkIconLimpeza,
  CkIconCompartilhar, CkIconBusca, CkIconMais, CkIconQr, CkIconCadeado,
} from "./components/cardapio/CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Cardápio digital PÚBLICO: visão do cliente externo para ver, pedir e acompanhar
//  Endereço de acesso: /cardapio?e=PREFIXO[&mesa=NN][&c=COMANDA]
// ════════════════════════════════════════════════════════════
// Máscara de WhatsApp: 11987654321 → (11) 98765-4321 (progressiva, até 11 dígitos)
function mascararTelefone(valor) {
  const digitos = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}
// Primeira letra de cada palavra do nome em maiúscula (preserva acentos/espaços)
function capitalizarNome(valor) {
  return String(valor || "").replace(/(^|\s)([\p{L}])/gu, (_, sep, ch) => sep + ch.toUpperCase());
}

// Chave (YYYY-MM-DD) e rótulo legível do DIA de um pedido — usados para separar
// a consulta da comanda por data (mesmo critério do Controle de Comandas).
function diaKeyConsulta(iso) {
  if (!iso) return "sem-data";
  const data = new Date(iso); if (isNaN(data.getTime())) return "sem-data";
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}
function rotuloDiaConsulta(iso) {
  if (!iso) return "Sem data";
  const data = new Date(iso); if (isNaN(data.getTime())) return "Sem data";
  const dataHoje = new Date(); const dataOntem = new Date(); dataOntem.setDate(dataHoje.getDate() - 1);
  const mesmaData = (a, b) => a.toDateString() === b.toDateString();
  const diaSemanaCompleto = data.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  const rotuloDia = diaSemanaCompleto.charAt(0).toUpperCase() + diaSemanaCompleto.slice(1);
  if (mesmaData(data, dataHoje)) return `Hoje · ${rotuloDia}`;
  if (mesmaData(data, dataOntem)) return `Ontem · ${rotuloDia}`;
  return rotuloDia;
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
    const proximaAbertura = disp.proximaAbertura;
    return "Fechado para novos pedidos no momento." + (proximaAbertura ? ` Próxima abertura: ${proximaAbertura.emDias === 0 ? "hoje" : proximaAbertura.diaRotulo} às ${proximaAbertura.hora}.` : "");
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
  const parametrosUrl = new URLSearchParams(window.location.search);
  const prefixo = (parametrosUrl.get("e") || "").toUpperCase();
  const mesaURL = (parametrosUrl.get("mesa") || "").replace(/\D/g, "").slice(0, 2);
  // `mid` (mesa id, migration 066): identificador persistente da mesa, imune a
  // renumeração. Os QR Codes novos levam os dois; os antigos (só `mesa=NN`)
  // continuam valendo pelo plano B do número.
  const midURL = (parametrosUrl.get("mid") || "").replace(/\D/g, "");
  const comURL = (parametrosUrl.get("c") || "").toUpperCase();
  // Consulta somente leitura por comanda (QR do relatório da comanda). A flag
  // é exclusiva desse fluxo: nenhum link de mesa ou externo a usa, então ela
  // nunca afeta a criação de pedidos.
  const consultaComanda = (parametrosUrl.get("consulta") || "") === "1" && !!comURL;

  // -- Carrinho ----------------------------------------------------------------
  // Sobrevive a navegação e F5, separado por empresa e mesa (o link externo
  // cai em "ext"), para não vazar entre mesas ou empresas no mesmo navegador.
  // Usa sessionStorage, e não localStorage: some quando a aba fecha, o que
  // serve a um QR físico escaneado por muitos clientes diferentes.
  const chaveCarrinho = `pp_cart_${prefixo}_${mesaURL || "ext"}`;
  const [carrinho, setCarrinho] = useState(() => {
    try {
      const salvo = JSON.parse(sessionStorage.getItem(chaveCarrinho) || "[]");
      return Array.isArray(salvo) ? salvo : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(chaveCarrinho, JSON.stringify(carrinho));
    } catch {
      /* Persistência entre recargas é best-effort; o carrinho segue em memória. */
    }
  }, [carrinho, chaveCarrinho]);

  // -- Identificação e escolhas básicas ------------------------------------
  const [detalhe, setDetalhe] = useState(null);
  const [mesa, setMesa] = useState(mesaURL);
  const [comanda, setComanda] = useState(comURL);
  const [cliente, setCliente] = useState("");
  const [telefone, setTelefone] = useState("");
  const [textoObservacao, setTextoObservacao] = useState("");
  // Link geral (divulgação) = pedido externo (delivery ou retirada).
  const modoExterno = !mesaURL;

  // Empresa, catálogo e pedidos acompanhados (ver o hook).
  const {
    loja, produtos, categorias, promocoes, gruposOpcoes, opcoes, setores,
    orders, setOrders, pedidosOffline, pedidosSync, recarregarPrecos,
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
  const [recebimentoJaEscolhido, setRecebimentoJaEscolhido] = useState(false); // tocou na opção no topo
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
  const [precosMudaram, setPrecosMudaram] = useState(null); // mudanças de preço a confirmar antes do envio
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
  const [enviandoSolicitacao, setEnviandoSolicitacao] = useState(false);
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
  const [situacaoMesa, setSituacaoMesa] = useState(null);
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
  const mesaHabilitada = loja && qrMesaEnabled(loja.modoUso);
  const pedidoExternoHabilitado = loja && externalOrderingEnabled(loja.modoUso);
  const canalLiberado = loja && (mesaURL ? mesaHabilitada : pedidoExternoHabilitado);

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
  const idMesaUrl = midURL ? Number(midURL) : null;
  // statusMesa === null = ainda checando (isso nunca bloqueia); depois de
  // resolvido, existência e atividade vêm de pub_status_mesa.
  const mesaUtilizavel = !mesaURL || situacaoMesa === null || (!!situacaoMesa.existe && !!situacaoMesa.ativa);

  // Status ao vivo da mesa (ocupada = tem pedido aberto, não pago nem
  // cancelado, migration 067). Vem direto do backend: pub_status_mesa resolve
  // a mesa por id ou número e loja, sem ler tab_mesas no cliente. Só vale para
  // o canal mesa, com o modo permitido.
  useEffect(() => {
    let montado = true;
    if (!mesaURL || !loja || !mesaHabilitada) return;
    rpcStatusMesa({ lojaId: loja.id, mesaNumero: Number(mesaURL), mesaId: idMesaUrl }).then((status) => {
      if (montado) setSituacaoMesa(status);
    });
    return () => {
      montado = false;
    };
  }, [mesaURL, loja, mesaHabilitada, idMesaUrl]);

  // QR com `mid` e mesa renumerada depois de impresso: pub_status_mesa resolve
  // por id e devolve o número canônico ATUAL (`numero`). Sem este efeito,
  // `mesa` ficaria presa ao número antigo da URL, e pub_criar_pedido_v2
  // receberia p_mesa_id (atual) com p_mesa_numero (antigo) divergentes; a RPC
  // (119) rejeita esse par com "Mesa não encontrada ou inativa" e um cliente
  // legítimo, numa mesa válida apenas renumerada, seria barrado sem motivo.
  // Ao ressincronizar `mesa`, currentTable, chamados e pub_criar_pedido_v2
  // (todos derivados dela) usam o número atual, sem reimprimir o QR. Só se
  // aplica com `mid`: sem ele não existe "número canônico" separado.
  useEffect(function acompanharNumeroCanonicoDaMesa() {
    if (!idMesaUrl || !situacaoMesa?.existe || situacaoMesa.numero == null) return;
    setMesa((atual) => (String(atual) === String(situacaoMesa.numero) ? atual : String(situacaoMesa.numero)));
    /* eslint-disable-next-line */
  }, [idMesaUrl, situacaoMesa]);

  // Regras do pedido externo (aba "Pedido externo", config_externo).
  const configExterna = loja?.configExterno || {};
  const aceitaExterno = configExterna.aceitaPedidoExterno !== false; // por padrão aceita
  const opcoesRecebimento = [
    configExterna.consumoLocal !== false && { id: "local", label: "Consumir no local" },
    configExterna.retirada !== false && { id: "retirada", label: "Retirada no balcão" },
    configExterna.entrega === true && { id: "entrega", label: "Entrega (delivery)" },
  ].filter(Boolean);
  // Pedido mínimo em reais (0 = sem mínimo).
  const minimoExterno = parseMoedaBR(configExterna.pedidoMinimo);
  const usarPedidoWhatsapp =
    modoExterno && configExterna.pedidoViaWhatsapp === true && numeroWhatsAppValido(configExterna.whatsappNumero);
  const pedeEnderecoAgora =
    modoExterno && tipoPedido === "entrega" && loja?.id != null && lojaComEndereco === loja.id;
  const lojaIdEndereco = modoExterno && configExterna.entrega === true ? loja?.id : null;
  useEffect(() => {
    if (lojaIdEndereco == null) return undefined;
    let ativo = true;
    lojaPedeEndereco(supabase, lojaIdEndereco).then((pede) => {
      if (!ativo) return;
      setLojaComEndereco(pede ? lojaIdEndereco : null);
      // Endereço que o cliente pediu para guardar neste aparelho já vem preenchido.
      const salvo = pede ? lerEnderecoSalvo(lojaIdEndereco) : null;
      if (salvo) {
        setEndereco(salvo);
        setSalvarEndereco(true);
      }
    });
    return () => {
      ativo = false;
    };
  }, [lojaIdEndereco]);

  // Horário de funcionamento: FONTE ÚNICA = loja.funcionamento (migration
  // 110), com o legado config_externo.horarios como plano B no canal externo.
  // O serviço de domínio avalia no fuso da loja; a tela não recalcula. O QR de
  // mesa é o canal INTERNO; o link de divulgação é o EXTERNO.
  const funcLoja = useMemo(
    () => normalizarFuncionamento(loja?.funcionamento, configExterna.horarios),
    [loja?.funcionamento, configExterna.horarios],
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
  const promocoesVigentes = useMemo(() => promocoes.filter((promocao) => promocaoVigente(promocao, agora, funcLoja.timezone)), [promocoes, agora, funcLoja.timezone]);
  const catNomePorId = useMemo(() => {
    const mapa = {};
    categorias.forEach((c) => {
      mapa[c.id] = c.nome;
    });
    return mapa;
  }, [categorias]);
  // Melhor desconto aplicável a um produto: { preco, original, label, nome } ou null.
  const promoDoProduto = (item) => melhorPromocaoDoProduto(item, promocoesVigentes, catNomePorId, formatCurrency);
  // Combos vigentes: preço fechado, produtos definidos e preço distribuído
  // proporcionalmente entre eles.
  const combosVigentes = useMemo(
    () => montarCombosVigentes(promocoesVigentes, produtos),
    [promocoesVigentes, produtos],
  );

  function incluirCombo(combo) {
    if (bloqueioHorario) {
      setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) });
      return;
    }
    setCarrinho((c) => [...c, ...montarItensDoCombo(combo)]);
    setMsg({ t: "success", m: `Combo "${combo.promo.nome}" adicionado!` });
  }
  // Toda remoção pede confirmação antes de tirar o item do carrinho. Item de
  // combo leva ao aviso de "desfazer o combo" (os demais itens voltam ao preço
  // normal); item avulso, a uma confirmação simples.
  function pedirConfirmacaoRemocao(itemDoCarrinho) {
    if (itemDoCarrinho.comboId) {
      setComboRemover(itemDoCarrinho);
      return;
    }
    setItemRemover(itemDoCarrinho);
  }
  function desmontarCombo(item) {
    setCarrinho((c) =>
      c
        .filter((i) => i._uid !== item._uid) // sai o item escolhido
        .map((i) =>
          i.comboId === item.comboId
            ? { ...i, price: Number(i.precoOriginal) || i.price, economiaUnit: 0, comboId: undefined, comboNome: undefined, comboPromoId: undefined } // os demais voltam ao normal
            : i,
        ),
    );
    setComboRemover(null);
    setMsg({ t: "success", m: "Combo desfeito — itens restantes voltaram ao preço normal." });
  }
  // Formas de pagamento permitidas (aba "Pagamento", config_externo).
  const formasPagamento = [
    configExterna.pagPix !== false && { id: "pix", label: "PIX" },
    configExterna.pagCartao !== false && { id: "cartao", label: "Cartão" },
    configExterna.pagDinheiro !== false && { id: "dinheiro", label: "Dinheiro" },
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
          : configExterna.pagOnline
            ? "Online"
            : "No atendimento";
  // Pedido externo: garante que haja sempre uma opção de recebimento válida.
  useEffect(() => {
    if (!modoExterno) return;
    if (opcoesRecebimento.length === 0) {
      if (tipoPedido) setTipoPedido("");
      return;
    }
    if (!opcoesRecebimento.some((opcao) => opcao.id === tipoPedido)) setTipoPedido(opcoesRecebimento[0].id);
    /* eslint-disable-next-line */
  }, [loja?.id, modoExterno, configExterna.consumoLocal, configExterna.retirada, configExterna.entrega]);
  // Garante também uma forma de pagamento válida selecionada.
  useEffect(() => {
    if (formasPagamento.length === 0) {
      if (formaPagto) setFormaPagto("");
      return;
    }
    if (!formasPagamento.some((f) => f.id === formaPagto)) setFormaPagto(formasPagamento[0].id);
    /* eslint-disable-next-line */
  }, [loja?.id, configExterna.pagPix, configExterna.pagCartao, configExterna.pagDinheiro]);
  // Troca de "como deseja receber" (ex.: local ↔ retirada), chamada direto
  // pelo clique do radiogroup e não por efeito. Consumo no local não pede
  // pagamento agora: a forma escolhida (e o troco, que depende dela) é limpa na
  // hora, para não sobrar uma seleção "fantasma" se o cliente voltar para
  // retirada ou entrega. A troca fica imediata e previsível.
  function selecionarTipoPedido(idDoTipo) {
    setTipoPedido(idDoTipo);
    if (modoExterno && idDoTipo === "local") {
      setFormaPagto("");
      setTrocoResposta("");
      setTrocoValor("");
    }
  }
  // Troca de forma de pagamento: troco só faz sentido em dinheiro, então
  // pergunta e valor são limpos no clique, e não por efeito.
  function selecionarFormaPagamento(idDaForma) {
    setFormaPagto(idDaForma);
    if (idDaForma !== "dinheiro") {
      setTrocoResposta("");
      setTrocoValor("");
    }
  }

  // Agrupamento e lista de categorias: lógica pura em
  // src/lib/cardapioCategorias.js (testável sem DOM nem rolagem; ver
  // cardapioCategorias.test.js).
  const gruposPorCategoria = useMemo(() => agruparProdutosPorCategoria(produtos, categorias), [produtos, categorias]);
  // Busca (só no front): filtra por nome e descrição mantendo o agrupamento.
  const [busca, setBusca] = useState("");
  const termoBusca = semAcento(busca.trim());
  const gruposVisiveis = useMemo(() => {
    if (!termoBusca) return gruposPorCategoria;
    const casaComBusca = (produto) =>
      semAcento(produto.name).includes(termoBusca) || semAcento(produto.description).includes(termoBusca);
    return gruposPorCategoria
      .map((grupo) => ({ ...grupo, produtos: grupo.produtos.filter(casaComBusca) }))
      .filter((grupo) => grupo.produtos.length > 0);
  }, [gruposPorCategoria, termoBusca]);
  const destaquesCasa = useMemo(
    () =>
      produtos
        .filter((produto) => produto.isFeatured && produto.disponivel !== false)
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
  const secaoCombosRef = useRef(null);
  const validadeOferta = descreverValidadeOferta;
  const clicarOferta = (promocao) => {
    if (promocao.tipo === "combo") {
      secaoCombosRef.current?.scrollIntoView({ behavior: motionOk() ? "smooth" : "auto", block: "center" });
      return;
    }
    const nomeCategoria = promocao.categoriaId != null ? catNomePorId[promocao.categoriaId] : null;
    const grupoAlvo = nomeCategoria ? gruposNav.find((grupo) => grupo.nome === nomeCategoria) : null;
    // Sempre passa por selecionarCategoria, inclusive no plano B do topo: é a
    // única fonte de verdade da categoria ativa, sem caminho paralelo que role
    // a tela sem atualizar catAtivaId.
    const idDestino = grupoAlvo ? grupoAlvo.id : CATEGORIA_TODOS;
    selecionarCategoria(idDestino);
  };

  // Favoritos do cliente (mesma chave e persistência do ProdutoModal). Recalcula
  // quando o modal (detalhe) abre ou fecha, para o coração marcado lá refletir
  // no card sem recarregar: o produto fica sinalizado na lista em vez de o
  // coração ser um beco sem saída.
  const idsFavoritos = useMemo(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`pedidoPrime:favoritos:${loja?.id || "geral"}`) || "[]"));
    } catch {
      return new Set();
    }
  }, [loja?.id, detalhe]);

  // Abre o modal do produto; com promoção, já no preço promocional (carrinho e
  // total refletem o desconto). O lojaId faz a chave de favoritos do
  // ProdutoModal casar com a lida acima (mesma loja).
  const abrirProduto = (item, promocao) =>
    setDetalhe(
      promocao
        ? {
            ...item,
            lojaId: item.lojaId ?? loja?.id,
            price: promocao.preco,
            precoOriginal: promocao.original,
            economiaUnit: promocao.original - promocao.preco,
          }
        : { ...item, lojaId: item.lojaId ?? loja?.id },
    );
  const renderizarProduto = (item) => {
    const promocao = promoDoProduto(item);
    return (
      <CardapioProdutoCard
        key={item.id}
        item={item}
        promo={promocao}
        favorito={idsFavoritos.has(item.id)}
        semAdicionar={bloqueioHorario}
        onAbrir={() => abrirProduto(item, promocao)}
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
  const abrirQrCode = async () => {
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
    const temporizador = setTimeout(() => {
      const nomeSalvo = nomeLembrado(loja.id, telDig);
      if (nomeSalvo) setCliente(capitalizarNome(nomeSalvo));
    }, 500);
    return () => clearTimeout(temporizador);
  }, [telDig, modoExterno, loja?.id]);

  // Fidelidade: busca o saldo de pontos do cliente identificado (leitura pública).
  // Só é exibido quando a RPC existe (migration 073) e há saldo. O débito de fato
  // ocorre no fechamento pelo caixa, pois a identidade aqui é apenas o telefone.
  useEffect(() => {
    if (!loja) return;
    let ativo = true;
    const temporizador = setTimeout(async () => {
      if (telDig.length < 10) { if (ativo) { setSaldoPontos(null); setUsarPontos(false); } return; }
      const saldo = await rpcSaldoFidelidade({ lojaId: loja.id, telefone: telDig });
      if (ativo) setSaldoPontos(saldo);
    }, 600);
    return () => { ativo = false; clearTimeout(temporizador); };
  }, [telDig, loja?.id]);

  // Fidelidade: carrega a regra de pontos em vigor (ganho e resgate), via leitura
  // pública, para informar quantos pontos a compra rende. Se a RPC (migration 074)
  // não existir o valor fica null e o aviso de pontos a ganhar não é mostrado.
  useEffect(() => {
    if (!loja) return;
    let ativo = true;
    rpcFidelidadeRegra({ lojaId: loja.id }).then((r) => { if (ativo) setFidRegraPub(r && r.ativo ? r : null); }).catch(() => {});
    return () => { ativo = false; };
  }, [loja?.id]);

  // Mantém a regra de pontos ATUALIZADA enquanto o cliente decide (carrinho/conta):
  // relê ao abrir a gaveta e depois a cada 60s. Como o cardápio anônimo não recebe
  // realtime da tabela de regras, esse refresh acompanha quase em tempo real o que
  // for alterado no painel de Fidelidade, valendo também para pedidos em aberto.
  useEffect(() => {
    if (!loja || (aba !== "carrinho" && aba !== "conta")) return;
    let ativo = true;
    const carregarRegra = () => rpcFidelidadeRegra({ lojaId: loja.id }).then((r) => { if (ativo) setFidRegraPub(r && r.ativo ? r : null); }).catch(() => {});
    carregarRegra();
    const intervalo = setInterval(carregarRegra, 60000);
    return () => { ativo = false; clearInterval(intervalo); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, loja?.id]);

  // Assim que NOME e TELEFONE são preenchidos, cadastra ou atualiza o cliente da
  // empresa (sem aguardar o pedido), alimentando o CRM.
  useEffect(() => {
    if (!modoExterno || !loja || telDig.length < 10 || cliente.trim().length < 2) return;
    const temporizador = setTimeout(async () => {
      lembrarNome(loja.id, telDig, cliente);
      try { await (cardapioViaRpc() ? rpcUpsertClientePublico({ lojaId: loja.id, nome: cliente.trim(), telefone: telDig }) : upsertCliente({ nome: cliente.trim(), telefone: telDig, lojaId: loja.id })); }
      catch { /* falha aqui não impede o restante */ }
    }, 900);
    return () => clearTimeout(temporizador);
  }, [telDig, cliente, modoExterno, loja?.id]);

  // Acessibilidade: a escala de texto é aplicada na raiz do documento (font-size em %),
  // de modo que os textos em rem acompanham. Ao desmontar, a escala é desfeita para
  // não afetar outras telas do app; a escolha do cliente fica salva.
  useEffect(() => {
    const elementoHtml = document.documentElement;
    elementoHtml.style.fontSize = escalaA11y > 1 ? `${Math.round(escalaA11y * 100)}%` : "";
    try { localStorage.setItem("pedidoPrime:a11yEscala", String(escalaA11y)); } catch { /* storage indisponível */ }
    return () => { elementoHtml.style.fontSize = ""; };
  }, [escalaA11y]);

  const alternarEscalaTexto = () => {
    setEscalaA11y((v) => {
      const novaEscala = v >= 1.2 ? 1 : Math.round((v + 0.1) * 10) / 10;
      setMsg({ t: "success", m: novaEscala > 1 ? `Texto ampliado (${Math.round(novaEscala * 100)}%) para facilitar a leitura.` : "Tamanho do texto normal." });
      return novaEscala;
    });
  };

  const alternarAvisosNotificacao = async () => {
    if (typeof Notification === "undefined") { setMsg({ t: "error", m: "Seu navegador não suporta notificações." }); return; }
    if (Notification.permission === "granted") { setNotifOn((v) => { setMsg({ t: "success", m: v ? "Notificações pausadas." : "Notificações ativadas — avisaremos quando seu pedido ficar pronto." }); return !v; }); return; }
    if (Notification.permission === "denied") { setMsg({ t: "error", m: "Notificações bloqueadas nas configurações do navegador." }); return; }
    try {
      const resposta = await Notification.requestPermission();
      if (resposta === "granted") { setNotifOn(true); setMsg({ t: "success", m: "Notificações ativadas — avisaremos quando seu pedido ficar pronto." }); }
      else setMsg({ t: "error", m: "Sem permissão para notificar. Você pode ativar nas configurações." });
    } catch { setMsg({ t: "error", m: "Não foi possível ativar as notificações agora." }); }
  };

  const nomeMesaAtual = mesa ? `Mesa ${String(mesa).padStart(2, "0")}` : "";
  // Um pedido só sai do acompanhamento quando está CONCLUÍDO: pago E entregue/retirado.
  // Faltando qualquer uma das duas condições, ele segue listado no status do estágio atual.
  const pedidoConcluido = (pedido) => pedido.paymentStatus === "paid" && pedido.status === "delivered";
  const pedidosDoCliente = modoExterno
    ? orders.filter((pedido) => mesmoTelefone(pedido.clienteTelefone, telDig) && pedido.status !== "cancelled" && !pedidoConcluido(pedido))
    : orders.filter((pedido) => pedido.table === nomeMesaAtual && pedido.command === comanda && pedido.status !== "cancelled" && !pedidoConcluido(pedido));
  // Pedidos já encerrados (cancelados ou concluídos) do mesmo cliente/comanda — só leitura, na lista "Anteriores".
  const pedidosAnteriores = (modoExterno
    ? orders.filter((pedido) => mesmoTelefone(pedido.clienteTelefone, telDig))
    : orders.filter((pedido) => pedido.table === nomeMesaAtual && pedido.command === comanda)
  ).filter((pedido) => pedido.status === "cancelled" || pedidoConcluido(pedido));
  // Conversa com a loja pelo WhatsApp, quando ela cadastrou um número válido.
  const urlFalarComLoja = numeroWhatsAppValido(configExterna.whatsappNumero) ? `https://wa.me/${normalizarNumeroWhatsApp(configExterna.whatsappNumero)}` : "";
  // Aviso do navegador quando um pedido acompanhado fica PRONTO (apenas se o cliente
  // ligou em "Notificações e novidades"). Dispara uma única vez por pedido.
  const prontoNotificadoRef = useRef(new Set());
  useEffect(() => {
    if (!notifOn || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    for (const pedido of pedidosDoCliente) {
      if (pedido.status === "ready" && !prontoNotificadoRef.current.has(pedido.id)) {
        prontoNotificadoRef.current.add(pedido.id);
        try { new Notification("Seu pedido está pronto!", { body: `${loja?.nome || "Pedido"}${nomeMesaAtual ? " · " + nomeMesaAtual : ""}`, tag: `pp-pronto-${pedido.id}` }); } catch { /* notificação indisponível */ }
      }
    }
  }, [pedidosDoCliente, notifOn, loja?.nome, nomeMesaAtual]);
  // A Pesquisa de Satisfação só aparece no final: quando um pedido feito neste aparelho
  // for CONCLUÍDO (pago + retirado/entregue), uma vez por pedido.
  // Guardamos os pedidos pendentes vistos ainda ATIVOS nesta sessão: só eles podem
  // abrir a pesquisa ao concluir (assim um pedido antigo, já concluído e carregado do
  // banco ao digitar a comanda, não dispara nada). Usa ref para não reiniciar a cada render.
  const pesquisasPendentesVistasRef = useRef(new Set());
  useEffect(() => {
    // A pesquisa NÃO deve abrir para um pedido que já chegou concluído (ex.: ao
    // DIGITAR A COMANDA, `orders` recarrega e pode trazer um pedido antigo, de
    // outra sessão, já pago+entregue). Só pesquisamos um pedido cujo CICLO
    // acompanhamos NESTA sessão: registramos os pendentes vistos ainda ATIVOS e
    // só disparamos quando um deles TRANSICIONA para concluído sob nossos olhos.
    // (+ não interromper: adia enquanto gaveta/modal aberto — aba/detalhe.)
    if (survey || aba || detalhe) return;
    const pesquisasPendentes = lerSetLS(SURVEY_PEND_KEY);
    if (pesquisasPendentes.size === 0) return;
    const pesquisasConcluidas = lerSetLS(SURVEY_DONE_KEY);
    const estaConcluido = (pedido) => pedido.paymentStatus === "paid" && pedido.status === "delivered";
    for (const pedido of orders) {
      if (pesquisasPendentes.has(pedido.id) && !pesquisasConcluidas.has(pedido.id) && !estaConcluido(pedido)) pesquisasPendentesVistasRef.current.add(pedido.id);
    }
    const pedidoAlvo = orders.find((pedido) => pesquisasPendentes.has(pedido.id) && !pesquisasConcluidas.has(pedido.id) && estaConcluido(pedido) && pesquisasPendentesVistasRef.current.has(pedido.id));
    if (pedidoAlvo) setSurvey({ pedidoId: pedidoAlvo.id, mesa: pedidoAlvo.table, origem: (pedidoAlvo.table === "Externo" || /^EXT-/.test(pedidoAlvo.command || "")) ? "externo" : "mesa" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, survey, aba, detalhe]);
  const resumoMesa = resumoDosPedidos(pedidosDoCliente, taxaPct); // mesma conta do caixa
  const subtotal = resumoMesa.subtotal;
  const totalMesa = resumoMesa.total;
  const totalCarrinho = carrinho.reduce((soma, i) => soma + i.price * i.quantity, 0);
  // Taxa de entrega (Cardápio externo › Entrega e retirada): cobrada no total do pedido de entrega — o servidor
  // guarda o mesmo valor no pedido (migration 291). Não conta para o pedido mínimo nem gera pontos.
  const taxaEntregaCfg = parseMoedaBR(configExterna.taxaEntrega);
  const taxaEntregaCart = modoExterno && tipoPedido === "entrega" && taxaEntregaCfg > 0 ? taxaEntregaCfg : 0;
  const economiaCarrinho = carrinho.reduce((soma, i) => soma + (Number(i.economiaUnit) || 0) * i.quantity, 0);
  const quantidadeCarrinho = carrinho.reduce((soma, i) => soma + i.quantity, 0);
  // Fidelidade (incentivo): pontos ganhos nesta compra e saldo atual convertido em R$.
  // Só calcula quando existe regra ativa (leitura pública, migration 074).
  const valorPorPontoPublico = Number(fidRegraPub?.valorPorPonto) || 0;
  const pontosPorRealPublico = Number(fidRegraPub?.pontosPorReal) || 100;
  // Pontos sobre o total a pagar: o consumo no local (mesa ou pedido externo "local") soma a taxa de serviço.
  const carrinhoComTaxa = !modoExterno || tipoPedido === "local";
  const pontosGanharCart = pontosPor(totalCarrinho + (carrinhoComTaxa ? valorDaTaxa(totalCarrinho, taxaPct) : 0), valorPorPontoPublico);
  // Pontos da CONTA: contam APENAS os pedidos ainda NÃO quitados (os pagos já geraram
  // crédito). É recalculado a cada item incluído/cancelado/pago e sempre que a regra
  // muda (fidRegraPub é atualizada em tempo real).
  const totalAberto = resumoDosPedidos(pedidosDoCliente.filter((pedido) => pedido.paymentStatus !== "paid"), taxaPct).total;
  const pontosGanharConta = pontosPor(totalAberto, valorPorPontoPublico);
  const clienteComTelefone = telDig.length >= 10;
  const reaisEmPontosSaldo = reaisDosPontos(saldoPontos, pontosPorRealPublico);
  // Visão geral da conta: texto e tom do selo derivam dos status oficiais
  // (operacional e de pagamento), nunca de um valor inventado.
  const {
    contaSolicitada,
    contaPaga,
    podeFechar,
    texto: statusGeralConta,
    tom: tomStatusGeral,
  } = resumoStatusDaConta(pedidosDoCliente);
  // Conta "paga só depois do consumo": nenhum pedido dela declarou forma de
  // pagamento no ato (consumo no local e mesa/QR sempre ficam assim;
  // retirada ou entrega com forma escolhida, não). É dado real por pedido
  // (pagamentoForma), não um palpite pelo tipoPedido atual.
  const contaPagaDepois = pedidosDoCliente.length > 0 && pedidosDoCliente.every((pedido) => !pedido.pagamentoForma);
  // meusPedidos vem do mais recente para o mais antigo (mesma ordem de
  // `orders`, já ordenado pelo backend); o último da lista é o mais antigo, ou
  // seja, o horário de abertura da conta.
  const dataAberturaConta = pedidosDoCliente.length > 0 ? pedidosDoCliente[pedidosDoCliente.length - 1].createdAt : null;

  // Roteamento por setor (cozinha/bar), usado no acompanhamento separado por setor
  const setorIdPorNomeProduto = useMemo(() => { const mapa = {}; produtos.forEach((produto) => { if (produto.setorId != null) mapa[produto.name] = produto.setorId; }); return mapa; }, [produtos]);
  const nomeSetorPorId = useMemo(() => { const mapa = {}; setores.forEach((setor) => { if (setor.id != null) mapa[setor.id] = setor.nome; }); return mapa; }, [setores]);
  // Setor REAL do item: o setor cadastrado e ligado ao produto (mesma regra da operação).
  // Se não houver ligação, usa a heurística pela categoria.
  const nomeSetorDoItem = (it) => {
    const idSetor = setorIdPorNomeProduto[it.name];
    const nomeSetor = idSetor != null ? (nomeSetorPorId[idSetor] || "") : "";
    if (nomeSetor) return nomeSetor;
    const categoria = produtos.find((produto) => produto.name === it.name)?.category || "";
    if (/bebida|drink|suco|refri/i.test(categoria)) return "Bar";
    if (/sobremesa|doce|bolo|sweet/i.test(categoria)) return "Sobremesa";
    return "Cozinha";
  };
  const ordemSetores = useMemo(() => setores.filter((setor) => setor.ativo !== false).map((setor) => setor.nome), [setores]);
  const setoresPresentesNoPedido = (pedido) => {
    const setoresPresentes = [...new Set((pedido.items || []).map(nomeSetorDoItem))];
    return [...ordemSetores.filter((nome) => setoresPresentes.includes(nome)), ...setoresPresentes.filter((nome) => !ordemSetores.includes(nome))];
  };
  function adicionarItemConfigurado(item) {
    if (bloqueioHorario) { setDetalhe(null); setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) }); return; }
    setCarrinho((c) => [...c, { ...item, _uid: Date.now() + Math.random() }]);
    setDetalhe(null);
  }
  function removerItemDoCarrinho(uid) { setCarrinho((c) => c.filter((i) => i._uid !== uid)); }
  function esvaziarCarrinho() { setCarrinho([]); setConfirmarLimpar(false); }
  // Quantidade no carrinho: diminuir até zero cai na confirmação de remoção já
  // existente; item de combo não aumenta (o combo é um pacote fechado).
  function alterarQtd(item, delta) {
    if (delta < 0 && item.quantity <= 1) { pedirConfirmacaoRemocao(item); return; }
    if (delta > 0 && item.comboId) return;
    setCarrinho((c) => c.map((i) => (i._uid === item._uid ? { ...i, quantity: i.quantity + delta } : i)));
  }

  // "Peça também": destaques da casa que ainda não estão no carrinho (no máximo 2).
  const sugestoesCarrinho = bloqueioHorario ? [] : destaquesCasa
    .filter((produto) => !carrinho.some((i) => i.id === produto.id))
    .slice(0, 2)
    .map((produto) => { const promocao = promoDoProduto(produto); return { id: produto.id, name: produto.name, price: promocao ? promocao.preco : produto.price, produto: produto, promo: promocao }; });
  // Produto sem escolhas entra direto; o que pede escolha (ponto, adicionais…) abre a tela do produto.
  function adicionarSugestao(sugestao) {
    if (produtoEhSimples(sugestao.produto, gruposOpcoes)) { adicionarItemConfigurado(itemDeCarrinho({ ...sugestao.produto, lojaId: sugestao.produto.lojaId ?? loja?.id }, sugestao.promo)); return; }
    setAba(null);
    abrirProduto(sugestao.produto, sugestao.promo);
  }
  // "Pedir de novo": refaz o pedido com o cadastro de hoje e leva ao carrinho.
  function pedirDeNovo(pedido) {
    if (bloqueioHorario) { setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) }); return; }
    const { itens, faltando } = montarItensParaRepetir(pedido, { produtos, grupos: gruposOpcoes, opcoes, promoDoProduto });
    if (itens.length === 0) { setMsg({ t: "error", m: "Os itens deste pedido não estão disponíveis agora." }); return; }
    setCarrinho((c) => [...c, ...itens.map((i, indice) => ({ ...i, lojaId: i.lojaId ?? loja?.id, _uid: Date.now() + Math.random() + indice }))]);
    setAba("carrinho");
    setMsg(faltando.length > 0
      ? { t: "error", m: `Não disponível agora: ${faltando.join(", ")}. Os outros itens estão no carrinho.` }
      : { t: "success", m: "Itens do pedido adicionados ao carrinho." });
  }

  // Chamados de mesa (garçom, ajuda, limpeza): disponíveis só no modo mesa (QR na mesa)
  async function chamarAtendimento(tipo, rotuloChamado) {
    if (!loja || chamandoRef.current) return;
    chamandoRef.current = true;
    setChamando(tipo);
    const argumentosChamado = { lojaId: loja.id, mesa: mesa ? `Mesa ${String(mesa).padStart(2, "0")}` : "", comanda: comanda || "", tipo };
    try { await (cardapioViaRpc() ? rpcCriarChamadoPublico(argumentosChamado) : criarChamado(argumentosChamado)); setMsg({ t: "success", m: `${rotuloChamado} — a equipe foi avisada.` }); }
    catch { setMsg({ t: "error", m: "Não foi possível enviar o chamado agora." }); }
    finally { chamandoRef.current = false; setChamando(""); }
  }

  // Revalida a ocupação da mesa direto no backend antes de concluir, para
  // não depender de cache nem de concorrência. Devolve true quando a mesa
  // ficou ocupada e o cliente ainda precisa confirmar (o envio é interrompido).
  async function mesaOcupadaSemConfirmacao() {
    if (modoExterno || !situacaoMesa?.existe || ocupacaoConfirmada) return false;
    const fresco = await rpcStatusMesa({ lojaId: loja.id, mesaNumero: Number(mesa), mesaId: idMesaUrl });
    if (!fresco?.ocupada) return false;
    setSituacaoMesa(fresco);
    return true;
  }

  // Pedido do link externo (retirada, entrega ou consumo local): valida, reserva
  // a aba do WhatsApp dentro do clique e cadastra o cliente.
  async function prepararPedidoExterno({ itens, obsPedido, formaSel, trocoParaNum }) {
    const validacao = validarPedidoExterno({
      aceitaExterno,
      opcoesEntrega: opcoesRecebimento,
      tipoPedido,
      minimoExterno,
      totalCart: totalCarrinho,
      cliente,
      telefoneDigitos: telDig,
      erroEndereco: pedeEnderecoAgora ? problemaDoEndereco(endereco) : null,
      formatarMoeda: formatCurrency,
    });
    if (validacao.erro) return { erro: validacao.erro };

    // A URL final só é aplicada depois que o Pedido Prime confirmar a gravação.
    const janela = usarPedidoWhatsapp ? window.open("about:blank", "_blank") : null;
    setEnviando(true);
    lembrarNome(loja.id, telDig, cliente);
    await cadastrarClienteSemBloquear({ lojaId: loja.id, nome: cliente.trim(), telefone: telDig });
    const novo = montarPedidoExterno({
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
    return { novo, janela, tipoEntregaSel: validacao.opcao.id };
  }

  // Pedido da mesa (QR): valida mesa e comanda; o telefone é opcional e, quando
  // válido, cadastra o cliente para acumular pontos (sem ele o pedido é anônimo).
  async function prepararPedidoMesa({ itens, formaSel, trocoParaNum }) {
    const validacao = validarPedidoMesa({
      podeMesa: mesaHabilitada,
      mesa,
      mesaValida: mesaUtilizavel,
      comanda,
      prefixoLoja: loja.prefixo,
      comandaValida: isValidCommand,
    });
    if (validacao.erro) return { erro: validacao.erro };
    setEnviando(true);
    const telMesa = telDig.length >= 10 ? telDig : null;
    if (telMesa) {
      await cadastrarClienteSemBloquear({ lojaId: loja.id, nome: cliente.trim() || "Cliente", telefone: telMesa });
    }
    const novo = montarPedidoMesa({
      mesaRotulo: nomeMesaAtual,
      comanda,
      cliente,
      telefoneMesa: telMesa,
      itens,
      lojaId: loja.id,
      formaSel,
      momentoPagto,
      trocoParaNum,
    });
    return { novo, janela: null, tipoEntregaSel: null };
  }

  // Único caminho de criação do pedido público (correção P0.1): a segurança da
  // gravação não depende da flag CARDAPIO_PUBLICO_VIA_RPC e não existe caminho
  // alternativo de inserção direta em tab_pedidos ou tab_impressoes_cozinha
  // pelo navegador. Preço, opções e adicionais, setor, impressora, regras de
  // config_externo e forma e momento de pagamento são validados e calculados no
  // servidor (migration 119), e a fila de impressão é gravada na mesma
  // transação. Se a RPC falhar, o chamador mostra um erro controlado, sem voltar
  // ao RPC legado nem inserir direto pelo navegador. Devolve o id gravado.
  async function gravarPedidoPublico({ novo, itensV2, tipoEntregaSel, formaSel, trocoParaNum, obsPedido }) {
    const dadosPedido = {
      lojaId: loja.id,
      canal: modoExterno ? "externo" : "interno",
      itens: itensV2,
      mesaNumero: modoExterno ? null : Number(mesa) || null,
      mesaId: modoExterno ? null : idMesaUrl,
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
    return idGravado || novo.id;
  }

  // Depois de gravado: abre o WhatsApp (se a loja usa), mostra a confirmação e
  // zera carrinho, troco, observação e endereço.
  function concluirEnvio({ novo, pedidoId, janela, tipoEntregaSel, formaSel, trocoParaNum }) {
    if (usarPedidoWhatsapp) { // a loja recebe o pedido pelo WhatsApp
      irParaWhatsapp(janela, criarUrlPedidoWhatsApp(configExterna.whatsappNumero, {
        pedido: { ...novo, lojaNome: loja.nome },
        pedidoId,
        total: totalCarrinho + taxaEntregaCart,
        taxaEntrega: taxaEntregaCart,
        formaPagamento: formaSel?.label || "",
        momentoPagamento: momentoPagto,
        introducao: configExterna.whatsappMensagem,
      }));
    }
    setPedidoConfirmado(
      montarPedidoConfirmado({
        novo,
        pedidoId,
        modoExterno,
        mesaRotulo: nomeMesaAtual,
        enderecoResumido: pedeEnderecoAgora ? enderecoCurto(endereco) : null,
        tipoEntregaSel,
        formaSel,
        momentoPagto,
        trocoParaNum,
        total: totalCarrinho + taxaServicoCart + taxaEntregaCart,
        usarPedidoWhatsapp,
        avisosWhatsapp: configExterna.avisosWhatsapp,
        formatarMoeda: formatCurrency,
      }),
    );
    setCarrinho([]);
    setTrocoResposta("");
    setTrocoValor("");
    setTextoObservacao("");
    setAba("confirmado");
    if (pedeEnderecoAgora && salvarEndereco) guardarEnderecoSalvo(loja.id, endereco);
    else setEndereco(ENDERECO_VAZIO);
  }

  // Preço pode mudar com o item já no carrinho (promoção que acabou, começou ou foi
  // alterada). O servidor grava o preço de agora, então a tela confere antes: relê o
  // cadastro e, sem resposta em 4s, confere com o que já tem e a hora atual.
  async function carrinhoComPrecosDeAgora() {
    let espera;
    const limite = new Promise((_, recusar) => { espera = setTimeout(() => recusar(new Error("tempo esgotado")), 4000); });
    const catalogo = await Promise.race([recarregarPrecos(), limite])
      .catch(() => ({ produtos, promocoes, opcoes }))
      .finally(() => clearTimeout(espera));
    const instante = new Date();
    setAgora(instante);
    return reprecarCarrinho(carrinho, {
      ...catalogo,
      promocoes: catalogo.promocoes.filter((promocao) => promocaoVigente(promocao, instante, funcLoja.timezone)),
      catNomePorId,
      formatarMoeda: formatCurrency,
    });
  }

  async function enviarPedido() {
    if (carrinho.length === 0) return;
    // Trava síncrona contra duplo clique ou toque: "enviando" (estado) só chega
    // ao botão depois de um re-render, e a revalidação da ocupação da mesa é
    // assíncrona; sem a trava, dois toques rápidos poderiam criar dois pedidos
    // antes de o botão ser desabilitado.
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    try {
      if (bloqueioHorario) return setMsg({ t: "error", m: mensagemCanalIndisponivel(disp, modoExterno) });
      // Mesa ocupada durante a navegação: pede a confirmação agora e NÃO envia
      // (o cliente confirma e toca em enviar de novo).
      if (await mesaOcupadaSemConfirmacao()) return;

      const obsPedido = limparObservacaoDoPedido(textoObservacao);
      const { itens, itensV2 } = montarItensDoPedido(carrinho, obsPedido);
      const pagamento = validarPagamentoAgora({
        exigePagamentoAgora: pagamentoObrigatorioAgora,
        formasPagto: formasPagamento,
        formaPagto,
        trocoResposta,
        trocoValor,
        totalComEntrega: totalCarrinho + taxaEntregaCart,
        parseMoeda: parseMoedaBR,
        formatarMoeda: formatCurrency,
      });
      if (pagamento.erro) return setMsg({ t: "error", m: pagamento.erro });
      const { formaSel, trocoParaNum } = pagamento;

      const preparado = modoExterno
        ? await prepararPedidoExterno({ itens, obsPedido, formaSel, trocoParaNum })
        : await prepararPedidoMesa({ itens, formaSel, trocoParaNum });
      if (preparado.erro) return setMsg({ t: "error", m: preparado.erro });
      const { novo, janela, tipoEntregaSel } = preparado;

      try {
        const conferido = await carrinhoComPrecosDeAgora();
        if (conferido.mudancas.length > 0) {
          fecharJanelaReservada(janela);
          setCarrinho(conferido.carrinho);
          setPrecosMudaram(conferido.mudancas);
          return;
        }
        const pedidoId = await gravarPedidoPublico({ novo, itensV2, tipoEntregaSel, formaSel, trocoParaNum, obsPedido });
        marcarPesquisaPendente(pedidoId);
        concluirEnvio({ novo, pedidoId, janela, tipoEntregaSel, formaSel, trocoParaNum });
      } catch (erro) {
        fecharJanelaReservada(janela);
        console.error("Erro ao criar pedido:", erro);
        setMsg({ t: "error", m: traduzirErroDoPedido(erro) });
      } finally {
        setEnviando(false);
      }
    } finally {
      enviandoRef.current = false;
    }
  }

  // Salva a pesquisa de satisfação (tolerante: se falhar, a finalização segue normalmente).
  async function gravarPesquisa({ notas, comentario }) {
    if (!survey) return;
    const dadosPesquisa = { pedidoId: survey.pedidoId, lojaId: loja.id, telefone: telDig || "", mesa: survey.mesa, origem: survey.origem, notas, comentario: (comentario || "").trim() };
    try { await (cardapioViaRpc() ? rpcPesquisaSatisfacao(dadosPesquisa) : inserirPesquisaSatisfacao(dadosPesquisa)); }
    catch (erro) { console.error("Falha ao salvar a pesquisa de satisfação (pedido finalizado mesmo assim):", erro); }
  }
  function registrarPesquisaConcluida(id) {
    if (!id) return;
    const pesquisasPendentes = lerSetLS(SURVEY_PEND_KEY); pesquisasPendentes.delete(id); salvarSetLS(SURVEY_PEND_KEY, pesquisasPendentes);
    const pesquisasConcluidas = lerSetLS(SURVEY_DONE_KEY); pesquisasConcluidas.add(id); salvarSetLS(SURVEY_DONE_KEY, pesquisasConcluidas);
  }
  // "Enviar avaliação": salva quando há nota ou comentário; do contrário conta como sem avaliação.
  async function encerrarComPesquisa({ notas, comentario }) {
    const temNota = Object.values(notas || {}).some((v) => Number(v) > 0) || (Array.isArray(notas?.etiquetas) && notas.etiquetas.length > 0);
    const comentarioPreenchido = (comentario || "").trim().length > 0;
    if (temNota || comentarioPreenchido) await gravarPesquisa({ notas, comentario });
    registrarPesquisaConcluida(survey?.pedidoId);
    setSurvey(null);
    setMsg({ t: "success", m: (temNota || comentarioPreenchido) ? "Obrigado pela sua avaliação!" : "Tudo certo, obrigado!" });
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
    telDig.length >= 10 &&
    pedido.clienteTelefone === telDig; // o banco só cancela com o telefone exato (a consulta aceita com e sem o 9)
  async function confirmarCancelamento() {
    const pedidoAlvo = pedidoCancelar;
    if (!pedidoAlvo || cancelando) return;
    setCancelando(true);
    try {
      const resposta = await rpcCancelarPedidoPublico({ lojaId: loja.id, pedidoId: pedidoAlvo.id, telefone: telDig });
      if (resposta.ok) {
        setOrders((lista) =>
          lista.map((pedido) =>
            pedido.id === pedidoAlvo.id ? { ...pedido, status: "cancelled", cancelReason: "Cancelado pelo cliente" } : pedido,
          ),
        );
        setMsg({ t: "success", m: "Pedido cancelado." });
      } else if (resposta.codigo === "indisponivel") {
        setCancelamentoIndisponivel(true);
        setMsg({ t: "error", m: "O cancelamento pelo aplicativo não está disponível. Fale com a loja." });
      } else {
        setMsg({ t: "error", m: mensagemCancelamento(resposta.codigo) });
      }
    } catch (erro) {
      console.error("Erro ao cancelar o pedido:", erro);
      const excedeuTentativas = /Muitas tentativas/i.test(String(erro?.message || ""));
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
  function encerrarSemPesquisa() {
    registrarPesquisaConcluida(survey?.pedidoId);
    setSurvey(null);
    setMsg({ t: "success", m: "Tudo certo, obrigado!" });
  }

  // 2º passo (depois do diálogo): solicita ou reenvia o fechamento da conta ao
  // caixa. A trava síncrona (solicitandoRef) vale contra clique duplo, como em
  // enviar()/enviandoRef: sem ela, dois toques rápidos no botão do diálogo
  // poderiam disparar duas solicitações antes de "solicitando" chegar ao botão.
  async function confirmarSolicitarConta() { // chamada pelo botão do diálogo
    setConfirmarFechamento(false); // fecha o diálogo antes de qualquer checagem
    const bloqueada = !podeFechar || solicitandoRef.current;
    if (bloqueada) return;
    solicitandoRef.current = true; // trava síncrona contra clique duplo
    setEnviandoSolicitacao(true);
    const ehReenvio = contaSolicitada;
    try {
      const usaPontos = usarPontos && saldoPontos > 0;
      // O cardápio público (chamador anônimo) usa só a RPC pública
      // pub_solicitar_conta, nunca uma RPC interna app_*: essas exigem
      // authenticated e anon nunca recebe EXECUTE nelas (migration 132). O
      // ramo alternativo foi removido porque cardapioViaRpc() é sempre true
      // (CARDAPIO_PUBLICO_VIA_RPC é literal `true` em src/lib/authMode.js, sem
      // depender de env ou banco).
      const comandasDoCliente = [...new Set(pedidosDoCliente.map((pedido) => pedido.command).filter(Boolean))];
      await Promise.all(
        comandasDoCliente.map((comandaConta) =>
          rpcSolicitarContaPublico({ lojaId: loja.id, comanda: comandaConta, usarPontos: usaPontos }),
        ),
      );
      const aviso = usaPontos
        ? "Fechamento solicitado — o caixa vai aplicar seus pontos."
        : ehReenvio
          ? "Solicitação reenviada ao caixa."
          : "Fechamento solicitado ao caixa.";
      setMsg({ t: "success", m: aviso });
    } catch {
      setMsg({ t: "error", m: "Erro ao solicitar a conta. Tente novamente." });
    } finally {
      setEnviandoSolicitacao(false);
      solicitandoRef.current = false;
    }
  }

  // ── Estados de carregamento e de erro ──────────────────────
  if (loja === undefined) { return <CardapioSkeleton />; }
  if (loja === null) return <CxAvisoTela titulo="Empresa não encontrada">Verifique o link ou o QR Code do cardápio.</CxAvisoTela>;

  // ── Consulta somente leitura por comanda (QR do relatório) ──────
  // Exibe os pedidos e itens ligados à comanda lida no QR. Não depende de o canal
  // externo estar habilitado (é consulta, não pedido), por isso fica antes dessa checagem.
  if (consultaComanda) {
    const pedidosDaComanda = orders
      .filter((pedido) => pedido.command === comanda && pedido.status !== "cancelled")
      .sort((a, b) => new Date(a.createdAtISO || 0) - new Date(b.createdAtISO || 0));
    const subtotalDoPedido = (pedido) => somaDosItens(pedido.items);
    const subtotalDaComanda = pedidosDaComanda.reduce((soma, pedido) => soma + subtotalDoPedido(pedido), 0);
    const { taxa: taxaC, total: totalC } = resumoDosPedidos(pedidosDaComanda, taxaPct);
    // Base dos pontos: o total a pagar; com a conta em aberto, só os pedidos ainda NÃO quitados (os pagos já creditaram).
    const totalAbertoC = resumoDosPedidos(pedidosDaComanda.filter((pedido) => pedido.paymentStatus !== "paid"), taxaPct).total;
    const totalItensDaComanda = pedidosDaComanda.reduce((soma, pedido) => soma + pedido.items.reduce((a, i) => a + (i.quantity || 0), 0), 0);
    // Agrupa os pedidos por DIA (não por comanda): cada dia forma uma seção com
    // subtotal e taxa próprios, mantendo a ordem cronológica.
    const diasDaComanda = [];
    for (const pedido of pedidosDaComanda) {
      const chaveDia = diaKeyConsulta(pedido.createdAtISO);
      let grupoDia = diasDaComanda.length && diasDaComanda[diasDaComanda.length - 1].key === chaveDia ? diasDaComanda[diasDaComanda.length - 1] : null;
      if (!grupoDia) { grupoDia = { key: chaveDia, iso: pedido.createdAtISO, pedidos: [], subtotal: 0 }; diasDaComanda.push(grupoDia); }
      grupoDia.pedidos.push(pedido); grupoDia.subtotal += subtotalDoPedido(pedido);
    }
    const comandaPaga = pedidosDaComanda.length > 0 && pedidosDaComanda.every((pedido) => pedido.paymentStatus === "paid");
    const contaSolicitadaNaComanda = pedidosDaComanda.some((pedido) => pedido.paymentStatus === "requested");
    const tituloConta = comandaPaga ? "Pagamento confirmado" : contaSolicitadaNaComanda ? "Fechamento solicitado" : "Conta em aberto";
    const pontosC = valorPorPontoPublico > 0 ? pontosPor(comandaPaga ? totalC : totalAbertoC, valorPorPontoPublico) : 0;

    return (
      <div data-theme="light" className="tema-claro-area w-full max-w-full overflow-x-clip" style={{ minHeight: "100dvh" }}>
        <div className="cx cx-tela">
          <CxCabecalhoInterno loja={loja.nome} titulo={comandaVisivel(comanda) ? "Consulta da comanda" : "Consulta de pedidos"} />
          <div className="cx-corpo">
            <div className="cx-card cx-row cx-cc-codigo">
              <span className="cx-cc-comanda">{rotuloComanda(comanda) || "Seus pedidos"}</span>
              {pedidosDaComanda.length > 0 && <span className="cx-ck-ajuda">{pedidosDaComanda.length} pedido{pedidosDaComanda.length > 1 ? "s" : ""} · {totalItensDaComanda} {totalItensDaComanda === 1 ? "item" : "itens"}</span>}
            </div>

            {pedidosDaComanda.length === 0 ? (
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
                {diasDaComanda.map((dia) => (
                  <section key={dia.key} className="cx-cc-dia">
                    <div className="cx-row cx-cc-dia-cab">
                      <h2 className="cx-display cx-h2 cx-h2--menor">{rotuloDiaConsulta(dia.iso)}</h2>
                      <span className="cx-ck-ajuda">{dia.pedidos.length} pedido{dia.pedidos.length > 1 ? "s" : ""} · {formatCurrency(resumoDosPedidos(dia.pedidos, taxaPct).total)}</span>
                    </div>
                    {dia.pedidos.map((pedido) => (
                      <article key={pedido.id} className="cx-card cx-ck-bloco">
                        <div className="cx-row">
                          <div><p className="cx-mp-num">{rotuloNumeroPedido(pedido)}</p>{pedido.createdAt && <p className="cx-ck-ajuda">Realizado às {pedido.createdAt}</p>}</div>
                          <span className={`cx-mp-selo cx-mp-selo--${pedido.status}`}>{statusClienteLabel(pedido, modoEntregaPedido(pedido, true))}</span>
                        </div>
                        {pedido.items.map((it, idx) => (
                          <div key={idx} className="cx-ck-item">
                            <span className="cx-ck-item-qtd">{it.quantity}x</span>
                            <div className="cx-ck-item-info"><p>{it.name}</p>{it.observation && <p className="cx-ck-item-det">{it.observation}</p>}</div>
                            <span className="cx-ck-item-preco">{formatCurrency(it.price * it.quantity)}</span>
                          </div>
                        ))}
                        <div className="cx-ck-fio" />
                        <div className="cx-row cx-ck-ajuda"><span>Subtotal do pedido</span><span>{formatCurrency(subtotalDoPedido(pedido))}</span></div>
                      </article>
                    ))}
                  </section>
                ))}

                <section className="cx-card cx-ck-bloco" aria-label="Conta">
                  <div className="cx-mp-conta-info"><CkIconCarteira width={20} height={20} style={{ flexShrink: 0 }} /><p><b>{tituloConta}</b></p></div>
                  <div className="cx-totais">
                    <div><span>Subtotal</span><span>{formatCurrency(subtotalDaComanda)}</span></div>
                    {taxaC > 0 && <div><span>Taxa de serviço ({textoDoPercentual(taxaPct)}%)</span><span>{formatCurrency(taxaC)}</span></div>}
                    <div className="cx-total"><span>{comandaPaga ? "Total pago" : "Total"}</span><span>{formatCurrency(totalC)}</span></div>
                  </div>
                  {pontosC > 0 && <p className="cx-pontos-nota">{comandaPaga ? "Pontos creditados" : "Pontos desta conta"}: +{pontosC.toLocaleString("pt-BR")}</p>}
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
  if (!canalLiberado) {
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
  if (mesaURL && !mesaUtilizavel) return <CxAvisoTela titulo="QR Code inválido">Esta mesa não foi encontrada ou está inativa. Fale com a equipe do estabelecimento.</CxAvisoTela>;
  // O cardápio nunca é liberado antes de se saber se a mesa está ocupada, evitando
  // que ele apareça por um instante antes do modal de confirmação.
  if (mesaURL && mesaHabilitada && situacaoMesa === null) return <CxAvisoTela carregando titulo="Verificando a mesa…" />;
  // Se o cliente negou a confirmação de mesa ocupada, bloqueia e pede para ler o
  // QR certo (não deixa avançar para o cardápio).
  if (mesaURL && ocupacaoRecusada) return <CxAvisoTela titulo="Confira o QR Code">Escaneie o QR Code afixado na sua mesa para continuar.</CxAvisoTela>;
  // Confirmação OBRIGATÓRIA de mesa ocupada: o status sempre vem do backend
  // (pub_status_mesa, migration 067), jamais de cache. Aparece só para mesa de fato
  // ocupada (nunca para mesa livre) e segura o cardápio até o cliente responder.
  if (mesaURL && situacaoMesa?.ocupada && !ocupacaoConfirmada) {
    const numeroMesaFormatado = String(situacaoMesa.numero ?? mesaURL).padStart(2, "0");
    return (
      <div data-theme="light" className="tema-claro-area" style={{ minHeight: "100dvh" }}>
        <CxDialogo titulo="Esta mesa já está ocupada." empilhado fecharNoFundo={false}
          rotuloConfirmar={`Sim, estou na Mesa Nº ${numeroMesaFormatado}`} rotuloCancelar="Não, cancelar"
          onConfirmar={() => setOcupacaoConfirmada(true)} onCancelar={() => setOcupacaoRecusada(true)}>
          Você está realmente na <b>Mesa Nº {numeroMesaFormatado}{situacaoMesa.nome ? ` — ${situacaoMesa.nome}` : ""}</b>? Ao continuar, seu pedido será adicionado aos pedidos já existentes desta mesa.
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
  const enderecoDaLoja = String(configExterna.enderecoLoja || "").trim();
  const telefoneDaLoja = mascararTelefone(String(configExterna.telefoneLoja || ""));
  const condicoes = !modoExterno ? [] : [
    tipoPedido === "entrega" && configExterna.tempoEntregaMin && { curto: "Tempo", longo: "Tempo", valor: `${String(configExterna.tempoEntregaMin).replace("-", "–")} min` },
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
    const telaBoasVindas = (
      <CardapioBoasVindas
        loja={loja} modoExterno={modoExterno} currentTable={nomeMesaAtual}
        lojaStatus={lojaStatus} fechaHoje={fechaHoje}
        produtos={produtos} catNomePorId={catNomePorId} promoDoProduto={promoDoProduto}
        mesa={mesa} meusPedidos={pedidosDoCliente} chamando={chamando} chamar={chamarAtendimento} msg={msg}
        detalhe={detalhe} gruposOpcoes={gruposOpcoes} opcoes={opcoes} addConfigurado={adicionarItemConfigurado}
        onFecharDetalhe={() => setDetalhe(null)}
        condicoes={condicoes} rodape={modoExterno ? [enderecoDaLoja, telefoneDaLoja].filter(Boolean).join(" · ") : ""}
        onAbrirCardapio={() => setEtapa(lojaFechada ? "fechada" : "cardapio")}
        onAbrirProduto={(produto, promocao) => { setEtapa("cardapio"); abrirProduto(produto, promocao); }}
        onAcompanharPedido={() => { setEtapa("cardapio"); setAba("conta"); }}
      />
    );
    return telaBoasVindas;
  }

  const valorFaltanteMinimo = modoExterno && minimoExterno > 0 ? Math.max(0, minimoExterno - totalCarrinho) : 0;
  // Quando a forma de pagamento é exigida já no pedido:
  //  - mesa (QR) paga no caixa e não escolhe forma no app;
  //  - consumo no local (pedido externo com tipoPedido "local") paga só no
  //    fechamento da conta, então exigir PIX, cartão ou dinheiro no ato não faz
  //    sentido (o pedido nem está "pago", só fica em aberto até o caixa
  //    fechar);
  //  - só o canal externo de retirada ou entrega pede a forma agora.
  const pagamentoObrigatorioAgora = modoExterno && tipoPedido !== "local" && formasPagamento.length > 0;
  const pagtoOk =
    !pagamentoObrigatorioAgora || (formasPagamento.length > 0 && formasPagamento.some((f) => f.id === formaPagto));
  const podeEnviarPedido = carrinho.length > 0 && pagtoOk && !bloqueioHorario && (!modoExterno || (
    aceitaExterno && opcoesRecebimento.length > 0 && opcoesRecebimento.some((opcao) => opcao.id === tipoPedido) && valorFaltanteMinimo <= 0
  ));
  // Fechamento em passos: cada "Continuar" confere só o que é daquele passo
  // (as mesmas exigências do envio, que continua conferindo tudo no fim).
  function validarPasso(passo) {
    if (passo === "entrega") {
      if (!aceitaExterno) return "Esta empresa não está aceitando pedidos pelo cardápio no momento.";
      if (opcoesRecebimento.length === 0) return "Nenhuma forma de pedido (consumo, retirada ou entrega) está disponível no momento.";
      if (!opcoesRecebimento.some((opcao) => opcao.id === tipoPedido)) return "Escolha como deseja receber o pedido.";
      return pedeEnderecoAgora ? problemaDoEndereco(endereco) : null;
    }
    if (passo === "dados") {
      if (!cliente.trim()) return "Informe o seu nome.";
      if (telDig.length < 10) return "Informe um telefone válido (com DDD).";
      return null;
    }
    if (passo === "mesa") {
      if (!mesaHabilitada) return "O QR Code por mesa está disponível nos modos Interno ou Ambos.";
      if (!mesa || Number(mesa) <= 0) return "Informe o número da mesa.";
      if (!mesaUtilizavel) return "Mesa não encontrada ou inativa. Verifique o QR Code.";
      if (!isValidCommand(comanda)) return "Escaneie o QR Code da mesa (comanda) para pedir.";
      if (comanda.split("-")[0] !== loja.prefixo) return `Comanda de outra empresa (${comanda.split("-")[0]}).`;
      return null;
    }
    return null;
  }
  const enderecoCurto = (enderecoCadastrado) => [[enderecoCadastrado.xLgr, enderecoCadastrado.nro].map((v) => String(v || "").trim()).filter(Boolean).join(", "), String(enderecoCadastrado.xBairro || "").trim()].filter(Boolean).join(" — ");
  const opcoesEntregaTela = opcoesRecebimento.map((opcao) => ({
    ...opcao,
    label: opcao.id === "entrega" ? "Entrega" : opcao.label,
    desc: opcao.id === "entrega"
      ? ([configExterna.tempoEntregaMin && `${String(configExterna.tempoEntregaMin).replace("-", "–")} min`, taxaEntregaCfg > 0 && `taxa ${formatCurrency(taxaEntregaCfg)}`].filter(Boolean).join(" · ") || "Receba no endereço informado")
      : opcao.id === "retirada" ? "Retire no balcão do estabelecimento"
      : "Pagamento no fechamento da conta",
  }));
  // ── Tela do cardápio ("Premium") ─────────────────────────────
  const ROTULO_TIPO = { entrega: "Entrega", retirada: "Retirada", local: "No local" };
  const mostrarTabs = modoExterno && aceitaExterno && opcoesRecebimento.length > 1;
  const textoStatus = !modoExterno
    ? (nomeMesaAtual ? `${nomeMesaAtual}${comanda ? " · " + comanda : ""}` : "Cardápio digital")
    : abertoAgora
    ? `Aberto agora${disp.intervaloAtual?.fecha ? ` · fecha às ${disp.intervaloAtual.fecha}` : ""}`
    : disp.motivo === MOTIVO.FORA_HORARIO
    ? `Fechado no momento${disp.proximaAbertura ? ` · abre ${disp.proximaAbertura.emDias === 0 ? "hoje" : disp.proximaAbertura.diaRotulo} às ${disp.proximaAbertura.hora}` : ""}`
    : "Cardápio digital";
  const qtdPorCategoria = Object.fromEntries(gruposNav.map((grupo) => [grupo.id, grupo.produtos.length]));
  // Ofertas sem preço fechado de combo viram cartão simples (levam à categoria).
  const promosCartao = promocoesVigentes.filter((promocao) => !combosVigentes.some((c) => c.promo.id === promocao.id));
  const mostrarOfertas = !termoBusca && (combosVigentes.length > 0 || promosCartao.length > 0);
  const margemRolagem = headerH + catBarH + 8;
  const taxaServicoCart = carrinhoComTaxa ? valorDaTaxa(totalCarrinho, taxaPct) : 0;
  const detalheDoItem = (i) => [
    ...(i.selectedOptions || []).map((opcao) => opcao.nome),
    ...(i.removedIngredients || []).map((ingrediente) => `Sem ${ingrediente}`),
    ...(i.extraIngredients || []).map((ingrediente) => `+ ${ingrediente}`),
    formatCurrency(i.price),
  ].filter(Boolean).join(" · ");
  // Pedido em andamento mais recente (meusPedidos vem do mais novo para o mais antigo).
  const pedidoRecente = pedidosDoCliente[0] || null;
  const rotuloPedido = pedidoRecente ? statusClienteLabel(pedidoRecente, modoEntregaPedido(pedidoRecente, modoExterno)) : "";
  const textoPedido = !pedidoRecente ? ""
    : pedidosDoCliente.length > 1 ? `${pedidosDoCliente.length} pedidos · ${rotuloPedido}`
    : `${rotuloNumeroPedido(pedidoRecente)} · ${rotuloPedido}`;
  const overlayAberto = !!(aba || detalhe || survey);
  const alturaAviso = aba ? "132px"
    : ehDesktop ? "24px"
    : `calc(env(safe-area-inset-bottom) + ${28 + (carrinho.length > 0 ? 68 : 0) + (pedidoRecente ? 52 : 0)}px)`;

  const campoBusca = (
    <label className="cx-busca">
      <CkIconBusca width={18} height={18} />
      <input type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)} placeholder="Buscar no cardápio" aria-label="Buscar no cardápio" />
    </label>
  );
  const tabsTipo = mostrarTabs ? (
    <div role="tablist" aria-label="Tipo de pedido" className="cx-tabs">
      {["entrega", "retirada", "local"].map((id) => opcoesRecebimento.find((opcao) => opcao.id === id)).filter(Boolean).map((opcao) => (
        <button key={opcao.id} type="button" role="tab" aria-selected={tipoPedido === opcao.id} onClick={() => { setRecebimentoJaEscolhido(true); selecionarTipoPedido(opcao.id); }}
          className={`cx-tab ${tipoPedido === opcao.id ? "cx-on" : ""}`}>{ROTULO_TIPO[opcao.id] || opcao.label}</button>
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
      {[["garcom", CkIconSino, "Garçom", "Chamar garçom"], ["ajuda", CkIconAjuda, "Ajuda", "Pedir ajuda"], ["limpeza", CkIconLimpeza, "Limpeza", "Solicitar limpeza"]].map(([tipoChamado, Icone, rotuloBotao, aria]) => {
        const emAndamento = chamando === tipoChamado;
        return (
          <button key={tipoChamado} type="button" onClick={() => chamarAtendimento(tipoChamado, rotuloBotao)} disabled={!!chamando} aria-busy={emAndamento} aria-label={aria} title={aria} className="cx-topo-btn cx-topo-btn--mesa">
            {emAndamento ? <CkIconSpinner /> : <Icone width={20} height={20} />}
          </button>
        );
      })}
      <button type="button" onClick={abrirQrCode} aria-label="Ver QR Code da mesa" title="Ver QR Code" className="cx-topo-btn cx-topo-btn--mesa"><CkIconQr width={20} height={20} /></button>
    </div>
  ) : null;

  return (
    <div ref={raizRef} data-theme="light" className="tema-claro-area min-h-screen w-full max-w-full overflow-x-clip bg-[var(--client-background)] text-[var(--client-text-primary)]" style={{ minHeight: "100dvh", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      <div className="cx cx-menu">
        {/* Sentinela do topo: quem rola é #root, não a window. */}
        <div
          ref={topoRef}
          aria-hidden="true"
          style={{ scrollMarginTop: 0 }}
        />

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
              <section ref={secaoCombosRef} aria-labelledby="cx-t-ofertas">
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
                        <button type="button" className="cx-btn-add" disabled={bloqueioHorario} onClick={() => incluirCombo(c)} aria-label={`Adicionar ${c.promo.nome}`}>Adicionar</button>
                      </div>
                    </article>
                  ))}
                  {promosCartao.map((promocao) => {
                    const validade = validadeOferta(promocao);
                    const resumo = promoResumoDesconto(promocao);
                    const texto = [promocao.descricao, validade && `Válido: ${validade}`].filter(Boolean).join(" · ");
                    return (
                      <button key={promocao.id} type="button" className="cx-oferta" onClick={() => clicarOferta(promocao)}>
                        {resumo && <span className="cx-selo">{resumo}</span>}
                        <span className="cx-oferta-nome">{promocao.nome}</span>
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
                    const promocao = promoDoProduto(item);
                    const abrir = () => abrirProduto(item, promocao);
                    return (
                      <article key={item.id} className="cx-destaque">
                        <div className="cx-destaque-media">
                          <button type="button" className="cx-destaque-foto" onClick={abrir} aria-label={`Ver ${item.name}`}>
                            <img src={fotoDoProduto(item.imageUrl)} alt="" loading="lazy" decoding="async"
                              onError={(evento) => { if (evento.currentTarget.src !== imagemSemFoto) evento.currentTarget.src = imagemSemFoto; }} />
                          </button>
                          <span className="cx-selo">{item.featuredLabel || "Destaque"}</span>
                          {!bloqueioHorario && <button type="button" className="cx-add" onClick={abrir} aria-label={`Adicionar ${item.name}`}><CkIconMais width={16} height={16} /></button>}
                        </div>
                        <p className="cx-destaque-nome">{item.name}</p>
                        <p className="cx-destaque-preco">{formatCurrency(promocao ? promocao.preco : item.price)}</p>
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
            {gruposVisiveis.map((grupo) => (
              <section key={grupo.id} ref={refDaSecao(grupo.id)} id={`cat-${grupo.id}`} data-cat-id={grupo.id} className="cx-cat-sec" style={{ scrollMarginTop: margemRolagem }}>
                <div className="cx-cat-cab">
                  <h2 className="cx-display cx-cat-nome">{grupo.nome}</h2>
                  <span className="cx-cat-qtd">{grupo.produtos.length} {grupo.produtos.length === 1 ? "item" : "itens"}</span>
                </div>
                <div className="cx-lista">{grupo.produtos.map(renderizarProduto)}</div>
              </section>
            ))}
          </main>

          {/* Carrinho fixo à direita (desktop) */}
          {ehDesktop && (
            <aside aria-label="Seu pedido" className="cx-aside cx-noscroll">
              {pillPedido}
              <div className="cx-seu-pedido">
                <h2 className="cx-display cx-seu-pedido-titulo">Seu pedido</h2>
                {carrinho.length === 0 ? (
                  <p className="cx-aside-vazio">Seu carrinho está vazio. Escolha um produto para começar.</p>
                ) : carrinho.map((i) => (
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
                {carrinho.length > 0 && (
                  <div className="cx-totais">
                    <div><span>Subtotal</span><span>{formatCurrency(totalCarrinho)}</span></div>
                    {taxaServicoCart > 0 && <div><span>Taxa de serviço ({textoDoPercentual(taxaPct)}%)</span><span>{formatCurrency(taxaServicoCart)}</span></div>}
                    {taxaEntregaCart > 0 && <div><span>Taxa de entrega</span><span>{formatCurrency(taxaEntregaCart)}</span></div>}
                    <div className="cx-total"><span>Total</span><span>{formatCurrency(totalCarrinho + taxaServicoCart + taxaEntregaCart)}</span></div>
                  </div>
                )}
                {carrinho.length > 0 && pontosGanharCart > 0 && (
                  <p className="cx-pontos">Você ganha {pontosGanharCart.toLocaleString("pt-BR")} pontos de fidelidade com este pedido</p>
                )}
                {saldoPontos > 0 && (
                  <p className="cx-pontos">Seu saldo: {saldoPontos.toLocaleString("pt-BR")} pontos{reaisEmPontosSaldo > 0 ? ` (≈ ${formatCurrency(reaisEmPontosSaldo)})` : ""}</p>
                )}
                <button type="button" className="cx-cta" disabled={carrinho.length === 0} onClick={() => setAba("checkout")}>Finalizar pedido</button>
              </div>
            </aside>
          )}
        </div>

        {/* Barra flutuante (celular e tablet) — OCULTA quando qualquer overlay
            está aberto: no iOS, um position:fixed na base flutua acima do
            teclado e reapareceria sobre a gaveta ao focar um campo. */}
        {!ehDesktop && !overlayAberto && (pedidoRecente || carrinho.length > 0) && (
          <div className="cx-barra">
            {pillPedido}
            {carrinho.length > 0 && (
              <button type="button" className="cx-carrinho" onClick={() => setAba("carrinho")} aria-label={`Ver carrinho — ${quantidadeCarrinho} ${quantidadeCarrinho === 1 ? "item" : "itens"}, ${formatCurrency(totalCarrinho)}`}>
                <span className="cx-carrinho-ico"><CkIconCarrinho width={24} height={24} /><span className="cx-carrinho-qtd">{quantidadeCarrinho}</span></span>
                <span className="cx-carrinho-txt">Ver carrinho<span className="cx-carrinho-itens"> · {quantidadeCarrinho} {quantidadeCarrinho === 1 ? "item" : "itens"}</span></span>
                <span className="cx-carrinho-total">{formatCurrency(totalCarrinho)}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mensagem de aviso */}
      {msg && (
        <div className="cx">
          <div role={msg.t === "error" ? "alert" : "status"} aria-live={msg.t === "error" ? "assertive" : "polite"} className={`cx-toast cx-toast--topo ${msg.t === "error" ? "cx-erro" : ""}`} style={{ bottom: alturaAviso }}>{msg.m}</div>
        </div>
      )}

      {/* Pesquisa de Satisfação, exibida ao finalizar o pedido */}
      {survey && <SatisfactionSurvey loja={loja.nome} onEnviar={encerrarComPesquisa} onPular={encerrarSemPesquisa} />}

      {/* Modal de produto (componente reaproveitado) */}
      {detalhe && <CardapioProduto key={detalhe.id} produto={detalhe} grupos={gruposOpcoes} opcoes={opcoes} onFechar={() => setDetalhe(null)} onAdicionar={adicionarItemConfigurado} />}

      {/* Confirmações do carrinho: remover item, desfazer combo e limpar tudo */}
      {Boolean(itemRemover) && (
        <CxDialogo
          titulo="Remover item?"
          perigo
          rotuloCancelar="Manter item"
          rotuloConfirmar="Remover"
          onCancelar={() => setItemRemover(null)}
          onConfirmar={() => {
            removerItemDoCarrinho(itemRemover._uid);
            setItemRemover(null);
          }}
        >
          <b>{itemRemover.quantity}× {itemRemover.name}</b> será removido do seu pedido.
        </CxDialogo>
      )}
      {comboRemover && (
        <CxDialogo titulo="Sair do combo?" perigo rotuloCancelar="Manter combo" rotuloConfirmar="Remover"
          onCancelar={() => setComboRemover(null)} onConfirmar={() => desmontarCombo(comboRemover)}>
          Ao remover <b>{comboRemover.name}</b>, o combo <b>{comboRemover.comboNome}</b> será desfeito. Os demais itens <b>voltam ao preço normal</b>.
        </CxDialogo>
      )}
      {precosMudaram && (
        <CxDialogo titulo="O preço do seu pedido mudou" rotuloCancelar="Rever pedido" rotuloConfirmar="Confirmar e enviar" empilhado fecharNoFundo={false}
          onCancelar={() => { setPrecosMudaram(null); setAba("carrinho"); }}
          onConfirmar={() => { setPrecosMudaram(null); enviarPedido(); }}>
          O pedido ainda <b>não foi enviado</b>. Confira os valores de agora:
          <div style={{ maxHeight: "40dvh", overflowY: "auto" }}>
            {precosMudaram.map((mudanca, indice) => (
              <p key={indice} style={{ marginTop: 8 }}>
                <b>{mudanca.nome}</b>{mudanca.comboDesfeito ? " (combo encerrado)" : ""}: de {formatCurrency(mudanca.de)} para <b>{formatCurrency(mudanca.para)}</b>
              </p>
            ))}
          </div>
          <b className="cx-dlg-valor">Novo total: {formatCurrency(totalCarrinho + taxaServicoCart + taxaEntregaCart)}</b>
        </CxDialogo>
      )}
      {confirmarLimpar && (
        <CxDialogo titulo="Limpar o carrinho?" perigo rotuloCancelar="Manter itens" rotuloConfirmar="Limpar tudo"
          onCancelar={() => setConfirmarLimpar(false)} onConfirmar={esvaziarCarrinho}>
          Todos os {quantidadeCarrinho} {quantidadeCarrinho === 1 ? "item" : "itens"} do seu pedido serão removidos.
        </CxDialogo>
      )}

      {/* Confirmação ao solicitar (ou reenviar) o fechamento da conta. Esta
          ação só AVISA o caixa: não marca a conta como paga nem dá baixa
          financeira, o que só acontece de verdade no caixa. */}
      {Boolean(confirmarFechamento) && (
        <CxDialogo titulo={contaSolicitada ? "Reenviar solicitação ao caixa?" : "Solicitar fechamento da conta?"}
          rotuloCancelar="Continuar consumindo" rotuloConfirmar={contaSolicitada ? "Reenviar" : "Solicitar"}
          onCancelar={() => setConfirmarFechamento(false)} onConfirmar={confirmarSolicitarConta}>
          {contaSolicitada ? "Confirme para avisar novamente o caixa sobre o fechamento da sua conta." : "Confirme para avisar o caixa que você deseja finalizar o atendimento."}
          <b className="cx-dlg-valor">{formatCurrency(totalMesa)}</b>
          {usarPontos && saldoPontos > 0 && <>O caixa aplica o desconto dos seus {saldoPontos.toLocaleString("pt-BR")} pontos.</>}
        </CxDialogo>
      )}

      {/* Modal "Ver QR": QR do link deste cardápio */}
      {qrModal && (
        <div className="cx cx-dlg-fundo" onClick={() => setQrModal(null)}>
          <div className="cx-dlg cx-dlg--qr" role="dialog" aria-modal="true" aria-label="QR Code do cardápio" onClick={(evento) => evento.stopPropagation()}>
            <h2 className="cx-display cx-h2">{rotuloMesa(nomeMesaAtual) || loja.nome}</h2>
            <img src={qrModal} alt="QR Code do cardápio" />
            <p className="cx-dlg-txt">Aponte a câmera para abrir este cardápio.</p>
            <button type="button" className="cx-sec" onClick={() => setQrModal(null)}>Fechar</button>
          </div>
        </div>
      )}

      {/* Carrinho (visual Premium) */}
      {aba === "carrinho" && (
        <CardapioCarrinho
          loja={loja} cart={carrinho} onVoltar={() => setAba(null)} onAlterarQtd={alterarQtd}
          onLimpar={() => setConfirmarLimpar(true)} onContinuar={() => setAba("checkout")}
          subtotal={totalCarrinho} economia={economiaCarrinho}
          taxaServico={taxaServicoCart} rotuloTaxaServico={`Taxa de serviço (${textoDoPercentual(taxaPct)}%)`}
          notaTaxaServico={modoExterno && taxaServicoCart > 0 && opcoesRecebimento.length > 1 ? "A taxa de serviço vale só para consumo no local. Em retirada ou entrega ela não é cobrada." : ""}
          taxaEntrega={taxaEntregaCart}
          total={totalCarrinho + taxaServicoCart + taxaEntregaCart} pontos={pontosGanharCart}
          minimo={modoExterno ? minimoExterno : 0} minimoFalta={valorFaltanteMinimo} bloqueado={bloqueioHorario}
          sugestoes={sugestoesCarrinho} onAdicionarSugestao={adicionarSugestao}
        />
      )}

      {/* Fechamento do pedido em passos (visual Premium) */}
      {aba === "checkout" && (
        <CardapioCheckout
          loja={loja} modoExterno={modoExterno} validarPasso={validarPasso} onErro={(mensagem) => setMsg({ t: "error", m: mensagem })}
          onSair={() => setAba(carrinho.length > 0 && !ehDesktop ? "carrinho" : null)} onEditarItens={() => setAba("carrinho")}
          aceitaExterno={aceitaExterno} opcoesEntrega={opcoesEntregaTela} tipoPedido={tipoPedido} onTipoPedido={selecionarTipoPedido} recebimentoJaEscolhido={recebimentoJaEscolhido}
          pedeEndereco={pedeEnderecoAgora} endereco={endereco} onEndereco={setEndereco} enderecoResumo={enderecoCurto(endereco)}
          salvarEndereco={salvarEndereco} onSalvarEndereco={(v) => { setSalvarEndereco(v); if (!v) apagarEnderecoSalvo(loja.id); }}
          mesaConfirmada={!!mesaURL} mesa={mesa} onMesa={(v) => setMesa(v.replace(/\D/g, "").slice(0, 2))}
          comandaFixa={!!comURL} comanda={comanda} onComanda={(v) => setComanda(v.toUpperCase())}
          telefone={mascararTelefone(telefone)} onTelefone={(v) => setTelefone(v.replace(/\D/g, "").slice(0, 11))}
          cliente={cliente} onCliente={(v) => setCliente(capitalizarNome(v))}
          observacao={textoObservacao} onObservacao={setTextoObservacao}
          saldoPontos={saldoPontos} saldoReais={reaisEmPontosSaldo} pontosGanhar={fidRegraPub ? pontosGanharCart : 0}
          formasPagto={formasPagamento} formaPagto={formaPagto} onFormaPagto={selecionarFormaPagamento} exigePagamento={pagamentoObrigatorioAgora} momentoPagto={momentoPagto}
          trocoResposta={trocoResposta} onTrocoResposta={(id) => { setTrocoResposta(id); if (id === "nao") setTrocoValor(""); }}
          trocoValor={trocoValor} onTrocoValor={(v) => setTrocoValor(v.replace(/[^\d.,]/g, ""))} trocoParaNum={parseMoedaBR(trocoValor)}
          cart={carrinho} subtotal={totalCarrinho} economia={economiaCarrinho}
          taxaServico={taxaServicoCart} rotuloTaxaServico={`Taxa de serviço (${textoDoPercentual(taxaPct)}%)`}
          taxaEntrega={taxaEntregaCart} total={totalCarrinho + taxaServicoCart + taxaEntregaCart}
          minimo={modoExterno ? minimoExterno : 0} minimoFalta={valorFaltanteMinimo} bloqueado={bloqueioHorario}
          podeEnviar={podeEnviarPedido} enviando={enviando} onEnviar={enviarPedido} viaWhatsapp={usarPedidoWhatsapp}
        />
      )}

      {/* Pedido confirmado */}
      {aba === "confirmado" && pedidoConfirmado && (
        <CardapioPedidoConfirmado pedido={{ ...pedidoConfirmado, numero: (() => { const pedidoEncontrado = orders.find((x) => x.id === pedidoConfirmado.id); return pedidoEncontrado ? numeroPedidoDigitos(pedidoEncontrado) : pedidoConfirmado.numero; })(), hora: orders.find((pedido) => pedido.id === pedidoConfirmado.id)?.createdAt || "" }} onAcompanhar={() => setAba("conta")} onVoltar={() => setAba(null)} />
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
          loja={loja} meusPedidos={pedidosDoCliente} anteriores={pedidosAnteriores} pedidosOffline={pedidosOffline} onFechar={() => setAba(null)}
          urlFalarComLoja={urlFalarComLoja} onPedirDeNovo={pedirDeNovo}
          podeCancelar={podeCancelarPedido} onCancelarPedido={setPedidoCancelar}
          modoExterno={modoExterno} currentTable={nomeMesaAtual} comanda={comanda}
          statusGeralConta={statusGeralConta} tomStatusGeral={tomStatusGeral} contaAbertaEm={dataAberturaConta} totalMesa={totalMesa} pagamentoPosteriorConta={contaPagaDepois}
          fidRegraPub={fidRegraPub} pontosGanharConta={pontosGanharConta} clienteIdentificado={clienteComTelefone} saldoPontos={saldoPontos} saldoReais={reaisEmPontosSaldo}
          setoresDoPedido={setoresPresentesNoPedido} modoEntregaPedido={modoEntregaPedido} statusClienteLabel={statusClienteLabel} pedidoEmRota={pedidoEmRota}
          resumoMesa={resumoMesa} taxaPct={taxaPct} subtotal={subtotal}
          contaSolicitada={contaSolicitada} contaPaga={contaPaga} podeFechar={podeFechar}
          usarPontos={usarPontos} onUsarPontosChange={setUsarPontos} solicitando={enviandoSolicitacao} onSolicitarFechamento={() => setConfirmarFechamento(true)}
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
