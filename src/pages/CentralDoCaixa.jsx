import { useContext, useMemo, useRef, useState } from "react";
import { ContextoCaixaDoComputador } from "../lib/caixaDoComputador.js";
import { semFormaIfood } from "../lib/ifood";
import { formatCurrency } from "../App";
import OperationalBottomNav from "../components/OperationalBottomNav";
import AccountCard from "../components/orders/AccountCard";
import OrdersHeader from "../components/orders/OrdersHeader";
import OrdersEmptyState from "../components/orders/OrdersEmptyState";
import CashierStatusFilters from "../components/orders/CashierStatusFilters";
import CashierSummary from "../components/orders/CashierSummary";
import CashierCheckout from "../components/orders/checkout/CashierCheckout";
import AvisoNotaFiscal from "../components/fiscal/AvisoNotaFiscal";
import {
  emitirNotaDaVenda, dadosNotaContaOperacional, postarApiFiscal, dadosDaNotaNoCaixa, NOTA_VAZIA,
  EMISSAO_FISCAL_PDV_ATIVA, ambienteNfceDaLoja, ambienteNfeDaLoja,
} from "../lib/fiscal/emissaoPdv";
import { normalizarEntregaNfce } from "../lib/fiscal/entregaNfce";
import { registrarVendaCaixa } from "../lib/fiscal/vendaCaixa";
import { enderecoEmLinha } from "../lib/enderecoEntrega";
import { useEnderecoDoPedido } from "../hooks/useEnderecoDoPedido";
import PdvNotaFiscalCampos from "./pdv/PdvNotaFiscalCampos";
import { imprimirNotaFiscal as imprimirDanfe, abrirJanelaDeImpressao, fecharJanelasDeImpressao } from "../lib/fiscal/imprimirNota";
import { imprimirComprovanteConvenio } from "./pdv/pdvCuponsTermicos";
import { ehAdministrador, TELAS_EXTERNAS_FISCAIS } from "../lib/telasExternasFiscais";
import { vincularNotaAoTituloConvenio } from "../lib/supabase";
import { useAtualizacaoCaixa } from "../lib/useAtualizacaoCaixa";
import { AvisoVersaoNovaCaixa } from "../components/AvisoVersaoNova";
import { rotuloMesa } from "../lib/numeroPedido";
import { usePedidoDestacado } from "../lib/usePedidoDestacado";
import { CLASSE_SECAO_OPERACIONAL } from "./operacionalComum";

// ── Constantes e regras puras ─────────────────────────────────
const FORMAS_PADRAO = ["Pix", "Cartão", "Dinheiro"];
const ESTADOS_NOTA_EMITIDA = ["autorizada", "contingencia"];
const PDV_DO_CAIXA_OPERACIONAL = "PDV-OPERACIONAL";

const TEXTO_VAZIO_POR_FILTRO = Object.fromEntries([
  ["todas", "Nenhuma conta encontrada.", "As contas da operação aparecerão aqui."],
  ["aguardando", "Nenhuma conta aguardando pagamento.", "Novas solicitações aparecerão aqui."],
  ["em_aberto", "Nenhuma conta em aberto.", "As contas ainda não finalizadas aparecerão aqui."],
  ["pago", "Nenhum pagamento encontrado.", "Os pagamentos confirmados aparecerão aqui."],
].map(([filtro, titulo, descricao]) => [filtro, { titulo, descricao }]));

// Só emite nota se o pagamento foi gravado (recusa por falta de permissão ou conta já paga
// não devolve objeto). Falha só em estoque/histórico não impede a NFC-e.
const pagamentoFoiGravado = (baixa) => Boolean(baixa) && typeof baixa === "object" && (!baixa.erro || baixa.pagamentoGravado === true);

// Grade de contas: auto-fit + minmax(min(100%,280px),1fr), para a coluna nunca ficar mais
// estreita que o card e a grade se ajustar ao espaço real (1 coluna até ~700px, 2 em
// tablet, 3 a partir de ~1200px) sem breakpoint frágil.
const CLASSE_GRADE_DE_CONTAS = "grid min-w-0 gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))]";

