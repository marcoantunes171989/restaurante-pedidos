// Pacotes externos
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BadgeCheck,
  Camera,
  Check,
  Minus,
  Plus,
  Scale,
  ScanLine,
  Search,
  Settings,
  Trash2,
  X,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import LeitorComandaCamera from "../../components/LeitorComandaCamera";
import {
  extrairCodigoComanda,
  situacaoComanda,
} from "../../lib/comandaCadastro";
import {
  MOTIVOS_PESO,
  formatarKg,
  interpretarRespostaToledo,
} from "../../lib/balanca/protocoloToledo";
import {
  MENSAGENS_PORTA,
  abrirTransporte,
  lerConfigBalanca,
  salvarConfigBalanca,
  simulacaoPermitida,
} from "../../lib/balanca/conexaoBalanca";
import {
  INTERVALO_LEITURA_MS,
  avancarPesagem,
  estadoInicialPesagem,
  exigirBalancaVazia,
  marcarBalancaVazia,
  marcarPratoLancado,
} from "../../lib/balanca/pesagemAutomatica";
import { exigeEscolhaDoPrato, listarRecipientes } from "../../lib/balanca/recipientes";

// Módulos do PDV
import {
  formatCurrency,
  gerarCodigoBalcao,
  itemDeProduto,
  normalizarComanda,
  produtoPorPeso,
} from "./pdvHelpers";
import PdvPesarPrato from "./PdvPesarPrato";
import PdvSimuladorBalanca from "./PdvSimuladorBalanca";
import { SeletorRecipiente, TaraEmDestaque } from "./PdvRecipientes";

// ════════════════════════════════════════════════════════════════════════
//  Pesagem por comanda — tela própria do balcão de comida por quilo
//  (pedido do usuário, 07/12/2026). O operador atende um cliente por vez:
//
//   • prato primeiro: o cliente põe o prato → o peso parado entra na lista →
//     "Leia a comanda" → leitor do cartão (Enter) → vai para a comanda;
//   • comanda primeiro: lê o cartão → "Aguardando o prato" → o peso parado
//     entra na lista e vai para a comanda;
//   • bebida junto: tocar num produto (ou digitar o código) acrescenta na
//     mesma comanda — e PAUSA o lançamento automático até o Enter;
//   • só produto de unidade (ex.: bebida) sem comanda: "Receber agora" leva
//     direto ao pagamento, como a Nova venda.
//
//  Depois de lançar, a tela limpa e espera o próximo cliente (a lista dos
//  últimos lançamentos fica à vista para conferência).
//
//  Segurança (mesmas regras da janela Pesar prato, pesagemAutomatica.js):
//  o peso vem só da balança; um prato registrado só é registrado de novo
//  depois de a balança ESVAZIAR (não cobra o mesmo prato duas vezes).
//  Nada é gravado até "Lançar na comanda" / "Receber agora".
// ════════════════════════════════════════════════════════════════════════

const ABA_MAIS_VENDIDOS = "Mais vendidos";
const CHAVE_AUTO = (lojaId) => `pedidoPrime:pesagemComanda:${lojaId || "geral"}`;
/** Segundos de espera antes de lançar sozinho (dá tempo de o cliente pedir uma bebida). */
const SEGUNDOS_PARA_LANCAR = 4;

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const precoDe = (p) => (p ? (p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0) : 0);
const normaliza = (v) => String(v ?? "").toLowerCase();

function lerAutoLancar(lojaId) {
  try { return localStorage.getItem(CHAVE_AUTO(lojaId)) !== "0"; } catch { return true; }
}

