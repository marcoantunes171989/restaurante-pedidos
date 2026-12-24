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
  Minus,
  Plus,
  Scale,
  ScanLine,
  Search,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import LeitorComandaCamera from "../../components/LeitorComandaCamera";
import {
  extrairCodigoComanda,
  situacaoComanda,
} from "../../lib/comandaCadastro";
import { validarMesaCadastrada } from "./pdvValidacaoVenda";
import { formatarKg } from "../../lib/balanca/protocoloToledo";

// Módulos do PDV
import {
  formatCurrency,
  itemDeProduto,
  normalizarComanda,
  produtoPorPeso,
} from "./pdvHelpers";
import PdvConsultaPreco from "./PdvConsultaPreco";
import PdvPesarPrato from "./PdvPesarPrato";
import PdvVincularComanda from "./PdvVincularComanda";

// ════════════════════════════════════════════════════════════════════════
//  Nova venda (F4) — mockup do usuário, 04/12/2026. Tela cheia (não modal),
//  substitui o antigo ModalIncluirProduto quando aberta pelo cabeçalho (sem
//  conta já selecionada): monta o carrinho localmente — nada é gravado no
//  banco até "Enviar à cozinha" ou "Receber" — e então cria o pedido de uma
//  vez (criarPedidoCaixa já aceita vários itens), diferente do fluxo antigo
//  que criava a venda já no primeiro produto clicado.
//
//  Desconto/Acréscimo/Cupom aparecem no rodapé (mesmo lugar da conta normal)
//  mas ficam desabilitados aqui: essas telas dependem de uma conta já
//  existente (ajustePorConta/cupomPorConta são indexados pela chave da
//  conta) — aplicam normalmente assim que a venda for criada.
// ════════════════════════════════════════════════════════════════════════

const CANAIS = [
  { id: "balcao", label: "Balcão" },
  { id: "delivery", label: "Delivery" },
  { id: "mesa", label: "Mesa" },
];

const ABA_MAIS_VENDIDOS = "Mais vendidos";

function normaliza(v) {
  return String(v ?? "").toLowerCase();
}