// A categoria só alimenta o selo e o filtro visual; nunca decide o que a conta
// pode fazer (pagar antecipado é sempre permitido).
//   aguardando: não paga e o pedido ainda não ficou pronto
//   em_aberto:  não paga e já pronta (a conta realmente "aberta" para fechar)
//   pago:       paga, aguardando a confirmação de retirada
function categoriaDe(pedido) {
  if (pedido.paymentStatus === "paid") return "pago";
  return pedido.status === "ready" ? "em_aberto" : "aguardando";
}

// "Mesa 4 · João" -> "Mesa 4"
const nomeDaMesa = (pedido) => String(pedido.table || "Conta").split(" · ")[0];

const soDigitos = (valor) => String(valor || "").replace(/\D/g, "");
const normalizarNome = (nome) => String(nome || "").trim().toLowerCase();

// Nomes das formas de pagamento oferecidas no caixa: sem iFood, só ativas e
// sem repetição (ignora caixa alta/baixa).
function nomesDasFormasDisponiveis(formasPagamento) {
  const vistos = new Set();
  const nomes = [];
  semFormaIfood(formasPagamento)
    .filter((forma) => forma.active !== false)
    .forEach((forma) => {
      const nome = (forma.nome || "").trim();
      const chave = nome.toLowerCase();
      if (nome && !vistos.has(chave)) {
        vistos.add(chave);
        nomes.push(nome);
      }
    });
  return nomes.length ? nomes : FORMAS_PADRAO;
}