export default function PdvPesagemComanda({
  products = [],
  categories = [],
  lojaId,
  prefixoLoja = "",
  processando = false,
  contaDaComanda,
  // Cadastro de comandas da loja (tab_comandas): a comanda lida precisa estar cadastrada e ativa (mesma regra do tablet).
  comandasRegistradas = [],
  onLancarNaComanda,
  onReceberAgora,
  onFechar,
}) {
  // ── Produtos ─────────────────────────────────────────────────────────────
  const ativos = useMemo(() => (products || []).filter((p) => p.active !== false), [products]);
  const produtosPeso = useMemo(() => ativos.filter((p) => produtoPorPeso(p)), [ativos]);
  const produtosUnidade = useMemo(() => ativos.filter((p) => !produtoPorPeso(p)), [ativos]);
  const [config, setConfig] = useState(() => lerConfigBalanca(lojaId));
  const [produtoPesoId, setProdutoPesoId] = useState(() => lerConfigBalanca(lojaId).produtoId ?? null);
  const produtoPeso = produtosPeso.find((p) => String(p.id) === String(produtoPesoId)) || produtosPeso[0] || null;
  const precoKg = precoDe(produtoPeso);

  // ── Cliente atual ────────────────────────────────────────────────────────
  const [comandaDigitada, setComandaDigitada] = useState("");
  const comanda = normalizarComanda(comandaDigitada, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacao = situacaoComanda(comanda, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const comandaOk = situacao.ok;
  const [comandaConferida, setComandaConferida] = useState(false); // Enter/saída do campo/câmera: já pode mostrar o erro
  const [cameraAberta, setCameraAberta] = useState(false);
  const contaExistente = comandaOk ? (contaDaComanda?.(comanda) || null) : null;
  const [carrinho, setCarrinho] = useState([]); // [{ key, produto, quantidade, prato? }]
  const [contagem, setContagem] = useState(null); // { fim: ms } — lançamento automático em andamento
  const [agora, setAgora] = useState(0);
  const [aviso, setAviso] = useState(null); // { tipo: "ok"|"erro"|"info", texto }
  const [historico, setHistorico] = useState([]); // últimos lançamentos
  const [enviando, setEnviando] = useState(false);
  const [autoLancar, setAutoLancar] = useState(() => lerAutoLancar(lojaId));
  const [configAberta, setConfigAberta] = useState(false);

  // ── Leitura contínua da balança ──────────────────────────────────────────
  const [st, setSt] = useState(estadoInicialPesagem);
  const [erroBalanca, setErroBalanca] = useState("");
  const [ciclo, setCiclo] = useState(0);
  const ehSimulada = config.conexao === "simulada" && simulacaoPermitida();

  // Com 2+ tipos de prato, a escolha vale para um cliente só.
  const [pratoEscolhido, setPratoEscolhido] = useState(false);
  const aguardaPrato = exigeEscolhaDoPrato(config) && !pratoEscolhido;
  const chaveNaBalancaRef = useRef(null); // linha da lista cujo prato ainda está na balança
  const semContagemRef = useRef(false); // recaptura depois de tirar da lista: não lança sozinho
  const telaRef = useRef(null);
  const comandaDoPratoRef = useRef(""); // última comanda confirmada deste atendimento

  // ── Grade de produtos de unidade ─────────────────────────────────────────
  const [busca, setBusca] = useState("");
  const [abaAtiva, setAbaAtiva] = useState("");
  const comandaRef = useRef(null);
  const buscaRef = useRef(null);

  const categoriasComUnidade = useMemo(() => {
    const cadastradas = [...(categories || [])].filter((c) => c.active !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    const nomes = cadastradas.length
      ? cadastradas.filter((c) => produtosUnidade.some((p) => p.categoriaId === c.id || p.category === c.nome)).map((c) => ({ nome: c.nome, id: c.id }))
      : [...new Set(produtosUnidade.map((p) => p.category).filter(Boolean))].map((nome) => ({ nome, id: null }));
    return [...nomes, { nome: ABA_MAIS_VENDIDOS, id: null }];
  }, [categories, produtosUnidade]);
  const aba = abaAtiva || categoriasComUnidade[0]?.nome || "";
  const produtosExibidos = useMemo(() => {
    const q = normaliza(busca).trim();
    if (q) return produtosUnidade.filter((p) => normaliza(p.name).includes(q) || String(p.id) === q).slice(0, 40);
    if (aba === ABA_MAIS_VENDIDOS) return produtosUnidade.filter((p) => p.isFeatured).slice(0, 40);
    const cat = categoriasComUnidade.find((c) => c.nome === aba);
    return produtosUnidade.filter((p) => (cat?.id != null ? p.categoriaId === cat.id : p.category === aba)).slice(0, 40);
  }, [busca, aba, produtosUnidade, categoriasComUnidade]);

  const temPrato = carrinho.some((l) => l.prato);
  const valorLinha = (l) => (l.prato ? l.prato.total : precoDe(l.produto) * l.quantidade);
  const total = carrinho.reduce((s, l) => s + valorLinha(l), 0);
  const ocupado = processando || enviando;

  // Foco inicial no campo da comanda (leitor do cartão).
  useEffect(() => { comandaRef.current?.focus(); }, []);

  // Prato capturado pela leitura contínua: guarda numa ref para o laço não depender do render.
  const capturarRef = useRef(() => {});
  function capturarPrato(prato) {
    if (!produtoPeso) return;
    const key = `p-${Date.now()}`;
    chaveNaBalancaRef.current = key;
    const pausada = semContagemRef.current;
    semContagemRef.current = false;
    setCarrinho((cur) => [...cur, { key, produto: produtoPeso, quantidade: 1, prato }]);
    setAviso({ tipo: "info", texto: comandaOk ? `Prato de ${formatarKg(prato.pesoLiquidoKg)} registrado.` : `Prato de ${formatarKg(prato.pesoLiquidoKg)} registrado — leia a comanda do cliente.` });
    if (comandaOk && autoLancar && !pausada) setContagem({ fim: Date.now() + SEGUNDOS_PARA_LANCAR * 1000 });
    else comandaRef.current?.focus();
  }
  // O laço da balança chama sempre a versão mais nova (com a comanda/produto atuais).
  useEffect(() => { capturarRef.current = capturarPrato; });

  useEffect(() => {
    // Com a configuração aberta a leitura para: o prato vazio posto para gravar a tara não é venda.
    if (!config.ativa || !produtoPeso || configAberta) return undefined;
    let vivo = true;
    let transporte = null;
    (async () => {
      setErroBalanca("");
      try {
        transporte = await abrirTransporte(config, { timeoutMs: 1500 });
      } catch (err) {
        if (vivo) setErroBalanca(err.message || "Não foi possível falar com a balança.");
        return;
      }
      if (!vivo) { transporte.fechar(); return; }
      let estado = estadoInicialPesagem();
      while (vivo) {
        let resposta;
        try {
          resposta = await transporte.pedirPeso();
        } catch (err) {
          if (err?.codigo && MENSAGENS_PORTA[err.codigo]) { if (vivo) setErroBalanca(err.message); break; }
          resposta = "";
        }
        if (!vivo) break;
        estado = avancarPesagem(estado, interpretarRespostaToledo(resposta), { taraKg: aguardaPrato ? 0 : config.taraKg, precoKg });
        if (estado.fase === "aguardando") { marcarBalancaVazia(); chaveNaBalancaRef.current = null; semContagemRef.current = false; }
        if (estado.fase === "lancar" && !aguardaPrato) {
          // Registra na lista do cliente; o prato só é registrado de novo depois de a balança esvaziar.
          marcarPratoLancado();
          capturarRef.current(estado.prato);
          estado = { ...estado, fase: "registrado", viuVazia: false };
        }
        setSt(estado);
        await esperar(INTERVALO_LEITURA_MS);
      }
    })();
    return () => { vivo = false; transporte?.fechar?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.ativa, config.conexao, config.porta, config.velocidade, config.taraKg, produtoPeso?.id, precoKg, ciclo, configAberta, aguardaPrato]);

  // ── Lançar na comanda ────────────────────────────────────────────────────
  const enviandoRef = useRef(false); // trava contra lançar duas vezes (dois "tiques" da contagem antes do render)
  async function lancar() {
    setContagem(null);
    if (ocupado || enviandoRef.current) return;
    if (!carrinho.length) { setAviso({ tipo: "erro", texto: "Nada para lançar: ponha o prato na balança ou escolha um produto." }); return; }
    if (!comandaOk) {
      setAviso({ tipo: "erro", texto: comandaDigitada ? (situacao.texto || "Comanda inválida. Leia o cartão de novo.") : "Leia a comanda do cliente para lançar." });
      setComandaConferida(true);
      comandaRef.current?.focus();
      return;
    }
    const itens = carrinho.map((l) => itemDeProduto(l.produto, l.quantidade, l.prato || null));
    setEnviando(true);
    enviandoRef.current = true;
    let ok;
    try { ok = (await onLancarNaComanda?.({ command: comanda, items: itens })) !== false; } catch { ok = false; }
    enviandoRef.current = false;
    setEnviando(false);
    if (!ok) { setAviso({ tipo: "erro", texto: "Não foi possível lançar na comanda. Confira e tente de novo (Enter)." }); return; }
    const pesoTotal = carrinho.filter((l) => l.prato).reduce((s, l) => s + l.prato.pesoLiquidoKg, 0);
    const outros = carrinho.filter((l) => !l.prato).reduce((s, l) => s + l.quantidade, 0);
    setPratoEscolhido(false);
    chaveNaBalancaRef.current = null;
    comandaDoPratoRef.current = "";
    setHistorico((h) => [{ id: Date.now(), comanda, pesoTotal, outros, total }, ...h].slice(0, 5));
    setAviso({ tipo: "ok", texto: `Lançado na comanda ${comanda}: ${formatCurrency(total)}. Próximo cliente.` });
    setCarrinho([]);
    setComandaDigitada("");
    setComandaConferida(false);
    setBusca("");
    comandaRef.current?.focus();
  }
  const lancarRef = useRef(lancar);
  useEffect(() => { lancarRef.current = lancar; });

  // Contagem do lançamento automático.
  useEffect(() => {
    if (!contagem) return undefined;
    const t = setInterval(() => {
      const n = Date.now();
      setAgora(n);
      if (n >= contagem.fim) lancarRef.current();
    }, 200);
    return () => clearInterval(t);
  }, [contagem]);
  const segundosRestantes = contagem ? Math.max(0, Math.ceil((contagem.fim - (agora || contagem.fim - SEGUNDOS_PARA_LANCAR * 1000)) / 1000)) : 0;

  function pausar() { if (contagem) { setContagem(null); setAviso({ tipo: "info", texto: "Lançamento automático pausado. Aperte Enter para lançar." }); } }

  /** Enter no campo, leitor do cartão ou câmera: normaliza ("1" → HAM-000001), confere no cadastro e segue o fluxo. */
  function confirmarComanda(lido) {
    const cod = extrairCodigoComanda(lido ?? comandaDigitada, prefixoLoja);
    if (!cod) return;
    setComandaDigitada(cod);
    setComandaConferida(true);
    // Trocou de cliente: o prato escolhido era do anterior.
    if (comandaDoPratoRef.current && comandaDoPratoRef.current !== cod) setPratoEscolhido(false);
    comandaDoPratoRef.current = cod;
    const sit = situacaoComanda(cod, { comandas: comandasRegistradas, lojaId, prefixoLoja });
    // O motivo aparece logo abaixo do campo (pesagem-comanda-erro) — sem repetir no aviso.
    if (!sit.ok) { setContagem(null); setAviso(null); comandaRef.current?.focus(); return; }
    if (temPrato) {
      // Prato primeiro → comanda: lança (com a contagem, para dar tempo de pedir uma bebida). Sem "Lançar sozinho",
      // lança no próximo "tique" (o estado da comanda já atualizado).
      setContagem({ fim: Date.now() + (autoLancar ? SEGUNDOS_PARA_LANCAR * 1000 : 0) });
    } else {
      setAviso({ tipo: "info", texto: `Comanda ${cod}: aguardando o prato na balança.` });
    }
  }

  function adicionarUnidade(produto, qtd = 1) {
    if (!produto || produto.disponivelHoje === false || (produto.controlaEstoque && Number(produto.estoque) <= 0)) return;
    pausar();
    setCarrinho((cur) => {
      const i = cur.findIndex((l) => !l.prato && l.produto.id === produto.id);
      if (i >= 0) { const n = [...cur]; n[i] = { ...n[i], quantidade: n[i].quantidade + qtd }; return n; }
      return [...cur, { key: `u-${produto.id}-${Date.now()}`, produto, quantidade: qtd }];
    });
  }

  function alterarLinha(key, delta) {
    pausar();
    if (delta < 0 && carrinho.find((l) => l.key === key)?.prato) {
      setPratoEscolhido(false); // permite trocar o tipo
      // O prato tirado da lista ainda está na balança e não foi lançado: pesa de novo.
      if (chaveNaBalancaRef.current === key) {
        chaveNaBalancaRef.current = null;
        semContagemRef.current = !exigeEscolhaDoPrato(config);
        marcarBalancaVazia();
        recomecarLeitura();
      }
    }
    setCarrinho((cur) => cur
      .map((l) => (l.key === key ? { ...l, quantidade: l.prato ? (delta < 0 ? 0 : 1) : l.quantidade + delta } : l))
      .filter((l) => l.quantidade > 0));
  }

  function recomecarLeitura() {
    setSt(estadoInicialPesagem());
    setCiclo((c) => c + 1);
  }

  function tirarComanda() {
    setComandaDigitada("");
    setComandaConferida(false);
    setContagem(null);
    if (comandaDoPratoRef.current) setPratoEscolhido(false);
    comandaDoPratoRef.current = "";
    comandaRef.current?.focus();
  }

  /** Sair deixando um prato pesado e não lançado: quem pesar depois precisa ver a balança vazia antes. */
  function sair() {
    if (carrinho.some((l) => l.prato)) exigirBalancaVazia();
    onFechar?.();
  }

  function limparCliente() {
    setContagem(null);
    setPratoEscolhido(false);
    comandaDoPratoRef.current = "";
    // Descartou o cliente com o prato dele ainda na balança: tire antes de pesar o próximo.
    if (carrinho.some((l) => l.key === chaveNaBalancaRef.current)) {
      chaveNaBalancaRef.current = null;
      exigirBalancaVazia();
      recomecarLeitura();
    }
    setCarrinho([]);
    setComandaDigitada("");
    setComandaConferida(false);
    setAviso(null);
    comandaRef.current?.focus();
  }

  function receberAgora() {
    if (!carrinho.length || ocupado) return;
    setContagem(null);
    const itens = carrinho.map((l) => itemDeProduto(l.produto, l.quantidade, l.prato || null));
    setPratoEscolhido(false);
    onReceberAgora?.({ command: comandaOk ? comanda : gerarCodigoBalcao(prefixoLoja), items: itens });
  }

  function trocarAuto(v) {
    setAutoLancar(v);
    if (!v) setContagem(null);
    try { localStorage.setItem(CHAVE_AUTO(lojaId), v ? "1" : "0"); } catch { /* só nesta aba */ }
  }

  function escolherRecipiente(mudancas) {
    setConfig((c) => salvarConfigBalanca(lojaId, { ...c, ...mudancas }));
    setPratoEscolhido(true);
    // O foco sai do botão do prato, senão o Enter volta a apertá-lo em vez de lançar.
    if (comandaOk) telaRef.current?.focus();
    else comandaRef.current?.focus();
  }

  function abrirConfiguracao() {
    chaveNaBalancaRef.current = null;
    setPratoEscolhido(false);
    setConfigAberta(true);
  }

  function escolherProdutoPeso(p) {
    setProdutoPesoId(p.id);
    setConfig((c) => salvarConfigBalanca(lojaId, { ...c, produtoId: p.id }));
  }

  /** "3*0112" lança 3 unidades do código 0112; só o código, 1 unidade. */
  function buscarEnter() {
    const m = String(busca).trim().match(/^(\d+)\s*\*\s*(.+)$/);
    const qtd = m ? Math.max(1, parseInt(m[1], 10) || 1) : 1;
    const alvo = normaliza(m ? m[2] : busca).trim();
    if (!alvo) return;
    const p = produtosUnidade.find((x) => String(x.id) === alvo || normaliza(x.name) === alvo) || produtosUnidade.find((x) => normaliza(x.name).includes(alvo));
    if (p) { adicionarUnidade(p, qtd); setBusca(""); }
  }

  // Teclas: Enter lança; F9 recebe; Esc pausa / limpa / sai; Alt+1..9 troca o produto por quilo.
  // Fase de captura + stopPropagation: a tela do caixa por trás (que fecha tudo no Esc) não recebe.
  useEffect(() => {
    function onKey(evento) {
      if (configAberta) return;
      if (cameraAberta) {
        // Esc fecha só a câmera (não a tela inteira, nem chega no caixa por trás).
        if (evento.key === "Escape") { evento.preventDefault(); evento.stopPropagation(); setCameraAberta(false); comandaRef.current?.focus(); }
        return;
      }
      const tag = String(evento.target?.tagName || "").toUpperCase();
      const emCampo = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      // Enter num botão do simulador ou da escolha de prato aciona o botão, não lança.
      if (evento.key === "Enter" && evento.target?.closest?.("[data-teclas-livres]")) return;
      const tratar = () => { evento.preventDefault(); evento.stopPropagation(); };
      if (evento.key === "Escape") {
        tratar();
        if (contagem) { pausar(); return; }
        if (carrinho.length || comandaDigitada) { limparCliente(); return; }
        sair();
        return;
      }
      if (evento.key === "F9") { tratar(); receberAgora(); return; }
      if (evento.altKey && /^[1-9]$/.test(evento.key)) {
        const p = produtosPeso[Number(evento.key) - 1];
        if (p) { tratar(); escolherProdutoPeso(p); }
        return;
      }
      if (evento.key === "Enter" && !emCampo) { tratar(); lancar(); return; }
      // Demais teclas de função do caixa (F2…F12) não agem por trás desta tela.
      if (/^F([2-9]|1[0-2])$/.test(evento.key)) tratar();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // ── Painel do peso ───────────────────────────────────────────────────────
  const pratoNaBalanca = !aguardaPrato && st.prato && ["conferindo", "lancar", "registrado", "ja_estava"].includes(st.fase) ? st.prato : null;
  let estadoBalanca = { texto: "Lendo a balança…", tom: "neutro" };
  if (!config.ativa) estadoBalanca = { texto: "Balança desligada neste computador.", tom: "erro" };
  else if (!produtoPeso) estadoBalanca = { texto: "Nenhum produto marcado como \"Vendido por peso\".", tom: "erro" };
  else if (erroBalanca) estadoBalanca = { texto: erroBalanca, tom: "erro" };
  else if (st.fase === "retirar") estadoBalanca = { texto: "Tire o prato da balança para pesar.", tom: "neutro" };
  else if (aguardaPrato && st.fase !== "erro" && st.fase !== "ja_estava") estadoBalanca = { texto: st.prato ? `Escolha o prato deste cliente · na balança ${formatarKg(st.prato.pesoBrutoKg)}` : "Escolha o prato deste cliente", tom: "neutro" };
  else if (st.fase === "aguardando") estadoBalanca = { texto: comandaOk ? `Comanda ${comanda}: coloque o prato` : "Coloque o prato na balança", tom: "neutro" };
  else if (st.fase === "balancando") estadoBalanca = { texto: "Prato balançando — esperando parar…", tom: "neutro" };
  else if (st.fase === "conferindo") estadoBalanca = { texto: "Peso parou — conferindo…", tom: "neutro" };
  else if (st.fase === "registrado" || st.fase === "ja_estava") estadoBalanca = { texto: "Prato registrado — pode retirar da balança", tom: "ok" };
  else if (st.fase === "erro") estadoBalanca = { texto: MOTIVOS_PESO[st.motivo] || MOTIVOS_PESO.INVALIDA, tom: "erro" };
  const corEstado = estadoBalanca.tom === "erro" ? "text-[var(--pp-danger)]" : estadoBalanca.tom === "ok" ? "text-[#1F7A3D]" : "text-[var(--pp-text-muted)]";

  const corAviso = aviso?.tipo === "erro"
    ? "border-[#F5C2C0] bg-[#FEF3F2] text-[var(--pp-danger)]"
    : aviso?.tipo === "ok" ? "border-[#BBE5C8] bg-[#ECF8F0] text-[#1F7A3D]" : "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[#012E46]";

  return (
    <div ref={telaRef} tabIndex={-1} className="pdv-tema pdv-toque fixed inset-0 z-[120] flex flex-col overflow-hidden bg-[var(--pp-surface)] outline-none" data-testid="tela-pesagem-comanda">
      {/* Cabeçalho */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--pp-border)] bg-[var(--pp-nav,#012E46)] px-3 py-2 text-white sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Scale size={18} aria-hidden="true" className="shrink-0" />
          <h1 className="pp-titulo-barra pp-cabe text-sm font-semibold">Pesagem por comanda</h1>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <label className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2 text-[11px] font-semibold" title="Lança sozinho alguns segundos depois de ter prato e comanda">
            <input checked={autoLancar} type="checkbox" onChange={(evento) => trocarAuto(evento.target.checked)} className="h-4 w-4 accent-white" data-testid="pesagem-auto" />
            <span className="hidden sm:inline">Lançar sozinho</span><span className="sm:hidden">Auto</span>
          </label>
          <button type="button" onClick={abrirConfiguracao} className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-white/20 bg-white/10 px-2" aria-label="Configurar balança" title="Configurar balança">
            <Settings size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={sair} className="flex min-h-9 items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-semibold" data-testid="pesagem-sair">
            <X size={14} aria-hidden="true" /> <span className="hidden sm:inline">Sair</span> <kbd className="hidden rounded bg-black/20 px-1 text-[10px] sm:inline">Esc</kbd>
          </button>
        </div>
      </div>

      {/* Celular/tablet: peso → cliente → outros produtos, com as ações presas embaixo (pb reserva o espaço delas).
          Computador (lg): balança + produtos à esquerda, cliente à direita, cada coluna com sua rolagem. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-44 lg:flex-row lg:overflow-hidden lg:pb-0">
        {/* Coluna da balança + produtos ("contents" no celular: os dois cartões entram na ordem da página) */}
        <div className="contents lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-3 lg:overflow-y-auto lg:p-4">
          <section className="order-1 m-3 rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:m-4 lg:m-0" aria-label="Balança" data-testid="pesagem-painel-peso">
            {produtosPeso.length > 1 && (
              <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Produto por quilo">
                {produtosPeso.slice(0, 9).map((p, i) => (
                  <button key={p.id} type="button" onClick={() => escolherProdutoPeso(p)} aria-pressed={p.id === produtoPeso?.id}
                    className={`flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${p.id === produtoPeso?.id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
                    <kbd className="hidden text-[10px] opacity-70 sm:inline">Alt {i + 1}</kbd> {p.name} · {formatCurrency(precoDe(p))}/kg
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{produtoPeso && produtosPeso.length <= 1 ? `${produtoPeso.name} · ${formatCurrency(precoKg)}/kg` : "Peso líquido"}</p>
                <p className="text-4xl font-semibold leading-none tabular-nums text-[#012E46] sm:text-5xl" data-testid="pesagem-peso" aria-live="polite">
                  {formatarKg(pratoNaBalanca?.pesoLiquidoKg || 0)}
                </p>
                {pratoNaBalanca && (
                  <p className="mt-2 text-[12px] tabular-nums text-[var(--pp-text-muted)]">Balança {formatarKg(pratoNaBalanca.pesoBrutoKg)} − prato vazio {formatarKg(pratoNaBalanca.taraKg)}</p>
                )}
              </div>
              <p className="text-2xl font-semibold tabular-nums text-[var(--pp-laranja)]" data-testid="pesagem-valor">{formatCurrency(pratoNaBalanca?.total || 0)}</p>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <p className={`text-sm font-semibold ${corEstado}`} role={estadoBalanca.tom === "erro" ? "alert" : "status"} data-testid="pesagem-estado">{estadoBalanca.texto}</p>
            {(estadoBalanca.tom === "erro" && config.ativa && produtoPeso) && (
              <button type="button" onClick={() => setCiclo((c) => c + 1)} className="min-h-9 rounded-lg border border-[var(--pp-border)] px-3 text-xs font-semibold text-[#012E46]">Tentar de novo</button>
            )}
            {!config.ativa && (
              <button type="button" onClick={abrirConfiguracao} className="min-h-9 rounded-lg bg-[#012E46] px-3 text-xs font-semibold text-white">Configurar balança</button>
            )}
            </div>
            {config.ativa && (
              <div className="mt-2 empty:hidden">
                <TaraEmDestaque config={config} pendente={aguardaPrato} />
                <SeletorRecipiente config={config} desabilitado={temPrato && !aguardaPrato} pendente={aguardaPrato} onMudar={escolherRecipiente} />
                {temPrato && !aguardaPrato && listarRecipientes(config).length > 0 && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Para trocar o tipo, tire o prato da lista.</p>}
              </div>
            )}
            {ehSimulada && config.ativa && (
              <div className="mt-3"><PdvSimuladorBalanca config={config} precoKg={precoKg} /></div>
            )}
          </section>

          {/* Outros produtos (unidade): bebidas, sobremesas embaladas… */}
          <section className="order-3 m-3 flex flex-col rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:m-4 lg:m-0 lg:min-h-[20rem] lg:flex-1" aria-label="Outros produtos">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--pp-text)]">Outros produtos</h2>
              <span className="text-[11px] text-[var(--pp-text-muted)]">entram na mesma comanda</span>
            </div>
            <label className="relative mt-2 block">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
              <input ref={buscaRef} value={busca} onChange={(evento) => { setBusca(evento.target.value); pausar(); }}
                onKeyDown={(evento) => { if (evento.key === "Enter") { evento.preventDefault(); buscarEnter(); } }}
                placeholder="Código ou nome (3*código lança 3)" data-testid="pesagem-busca" enterKeyHint="done"
                className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white py-2 pl-9 pr-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46] sm:text-sm" />
            </label>
            {!busca && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Categorias">
                {categoriasComUnidade.map((c) => (
                  <button key={c.nome} type="button" role="tab" aria-selected={aba === c.nome} onClick={() => setAbaAtiva(c.nome)}
                    className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${aba === c.nome ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>
                    {c.nome}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 lg:min-h-0 lg:overflow-y-auto">
              {produtosExibidos.map((p) => {
                const esgotado = p.disponivelHoje === false || (p.controlaEstoque && Number(p.estoque) <= 0);
                return (
                  <button key={p.id} type="button" disabled={esgotado} onClick={() => adicionarUnidade(p)} data-testid={`pesagem-produto-${p.id}`}
                    className="min-h-16 rounded-xl border border-[var(--pp-border)] bg-white p-2.5 text-left transition hover:border-[#012E46] disabled:opacity-50">
                    <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                    <span className="block text-xs font-semibold text-[var(--pp-text-muted)]">{esgotado ? "Esgotado" : formatCurrency(precoDe(p))}</span>
                  </button>
                );
              })}
              {produtosExibidos.length === 0 && <p className="col-span-full py-4 text-center text-xs text-[var(--pp-text-muted)]">Nenhum produto aqui.</p>}
            </div>
          </section>
        </div>

        {/* Cliente atual */}
        <aside className="order-2 flex w-full shrink-0 flex-col border-y border-[var(--pp-border)] bg-white p-3 sm:p-4 lg:order-none lg:w-[420px] lg:overflow-y-auto lg:border-y-0 lg:border-l" aria-label="Cliente atual">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Comanda do cliente</span>
            <span className="relative block">
              <ScanLine size={20} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#012E46]" />
              <input ref={comandaRef} value={comandaDigitada}
                onChange={(evento) => { setComandaDigitada(evento.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 20)); setComandaConferida(false); setContagem(null); }}
                onKeyDown={(evento) => { if (evento.key === "Enter") { evento.preventDefault(); evento.stopPropagation(); confirmarComanda(); } }}
                onBlur={() => { if (comandaDigitada) { setComandaDigitada(extrairCodigoComanda(comandaDigitada, prefixoLoja)); setComandaConferida(true); } }}
                placeholder={`Leia o cartão: ${String(prefixoLoja || "CMD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "CMD"}-000001`}
                autoComplete="off" autoCapitalize="characters" enterKeyHint="go" aria-invalid={comandaConferida && !!comandaDigitada && !comandaOk}
                data-testid="pesagem-comanda"
                className={`min-h-12 w-full rounded-xl border-2 bg-white py-2 pl-11 pr-24 text-base font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none ${comandaConferida && comandaDigitada && !comandaOk ? "border-[var(--pp-danger)]" : "border-[#012E46]/30 focus:border-[#012E46]"}`} />
              <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {comandaDigitada && (
                  <button type="button" onClick={tirarComanda} aria-label="Tirar a comanda"
                    className="grid h-10 w-10 place-items-center rounded-xl text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">
                    <X size={18} aria-hidden="true" />
                  </button>
                )}
                <button type="button" onClick={() => { pausar(); setCameraAberta(true); }} aria-label="Ler a comanda com a câmera" title="Ler QR ou código de barras com a câmera"
                  data-testid="pesagem-camera" className="grid h-10 w-10 place-items-center rounded-xl bg-[#012E46] text-white">
                  <Camera size={18} aria-hidden="true" />
                </button>
              </span>
            </span>
          </label>
          {comandaConferida && comandaDigitada && !comandaOk && situacao.texto && (
            <p className="mt-1.5 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="pesagem-comanda-erro">{situacao.texto}</p>
          )}
          {comandaOk && (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--pp-text-body)]" data-testid="pesagem-comanda-vinculo">
              {situacao.cadastrada && <span className="inline-flex items-center gap-0.5 font-semibold text-[#1F7A3D]" data-testid="pesagem-comanda-cadastrada"><BadgeCheck size={13} aria-hidden="true" /> Cadastrada</span>}
              {contaExistente ? <span>Conta aberta: {formatCurrency(contaExistente.total)} — os itens somam nela.</span> : <span>Comanda nova.</span>}
            </p>
          )}

          {aviso && <p className={`mt-2 rounded-xl border px-3 py-2 text-xs font-semibold ${corAviso}`} role={aviso.tipo === "erro" ? "alert" : "status"} data-testid="pesagem-aviso">{aviso.texto}</p>}

          <ul className="mt-3 space-y-1.5 lg:min-h-[96px]" data-testid="pesagem-itens">
            {carrinho.length === 0 && <li className="py-3 text-center text-sm text-[var(--pp-text-muted)]">Nenhum item. Ponha o prato na balança ou leia a comanda.</li>}
            {carrinho.map((l) => (
              <li key={l.key} className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] px-2 py-1.5" data-testid={l.prato ? "pesagem-linha-prato" : "pesagem-linha-unidade"}>
                {l.prato ? (
                  <span className="shrink-0 rounded-lg bg-[#012E46] px-2 py-1 text-xs font-semibold tabular-nums text-white">{formatarKg(l.prato.pesoLiquidoKg)}</span>
                ) : (
                  <span className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => alterarLinha(l.key, -1)} aria-label={`Menos ${l.produto.name}`} className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--pp-border)]"><Minus size={14} aria-hidden="true" /></button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{l.quantidade}</span>
                    <button type="button" onClick={() => alterarLinha(l.key, 1)} aria-label={`Mais ${l.produto.name}`} className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--pp-border)]"><Plus size={14} aria-hidden="true" /></button>
                  </span>
                )}
                <span className="min-w-0 flex-1 pp-cabe text-sm font-semibold text-[var(--pp-text)]">{l.produto.name}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(valorLinha(l))}</span>
                {l.prato && (
                  <button type="button" onClick={() => alterarLinha(l.key, -1)} aria-label="Tirar o prato da lista" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--pp-danger)] hover:bg-[var(--pp-danger-soft)]"><Trash2 size={15} aria-hidden="true" /></button>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-end justify-between border-t border-dashed border-[var(--pp-border)] pt-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Total deste cliente</span>
            <span className="text-xl font-semibold tabular-nums text-[#012E46]" data-testid="pesagem-total">{formatCurrency(total)}</span>
          </div>

          {/* Ações — no celular ficam presas embaixo da tela */}
          <div className="fixed inset-x-0 bottom-0 z-10 space-y-2 border-t border-[var(--pp-border)] bg-white px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_16px_rgba(1,46,70,0.08)] sm:px-4 lg:static lg:z-auto lg:mt-3 lg:border-0 lg:px-0 lg:pb-0 lg:pt-0 lg:shadow-none" data-testid="pesagem-acoes">
            {contagem ? (
              <button type="button" onClick={lancar} disabled={ocupado} data-testid="pesagem-lancar"
                className="relative flex min-h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-[#012E46] text-sm font-semibold text-white">
                <span className="absolute inset-y-0 left-0 bg-white/15 transition-[width] duration-200" style={{ width: `${Math.max(0, Math.min(100, ((SEGUNDOS_PARA_LANCAR - segundosRestantes) / SEGUNDOS_PARA_LANCAR) * 100))}%` }} aria-hidden="true" />
                <span className="relative" data-testid="pesagem-contagem">Lançando na comanda em {segundosRestantes} s · Enter agora</span>
              </button>
            ) : (
              <button type="button" onClick={lancar} disabled={ocupado || !carrinho.length} data-testid="pesagem-lancar"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#012E46] text-sm font-semibold text-white disabled:opacity-45">
                <Check size={18} aria-hidden="true" /> {ocupado ? "Lançando…" : "Lançar na comanda"} <kbd className="hidden rounded bg-white/15 px-1.5 py-0.5 text-[10px] sm:inline">Enter</kbd>
              </button>
            )}
            {contagem && (
              <button type="button" onClick={pausar} className="min-h-10 w-full rounded-xl border-2 border-[var(--pp-border)] text-sm font-semibold text-[#012E46]" data-testid="pesagem-pausar">
                Esperar — o cliente quer mais alguma coisa
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={receberAgora} disabled={ocupado || !carrinho.length} data-testid="pesagem-receber"
                style={{ backgroundColor: "#F38525" }}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-45">
                Receber agora <kbd className="hidden rounded bg-black/10 px-1 text-[10px] sm:inline">F9</kbd>
              </button>
              <button type="button" onClick={limparCliente} disabled={ocupado || (!carrinho.length && !comandaDigitada)} data-testid="pesagem-limpar"
                className="min-h-11 rounded-xl border-2 border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)] disabled:opacity-45">
                Limpar
              </button>
            </div>
          </div>

          {historico.length > 0 && (
            <section className="mt-4" aria-label="Últimos lançamentos" data-testid="pesagem-historico">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Últimos lançamentos</h3>
              <ul className="mt-1 divide-y divide-[var(--pp-border)] text-xs">
                {historico.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="font-semibold text-[#012E46]">{h.comanda}</span>
                    <span className="min-w-0 flex-1 pp-cabe text-[var(--pp-text-muted)]">{h.pesoTotal > 0 ? formatarKg(h.pesoTotal) : ""}{h.pesoTotal > 0 && h.outros ? " + " : ""}{h.outros ? `${h.outros} item(ns)` : ""}</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(h.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {cameraAberta && (
        <LeitorComandaCamera prefixoLoja={prefixoLoja} titulo="Ler a comanda do cliente"
          onLido={(codigo) => { setCameraAberta(false); confirmarComanda(codigo); }}
          onFechar={() => { setCameraAberta(false); comandaRef.current?.focus(); }} />
      )}
      {configAberta && (
        <PdvPesarPrato products={products} lojaId={lojaId} soConfigurar
          onFechar={() => { setConfigAberta(false); setConfig(lerConfigBalanca(lojaId)); setCiclo((c) => c + 1); }} />
      )}
    </div>
  );
}