export default function PdvNovaVenda({
  products = [],
  categories = [],
  caixaNumero = "",
  caixaAbertoDesde = "",
  operadorNome = "",
  prefixoLoja = "",
  lojaId,
  processando = false,
  onCriar,
  onFechar,
  onAbrirPedidosAbertos,
  onAbrirAtalhos,
  // (comanda) → { titulo, total, mesmaConta } da conta já aberta com essa comanda, ou null.
  contaDaComanda,
  onAbrirPesagemComanda,
  // Cadastro de comandas da loja: a comanda informada precisa estar cadastrada e ativa (mesma regra do tablet).
  comandasRegistradas = [],
  // Mesas cadastradas (ativas): a mesa informada no canal Mesa precisa existir.
  mesas = [],
}) {
  const [canal, setCanal] = useState("balcao");
  const [mesaNumero, setMesaNumero] = useState("");
  const [cliente, setCliente] = useState("");
  // Comanda do cliente (cartão): obrigatória ANTES de qualquer produto; depois de conferida, só dá para trocar.
  const [comandaDigitada, setComandaDigitada] = useState("");
  const [comandaConferida, setComandaConferida] = useState(false); // Enter/saída do campo/câmera: mostra o erro
  const [cameraAberta, setCameraAberta] = useState(false);
  const comandaRef = useRef(null);
  const [categoriaAtiva, setCategoriaAtiva] = useState("");
  const [busca, setBusca] = useState("");
  const [qtdAtual, setQtdAtual] = useState(1);
  const [carrinho, setCarrinho] = useState([]);
  const [observacao, setObservacao] = useState("");
  const [consultaPrecoAberta, setConsultaPrecoAberta] = useState(false);
  // Produto vendido por peso clicado: abre a pesagem (o peso vem só da balança).
  const [pesando, setPesando] = useState(null);
  // Janela da comanda (e mesa): { produto, quantidade } esperando para entrar, ou { produto: null } para trocar.
  const [vinculando, setVinculando] = useState(null);
  const buscaRef = useRef(null);
  const clienteRef = useRef(null);

  useEffect(() => { buscaRef.current?.focus(); }, []);

  const categoriasCadastradas = useMemo(
    () => [...(categories || [])].filter((c) => c.active !== false).sort((a, b) => (a.ordem || 0) - (b.ordem || 0)),
    [categories],
  );
  // Com o cadastro carregado, a aba filtra por categoriaId (fonte de verdade —
  // mesmo critério do cardápio/admin). O texto de `produto.category` pode
  // divergir do nome cadastrado da categoria (ex.: categoria renomeada depois
  // sem atualizar os produtos) — comparar só pelo nome falha nesse caso.
  const nomesCategorias = useMemo(() => {
    // Categorias com o mesmo nome (cadastro duplicado) viram uma aba só.
    if (categoriasCadastradas.length) return [...new Set(categoriasCadastradas.map((c) => String(c.nome ?? "").trim()).filter(Boolean))];
    return [...new Set((products || []).map((p) => p.category).filter(Boolean))];
  }, [categoriasCadastradas, products]);
  const abas = useMemo(() => [...nomesCategorias, ABA_MAIS_VENDIDOS], [nomesCategorias]);
  // Sem efeito pra "escolher a 1ª aba": deriva direto do render (evita um
  // passo de renderização extra só pra preencher o estado inicial).
  const abaAtiva = categoriaAtiva || abas[0] || "";
  const idsDaAbaAtiva = useMemo(
    () => categoriasCadastradas.filter((c) => String(c.nome ?? "").trim() === abaAtiva).map((c) => c.id),
    [categoriasCadastradas, abaAtiva],
  );

  const disponiveis = useMemo(() => (products || []).filter((p) => p.active !== false), [products]);

  const produtosExibidos = useMemo(() => {
    const q = normaliza(busca).trim();
    if (q) {
      return disponiveis
        .filter((p) => normaliza(p.name).includes(q) || String(p.id).includes(q))
        .sort((a, b) => normaliza(a.name).localeCompare(normaliza(b.name), "pt-BR"));
    }
    if (abaAtiva === ABA_MAIS_VENDIDOS) {
      return disponiveis.filter((p) => p.isFeatured).sort((a, b) => (a.featuredOrder || 0) - (b.featuredOrder || 0));
    }
    if (idsDaAbaAtiva.length) return disponiveis.filter((p) => idsDaAbaAtiva.includes(p.categoriaId));
    return disponiveis.filter((p) => p.category === abaAtiva);
  }, [disponiveis, abaAtiva, idsDaAbaAtiva, busca]);

  function esgotado(p) {
    return p.disponivelHoje === false || (p.controlaEstoque && Number(p.estoque) <= 0);
  }

  function adicionarProduto(produto, quantidade = 1) {
    if (esgotado(produto)) return;
    if (!podeIncluir) { setVinculando({ produto, quantidade }); return; }
    usarComanda(comanda);
    incluirProduto(produto, quantidade);
  }

  /** Só chamar com comanda (e mesa) já conferidas. */
  function incluirProduto(produto, quantidade) {
    if (produtoPorPeso(produto)) { setPesando(produto); return; }
    setCarrinho((cur) => {
      const idx = cur.findIndex((l) => l.produto.id === produto.id);
      if (idx >= 0) {
        const novo = [...cur];
        novo[idx] = { ...novo[idx], quantidade: novo[idx].quantidade + quantidade };
        return novo;
      }
      return [...cur, { key: `${produto.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, produto, quantidade }];
    });
    setQtdAtual(1);
  }

  /** `QTD*código ou nome` (ex.: "3*0112") lança direto, sem precisar achar na grade. */
  function tentarAtalhoBusca(valor) {
    const m = String(valor || "").trim().match(/^(\d+)\s*\*\s*(.+)$/);
    const qtd = m ? Math.max(1, parseInt(m[1], 10) || 1) : Math.max(1, Math.floor(Number(qtdAtual) || 1));
    const alvo = normaliza(m ? m[2] : valor).trim();
    if (!alvo) return false;
    const achado = disponiveis.find((p) => String(p.id) === alvo || normaliza(p.name) === alvo)
      || disponiveis.find((p) => normaliza(p.name).includes(alvo));
    if (!achado) return false;
    adicionarProduto(achado, qtd);
    return true;
  }

  /** Prato pesado: uma linha por pesagem (nunca soma com outra), quantidade em kg. */
  function adicionarPrato(produto, prato) {
    setCarrinho((cur) => [...cur, { key: `${produto.id}-peso-${Date.now()}`, produto, quantidade: 1, prato }]);
    setPesando(null);
  }

  function confirmarVinculo({ mesa, comanda: codigo }) {
    const { produto, quantidade } = vinculando;
    setVinculando(null);
    if (canal === "mesa") setMesaNumero(mesa);
    setComandaDigitada(codigo);
    setComandaConferida(true);
    if (produto) incluirProduto(produto, quantidade);
    // Prato por peso: o foco é da pesagem, não da busca atrás dela.
    if (!produto || !produtoPorPeso(produto)) buscaRef.current?.focus();
  }

  function trocarComanda() {
    setVinculando({ produto: null, quantidade: 0 });
  }

  function alterarQuantidadeCarrinho(key, delta) {
    const linha = carrinho.find((l) => l.key === key);
    if (delta > 0 && linha && !podeIncluir) { setVinculando({ produto: linha.produto, quantidade: delta }); return; }
    setCarrinho((cur) => cur
      // Prato pesado não muda de quantidade: o "−" só tira a linha.
      .map((l) => (l.key === key ? { ...l, quantidade: l.prato ? (delta < 0 ? 0 : 1) : l.quantidade + delta } : l))
      .filter((l) => l.quantidade > 0));
  }

  const valorLinha = (l) => (l.prato ? l.prato.total : (Number(l.produto.precoPromocional ?? l.produto.price) || 0) * l.quantidade);
  const subtotal = carrinho.reduce((s, l) => s + valorLinha(l), 0);
  const qtdItens = carrinho.reduce((s, l) => s + l.quantidade, 0);
  const telefoneCliente = (cliente.match(/\d/g) || []).join("");
  const nomeCliente = cliente.replace(/[\d()\-.\s]/g, "").trim() || cliente.trim();
  const precisaCliente = canal === "delivery";
  // Toda venda (balcão, delivery e mesa) exige uma comanda cadastrada.
  const comanda = normalizarComanda(comandaDigitada, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacaoCmd = situacaoComanda(comanda, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const comandaOk = !!comanda && situacaoCmd.ok;
  function usarComanda(texto) {
    const cod = extrairCodigoComanda(texto, prefixoLoja);
    setComandaDigitada(cod);
    setComandaConferida(true);
    return situacaoComanda(cod, { comandas: comandasRegistradas, lojaId, prefixoLoja }).ok;
  }
  const contaExistente = comanda && comandaOk ? (contaDaComanda?.(comanda) || null) : null;
  // Comanda conferida fica travada: não se apaga, só se troca por outra válida.
  const comandaTravada = comandaOk && comandaConferida;
  const precisaMesa = canal === "mesa";
  const validacaoMesa = precisaMesa ? validarMesaCadastrada(mesas, mesaNumero) : { ok: true };
  // Condição para um produto entrar na venda.
  const podeIncluir = comandaOk && validacaoMesa.ok;
  const podeFinalizar = carrinho.length > 0 && !processando && comandaOk
    && (!precisaCliente || telefoneCliente.length >= 8)
    && validacaoMesa.ok;

  function montarDestino() {
    // A venda fica sempre vinculada à comanda cadastrada informada (e entra na mesma conta de outra
    // venda aberta com a mesma comanda — chaveConta). Sem código automático.
    if (canal === "mesa") return { table: `Mesa ${String(Number(mesaNumero) || 0).padStart(2, "0")}`, command: comanda };
    if (canal === "delivery") return { table: "Externo · Entrega", command: comanda };
    return { table: "Balcão", command: comanda };
  }

  function finalizar(finalizarComo) {
    if (!podeFinalizar) return;
    const { table, command } = montarDestino();
    const itens = carrinho.map((l) => itemDeProduto(l.produto, l.quantidade, l.prato || null));
    onCriar?.({
      table, command,
      customer: nomeCliente || "Cliente",
      clienteTelefone: telefoneCliente || null,
      items: itens,
      observacao: observacao.trim(),
      finalizarComo,
    });
  }

  useEffect(() => {
    const tratarAtalho = (evento) => {
      // Consulta de preço, pesagem, câmera e janela da comanda tratam o próprio Esc/Enter.
      if (consultaPrecoAberta || pesando || cameraAberta || vinculando) return;
      const { key } = evento;
      const nomeDoAlvo = String(evento.target?.tagName || "").toUpperCase();
      const digitando = nomeDoAlvo === "INPUT" || nomeDoAlvo === "TEXTAREA" || nomeDoAlvo === "SELECT";
      const comCtrl = (letra) => evento.ctrlKey && key.toLowerCase() === letra;
      if (key === "Escape") { evento.preventDefault(); onFechar?.(); return; }
      if (key === "F2") { evento.preventDefault(); onAbrirPedidosAbertos?.(); return; }
      if (key === "F3") { evento.preventDefault(); setConsultaPrecoAberta(true); return; }
      if (key === "F1") { evento.preventDefault(); onAbrirAtalhos?.(); return; }
      // F5–F7 não fazem nada aqui, mas o navegador não pode recarregar/abrir menu fora de um campo.
      if (["F5", "F6", "F7"].includes(key) && !digitando) { evento.preventDefault(); return; }
      if (key === "F9") { evento.preventDefault(); finalizar("receber"); return; }
      if (comCtrl("k")) { evento.preventDefault(); clienteRef.current?.focus(); return; }
      if (comCtrl("m")) {
        evento.preventDefault();
        if (comandaTravada) trocarComanda();
        else setTimeout(() => comandaRef.current?.focus(), 0);
        return;
      }
      if (comCtrl("s")) { evento.preventDefault(); finalizar("cozinha"); }
    };
    window.addEventListener("keydown", tratarAtalho);
    return () => window.removeEventListener("keydown", tratarAtalho);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultaPrecoAberta, pesando, cameraAberta, vinculando, comandaTravada, podeFinalizar, carrinho, canal, mesaNumero, cliente, observacao, comandaDigitada]);

  const ATALHOS_RODAPE = [
    ["F1", "Atalhos"], ["F2", "Pedidos abertos"], ["F3", "Consultar preço"],
    ["F5", "Desconto"], ["F6", "Acréscimo"], ["F7", "Cupom"], ["F9", "Receber"],
    ["Ctrl K", "Cliente"], ["Ctrl M", "Comanda"], ["Ctrl S", "Enviar à cozinha"], ["Esc", "Voltar"],
  ];

  return (
    <div className="pdv-tema pdv-toque fixed inset-0 z-[120] flex flex-col overflow-hidden bg-[var(--pp-surface)]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] bg-[var(--pp-nav,#012E46)] px-4 py-2.5 text-white">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">PDV</span>
          <span className="text-sm font-semibold text-white/80">Caixa {caixaNumero || "—"} · Salão</span>
          {caixaAbertoDesde && (
            <span className="hidden items-center gap-1.5 text-xs font-semibold text-white/70 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" /> Caixa aberto desde {caixaAbertoDesde}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {operadorNome && <span className="hidden text-xs font-semibold text-white/80 sm:inline">Operador <b className="text-white">{operadorNome}</b></span>}
          {typeof onAbrirPesagemComanda === "function" && (
            <button type="button" onClick={onAbrirPesagemComanda} data-testid="nova-venda-ir-pesagem"
              className="flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold">
              <Scale size={14} aria-hidden="true" /> <span className="hidden sm:inline">Pesagem por comanda</span><span className="sm:hidden">Pesagem</span>
            </button>
          )}
          <button type="button" onClick={onAbrirPedidosAbertos} className="flex min-h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold">
            ← Pedidos abertos <kbd className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">F2</kbd>
          </button>
        </div>
      </div>

      {/* <lg: empilhado, a LINHA toda rola (nada força a grade de produtos a
          0 de altura); >=lg: duas colunas, cada uma com sua própria rolagem
          interna — por isso overflow/min-h só apertam a partir do lg. */}
      <div className="flex flex-1 flex-col gap-0 overflow-y-auto lg:min-h-0 lg:flex-row lg:overflow-hidden">
        <div className="flex flex-col p-4 lg:min-h-0 lg:flex-1 lg:overflow-hidden">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
              <input
                ref={buscaRef}
                value={busca}
                onChange={(evento) => setBusca(evento.target.value)}
                onKeyDown={(evento) => {
                  // Form com 2 campos de texto e sem botão submit: o Enter implícito do
                  // HTML não dispara aqui (precisa de 1 campo só ou um botão) — tratado
                  // direto no keydown em vez de depender de onSubmit.
                  if (evento.key !== "Enter") return;
                  evento.preventDefault();
                  if (tentarAtalhoBusca(busca)) setBusca("");
                }}
                placeholder="Código, nome ou leitor de código de barras"
                data-testid="nova-venda-busca"
                className="min-h-11 w-full rounded-lg border border-[var(--pp-border)] bg-white py-2 pl-10 pr-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--pp-border)] bg-white px-3">
              <span className="text-xs font-semibold uppercase text-[var(--pp-text-muted)]">Qtd</span>
              <input
                value={qtdAtual}
                onChange={(evento) => setQtdAtual(Math.max(1, parseInt(evento.target.value.replace(/\D/g, ""), 10) || 1))}
                inputMode="numeric"
                className="w-10 bg-transparent text-center text-sm font-semibold text-[var(--pp-text)] outline-none"
              />
            </label>
            <p className="hidden text-xs text-[var(--pp-text-muted)] sm:block">
              Dica: <b className="text-[var(--pp-text-body)]">3*{disponiveis[0]?.id ?? "0112"}</b> lança 3 unidades
            </p>
          </div>

          {/* Categorias numa linha só, com rolagem lateral (com muitas categorias, quebrar em várias linhas empurrava os produtos para baixo). */}
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {abas.map((aba) => (
              <button
                key={aba}
                type="button"
                onClick={() => { setCategoriaAtiva(aba); setBusca(""); }}
                className={`min-h-9 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition ${abaAtiva === aba && !busca ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
              >
                {aba}
              </button>
            ))}
          </div>

          <div className="mt-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {produtosExibidos.map((p) => {
                const noCarrinho = carrinho.find((l) => l.produto.id === p.id);
                const indisponivel = esgotado(p);
                const preco = p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={indisponivel}
                    onClick={() => adicionarProduto(p, qtdAtual)}
                    data-testid={`novavenda-produto-${p.id}`}
                    className={`relative rounded-xl border bg-white p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${noCarrinho ? "border-[#F38525] bg-[#FFF7EF]" : "border-[var(--pp-border)] hover:border-[var(--pp-primary)]"}`}
                  >
                    {noCarrinho && (
                      <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-[#F38525] text-xs font-semibold text-white">
                        {noCarrinho.quantidade}
                      </span>
                    )}
                    <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">{String(p.id).padStart(4, "0")}</p>
                    <p className="mt-0.5 text-sm font-semibold leading-snug text-[var(--pp-text)]">{p.name}</p>
                    <p className="mt-2 text-sm font-semibold text-[var(--pp-primary-text)]">
                      {indisponivel ? <span className="font-semibold text-[var(--pp-text-muted)]">Esgotado</span> : formatCurrency(preco)}
                    </p>
                  </button>
                );
              })}
              {produtosExibidos.length === 0 && (
                <p className="col-span-full py-10 text-center text-sm text-[var(--pp-text-muted)]">Nenhum produto encontrado.</p>
              )}
            </div>
          </div>

          <p className="mt-2 text-xs text-[var(--pp-text-muted)]">
            Produtos com adicionais ou ponto da carne abrem as opções antes de entrar na venda.
          </p>
        </div>

        <div className="flex w-full shrink-0 flex-col border-t border-[var(--pp-border)] bg-white p-4 lg:w-[400px] lg:overflow-y-auto lg:overscroll-contain lg:border-l lg:border-t-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--pp-text)]">Nova venda</h2>
            <kbd className="hidden rounded-md bg-[var(--pp-primary-text)] px-2 py-0.5 text-[11px] font-semibold text-white sm:inline">F4</kbd>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {CANAIS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCanal(c.id)}
                className={`min-h-10 rounded-xl border text-xs font-semibold transition ${canal === c.id ? "border-[var(--pp-primary-text)] bg-[var(--pp-primary-text)] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {precisaMesa && (
            <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text)]">
              Número da mesa
              <input
                value={mesaNumero}
                onChange={(evento) => setMesaNumero(evento.target.value.replace(/\D/g, "").slice(0, 3))}
                inputMode="numeric"
                placeholder="Ex.: 04"
                data-testid="nova-venda-mesa"
                className="min-h-10 w-20 rounded-lg border border-[var(--pp-border)] px-2 text-center font-semibold outline-none focus:border-[var(--pp-primary)]"
              />
            </label>
          )}
          {precisaMesa && mesaNumero && !validacaoMesa.ok && (
            <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="nova-venda-erro-mesa">{validacaoMesa.motivo}</p>
          )}

          <div className="mt-2" data-testid="nova-venda-bloco-comanda">
            <label className="block">
              <span className="mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
                <span>Comanda do cliente <span className="normal-case tracking-normal">(obrigatória<span className="hidden sm:inline"> · antes dos produtos</span>)</span></span>
                <kbd className="hidden shrink-0 rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold normal-case text-[var(--pp-text-muted)] sm:inline">Ctrl M</kbd>
              </span>
              <span className="relative block">
                <ScanLine size={18} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#012E46]" />
                <input
                  ref={comandaRef}
                  value={comandaDigitada}
                  readOnly={comandaTravada}
                  onChange={(evento) => { setComandaDigitada(evento.target.value.toUpperCase().replace(/\s+/g, "").slice(0, 20)); setComandaConferida(false); }}
                  onKeyDown={(evento) => {
                    // Leitor do cartão termina com Enter: confere no cadastro e volta para a busca de produto.
                    if (evento.key !== "Enter") return;
                    evento.preventDefault();
                    if (comandaDigitada && usarComanda(comandaDigitada)) buscaRef.current?.focus();
                  }}
                  onBlur={() => { if (comandaDigitada) usarComanda(comandaDigitada); }}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  enterKeyHint="next"
                  placeholder={`Leia ou digite: ${String(prefixoLoja || "CMD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "CMD"}-000001`}
                  aria-invalid={comandaConferida && !comandaOk}
                  aria-describedby="nova-venda-comanda-ajuda"
                  data-testid="nova-venda-comanda"
                  className={`min-h-11 w-full rounded-lg border-2 bg-white py-2 pl-10 pr-20 text-base font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none sm:text-sm ${comandaConferida && !comandaOk ? "border-[var(--pp-danger)]" : "border-[var(--pp-border)] focus:border-[#012E46]"} ${comandaTravada ? "!bg-[var(--pp-bg)]" : ""}`}
                />
                <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                  {comandaTravada ? (
                    <button type="button" onClick={trocarComanda} data-testid="nova-venda-trocar-comanda"
                      className="h-9 rounded-lg border border-[var(--pp-border)] bg-white px-3 text-xs font-semibold text-[#012E46]">
                      Trocar
                    </button>
                  ) : (
                  <button type="button" onClick={() => setCameraAberta(true)} aria-label="Ler a comanda com a câmera" title="Ler QR ou código de barras com a câmera"
                    data-testid="nova-venda-camera" className="grid h-9 w-9 place-items-center rounded-lg bg-[#012E46] text-white">
                    <Camera size={16} aria-hidden="true" />
                  </button>
                  )}
                </span>
              </span>
            </label>
            <div id="nova-venda-comanda-ajuda" aria-live="polite">
              {comandaConferida && !comandaOk && (
                <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="nova-venda-comanda-erro">{situacaoCmd.texto}</p>
              )}
              {comanda && comandaOk && (
                <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--pp-text-body)]" data-testid="nova-venda-comanda-vinculo">
                  <span className="inline-flex items-center rounded-full bg-[#012E46] px-2 py-0.5 text-[11px] font-semibold text-white">{comanda}</span>
                  {situacaoCmd.cadastrada && <span className="inline-flex items-center gap-0.5 font-semibold text-[#1F7A3D]"><BadgeCheck size={13} aria-hidden="true" /> Cadastrada</span>}
                  {contaExistente
                    ? <span>{contaExistente.mesmaConta ? <>Já tem conta aberta ({formatCurrency(contaExistente.total)}): os itens entram nela.</> : <>Esta comanda está em <b>{contaExistente.titulo}</b>; a venda balcão fica numa conta separada.</>}</span>
                    : <span>{carrinho.length ? "Itens vinculados a esta comanda." : "Os itens que você lançar ficam nesta comanda."}</span>}
                </p>
              )}
            </div>
          </div>

          <label className="relative mt-2 block">
            <input
              ref={clienteRef}
              value={cliente}
              onChange={(evento) => setCliente(evento.target.value)}
              placeholder={precisaCliente ? "Cliente: nome e telefone (obrigatório)" : "Cliente (opcional): nome ou telefone"}
              data-testid="nova-venda-cliente"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 pr-14 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
            />
            <kbd className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">Ctrl K</kbd>
          </label>
          {precisaCliente && telefoneCliente.length < 8 && (
            <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]" data-testid="nova-venda-aviso-telefone">No delivery o telefone com DDD é obrigatório.</p>
          )}

          {/* Lista com altura mínima: avisos acima (comanda) não espremem os itens; em tela baixa a coluna rola. */}
          <div className="mt-3 lg:min-h-[72px] lg:flex-1 lg:overflow-y-auto">
            {carrinho.length === 0 && (
              <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum item ainda — clique num produto ao lado.</p>
            )}
            <ul className="space-y-2">
              {carrinho.map((l) => {
                if (l.prato) {
                  return (
                    <li key={l.key} className="flex items-center gap-2" data-testid="linha-prato-pesado">
                      <button type="button" onClick={() => alterarQuantidadeCarrinho(l.key, -1)} aria-label="Remover prato" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatarKg(l.prato.pesoLiquidoKg)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{l.produto.name}</span>
                        <span className="block pp-cabe text-[11px] font-semibold text-[#012E46]" data-testid="prato-comanda">Comanda {comanda}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(l.prato.total)}</span>
                    </li>
                  );
                }
                const preco = l.produto.precoPromocional != null ? Number(l.produto.precoPromocional) : Number(l.produto.price) || 0;
                return (
                  <li key={l.key} className="flex items-center gap-2">
                    <button type="button" onClick={() => alterarQuantidadeCarrinho(l.key, -1)} aria-label="Diminuir quantidade" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
                      <Minus size={14} aria-hidden="true" />
                    </button>
                    <span className="w-5 shrink-0 text-center text-sm font-semibold tabular-nums">{l.quantidade}</span>
                    <button type="button" onClick={() => alterarQuantidadeCarrinho(l.key, 1)} aria-label="Aumentar quantidade" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] text-[var(--pp-text-body)]">
                      <Plus size={14} aria-hidden="true" />
                    </button>
                    <span className="min-w-0 flex-1 pp-cabe text-sm font-semibold text-[var(--pp-text)]">{l.produto.name}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(preco * l.quantidade)}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <label className="mt-3 block">
            <span className="mb-1 block text-xs font-semibold text-[var(--pp-text-muted)]">Observação para a cozinha</span>
            <input
              value={observacao}
              onChange={(evento) => setObservacao(evento.target.value.slice(0, 200))}
              placeholder="Ex.: embalar para viagem"
              className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
            />
          </label>

          {/* Sem desconto/acréscimo nesta tela, Subtotal = Total: uma linha só. */}
          <div className="mt-3 flex items-end justify-between border-t border-dashed border-[var(--pp-border)] pt-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Total <span className="font-semibold normal-case">· {qtdItens} {qtdItens === 1 ? "item" : "itens"}</span></span>
            <span className="text-xl font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(subtotal)}</span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={!podeFinalizar}
              onClick={() => finalizar("cozinha")}
              data-testid="nova-venda-cozinha"
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--pp-primary-text)] text-sm font-semibold text-[var(--pp-primary-text)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Enviar à cozinha <kbd className="rounded bg-[var(--pp-bg)] px-1.5 py-0.5 text-[10px] font-semibold">Ctrl S</kbd>
            </button>
            <button
              type="button"
              disabled={!podeFinalizar}
              onClick={() => finalizar("receber")}
              data-testid="nova-venda-receber"
              style={{ backgroundColor: "#F38525" }}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[#012E46] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {processando ? "Enviando…" : "Receber"} <kbd className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-semibold">F9</kbd>
            </button>
          </div>
          {carrinho.length > 0 && (
            <button
              type="button"
              onClick={() => { setCarrinho([]); setObservacao(""); }}
              className="mt-3 text-center text-xs font-semibold text-[var(--pp-danger)] underline"
            >
              Cancelar venda (pede confirmação)
            </button>
          )}
        </div>
      </div>

      <div
        role="toolbar"
        aria-label="Atalhos da nova venda"
        className="hidden min-h-12 shrink-0 items-stretch gap-1 overflow-x-auto border-t border-[var(--pp-border)] bg-[var(--pp-surface)] px-1.5 sm:flex sm:max-lg:grid sm:max-lg:grid-cols-6"
      >
        {ATALHOS_RODAPE.map(([tecla, rotulo]) => (
          <div key={tecla} className="flex min-h-11 min-w-[72px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-center leading-none text-[var(--pp-text-body)]">
            <kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1 text-[10px] font-semibold tabular-nums">{tecla}</kbd>
            <span className="whitespace-nowrap text-[10px] font-semibold">{rotulo}</span>
          </div>
        ))}
      </div>

      {cameraAberta && (
        <LeitorComandaCamera prefixoLoja={prefixoLoja} titulo="Ler a comanda do cliente"
          onLido={(codigo) => { setCameraAberta(false); if (usarComanda(codigo)) buscaRef.current?.focus(); else comandaRef.current?.focus(); }}
          onFechar={() => { setCameraAberta(false); comandaRef.current?.focus(); }} />
      )}
      {consultaPrecoAberta && (
        <PdvConsultaPreco products={products} onFechar={() => setConsultaPrecoAberta(false)} />
      )}
      {vinculando && (
        <PdvVincularComanda
          produtoNome={vinculando.produto?.name || ""}
          precisaMesa={precisaMesa}
          mesaInicial={mesaNumero}
          comandaInicial={vinculando.produto ? comandaDigitada : ""}
          mesas={mesas}
          comandasRegistradas={comandasRegistradas}
          lojaId={lojaId}
          prefixoLoja={prefixoLoja}
          onConfirmar={confirmarVinculo}
          onFechar={() => { setVinculando(null); buscaRef.current?.focus(); }}
        />
      )}
      {pesando && (
        <PdvPesarPrato
          contaTitulo={`Nova venda · comanda ${comanda}`}
          lojaId={lojaId}
          products={products}
          produtoFixo={pesando}
          onFechar={() => setPesando(null)}
          onLancar={async (produto, prato) => adicionarPrato(produto, prato)}
        />
      )}
    </div>
  );
}
