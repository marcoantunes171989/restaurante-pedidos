// Pacotes externos
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Scale,
  Settings,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import {
  MOTIVOS_PESO,
  VELOCIDADES_TOLEDO,
  calcularPrato,
  formatarKg,
  interpretarRespostaToledo,
} from "../../lib/balanca/protocoloToledo";
import {
  MENSAGENS_PORTA,
  abrirTransporte,
  descreverPorta,
  escolherPortaWebSerial,
  lerConfigBalanca,
  lerPesoEstavel,
  portaAutorizadaWebSerial,
  salvarConfigBalanca,
  simulacaoPermitida,
  webSerialDisponivel,
} from "../../lib/balanca/conexaoBalanca";
import {
  INTERVALO_LEITURA_MS,
  avancarPesagem,
  balancaExigeRetirar,
  estadoInicialPesagem,
  exigirBalancaVazia,
  marcarBalancaVazia,
  marcarPratoLancado,
  pratoSemComida,
} from "../../lib/balanca/pesagemAutomatica";
import { exigeEscolhaDoPrato } from "../../lib/balanca/recipientes";

// Módulos do PDV
import {
  formatCurrency,
  produtoPorPeso,
} from "./pdvHelpers";
import PdvSimuladorBalanca from "./PdvSimuladorBalanca";
import { CadastroRecipientes, SeletorRecipiente, TaraEmDestaque } from "./PdvRecipientes";

// ════════════════════════════════════════════════════════════════════════
//  Pesar prato (Ctrl+B) — comida por quilo com balança Toledo Prix ligada
//  no computador do caixa.
//
//  Fluxo do operador:
//    1. Lê a comanda do cliente (a conta abre no PDV).
//    2. Ctrl+B → escolhe o produto por peso pela tecla 1, 2, 3… (se a loja
//       tiver só um, essa etapa é pulada).
//    3. O cliente põe o prato na balança.
//    4. Modo automático (padrão): a janela pergunta o peso à balança várias
//       vezes por segundo; quando o peso PARA (duas leituras iguais), lança
//       sozinha na comanda: peso líquido (− tara) × preço por kg.
//       Modo manual (desligável na configuração): mostra o peso e o operador
//       aperta Enter.
//
//  Segurança: só lança sozinho um prato colocado DEPOIS de a janela abrir
//  (ver pesagemAutomatica.js) — prato esquecido na balança pede Enter.
//  O peso NUNCA é digitado: só a balança informa.
// ════════════════════════════════════════════════════════════════════════

const CONEXOES = [
  { id: "qz", nome: "QZ Tray (recomendado)" },
  { id: "webserial", nome: "Navegador (Chrome/Edge)" },
  { id: "simulada", nome: "Balança simulada (teste)" },
];