// ── Peças visuais ─────────────────────────────────────────────
function ModalConfirmacaoPagamento({
  confirmacao, pagando, erro, aoVoltar, aoConfirmar,
  camposDaNota, enderecoDoPedido, entregaNaLoja,
}) {
  const { o, linhas, total } = confirmacao;
  const registrando = pagando === o.id;
  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      style={{ paddingTop: "max(16px, env(safe-area-inset-top))", paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="cx-conf-titulo" className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--pp-border)] bg-white p-6 shadow-2xl">
        <h2 id="cx-conf-titulo" className="text-lg font-semibold text-[var(--pp-text)]">Confirmar pagamento</h2>
        <p className="mt-1 text-sm text-[var(--pp-text-body)]">
          {rotuloMesa(String(o.table || "Conta"))}{o.customer ? ` · ${o.customer}` : ""}
        </p>
        <div className="mt-4 space-y-1.5 text-sm">
          {linhas.map((linha) => (
            <div key={linha.forma} className="flex justify-between text-[var(--pp-text-body)]">
              <span>{linha.forma}</span>
              <strong>{formatCurrency(Number(linha.valor) || 0)}</strong>
            </div>
          ))}
          <div className="flex justify-between border-t border-[var(--pp-border)] pt-1.5 text-base">
            <span className="font-semibold">Total</span>
            <strong>{formatCurrency(total)}</strong>
          </div>
        </div>
        {camposDaNota}
        {enderecoDoPedido && !entregaNaLoja && (
          <p className="mt-3 text-xs text-[var(--pp-text-body)]">Entregar em: <b>{enderecoEmLinha(enderecoDoPedido)}</b></p>
        )}
        {erro && (
          <p role="alert" className="mt-3 rounded-xl border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={aoVoltar}
            disabled={registrando}
            className="min-h-11 rounded-2xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text)] hover:bg-[var(--pp-bg)] disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={aoConfirmar}
            disabled={registrando}
            className="min-h-11 rounded-2xl bg-[var(--pp-info)] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {registrando ? "Registrando…" : "Confirmar pagamento"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Aviso fixo com a situação da nota fiscal da última conta fechada aqui.
function CartaoDoAvisoDaNota({ aviso, aoFechar, aoImprimir }) {
  return (
    <div className="fixed inset-x-0 bottom-24 z-[115] mx-auto w-[min(92vw,420px)] rounded-2xl bg-white p-2 shadow-[0_8px_30px_rgba(1,46,70,0.25)]">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--pp-text-muted)]">Nota fiscal · {aviso.rotulo}</span>
        {aviso.nota.estado !== "emitindo" && (
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar aviso da nota fiscal"
            className="grid h-8 w-8 place-items-center rounded-full text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"
          >
            ✕
          </button>
        )}
      </div>
      <AvisoNotaFiscal nota={aviso.nota} onImprimir={aoImprimir} className="mt-1" />
    </div>
  );
}

/** Vários caixas abertos: qual recebe neste aparelho, com a troca. Com um só, nada aparece. */
function CaixaEmUso() {
  const { caixaId, abertos, trocar } = useContext(ContextoCaixaDoComputador);
  if (abertos.length < 2 || !trocar) return null;
  return (
    <button type="button" onClick={trocar} data-testid="caixa-em-uso" className="mt-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-[#D0D5DD] bg-white px-4 text-left text-[13px] text-[var(--pp-text-muted)]">
      <span className="min-w-0">Recebendo em <b className="font-semibold text-[#012E46]">{abertos.find((c) => c.id === caixaId)?.nome || "nenhum caixa"}</b></span>
      <span className="shrink-0 font-semibold text-[#012E46] underline">Trocar</span>
    </button>
  );
}

/**
 * Caixa (/operacional/caixa), em tema claro. Reaproveita o cabeçalho de
 * OrdersHeader e componentes financeiros próprios (CashierSummary,
 * CashierStatusFilters, AccountCard) com o vocabulário
 * aguardando/em_aberto/pago. Toda a lógica (receber com várias formas e valor
 * exato, confirmar retirada, formas de pagamento, navegação) é a de
 * OperacaoMobileView (src/App.jsx); aqui só se recebem os dados prontos.
 */
export default function CentralDoCaixa({
  usuarioNome = "",
  lojaInfo,
  onFechar,
  navItems = [],
  onNavigate,
  nivelAcesso = "",
  contas = [],
  totalCom,
  formasPagamento = [],
  baixarComandas,
  confirmarRetirada = async () => {},
  haTxt,
  numeroPedido = {},
  telMascarado = () => "",
  faturadoHoje = 0,
  fidCaixa = null,
  // E8: nota fiscal da venda também no caixa Operacional (antes só no PDV principal).
  subtotalDe = null,
  taxaDe = null, // percentual da taxa de serviço da empresa para o pedido
  supabase = null,
  emitenteFiscal = null,
  configFiscalVenda = undefined,
  ctxFiscal = undefined,
  produtos = [],
  clientes = [], // migration 258: resolve o cliente da conta para exigir vínculo de convênio no checkout
  currentUser = null, // mesma regra do PDV principal: telas fiscais externas só para administrador
  operadorCaixaAtual = null, // migration 266: operador que abriu a sessão de caixa atual
  empresasConvenio = [], // migration 258/267: razão social/CNPJ para o comprovante de convênio assinado
  blocoIfood,
  impressoras = [], // Setor Impressoras: mesma trava do PDV principal para a NFC-e/NF-e sair sozinha
}) {
  // Situação da nota da última conta fechada aqui (aviso fixo até fechar).
  const [notaAviso, setNotaAviso] = useState(null);
  const [pagando, setPagando] = useState(null);
  const [retirando, setRetirando] = useState(null);
  const [filtro, setFiltro] = useState("todas");
  // Conta selecionada para o PDV de fechamento (overlay em tela cheia).
  const [contaCheckout, setContaCheckout] = useState(null);
  // Trava síncrona contra clique duplo, antes de o re-render aplicar o "disabled".
  const pagandoIdsRef = useRef(new Set());
  // Chegada por notificação de Caixa (?destacar=<id>): realça e rola até a conta.
  const { destacadoId, destacadoRef } = usePedidoDestacado();

  async function retirar(pedido) {
    setRetirando(pedido.id);
    try { await confirmarRetirada(pedido.id); } catch { /* feedback já tratado no backend */ }
    setRetirando(null);
  }

  const opcoes = useMemo(() => nomesDasFormasDisponiveis(formasPagamento), [formasPagamento]);

  // Convênio (migration 258): nomes das formas do tipo 'convenio'; o checkout
  // exige cliente vinculado a uma empresa antes de fechar.
  const formasConvenioNomes = useMemo(
    () => new Set(formasPagamento.filter((f) => f.tipo === "convenio").map((f) => normalizarNome(f.nome))),
    [formasPagamento],
  );

  // Mesma regra do PDV principal: telas fiscais externas só para administrador.
  // Aqui aparecem no menu do checkout (layout diferente, mesma fonte de dados).
  const telasExternas = useMemo(
    () => (ehAdministrador(currentUser)
      ? TELAS_EXTERNAS_FISCAIS.map((t) => ({ id: t.id, label: t.label, onAbrir: () => window.open(t.rota, "_blank", "noopener") }))
      : []),
    [currentUser],
  );

  // Dados de controle impressos no cupom fiscal, como no PDV principal
  // (migrations 265/266): PDV fixo, operador do caixa (ou o usuário logado) e
  // os 6 últimos dígitos do id como número do cupom interno.
  const extrasDoCupomFiscal = (pedido) => {
    const idDoUsuario = currentUser?.id == null ? "" : String(currentUser.id);
    const digitosDoId = pedido?.id ? String(pedido.id).replace(/\D/g, "").slice(-4) : "";
    return {
      operadorNome: operadorCaixaAtual?.nome || currentUser?.name || "",
      operadorCodigo: operadorCaixaAtual?.codigo || idDoUsuario,
      numeroCupom: pedido?.id ? (digitosDoId || String(pedido.id)) : "",
      pdv: PDV_DO_CAIXA_OPERACIONAL,
    };
  };

  // E8: a NFC-e da venda sai em segundo plano e nunca trava nem desfaz o pagamento.
  // tituloConvenioId (migration 260): quando há parcela de Convênio, a nota
  // emitida é vinculada ao título para a NF-e consolidada do fechamento excluir
  // essa venda (já tributada) e só referenciá-la, evitando bitributação.
  function emitirNotaDaConta(pedido, dadosNota, notaCx = { modelo: 65, cpf: "", destinatario: null }, janelas = [], tituloConvenioId = null, impressorasQz = []) {
    if (!supabase) { fecharJanelasDeImpressao(janelas); return; }
    const marca = `${pedido.id}-${Date.now()}`;
    const atualizar = (nota) => setNotaAviso((atual) => (atual && atual.marca === marca ? { ...atual, nota } : atual));
    setNotaAviso({ marca, rotulo: nomeDaMesa(pedido), nota: { estado: "emitindo", titulo: "Emitindo nota fiscal…" } });
    emitirNotaDaVenda({
      supabase, emitente: emitenteFiscal, ...dadosNota, produtos, formas: formasPagamento,
      config: configFiscalVenda, ctxFiscal, modelo: notaCx.modelo, cpf: notaCx.cpf, destinatario: notaCx.destinatario,
      entrega: notaCx.entrega, entregaOpcoes: notaCx.entregaOpcoes,
    })
      .then((nota) => {
        if (nota?.estado === "fora") setNotaAviso((atual) => (atual && atual.marca === marca ? null : atual));
        else atualizar(nota);
        const emitida = ESTADOS_NOTA_EMITIDA.includes(nota?.estado);
        if (tituloConvenioId && nota?.documentoId && emitida) {
          vincularNotaAoTituloConvenio(tituloConvenioId, nota.documentoId).catch(() => {});
        }
        // Autorizada (ou em contingência): imprime a NFC-e na hora, nas janelas
        // abertas no clique de pagar (ou direto na impressora, pelo QZ Tray).
        // Qualquer outro resultado fecha as janelas.
        if ((janelas.some(Boolean) || impressorasQz.some(Boolean)) && nota?.documentoId && emitida) {
          const clienteDaSegundaVia = { telefone: pedido?.clienteTelefone || "", nome: pedido?.customer || "" };
          imprimirDanfe({
            documentoId: nota.documentoId, janelas, impressorasQz, buscar: (corpo) => postarApiFiscal(supabase, corpo),
            extras: extrasDoCupomFiscal(pedido),
            segundaViaNaoFiscal: { cliente: clienteDaSegundaVia },
          }).then((r) => { if (!r.ok) atualizar({ ...nota, detalhe: r.erro }); });
        } else {
          fecharJanelasDeImpressao(janelas);
        }
      })
      .catch(() => {
        atualizar({ estado: "erro", titulo: "Nota fiscal pendente", detalhe: "Veja em Notas emitidas." });
        fecharJanelasDeImpressao(janelas);
      });
  }

  async function imprimirNota(nota) {
    const r = await imprimirDanfe({ documentoId: nota.documentoId, buscar: (corpo) => postarApiFiscal(supabase, corpo) });
    if (!r.ok) setNotaAviso((atual) => (atual ? { ...atual, nota: { ...atual.nota, detalhe: r.erro } } : atual));
  }

  // Antes de cobrar, a confirmação mostra o resumo e, se a loja emite nota, o
  // CPF/CNPJ do cliente (ou NF-e para empresa): o mesmo campo do PDV principal.
  const nfceNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfceDaLoja(emitenteFiscal);
  const nfeNaLoja = EMISSAO_FISCAL_PDV_ATIVA && !!supabase && !!ambienteNfeDaLoja(emitenteFiscal);
  const entregaNaLoja = nfceNaLoja && normalizarEntregaNfce(configFiscalVenda?.entregaNfce).ativo;
  // Como no PDV principal (CashierPdv.jsx), a nota só sai sozinha quando há
  // impressora ATIVA marcada "imprime sozinho" em Setor Impressoras para o tipo
  // do documento; com mais de uma marcada, sai uma cópia por impressora.
  const impressorasAutomaticas = (campo) => impressoras.filter((i) => i.ativo !== false && i[campo] && i.impressaoAuto !== false);
  const impressorasNfce = impressorasAutomaticas("imprimeNfce");
  const impressorasNfe = impressorasAutomaticas("imprimeNfe");
  const [confirmacao, setConfirmacao] = useState(null); // { o, linhas, total }
  const [notaCaixa, setNotaCaixa] = useState(NOTA_VAZIA);
  const [erroConfirmacao, setErroConfirmacao] = useState("");
  const enderecoDoPedido = useEnderecoDoPedido(supabase, confirmacao ? [confirmacao.o] : []);

  // Versão nova do sistema: o caixa também se atualiza sozinho, só sem venda em
  // andamento (conta aberta no fechamento, confirmação, pagamento/retirada em
  // curso, nota emitindo) e com a tela parada (lib/useAtualizacaoCaixa.js).
  const { versaoApp, auto: autoAtualizacao, emAndamento: emAndamentoAtualizacao } = useAtualizacaoCaixa({
    modal: contaCheckout || confirmacao,
    processando: !!pagando || !!retirando,
    notaEmitindo: notaAviso?.nota?.estado === "emitindo",
  });

  function finalizar(pedido, linhas, total) {
    if (pagandoIdsRef.current.has(pedido.id)) return;
    setNotaCaixa(NOTA_VAZIA);
    setErroConfirmacao("");
    setConfirmacao({ o: pedido, linhas, total });
  }

  // Convênio: sempre imprime as 2 vias do recibo com assinatura, além da nota
  // individual (quando saiu agora) ou do "em emissão" da Venda Balcão.
  function imprimirReciboDoConvenio(pedido, total) {
    const telefoneCliente = soDigitos(pedido.clienteTelefone);
    const cliente = telefoneCliente ? clientes.find((c) => soDigitos(c.telefone) === telefoneCliente) : null;
    const empresa = cliente?.empresaConvenioId != null ? empresasConvenio.find((e) => e.id === cliente.empresaConvenioId) : null;
    // Migration 282: a empresa conveniada pode desligar a impressão do comprovante.
    if (empresa?.imprimirComprovante === false) return;
    const subtotal = subtotalDe ? subtotalDe(pedido) : total;
    imprimirComprovanteConvenio({
      lojaInfo, mesa: pedido.table, cliente: pedido.customer || "", itens: pedido.items || [],
      subtotal, total,
      taxaServico: Math.max(0, total - subtotal - (Number(pedido.taxaEntrega) || 0)),
      documentoCliente: cliente?.documento || "",
      empresaRazaoSocial: empresa?.razaoSocial || "",
      empresaCnpj: empresa?.documentoTipo === "cpf" ? empresa?.cpf : empresa?.cnpj,
    });
  }

  async function confirmarPagamento() {
    if (!confirmacao) return;
    const { o: pedido, linhas, total } = confirmacao;
    // Convênio (migrations 258/260): o valor sempre vira título a receber da
    // empresa. A venda pode emitir NFC-e/NF-e individual na hora; quando emite, o
    // título fica vinculado à nota (app_convenio_titulo_vincular_nota) e a NF-e
    // consolidada do fechamento só a referencia. "Venda Balcão" segue disponível
    // e fica aberta em Fiscal › Venda Balcão para emitir depois.
    const temConvenio = linhas.some((l) => formasConvenioNomes.has(normalizarNome(l.forma)));
    const notaCx = (nfceNaLoja || nfeNaLoja)
      ? dadosDaNotaNoCaixa(notaCaixa, { nfceDisponivel: nfceNaLoja, nfeDisponivel: nfeNaLoja, entregaDisponivel: entregaNaLoja, ufEmitente: emitenteFiscal?.uf })
      : { ok: true, modelo: 65, cpf: "", destinatario: null };
    if (!notaCx.ok) { setErroConfirmacao(notaCx.erro); return; }
    if (pagandoIdsRef.current.has(pedido.id)) return; // trava contra clique duplo antes do re-render
    pagandoIdsRef.current.add(pedido.id);
    setPagando(pedido.id);

    // A janela de impressão da NFC-e/NF-e precisa abrir AGORA, no clique (senão o
    // navegador bloqueia), e só quando há impressora marcada "imprime sozinho".
    // Sem impressora marcada nada abre: a nota sai normal e o operador imprime
    // depois pela tela de notas emitidas.
    const impressorasAlvoNota = notaCx.balcao !== true ? (notaCx.modelo === 55 ? impressorasNfe : impressorasNfce) : [];
    const vaiAutoImprimirNota = impressorasAlvoNota.length > 0;
    const janelasNota = vaiAutoImprimirNota ? impressorasAlvoNota.map(() => abrirJanelaDeImpressao()) : [];
    if (vaiAutoImprimirNota && !janelasNota.some(Boolean)) {
      setNotaAviso({
        marca: `${pedido.id}-${Date.now()}`,
        rotulo: nomeDaMesa(pedido),
        nota: { estado: "erro", titulo: "Permita pop-ups para a nota imprimir sozinha", detalhe: "Emita/imprima pela tela de Notas Emitidas." },
      });
    }

    let janelasUsadas = false;
    try {
      const detalhes = linhas.map((l) => ({ forma: l.forma, valor: Number(l.valor) || 0 }));
      const dadosNota = dadosNotaContaOperacional({ pedido, subtotal: subtotalDe ? subtotalDe(pedido) : total, total, detalhes });
      const baixa = await baixarComandas(
        [pedido.command],
        {
          forma: detalhes.map((d) => d.forma).join(" + "), total, valor: total, detalhes, mesa: pedido.table,
          lojaId: lojaInfo?.id, composicao: dadosNota.composicao, fechamento: { pedidoIds: [pedido.id] },
        },
        { manterStatus: true, somenteId: pedido.id },
      );
      if (pagamentoFoiGravado(baixa)) {
        const balcao = notaCx.balcao === true;
        const marca = `${pedido.id}-${Date.now()}`;
        const rotulo = nomeDaMesa(pedido);
        if (balcao) {
          setNotaAviso({ marca, rotulo, nota: { estado: "balcao", titulo: "Venda Balcão: sem nota fiscal", detalhe: "Para emitir depois, abra Fiscal › Venda Balcão." } });
        }
        // Guarda o que foi cobrado (migration 208): a tela Venda Balcão emite a
        // nota depois com estes valores, sem edição (vale também para convênio).
        if (EMISSAO_FISCAL_PDV_ATIVA && supabase && lojaInfo?.id != null) {
          registrarVendaCaixa(supabase, {
            lojaId: lojaInfo.id, codigo: `PAG-${Date.now().toString().slice(-8)}`,
            tipo: balcao ? "balcao" : notaCx.modelo === 55 ? "nfe" : "nfce", mesa: pedido.table || "",
            pedidos: [pedido], composicao: dadosNota.composicao, pagamento: dadosNota.pagamento,
          }).then((r) => {
            if (!r.ok && balcao) {
              setNotaAviso({ marca, rotulo, nota: { estado: "erro", titulo: "Venda paga, mas não guardada para emitir depois", detalhe: r.erro } });
            }
          });
        }
        if (!balcao) {
          janelasUsadas = true;
          emitirNotaDaConta(pedido, dadosNota, notaCx, janelasNota, temConvenio ? baixa.tituloConvenioId : null, impressorasAlvoNota.map((i) => i.destino));
        }
        if (temConvenio) imprimirReciboDoConvenio(pedido, total);
        setContaCheckout((atual) => (atual && atual.id === pedido.id ? null : atual));
      }
    } catch { /* feedback já tratado no backend */ }
    // Pagamento recusado ou sem nota: não deixa janela(s) em branco.
    if (!janelasUsadas) fecharJanelasDeImpressao(janelasNota);
    pagandoIdsRef.current.delete(pedido.id);
    setPagando(null);
    setConfirmacao(null);
  }

  // ── Números da tela ──
  const abertas = contas.filter((o) => o.paymentStatus !== "paid");
  const totalReceber = abertas.reduce((soma, o) => soma + totalCom(o), 0);
  const contasComCategoria = contas.map((o) => ({ o, categoria: categoriaDe(o) }));
  const contarCategoria = (categoria) => contasComCategoria.filter((c) => c.categoria === categoria).length;
  const contagens = {
    todas: contas.length,
    aguardando: contarCategoria("aguardando"),
    em_aberto: contarCategoria("em_aberto"),
    pago: contarCategoria("pago"),
  };
  const visiveis = contasComCategoria.filter((c) => filtro === "todas" || c.categoria === filtro);
  const textoVazio = TEXTO_VAZIO_POR_FILTRO[filtro] || TEXTO_VAZIO_POR_FILTRO.todas;

  // Indicadores do turno no PDV, derivados dos dados já disponíveis. "Mesas
  // ocupadas" = mesas distintas com conta aberta.
  const mesasOcupadas = new Set(abertas.map((o) => String(o.table || "").split(" · ")[0]).filter(Boolean)).size;
  const indicadores = {
    mesasOcupadas,
    mesasTotal: null,
    comandasEmAberto: contas.length,
    contasAguardando: contagens.aguardando,
    faturamentoTurno: formatCurrency(faturadoHoje),
  };

  function fecharContaPdv(linhas, total) {
    if (!contaCheckout) return;
    finalizar(contaCheckout, linhas, total); // o checkout fecha depois de confirmado e pago
  }

  const camposDaNota = (nfceNaLoja || nfeNaLoja) && confirmacao && (
    <PdvNotaFiscalCampos
      valor={notaCaixa}
      onChange={(v) => { setNotaCaixa(v); setErroConfirmacao(""); }}
      nfeDisponivel={nfeNaLoja}
      nfceDisponivel={nfceNaLoja}
      entregaDisponivel={entregaNaLoja}
      entregaConfig={configFiscalVenda?.entregaNfce}
      pedidoDeEntrega={/entreg/i.test(confirmacao.o.table || "")}
      pedidoComEndereco={enderecoDoPedido ? { endereco: enderecoDoPedido, cliente: confirmacao.o.customer } : null}
    />
  );

  return (
    <div className="pdv-toque min-h-[100dvh] w-full pb-28" style={{ background: "var(--pp-bg)", paddingTop: "env(safe-area-inset-top)" }}>
      {versaoApp.desatualizada && (
        <div className="sticky top-0 z-[110]">
          <AvisoVersaoNovaCaixa rodando={versaoApp.rodando} publicada={versaoApp.publicada} auto={autoAtualizacao} emAndamento={emAndamentoAtualizacao} />
        </div>
      )}
      <div className="mx-auto max-w-[1600px] px-3 pb-6 pt-4 sm:px-4 sm:pt-6 md:px-6 md:pt-10 lg:px-10">
        <OrdersHeader titulo="Venda PDV" usuarioNome={usuarioNome} lojaInfo={lojaInfo} onFechar={onFechar} nivelAcesso={nivelAcesso} />
        <CaixaEmUso />

        <div
          className="mt-6"
        >
          <CashierSummary aguardando={contagens.aguardando} abertas={contas.length} totalReceber={formatCurrency(totalReceber)} faturadoHoje={formatCurrency(faturadoHoje)} />
        </div>

        <section aria-label="Contas do caixa" className={CLASSE_SECAO_OPERACIONAL}>
          <div
            className="mb-4"
          >
            <CashierStatusFilters filtro={filtro} onFiltro={setFiltro} counts={contagens} />
          </div>
          {blocoIfood && <div className="mb-4 empty:hidden">{blocoIfood}</div>}

          {visiveis.length === 0 && <OrdersEmptyState variante="lista" titulo={textoVazio.titulo} descricao={textoVazio.descricao} />}
          {visiveis.length > 0 && (
            <div className={CLASSE_GRADE_DE_CONTAS}>
              {visiveis.map(({ categoria, o }) => (
                <AccountCard
                  cardRef={o.id === destacadoId ? destacadoRef : undefined}
                  key={o.id}
                  categoria={categoria}
                  clientes={clientes}
                  destacado={o.id === destacadoId}
                  fidCaixa={fidCaixa}
                  formasConvenioNomes={formasConvenioNomes}
                  haTxt={haTxt}
                  numeroPedido={numeroPedido}
                  o={o}
                  onAbrirCheckout={setContaCheckout}
                  onFinalizar={finalizar}
                  onRetirar={retirar}
                  opcoes={opcoes}
                  pagando={pagando === o.id}
                  retirando={retirando === o.id}
                  taxaPercentual={taxaDe ? taxaDe(o) : null}
                  telMascarado={telMascarado}
                  totalCom={totalCom}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {confirmacao && (
        <ModalConfirmacaoPagamento
          confirmacao={confirmacao}
          pagando={pagando}
          erro={erroConfirmacao}
          aoVoltar={() => setConfirmacao(null)}
          aoConfirmar={confirmarPagamento}
          camposDaNota={camposDaNota}
          enderecoDoPedido={enderecoDoPedido}
          entregaNaLoja={entregaNaLoja}
        />
      )}

      {notaAviso && <CartaoDoAvisoDaNota aviso={notaAviso} aoFechar={() => setNotaAviso(null)} aoImprimir={imprimirNota} />}

      <OperationalBottomNav items={navItems} active="caixa" onNavigate={onNavigate} />

      {contaCheckout && (
        <CashierCheckout
          empresasConvenio={empresasConvenio}
          o={contaCheckout}
          totalCom={totalCom}
          taxaPercentual={taxaDe ? taxaDe(contaCheckout) : null}
          opcoes={opcoes}
          usuarioNome={usuarioNome}
          nivelAcesso={nivelAcesso}
          lojaInfo={lojaInfo}
          indicadores={indicadores}
          haTxt={haTxt}
          onFecharConta={fecharContaPdv}
          fidCaixa={fidCaixa}
          fechando={pagando === contaCheckout.id}
          onFechar={() => setContaCheckout(null)}
          clientes={clientes}
          formasConvenioNomes={formasConvenioNomes}
          telasExternas={telasExternas}
        />
      )}
    </div>
  );
}