const kgParaTexto = (kg) => (Number(kg) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const RETIRE_O_PRATO = "Tire o prato da balança para pesar.";
const RETIRE_E_CONFIRA = "Tire o prato e aperte Enter com a balança vazia.";
// Controles desta janela: azul petróleo (#012E46) com branco — sem acento laranja.
const focoPetroleo = "outline-none focus-visible:!border-[#012E46] focus-visible:ring-2 focus-visible:ring-[#012E46]/20";
const precoDe = (p) => (p ? (p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0) : 0);

// produtoFixo: o operador já clicou num produto por peso (Nova venda / Adicionar item) — pesa esse.
// soConfigurar: abre direto em "Configurar balança" e o "Pronto" só fecha (tela Pesagem por comanda, que lê a balança sozinha).
export default function PdvPesarPrato({ products = [], produtoFixo = null, lojaId, contaTitulo = "", onLancar, onFechar, processando = false, soConfigurar = false }) {
  const produtosPeso = useMemo(() => (products || []).filter((p) => p.active !== false && produtoPorPeso(p)), [products]);
  const [config, setConfig] = useState(() => lerConfigBalanca(lojaId));
  const [tela, setTela] = useState(() => (!soConfigurar && lerConfigBalanca(lojaId).ativa ? "pesar" : "config"));
  const fixo = produtoFixo && produtoPorPeso(produtoFixo) ? produtoFixo : null;
  // Etapa 1 (escolher o produto) só quando há mais de um produto por peso e nenhum veio escolhido.
  const [etapa, setEtapa] = useState(() => (!fixo && produtosPeso.length > 1 ? "produto" : "pesando"));
  const [produtoId, setProdutoId] = useState(() => fixo?.id ?? lerConfigBalanca(lojaId).produtoId ?? null);
  const produto = fixo || produtosPeso.find((p) => String(p.id) === String(produtoId)) || produtosPeso[0] || null;
  const precoKg = precoDe(produto);
  const auto = config.autoLancar !== false;
  // Com 2+ tipos de prato, a escolha vale para um lançamento só.
  const [pratoEscolhido, setPratoEscolhido] = useState(false);
  const aguardaPrato = exigeEscolhaDoPrato(config) && !pratoEscolhido;
  const janelaRef = useRef(null);

  // Modo automático: estado da pesagem (ver pesagemAutomatica.js) e do envio à comanda.
  const [st, setSt] = useState(estadoInicialPesagem);
  const [envio, setEnvio] = useState(null); // null | "lancando" | "falhou"
  const [ciclo, setCiclo] = useState(0); // muda para recomeçar a leitura contínua
  const [erroConexao, setErroConexao] = useState("");
  // Modo manual: leitura única.
  const [leitura, setLeitura] = useState({ estado: "parado" }); // parado | lendo | ok | erro
  // Web Serial: porta já autorizada neste computador ({ descricao, reaproveitada }) e se está escolhendo agora.
  const [portaWeb, setPortaWeb] = useState(null);
  const [escolhendoPorta, setEscolhendoPorta] = useState(false);
  const serialOk = webSerialDisponivel();
  const leituraAtual = useRef(0);
  const podeSimular = simulacaoPermitida();
  const ehSimulada = config.conexao === "simulada" && podeSimular;

  // Porta já autorizada antes (getPorts): mostra qual é, sem abrir a janelinha do navegador.
  useEffect(() => {
    if (config.conexao !== "webserial" || !serialOk) return undefined;
    let vivo = true;
    portaAutorizadaWebSerial().then((port) => { if (vivo) setPortaWeb(port ? { descricao: descreverPorta(port), reaproveitada: true } : null); });
    return () => { vivo = false; };
  }, [config.conexao, serialOk]);

  async function escolherPorta(trocar = false) {
    setEscolhendoPorta(true);
    setLeitura({ estado: "parado" });
    try {
      const r = await escolherPortaWebSerial({ trocar, velocidade: config.velocidade });
      setPortaWeb({ descricao: r.descricao, reaproveitada: r.reaproveitada });
      setLeitura({
        estado: "parado",
        aviso: r.reaproveitada ? `Porta já autorizada neste computador (${r.descricao}) — pronta para usar.` : `Porta escolhida: ${r.descricao}.`,
      });
    } catch (err) {
      setLeitura({ estado: "erro", codigo: err.codigo, mensagem: err.message });
    } finally {
      setEscolhendoPorta(false);
    }
  }

  const lancarPrato = useCallback(async (prato) => {
    if (!produto || !prato) return;
    setEnvio("lancando");
    let ok;
    try { ok = (await onLancar?.(produto, prato)) !== false; } catch { ok = false; }
    // Sucesso: quem abriu a janela fecha; a balança precisa esvaziar antes do próximo lançamento automático.
    if (ok) { marcarPratoLancado(); setPratoEscolhido(false); }
    else setEnvio("falhou");
  }, [onLancar, produto]);

  // ── Leitura contínua (modo automático) ─────────────────────────────────
  useEffect(() => {
    if (tela !== "pesar" || etapa !== "pesando" || !auto || !produto) return undefined;
    let vivo = true;
    let transporte = null;
    (async () => {
      setErroConexao("");
      setEnvio(null);
      try {
        transporte = await abrirTransporte(config, { timeoutMs: 1500 });
      } catch (err) {
        if (vivo) { setErroConexao(err.message); setSt({ ...estadoInicialPesagem(), fase: "erro", motivo: err.codigo || "SEM_RESPOSTA" }); }
        return;
      }
      if (!vivo) { transporte.fechar(); return; }
      let estado = estadoInicialPesagem();
      while (vivo) {
        let resposta;
        try {
          resposta = await transporte.pedirPeso();
        } catch (err) {
          // Cabo solto / porta presa: mostra a explicação em vez de "a balança não respondeu".
          if (err?.codigo && MENSAGENS_PORTA[err.codigo]) { if (vivo) setErroConexao(err.message); break; }
          resposta = "";
        }
        if (!vivo) break;
        // Sem o prato escolhido, a tara do cliente anterior não vale: só a balança zerada conta como vazia.
        estado = avancarPesagem(estado, interpretarRespostaToledo(resposta), { taraKg: aguardaPrato ? 0 : config.taraKg, precoKg });
        if (estado.fase === "aguardando") marcarBalancaVazia();
        setSt(estado);
        if (estado.fase === "lancar" && !aguardaPrato) { vivo = false; await lancarPrato(estado.prato); break; }
        await esperar(INTERVALO_LEITURA_MS);
      }
    })();
    return () => { vivo = false; transporte?.fechar?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tela, etapa, auto, produto?.id, ciclo, config.conexao, config.porta, config.velocidade, config.taraKg, precoKg, aguardaPrato]);

  // Entrou na configuração: o que for posto na balança lá (prato vazio para a tara) não é venda.
  useEffect(() => { if (tela === "config") exigirBalancaVazia(); }, [tela]);

  // ── Leitura única (modo manual) ────────────────────────────────────────
  const pesar = useCallback(async (cfg = config) => {
    const minha = ++leituraAtual.current;
    setLeitura({ estado: "lendo" });
    const r = await lerPesoEstavel(cfg);
    // Balança vista vazia libera a pesagem, mesmo que outra leitura já tenha sido pedida.
    if (r.ok && pratoSemComida(calcularPrato({ pesoBrutoKg: r.pesoKg, taraKg: cfg.taraKg, precoKg }))) marcarBalancaVazia();
    if (minha !== leituraAtual.current) return;
    if (!r.ok) { setLeitura({ estado: "erro", mensagem: r.erro || MOTIVOS_PESO[r.motivo] || MOTIVOS_PESO.INVALIDA }); return; }
    const prato = calcularPrato({ pesoBrutoKg: r.pesoKg, taraKg: cfg.taraKg, precoKg });
    if (prato.ok && balancaExigeRetirar()) { setLeitura({ estado: "erro", mensagem: RETIRE_E_CONFIRA }); return; }
    if (!prato.ok) setLeitura({ estado: "erro", mensagem: MOTIVOS_PESO[prato.motivo] });
    else setLeitura({ estado: "ok", prato });
  }, [config, precoKg]);

  // Manual: ao abrir já pesa uma vez.
  useEffect(() => {
    if (tela !== "pesar" || etapa !== "pesando" || auto || !produto) return undefined;
    const t = setTimeout(() => pesar(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tela, etapa, auto]);

  // O que pode ir para a comanda agora (Enter / botão): no automático, o prato que está sendo conferido.
  const pratoNoAutomatico = st.prato && st.fase !== "erro" && st.fase !== "retirar" ? st.prato : null;
  const pratoAtual = aguardaPrato ? null : auto ? pratoNoAutomatico : (leitura.estado === "ok" ? leitura.prato : null);
  const podeLancarAgora = !!pratoAtual && envio !== "lancando" && !processando;

  function lancarAgora() {
    if (!podeLancarAgora) return;
    if (auto) lancarPrato(pratoAtual);
    else { marcarPratoLancado(); setPratoEscolhido(false); onLancar?.(produto, pratoAtual); }
  }

  function escolherProduto(p) {
    setProdutoId(p.id);
    salvar({ produtoId: p.id });
    setSt(estadoInicialPesagem());
    setEtapa("pesando");
  }

  function irParaPesagem() {
    setTela("pesar");
    setPratoEscolhido(false);
    setSt(estadoInicialPesagem());
    setCiclo((c) => c + 1);
    if (!auto && etapa === "pesando" && produto) pesar();
  }

  // Teclas: Esc fecha; 1–9 escolhem o produto; Enter lança (ou pesa de novo no manual).
  // Fase de captura + stopPropagation: não chegam à tela de trás (Nova venda / PDV).
  useEffect(() => {
    function onKey(evento) {
      if (evento.key === "Escape") { evento.preventDefault(); evento.stopPropagation(); onFechar?.(); return; }
      if (tela !== "pesar" || evento.target?.tagName === "INPUT" || evento.target?.tagName === "SELECT") return;
      // Enter num botão do simulador ou da escolha de prato aciona o botão, não lança o prato.
      if (evento.key === "Enter" && evento.target?.closest?.("[data-teclas-livres]")) return;
      if (etapa === "produto" && /^[1-9]$/.test(evento.key)) {
        const p = produtosPeso[Number(evento.key) - 1];
        if (p) { evento.preventDefault(); evento.stopPropagation(); escolherProduto(p); }
        return;
      }
      if (evento.key === "Enter") {
        evento.preventDefault();
        evento.stopPropagation();
        if (etapa === "produto") { if (produto) escolherProduto(produto); return; }
        if (podeLancarAgora) lancarAgora();
        else if (!auto && leitura.estado !== "lendo") pesar();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  function salvar(mudancas) {
    setConfig((c) => salvarConfigBalanca(lojaId, { ...c, ...mudancas }));
  }

  /** Peso parado na balança, para gravar tara; null quando não deu para ler. */
  async function lerPesoDaTara() {
    setLeitura({ estado: "lendo" });
    const r = await lerPesoEstavel(config);
    if (!r.ok) { setLeitura({ estado: "erro", mensagem: r.erro || MOTIVOS_PESO[r.motivo] }); return null; }
    setLeitura({ estado: "parado" });
    return r.pesoKg;
  }

  async function pesarTara() {
    const kg = await lerPesoDaTara();
    if (kg == null) return;
    salvar({ taraKg: kg, recipienteId: null });
    setLeitura({ estado: "parado", aviso: `Tara gravada: ${formatarKg(kg)}.` });
  }

  /** Trocar o prato muda a tara: a leitura recomeça (automático) ou é refeita (manual). */
  function trocarRecipiente(mudancas) {
    salvar(mudancas);
    setPratoEscolhido(true);
    setSt(estadoInicialPesagem());
    // O foco sai do botão do prato, senão o Enter volta a apertá-lo em vez de lançar.
    janelaRef.current?.focus();
    if (!auto) pesar({ ...config, ...mudancas });
  }

  const caixaInput = "min-h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46] focus:ring-2 focus:ring-[#012E46]/20";
  const rotulo = "mb-0.5 block text-[11px] font-semibold tracking-wide text-[var(--pp-text-muted)]";

  // Peso e valor lado a lado; o nome do produto já está em "Lançar em" (não repete aqui).
  const blocoPrato = (prato) => (
    <>
      <div className="flex items-end justify-between gap-3 text-left">
        <p className="text-3xl font-semibold tabular-nums text-[var(--pp-text)]" data-testid="peso-liquido">{formatarKg(prato.pesoLiquidoKg)}</p>
        <p className="text-xl font-semibold tabular-nums text-[var(--pp-laranja)]" data-testid="valor-prato">{formatCurrency(prato.total)}</p>
      </div>
      <p className="mt-1 text-left text-[11px] tabular-nums text-[var(--pp-text-muted)]">
        Balança {formatarKg(prato.pesoBrutoKg)} − prato {formatarKg(prato.taraKg)} · {formatCurrency(prato.precoKg)}/kg
      </p>
    </>
  );
  const aviso = (texto, cor = "text-[var(--pp-text-muted)]") => <p className={`py-2 text-center text-sm font-semibold ${cor}`}>{texto}</p>;

  const pedirPrato = (brutoKg) => aviso(brutoKg > 0 ? `Escolha o prato deste cliente · na balança ${formatarKg(brutoKg)}` : "Escolha o prato deste cliente");

  function resultadoAutomatico() {
    if (erroConexao) return <p className="py-1.5 text-[13px] font-semibold text-[var(--pp-danger)]" role="alert">{erroConexao}</p>;
    if (envio === "falhou") {
      return <>{st.prato && blocoPrato(st.prato)}<p className="mt-2 text-[13px] font-semibold text-[var(--pp-danger)]" role="alert">Não foi possível lançar na comanda. Confira e aperte Enter para tentar de novo.</p></>;
    }
    if (aguardaPrato && st.fase !== "erro" && st.fase !== "retirar") return pedirPrato(st.prato?.pesoBrutoKg);
    switch (st.fase) {
      case "retirar": return <p className="py-2 text-center text-sm font-semibold text-[#012E46]" role="alert">{RETIRE_O_PRATO}</p>;
      case "aguardando": return <>{aviso("Coloque o prato na balança")}<p className="-mt-2 pb-1 text-center text-[12px] text-[var(--pp-text-muted)]">Quando o peso parar, o prato entra na comanda sozinho.</p></>;
      case "balancando": return aviso("Prato balançando — esperando o peso parar…");
      case "erro": return <p className="py-1.5 text-[13px] font-semibold text-[var(--pp-danger)]" role="alert">{MOTIVOS_PESO[st.motivo] || MOTIVOS_PESO.INVALIDA}</p>;
      case "ja_estava":
        return <>{blocoPrato(st.prato)}<p className="mt-2 rounded-lg bg-[#FFFBEB] px-2 py-1.5 text-[12px] font-semibold text-[#012E46]" role="alert">A balança não esvaziou desde o último prato lançado — pode ser o mesmo prato. Tire o prato da balança e coloque o próximo, ou confira e aperte Enter para lançar este peso.</p></>;
      case "conferindo": return <>{blocoPrato(st.prato)}<p className="mt-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">Peso parou — conferindo…</p></>;
      case "lancar": return <>{blocoPrato(st.prato)}<p className="mt-2 text-[13px] font-semibold text-[#1F7A3D]" data-testid="lancando">Lançando na comanda…</p></>;
      default: return aviso("Lendo a balança…");
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onFechar}>
      <div
        ref={janelaRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Pesar prato"
        data-testid="modal-pesar-prato"
        data-fase={tela === "pesar" ? (etapa === "produto" ? "produto" : aguardaPrato ? "escolher_prato" : auto ? (envio || st.fase) : leitura.estado) : "config"}
        onClick={(evento) => evento.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col outline-none overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] px-4 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#012E46] text-white" aria-hidden="true" data-testid="icone-balanca"><Scale size={15} /></span>
            <h2 className="pp-cabe text-base font-semibold text-[var(--pp-text)]">{tela === "config" ? "Configurar balança" : etapa === "produto" ? "Qual produto?" : "Pesar prato"}</h2>
            <kbd className="hidden rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white sm:inline">Ctrl B</kbd>
          </div>
          <button
            type="button"
            onClick={() => { if (tela === "pesar") { setTela("config"); setLeitura({ estado: "parado" }); } else irParaPesagem(); }}
            disabled={(tela === "config" && !config.ativa) || soConfigurar}
            hidden={soConfigurar}
            aria-label={tela === "pesar" ? "Configurar balança" : "Voltar a pesar"}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--pp-border)] px-2.5 text-[12px] font-semibold text-[var(--pp-text-body)] disabled:opacity-40 ${focoPetroleo}`}
          >
            {tela === "pesar" ? <><Settings size={14} aria-hidden="true" /> <span className="hidden sm:inline">Configurar</span></> : <><Scale size={14} aria-hidden="true" /> <span className="hidden sm:inline">Voltar a pesar</span></>}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2.5">
          {!produtosPeso.length && !fixo && (
            <p className="mb-3 rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2 text-[12px] font-semibold text-[#012E46]">
              Nenhum produto está marcado como "Vendido por peso". No cadastro do produto (aba Preço), ligue "Vendido por peso".
            </p>
          )}

          {tela === "pesar" && etapa === "produto" && (
            <div className="space-y-1.5" data-testid="escolher-produto">
              <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">
                Lançar em: <span className="text-[var(--pp-text)]">{contaTitulo || "conta selecionada"}</span> <span className="hidden sm:inline">· aperte o número do produto</span>
              </p>
              {produtosPeso.slice(0, 9).map((p, i) => (
                <button key={p.id} type="button" onClick={() => escolherProduto(p)}
                  className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-2.5 text-left transition ${String(p.id) === String(produto?.id) ? "border-[#012E46] bg-[#EEF4F7]" : "border-[var(--pp-border)] bg-white hover:border-[#012E46]"} ${focoPetroleo}`}>
                  <kbd className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--pp-primary-text)] text-[12px] font-semibold text-white">{i + 1}</kbd>
                  <span className="min-w-0 flex-1 pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{p.name}</span>
                  <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(precoDe(p))}/kg</span>
                </button>
              ))}
            </div>
          )}

          {tela === "pesar" && etapa === "pesando" && (
            <>
              <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">
                Lançar em: <span className="text-[var(--pp-text)]">{contaTitulo || "conta selecionada"}</span>
                {produto && <> · <span className="text-[var(--pp-text)]">{produto.name}</span></>}
                {produtosPeso.length > 1 && !fixo && (
                  <button type="button" onClick={() => setEtapa("produto")} className="ml-2 text-[12px] font-semibold text-[var(--pp-primary-text)] underline">trocar</button>
                )}
              </p>
              <div className="mt-1.5 empty:hidden">
                <TaraEmDestaque config={config} pendente={aguardaPrato} />
                <SeletorRecipiente config={config} onMudar={trocarRecipiente} desabilitado={envio === "lancando"} pendente={aguardaPrato} />
              </div>
              <div className="mt-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] p-2.5" aria-live="polite" data-testid="resultado-pesagem">
                {auto ? resultadoAutomatico() : aguardaPrato ? pedirPrato() : (<>
                  {leitura.estado === "lendo" && aviso(leitura.aviso || "Lendo a balança…")}
                  {leitura.estado === "parado" && aviso(leitura.aviso || "Coloque o prato na balança e aperte Enter.")}
                  {leitura.estado === "erro" && <p className="py-1.5 text-[13px] font-semibold text-[var(--pp-danger)]" role="alert">{leitura.mensagem}</p>}
                  {leitura.estado === "ok" && blocoPrato(leitura.prato)}
                </>)}
              </div>
            </>
          )}

          {tela === "config" && (
            <div className="space-y-2.5">
              <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
                <label className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="text-[13px] font-semibold text-[var(--pp-text)]">Usar balança neste computador</span>
                  <input checked={config.ativa} type="checkbox" onChange={(evento) => salvar({ ativa: evento.target.checked })} className="h-5 w-5 accent-[#012E46]" data-testid="balanca-ativa" />
                </label>
                <label className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-[var(--pp-text)]">Lançar sozinho quando o peso parar</span>
                    <span className="block text-[11px] text-[var(--pp-text-muted)]">Desligado: você confere e aperta Enter.</span>
                  </span>
                  <input checked={auto} type="checkbox" onChange={(evento) => salvar({ autoLancar: evento.target.checked })} className="h-5 w-5 shrink-0 accent-[#012E46]" data-testid="balanca-auto" />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={rotulo} htmlFor="balanca-conexao">Como a balança se conecta</label>
                <select id="balanca-conexao" value={config.conexao} onChange={(evento) => salvar({ conexao: evento.target.value })} className={caixaInput}>
                  {CONEXOES.filter((c) => c.id !== "simulada" || podeSimular).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              {config.conexao !== "simulada" && (
                <div>
                  <label className={rotulo} htmlFor="balanca-velocidade">Velocidade</label>
                  <select id="balanca-velocidade" value={config.velocidade} onChange={(evento) => salvar({ velocidade: Number(evento.target.value) })} className={caixaInput}>
                    {VELOCIDADES_TOLEDO.map((v) => <option key={v} value={v}>{v}{v === 2400 ? " (padrão)" : ""}</option>)}
                  </select>
                </div>
              )}
              </div>
              {config.conexao === "qz" && (
                <div>
                  <label className={rotulo} htmlFor="balanca-porta">Porta da balança</label>
                  <input id="balanca-porta" placeholder="COM3" value={config.porta} onChange={(evento) => salvar({ porta: evento.target.value.toUpperCase().trim() })} className={caixaInput} />
                  <p className="mt-0.5 hidden text-[11px] text-[var(--pp-text-muted)] sm:block">Windows: Gerenciador de Dispositivos → Portas (COM).</p>
                </div>
              )}
              {config.conexao === "webserial" && (
                <div className="space-y-1.5" data-testid="porta-webserial">
                  {serialOk ? (
                    <>
                      <button type="button" disabled={escolhendoPorta} onClick={() => escolherPorta(false)} data-testid="escolher-porta"
                        className={`min-h-10 w-full rounded-lg border border-[var(--pp-border)] bg-white text-sm font-semibold text-[#012E46] disabled:opacity-50 ${focoPetroleo}`}>
                        {escolhendoPorta ? "Conferindo a porta…" : portaWeb ? "Testar porta da balança" : "Escolher porta da balança"}
                      </button>
                      {portaWeb ? (
                        <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--pp-text-muted)]" data-testid="porta-autorizada">
                          <span>Porta autorizada: <span className="font-semibold text-[var(--pp-text)]">{portaWeb.descricao}</span></span>
                          <button type="button" disabled={escolhendoPorta} onClick={() => escolherPorta(true)} data-testid="trocar-porta"
                            className="rounded font-semibold text-[#012E46] underline underline-offset-2 disabled:opacity-50">Trocar porta</button>
                        </p>
                      ) : (
                        <p className="hidden text-[11px] text-[var(--pp-text-muted)] sm:block">Ligue o cabo, clique no botão e escolha a porta (só na primeira vez).</p>
                      )}
                    </>
                  ) : (
                    <p className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5 text-[12px] font-semibold text-[#012E46]" role="note" data-testid="webserial-indisponivel">
                      {MENSAGENS_PORTA.WEBSERIAL_INDISPONIVEL}
                    </p>
                  )}
                </div>
              )}
              <div>
                <label className={rotulo} htmlFor="balanca-tara">Tara (prato vazio)</label>
                <div className="flex gap-2">
                  <input id="balanca-tara" readOnly value={`${kgParaTexto(config.taraKg)} kg`} className={`${caixaInput} bg-[var(--pp-bg)]`} data-testid="tara-atual" />
                  <button type="button" onClick={pesarTara} className={`min-h-10 shrink-0 rounded-lg border border-[var(--pp-border)] bg-white px-3 text-[12px] font-semibold text-[var(--pp-text)] ${focoPetroleo}`}>Pesar prato vazio</button>
                  {config.taraKg > 0 && <button type="button" onClick={() => salvar({ taraKg: 0, recipienteId: null })} className="min-h-10 shrink-0 rounded-lg border border-[var(--pp-border)] px-3 text-[12px] font-semibold text-[var(--pp-text-muted)]">Zerar</button>}
                </div>
                <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">Prato vazio na balança → "Pesar prato vazio"; o peso é descontado de cada prato.</p>
              </div>
              <CadastroRecipientes config={config} onMudar={salvar} lerDaBalanca={lerPesoDaTara} />
              {leitura.estado === "erro" && (leitura.codigo === "NENHUMA_PORTA"
                ? <p className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2 text-[12px] font-semibold text-[#012E46]" role="alert" data-testid="aviso-balanca">{leitura.mensagem}</p>
                : <p className="rounded-xl border border-[#F5C2C0] bg-[#FEF3F2] px-3 py-2 text-[12px] font-semibold text-[var(--pp-danger)]" role="alert" data-testid="erro-balanca">{leitura.mensagem}</p>)}
              {leitura.estado === "parado" && leitura.aviso && <p className="text-[12px] font-semibold text-[#1F7A3D]" data-testid="ok-balanca">{leitura.aviso}</p>}
            </div>
          )}

          {ehSimulada && !(tela === "pesar" && etapa === "produto") && (
            <div className="mt-2.5">
              <PdvSimuladorBalanca config={config} precoKg={precoKg} onMexeu={tela === "pesar" && !auto ? () => pesar() : undefined} />
            </div>
          )}
        </div>

        <div className="flex gap-2 border-t border-[var(--pp-border)] px-4 py-2.5">
          {tela === "config" ? (
            <button type="button" onClick={soConfigurar ? onFechar : irParaPesagem} disabled={!config.ativa && !soConfigurar}
              className="min-h-11 flex-1 rounded-xl bg-[#012E46] text-sm font-semibold text-white outline-none transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-[#012E46]/30 focus-visible:ring-offset-2 disabled:opacity-50" data-testid="ir-para-pesagem">
              {soConfigurar ? "Pronto" : config.ativa ? "Pronto, ir para a pesagem" : "Ligue a balança para continuar"}
            </button>
          ) : etapa === "produto" ? (
            <button type="button" onClick={onFechar} className="min-h-11 flex-1 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text)]">Cancelar<span className="hidden sm:inline"> (Esc)</span></button>
          ) : (
            <>
              <button type="button"
                onClick={() => { if (auto) { setSt(estadoInicialPesagem()); setCiclo((c) => c + 1); } else pesar(); }}
                disabled={(!auto && leitura.estado === "lendo") || !produto || envio === "lancando"}
                className="min-h-11 flex-1 rounded-xl border-2 border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text)] disabled:opacity-40">
                {auto ? "Recomeçar" : "Pesar de novo"}
              </button>
              <button type="button" onClick={lancarAgora} disabled={!podeLancarAgora} data-testid="lancar-prato"
                className="min-h-11 flex-[2] rounded-xl bg-[#012E46] text-sm font-semibold text-white outline-none transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-[#012E46]/30 focus-visible:ring-offset-2 disabled:opacity-50">
                {envio === "lancando" || processando ? "Lançando…" : auto ? "Lançar agora (Enter)" : "Lançar na conta (Enter)"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
