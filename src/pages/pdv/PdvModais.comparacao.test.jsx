// @vitest-environment jsdom
// Compara as janelas do caixa novas com as antigas (referência reescrita ao final deste arquivo; os quadros gerados e
// as chamadas disparadas têm de continuar idênticos aos dos componentes originais).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import * as Novo from "./PdvModais.jsx";
import { digitar } from "../../lib/testing/compararAntigoNovo.jsx";
// Importações usadas pela referência do código antigo (no fim do arquivo).
import { useState } from "react";
import { BadgeCheck, Search } from "lucide-react";
import ModalCentral from "../../components/ModalCentral.jsx";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import { situacaoComanda } from "../../lib/comandaCadastro";
import { formatCurrency, MESA_STATUS_META, normalizarComanda, numeroMesaDe, orderTotal, produtoPorPeso, rotuloMesa } from "./pdvHelpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

// Componentes de referência, indexados pelos mesmos nomes exportados pela versão nova.
const ANTIGO = {
  ModalIncluirProduto: JanelaIncluirProduto,
  ModalCliente: JanelaCliente,
  ModalTransferirMesa: JanelaTransferirMesa,
  ModalJuntarMesas: JanelaJuntarMesas,
  ModalSepararItens: JanelaSepararItens,
  ModalHistoricoMesa: JanelaHistoricoMesa,
  ModalObservacoes: JanelaObservacoes,
};

// ---------------------------------------------------------------- Dados de exemplo
const PRODUTOS = [
  { id: "0401", name: "X-Burger", category: "Lanches", price: 30 },
  { id: 2, name: "Suco", price: 8, precoPromocional: 6 },
  { id: 3, name: "Kg", price: 80, operacao: { vendaPorPeso: true } },
  { id: 4, name: "Fora", price: 1, active: false },
  { id: 5, name: "Sem dia", price: 1, disponivelHoje: false },
];
const MESAS = [{ numero: 1 }, { numero: 3 }, { numero: 5 }, { numero: 7, active: false }, { numero: 9 }];
const ITENS_DA_CONTA = [
  { key: "a-0", name: "Burger", quantity: 2, price: 10 },
  { key: "a-1", name: "Suco", quantity: 1, price: 5.5 },
  { key: "b-0", name: "Pizza", quantity: 1, price: 40 },
];
const MESAS_CANDIDATAS = [
  { key: "m5", mesa: "Mesa 05", total: 50, comandas: ["HAM-000001"] },
  { key: "m9", mesa: "Mesa 09", total: 20.5, comandas: [] },
  { key: "m7", mesa: "Mesa 07", total: 9, bloqueio: "Pagamento parcial" },
];
const PEDIDOS_DA_MESA = [
  { id: 1, number: 1, customer: "Ana", status: "ready", paymentStatus: "paid", createdAtISO: "2026-12-16T10:00:00Z", items: [{ name: "X", quantity: 2, price: 10 }] },
  { id: 2, number: 2, status: "received", createdAt: "10:00", items: [] },
];

const CENARIOS = {
  ModalIncluirProduto: [
    { products: PRODUTOS },
    { products: PRODUTOS, exigeComanda: true, prefixoLoja: "HAM", comandasRegistradas: [{ codigo: "HAM-000002", ativo: true }] },
    { products: [] },
    { products: PRODUTOS, fidelidadeAtiva: true, clienteIdentificado: false },
    { products: PRODUTOS, tituloPersonalizado: "T", subtituloPersonalizado: "S", processando: true },
    { products: PRODUTOS, exigeComanda: true, avisoComandaPersonalizado: "Aviso", comandaInicial: "2" },
  ],
  ModalCliente: [{}, { cliente: "Ana", telefone: "11912345678" }, { salvando: true, cliente: "x" }],
  ModalTransferirMesa: [{ mesaAtual: "Mesa 03", mesas: MESAS, mesasOcupadas: [5] }, { mesaAtual: "", mesas: [], processando: true }],
  ModalJuntarMesas: [
    { mesaAtual: "Mesa 03", comandasAtuais: ["HAM-000009"], totalAtual: 10, candidatas: MESAS_CANDIDATAS },
    { candidatas: [] },
    { mesaAtual: "Mesa 03", candidatas: MESAS_CANDIDATAS, processando: true },
  ],
  ModalSepararItens: [{ itens: ITENS_DA_CONTA, mesas: MESAS, mesaAtual: "Mesa 03", mesasOcupadas: [5] }, { itens: [], mesas: [] }],
  ModalHistoricoMesa: [{ mesa: "Mesa 03", pedidos: PEDIDOS_DA_MESA }, { pedidos: [] }],
  ModalObservacoes: [{ mesa: "Mesa 03", obsItens: ["2x X: sem sal", "Y"], valorInicial: " nota " }, { obsItens: [] }],
};

const TEXTOS_DIGITADOS = ["2*0401", "x-b", "11", "HAM-2", "nota livre"];

// Monta o componente, digita em todos os campos e clica em todos os botões (várias rodadas, pois as janelas trocam de
// passo); devolve os quadros (HTML após cada ação) e as chamadas feitas às propriedades.
async function percorrerJanela(Componente, propriedades) {
  const chamadas = [];
  const registrar = (nome) => (...argumentos) => {
    chamadas.push([nome, JSON.stringify(argumentos.map((argumento) => (argumento && argumento.nativeEvent ? "evento" : argumento)))]);
  };
  const contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  const raiz = createRoot(contenedor);
  const propriedadesComRegistro = {
    ...propriedades,
    onIncluir: registrar("incluir"), onPesarProduto: registrar("pesar"), onSalvar: registrar("salvar"),
    onConfirmar: registrar("confirmar"), onFechar: registrar("fechar"),
  };
  const quadros = [];
  const registrarQuadro = () => quadros.push(document.body.innerHTML);
  await act(async () => { raiz.render(<Componente {...propriedadesComRegistro} />); });
  registrarQuadro();
  for (let rodada = 0; rodada < 4; rodada++) {
    for (const campo of [...document.body.querySelectorAll("input, textarea")]) {
      for (const texto of TEXTOS_DIGITADOS) {
        await act(async () => { digitar(campo, texto); });
        registrarQuadro();
      }
    }
    const totalDeBotoes = document.body.querySelectorAll("button").length;
    for (let posicao = 0; posicao < totalDeBotoes; posicao++) {
      const botao = document.body.querySelectorAll("button")[posicao];
      if (!botao) break;
      await act(async () => { if (!botao.disabled) botao.click(); });
      registrarQuadro();
    }
  }
  await act(async () => raiz.unmount());
  document.body.innerHTML = "";
  return { quadros, chamadas };
}

describe("PdvModais: versão nova × antiga", () => {
  for (const [nomeDaJanela, listaDeCenarios] of Object.entries(CENARIOS)) {
    it.each(listaDeCenarios.map((propriedades, indice) => [indice, propriedades]))(`${nomeDaJanela} #%i`, async (_indice, propriedades) => {
      const antigo = await percorrerJanela(ANTIGO[nomeDaJanela], propriedades);
      const novo = await percorrerJanela(Novo[nomeDaJanela], propriedades);
      expect(antigo.quadros.length).toBeGreaterThan(3);
      expect(novo.chamadas).toEqual(antigo.chamadas);
      for (let posicao = 0; posicao < antigo.quadros.length; posicao++) {
        expect(novo.quadros[posicao], `${nomeDaJanela} quadro ${posicao}`).toBe(antigo.quadros[posicao]);
      }
    });
  }
});

// ---- Referência do código antigo (comportamento do HEAD antes da reescrita), usada só para comparação ----
// Janelas do caixa: incluir produto, cliente, transferir, juntar e separar mesas, histórico e observações. Todas usam a
// janela central do sistema (components/ModalCentral.jsx): título e ações fixos, só o conteúdo rola, tela cheia no
// celular e Esc fecha a do topo.

const doisDigitos = (numero) => String(numero).padStart(2, "0");
const apenasDigitos = (valor) => String(valor || "").replace(/\D/g, "");
const valorDaLinha = (item) => (Number(item.price) || 0) * (Number(item.quantity) || 0);

// ── Peças comuns ─────────────────────────────────────────────

const CLASSE_ROTULO = "mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CAMPO = "min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm";
const CLASSE_BOTAO_BASE = "min-h-11 rounded-xl text-sm font-semibold disabled:opacity-60";
const CLASSES_DE_BOTAO = {
  principal: `btn-laranja ${CLASSE_BOTAO_BASE} text-[#012E46]`,
  secundario: `${CLASSE_BOTAO_BASE} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]`,
};

function BotaoDaJanela({ tipo = "secundario", children, ...demais }) {
  return <button type="button" className={CLASSES_DE_BOTAO[tipo]} {...demais}>{children}</button>;
}

function JanelaBase({ titulo, subtitulo, onFechar, tamanho = "md", acoes = null, children }) {
  const rodape = acoes && <div className="grid grid-cols-2 gap-2">{acoes}</div>;
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} subtitulo={subtitulo} tamanho={tamanho} camada="z-[120]" onFechar={onFechar} rodape={rodape}>
      <div>{children}</div>
    </ModalCentral>
  );
}

const MensagemVazia = ({ children, className = "" }) => (
  <p className={`py-6 text-center text-sm text-[var(--pp-text-muted)] ${className}`}>{children}</p>
);

const AvisoLaranja = ({ children }) => (
  <p className="rounded-xl border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-3 text-sm font-semibold text-[var(--pp-text-body)]">{children}</p>
);

// ── Incluir produto ──────────────────────────────────────────

const produtoDisponivel = (produto) => produto.active !== false && produto.disponivelHoje !== false;
const precoDoProduto = (produto) => (produto.precoPromocional != null ? Number(produto.precoPromocional) : Number(produto.price) || 0);
const textoContem = (texto, termo) => String(texto || "").toLowerCase().includes(termo);

/** "2*0401" ou "3*Burger": quantidade direto pelo código do produto ou pelo nome. */
function lerAtalhoDeQuantidade(digitado, produtos) {
  const partes = /^(\d+)\s*\*\s*(.+)$/.exec(String(digitado || "").trim());
  if (!partes) return null;
  const alvo = partes[2].trim().toLowerCase();
  if (!alvo) return null;
  const encontrado = produtos.find((produto) => String(produto.id) === alvo || String(produto.name || "").toLowerCase() === alvo)
    || produtos.find((produto) => textoContem(produto.name, alvo));
  return encontrado ? { produto: encontrado, quantidade: Math.max(1, parseInt(partes[1], 10) || 1) } : null;
}

function BlocoDaComanda({ aviso, comanda, onComanda, situacao, codigo, prefixoLoja }) {
  // Só acusa erro depois que o operador saiu do campo ou deu Enter.
  const [jaConferida, setJaConferida] = useState(false);
  const digitou = !!comanda;
  const aoDigitar = (evento) => {
    onComanda(evento.target.value.toUpperCase().replace(/\s+/g, ""));
    setJaConferida(false);
  };
  const aoPressionarTecla = (evento) => { if (evento.key === "Enter") setJaConferida(true); };
  return (
    <div
      className="mb-3 space-y-2"
    >
      <p className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5 text-sm font-semibold text-[#012E46]">{aviso}</p>
      <label
        className="block"
      >
        <span className={CLASSE_ROTULO}>Comanda do cliente{prefixoLoja ? ` (${prefixoLoja}-…)` : ""}</span>
        <input
          value={comanda}
          onChange={aoDigitar}
          onBlur={() => setJaConferida(true)}
          onKeyDown={aoPressionarTecla}
          aria-invalid={jaConferida && digitou && !situacao.ok}
          data-testid="modal-comanda-campo"
          placeholder={`Número ou ${prefixoLoja || "CMD"}-000001`}
          inputMode="text"
          autoFocus
          className={`${CLASSE_CAMPO} uppercase tabular-nums`}
        />
      </label>
      {digitou && !situacao.ok && jaConferida && situacao.texto && (
        <p className="text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="modal-comanda-erro">{situacao.texto}</p>
      )}
      {digitou && situacao.ok && (
        <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]" data-testid="modal-comanda-ok">
          <BadgeCheck size={13} aria-hidden="true" /> {codigo}{situacao.cadastrada ? " · Cadastrada" : ""}
        </p>
      )}
    </div>
  );
}

/**
 * Incluir produtos na conta (ajuste de caixa).
 * Após comprovante: exige comanda do cliente para vincular a nova venda.
 * Com fidelidade ativa e cliente não identificado: pergunta se deseja pontuar.
 */
function JanelaIncluirProduto({
  onIncluir,
  onFechar,
  products = [],
  prefixoLoja = "",
  exigeComanda = false,
  clienteIdentificado = false,
  fidelidadeAtiva = false,
  // Cadastro de comandas da loja: "2", "0002" e "000002" são a mesma comanda; ela precisa existir e estar ativa.
  comandasRegistradas = [],
  lojaId = null,
  processando = false,
  tituloPersonalizado = "",
  subtituloPersonalizado = "",
  avisoComandaPersonalizado = "",
  comandaInicial = "",
  // Produto vendido por peso: em vez de lançar 1 unidade, abre a pesagem (o peso vem só da balança).
  onPesarProduto,
}) {
  const [textoDaBusca, setTextoDaBusca] = useState("");
  const [comandaDigitada, setComandaDigitada] = useState(comandaInicial);
  const [produtoAguardandoPontos, setProdutoAguardandoPontos] = useState(null); // { produto, quantidade }

  const codigoDaComanda = normalizarComanda(comandaDigitada, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacao = situacaoComanda(codigoDaComanda, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const bloqueadoPorComanda = exigeComanda && !situacao.ok;
  const classeDeBloqueio = bloqueadoPorComanda ? "pointer-events-none opacity-45" : "";

  const produtosDisponiveis = (products || []).filter(produtoDisponivel);
  const termo = textoDaBusca.trim().toLowerCase();
  const produtosFiltrados = produtosDisponiveis
    .filter((produto) => !termo || textoContem(produto.name, termo) || textoContem(produto.category, termo))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));

  const lancarProduto = (produto, quantidade, pontuar) => onIncluir?.(produto, { comanda: codigoDaComanda, pontuar, quantidade });

  function escolherProduto(produto, quantidade = 1) {
    if (bloqueadoPorComanda) return;
    if (produtoPorPeso(produto)) onPesarProduto?.(produto, { comanda: codigoDaComanda });
    else if (fidelidadeAtiva && !clienteIdentificado) setProdutoAguardandoPontos({ produto, quantidade });
    else lancarProduto(produto, quantidade, false);
  }

  function enviarBusca(evento) {
    evento.preventDefault();
    const atalho = lerAtalhoDeQuantidade(textoDaBusca, produtosDisponiveis);
    if (!atalho) return;
    escolherProduto(atalho.produto, atalho.quantidade);
    setTextoDaBusca("");
  }

  function responderPergunta(pontuar) {
    const { produto, quantidade } = produtoAguardandoPontos;
    setProdutoAguardandoPontos(null);
    lancarProduto(produto, quantidade, pontuar);
  }

  if (produtoAguardandoPontos) {
    const botoesDaPergunta = (
      <>
        <BotaoDaJanela tipo="principal" disabled={processando} onClick={() => responderPergunta(true)}>Sim, identificar</BotaoDaJanela>
        <BotaoDaJanela disabled={processando} onClick={() => responderPergunta(false)}>Continuar sem pontos</BotaoDaJanela>
      </>
    );
    return (
      <JanelaBase titulo="Pontuar nesta compra?" subtitulo={produtoAguardandoPontos.produto.name} onFechar={onFechar} acoes={botoesDaPergunta}>
        <p
          className="rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-3 py-3 text-sm font-semibold text-[#1F7A3D]"
        >
          Este produto pontua no programa de fidelidade. Deseja identificar o cliente para acumular pontos?
        </p>
      </JanelaBase>
    );
  }

  const subtituloPadrao = exigeComanda ? "Nova venda vinculada à comanda do cliente" : "Ajuste de conta — sem ticket de cozinha";
  return (
    <JanelaBase
      titulo={tituloPersonalizado || "Incluir produto"}
      subtitulo={subtituloPersonalizado || subtituloPadrao}
      onFechar={onFechar}
    >
      {exigeComanda && (
        <BlocoDaComanda
          aviso={avisoComandaPersonalizado || "Comprovante já emitido. Informe a comanda do cliente para vincular esta nova venda."}
          comanda={comandaDigitada} onComanda={setComandaDigitada} situacao={situacao} codigo={codigoDaComanda} prefixoLoja={prefixoLoja}
        />
      )}

      <form onSubmit={enviarBusca}>
        <label className={`relative mb-1 block ${classeDeBloqueio}`}>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            value={textoDaBusca}
            onChange={(evento) => setTextoDaBusca(evento.target.value)}
            placeholder="Buscar produto… ou QTD*código (ex.: 2*0401)"
            disabled={bloqueadoPorComanda}
            data-testid="campo-produto-busca"
            className={`${CLASSE_CAMPO} bg-white pl-10 disabled:cursor-not-allowed`}
            autoFocus={!exigeComanda}
          />
        </label>
      </form>
      <p
        className="mb-3 px-1 text-[10px] text-[var(--pp-text-muted)]"
      >
        Dica: digite <span className="font-mono font-semibold">QTD*código</span> (ex.: 2*{products[0]?.id ?? "0401"}) e Enter para lançar direto.
      </p>
      <ul className={`divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white ${classeDeBloqueio}`}>
        {produtosFiltrados.map((produto) => (
          <li
            key={produto.id}
          >
            <button
              type="button"
              disabled={processando || bloqueadoPorComanda}
              onClick={() => escolherProduto(produto)}
              className="flex min-h-14 w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left transition hover:bg-[#FFF7EF] active:bg-[var(--pp-primary-soft)] disabled:cursor-not-allowed"
            >
              <span
                className="min-w-0"
              >
                <span className="block truncate text-sm font-semibold text-[var(--pp-text)]">{produto.name}</span>
                {produto.category && <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{produto.category}</span>}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(precoDoProduto(produto))}</span>
            </button>
          </li>
        ))}
        {produtosFiltrados.length === 0 && <li><MensagemVazia className="px-3 py-8">Nenhum produto encontrado.</MensagemVazia></li>}
      </ul>
    </JanelaBase>
  );
}

// ── Cliente ──────────────────────────────────────────────────

/** (DD) NNNNN-NNNN conforme os dígitos vão entrando. */
function formatarTelefoneParcial(texto) {
  const digitos = apenasDigitos(texto).slice(0, 11);
  if (digitos.length <= 2) return digitos;
  const restante = digitos.slice(2);
  const posicaoDoHifen = digitos.length <= 10 ? 4 : 5;
  const numero = digitos.length <= 7 ? restante : `${restante.slice(0, posicaoDoHifen)}-${restante.slice(posicaoDoHifen)}`;
  return `(${digitos.slice(0, 2)}) ${numero}`;
}

/** Incluir ou trocar cliente e telefone no momento da compra. */
function JanelaCliente({ cliente = "", telefone = "", onSalvar, onFechar, salvando }) {
  const [nomeDigitado, setNomeDigitado] = useState(cliente || "");
  const [telefoneDigitado, setTelefoneDigitado] = useState(telefone || "");
  const semDados = !nomeDigitado.trim() && !telefoneDigitado;
  const botoes = (
    <>
      <BotaoDaJanela onClick={onFechar}>Cancelar</BotaoDaJanela>
      <BotaoDaJanela
        tipo="principal"
        disabled={salvando || semDados}
        onClick={() => onSalvar?.({ customer: nomeDigitado.trim(), clienteTelefone: apenasDigitos(telefoneDigitado) })}
      >
        {salvando ? "Salvando…" : "Salvar"}
      </BotaoDaJanela>
    </>
  );
  return (
    <JanelaBase titulo="Cliente da compra" subtitulo="Inclua ou altere nome e telefone" onFechar={onFechar} acoes={botoes}>
      <label
        className="mb-3 block"
      >
        <span className={CLASSE_ROTULO}>Nome</span>
        <input value={nomeDigitado} onChange={(evento) => setNomeDigitado(evento.target.value)} placeholder="Nome do cliente" className={CLASSE_CAMPO} autoFocus />
      </label>
      <label
        className="block"
      >
        <span className={CLASSE_ROTULO}>Telefone</span>
        <input
          value={formatarTelefoneParcial(telefoneDigitado)}
          onChange={(evento) => setTelefoneDigitado(apenasDigitos(evento.target.value).slice(0, 11))}
          placeholder="(00) 00000-0000"
          inputMode="tel"
          className={`${CLASSE_CAMPO} tabular-nums`}
        />
      </label>
    </JanelaBase>
  );
}

// ── Mesas ────────────────────────────────────────────────────

/** Mesas ativas que podem receber (todas menos a atual), com a ocupação de agora. */
function listarMesasDeDestino(mesas, mesasOcupadas, mesaAtual) {
  const ocupadas = new Set((mesasOcupadas || []).map(Number).filter(Boolean));
  const numeroAtual = numeroMesaDe(mesaAtual);
  return (mesas || [])
    .filter((mesa) => mesa.active !== false)
    .map((mesa) => Number(mesa.numero))
    .filter((numero) => Number.isFinite(numero) && numero > 0 && numero !== numeroAtual)
    .sort((a, b) => a - b)
    .map((numero) => ({ n: numero, ocupada: ocupadas.has(numero), label: rotuloMesa(numero) }));
}

const CLASSE_MESA_MARCADA = "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30";
const classeDaMesa = (marcada, situacao) => {
  const meta = MESA_STATUS_META[situacao];
  return marcada ? CLASSE_MESA_MARCADA : `${meta.border} ${meta.card} ${meta.texto}`;
};

/** Legenda só com o que existe na lista (sem "Ocupada" quando nenhuma mesa está ocupada). */
function LegendaDasMesas({ temLivre, temOcupada }) {
  const entradas = [
    temLivre && ["Disponível", "bg-[#2F9E52]", "text-[#1F7A3D]"],
    temOcupada && ["Ocupada", "bg-[#F38525]", "text-[#012E46]"],
  ].filter(Boolean);
  if (!entradas.length) return null;
  return (
    <div
      className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-semibold"
    >
      {entradas.map(([texto, classeDoPonto, classeDaCor]) => (
        <span key={texto} className={`inline-flex items-center gap-1.5 ${classeDaCor}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${classeDoPonto}`} /> {texto}
        </span>
      ))}
    </div>
  );
}

function GradeDeMesasDestino({ opcoes, destino, onEscolher, semMesas }) {
  return (
    <>
      <LegendaDasMesas temLivre={opcoes.some((opcao) => !opcao.ocupada)} temOcupada={opcoes.some((opcao) => opcao.ocupada)} />
      <div
        className="grid grid-cols-4 gap-1.5 sm:grid-cols-6"
      >
        {opcoes.map(({ n, ocupada, label }) => (
          <button
            key={n}
            type="button"
            onClick={() => onEscolher(label)}
            aria-pressed={destino === label}
            title={ocupada ? "Ocupada" : "Disponível"}
            aria-label={`Mesa ${doisDigitos(n)} — ${ocupada ? "ocupada" : "disponível"}`}
            className={`min-h-12 rounded-lg border px-1 text-[13px] font-semibold transition ${classeDaMesa(destino === label, ocupada ? "ocupada" : "livre")}`}
          >
            {doisDigitos(n)}
            <span className="mt-0.5 block text-[9px] font-semibold opacity-90">{ocupada ? "Ocupada" : "Disponível"}</span>
          </button>
        ))}
        {opcoes.length === 0 && <MensagemVazia className="col-span-full">{semMesas}</MensagemVazia>}
      </div>
    </>
  );
}

/** Transferir todos os pedidos da conta para outra mesa. */
function JanelaTransferirMesa({ mesaAtual, mesas = [], mesasOcupadas = [], onConfirmar, onFechar, processando }) {
  const [mesaDestino, setMesaDestino] = useState("");
  const [emConfirmacao, setEmConfirmacao] = useState(false);
  const opcoes = listarMesasDeDestino(mesas, mesasOcupadas, mesaAtual);
  const destinoOcupado = opcoes.find((opcao) => opcao.label === mesaDestino)?.ocupada;

  if (emConfirmacao) {
    const botoesDeConfirmacao = (
      <>
        <BotaoDaJanela onClick={() => setEmConfirmacao(false)}>Voltar</BotaoDaJanela>
        <BotaoDaJanela tipo="principal" disabled={processando} onClick={() => onConfirmar?.(mesaDestino)}>
          {processando ? "Transferindo…" : "Confirmar"}
        </BotaoDaJanela>
      </>
    );
    return (
      <JanelaBase titulo="Confirmar transferência" subtitulo={`De ${mesaAtual || "—"} para ${mesaDestino}`} onFechar={onFechar} acoes={botoesDeConfirmacao}>
        {/* "De X para Y" já está no subtítulo: aqui só o efeito. */}
        <AvisoLaranja>{destinoOcupado ? "A mesa já está ocupada: as contas serão unificadas." : "Toda a conta será movida para a mesa livre."}</AvisoLaranja>
      </JanelaBase>
    );
  }

  const botoes = (
    <>
      <BotaoDaJanela onClick={onFechar}>Cancelar</BotaoDaJanela>
      <BotaoDaJanela tipo="principal" disabled={!mesaDestino || processando} onClick={() => setEmConfirmacao(true)}>Transferir</BotaoDaJanela>
    </>
  );
  return (
    <JanelaBase titulo="Transferir mesa" subtitulo={`De ${mesaAtual || "—"} para ${mesaDestino || "…"}`} onFechar={onFechar} acoes={botoes}>
      <GradeDeMesasDestino opcoes={opcoes} destino={mesaDestino} onEscolher={setMesaDestino} semMesas="Nenhuma mesa cadastrada para transferir." />
    </JanelaBase>
  );
}

/** "Mesa 05", "Mesa 05 e Mesa 09", "Mesa 05, Mesa 07 e Mesa 09". */
function juntarNomesDeMesas(nomes) {
  if (nomes.length <= 1) return nomes[0] || "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

function CartaoDeMesaParaJuntar({ conta, marcada, onAlternar }) {
  const numeroDaMesa = numeroMesaDe(conta.mesa);
  const textoDoNumero = numeroDaMesa != null ? doisDigitos(numeroDaMesa) : conta.mesa;
  return (
    <button
      type="button"
      onClick={onAlternar}
      disabled={!!conta.bloqueio}
      aria-pressed={marcada}
      title={conta.bloqueio || undefined}
      aria-label={`${conta.mesa} — ${formatCurrency(conta.total)}${conta.bloqueio ? ` — ${conta.bloqueio}` : ""}`}
      className={`min-h-12 rounded-lg border px-1 py-1 text-center transition disabled:cursor-not-allowed disabled:opacity-45 ${classeDaMesa(marcada, "ocupada")}`}
    >
      <span className="block text-[13px] font-semibold">{textoDoNumero}{marcada ? " ✓" : ""}</span>
      <span className="block text-[11px] font-semibold tabular-nums opacity-80">{formatCurrency(conta.total)}</span>
    </button>
  );
}

/**
 * Juntar mesas: a conta aberta na tela é a principal (fica) e o operador marca as outras mesas ocupadas que quer trazer
 * para ela. Cada pedido mantém o próprio cliente e a própria comanda; só a mesa muda. Mesa com pagamento parcial aparece
 * apagada e não pode ser marcada.
 *
 * candidatas: [{ key, mesa, total, comandas, bloqueio }] — `bloqueio` é o motivo (texto) ou null.
 */
function JanelaJuntarMesas({ mesaAtual, comandasAtuais = [], totalAtual = 0, candidatas = [], onConfirmar, onFechar, processando }) {
  const [chavesMarcadas, setChavesMarcadas] = useState([]);
  const [emConfirmacao, setEmConfirmacao] = useState(false);
  const mesasEscolhidas = candidatas.filter((candidata) => chavesMarcadas.includes(candidata.key));
  const nomesEscolhidos = mesasEscolhidas.map((candidata) => candidata.mesa);
  const somaEscolhida = mesasEscolhidas.reduce((soma, candidata) => soma + (Number(candidata.total) || 0), 0);
  const mesaComOutraComanda = mesasEscolhidas.find((candidata) => (candidata.comandas || []).some((comanda) => comanda && !comandasAtuais.includes(comanda)));
  const mesaBloqueada = candidatas.find((candidata) => candidata.bloqueio);

  function alternarMesa(conta) {
    if (conta.bloqueio || processando) return;
    setChavesMarcadas((atuais) => (atuais.includes(conta.key) ? atuais.filter((chave) => chave !== conta.key) : [...atuais, conta.key]));
  }

  if (emConfirmacao && mesasEscolhidas.length > 0) {
    const botoesDeConfirmacao = (
      <>
        <BotaoDaJanela disabled={processando} onClick={() => setEmConfirmacao(false)}>Voltar</BotaoDaJanela>
        <BotaoDaJanela tipo="principal" disabled={processando} data-testid="juntar-confirmar" onClick={() => onConfirmar?.(chavesMarcadas)}>
          {processando ? "Juntando…" : "Confirmar"}
        </BotaoDaJanela>
      </>
    );
    const subtituloDaConfirmacao = `${juntarNomesDeMesas(nomesEscolhidos)} ${nomesEscolhidos.length > 1 ? "passam" : "passa"} para ${mesaAtual || "a mesa"}`;
    return (
      <JanelaBase titulo="Confirmar" subtitulo={subtituloDaConfirmacao} onFechar={onFechar} acoes={botoesDeConfirmacao}>
        <AvisoLaranja>As contas viram uma só. Não dá para desfazer; para devolver itens, use Separar itens.</AvisoLaranja>
      </JanelaBase>
    );
  }

  const botoes = (
    <>
      <BotaoDaJanela onClick={onFechar}>Cancelar</BotaoDaJanela>
      <BotaoDaJanela tipo="principal" disabled={mesasEscolhidas.length === 0 || processando} data-testid="juntar-continuar" onClick={() => setEmConfirmacao(true)}>
        {mesasEscolhidas.length > 1 ? `Juntar ${mesasEscolhidas.length} mesas` : "Juntar"}
      </BotaoDaJanela>
    </>
  );
  return (
    <JanelaBase titulo="Juntar mesas" subtitulo={`À ${mesaAtual || "mesa"} · traga as ocupadas`} onFechar={onFechar} acoes={botoes}>
      <LegendaDasMesas temOcupada />
      {candidatas.length === 0 ? <MensagemVazia>Não há outras mesas ocupadas.</MensagemVazia> : (
        <div
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-4"
        >
          {candidatas.map((candidata) => (
            <CartaoDeMesaParaJuntar key={candidata.key} conta={candidata} marcada={chavesMarcadas.includes(candidata.key)} onAlternar={() => alternarMesa(candidata)} />
          ))}
        </div>
      )}
      {mesasEscolhidas.length > 0 && (
        <p className="mt-2 text-[13px] font-semibold text-[var(--pp-text-body)]" data-testid="juntar-resumo">
          {mesasEscolhidas.length} {mesasEscolhidas.length === 1 ? "mesa" : "mesas"} · + {formatCurrency(somaEscolhida)} → conta fica {formatCurrency((Number(totalAtual) || 0) + somaEscolhida)}
        </p>
      )}
      {mesaComOutraComanda && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{mesaComOutraComanda.mesa} tem outra comanda: ela continua no pedido.</p>}
      {mesaBloqueada && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{mesaBloqueada.mesa}: {mesaBloqueada.bloqueio}</p>}
    </JanelaBase>
  );
}

// ── Separar itens ────────────────────────────────────────────

function motivoDoBloqueioDaSeparacao(escolhidos, total, destino) {
  if (!escolhidos) return "Selecione ao menos um produto para separar.";
  if (escolhidos >= total) return "Não é possível separar todos os itens. Use Transferir mesa para mover a conta inteira.";
  if (!destino) return "Escolha a mesa destino.";
  return "";
}

function LinhaDoItemParaSeparar({ item, marcado, onAlternar }) {
  const classeDaLinha = marcado ? "bg-[var(--pp-primary-soft)]" : "bg-white hover:bg-[#FFF7EF]";
  const classeDaQuantidade = marcado ? "bg-[var(--pp-primary)] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text)]";
  return (
    <button type="button" onClick={onAlternar} aria-pressed={marcado} className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${classeDaLinha}`}>
      <span className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold ${classeDaQuantidade}`}>
        {item.quantity}x
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--pp-text)]">{item.name}</span>
      <span className="text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(valorDaLinha(item))}</span>
    </button>
  );
}

/**
 * Separar itens: move a seleção para outra mesa (conta existente ou nova).
 * Regras: ao menos 1 item; não pode separar todos; destino obrigatório; confirmação.
 */
function JanelaSepararItens({ itens = [], mesas = [], mesaAtual, mesasOcupadas = [], onConfirmar, onFechar, processando }) {
  const [chavesMarcadas, setChavesMarcadas] = useState([]);
  const [mesaDestino, setMesaDestino] = useState("");
  const [emConfirmacao, setEmConfirmacao] = useState(false);
  const [mensagemDeAviso, setMensagemDeAviso] = useState("");
  const opcoes = listarMesasDeDestino(mesas, mesasOcupadas, mesaAtual);
  const itensEscolhidos = itens.filter((item) => chavesMarcadas.includes(item.key));

  function alternarItem(chave) {
    setMensagemDeAviso("");
    setChavesMarcadas((atuais) => (atuais.includes(chave) ? atuais.filter((outra) => outra !== chave) : [...atuais, chave]));
  }

  function avancar() {
    const motivo = motivoDoBloqueioDaSeparacao(itensEscolhidos.length, itens.length, mesaDestino);
    setMensagemDeAviso(motivo);
    if (!motivo) setEmConfirmacao(true);
  }

  if (emConfirmacao) {
    const destinoOcupado = opcoes.find((opcao) => opcao.label === mesaDestino)?.ocupada;
    const botoesDeConfirmacao = (
      <>
        <BotaoDaJanela onClick={() => setEmConfirmacao(false)}>Voltar</BotaoDaJanela>
        <BotaoDaJanela tipo="principal" disabled={processando} onClick={() => onConfirmar?.({ destino: mesaDestino, itens: itensEscolhidos })}>
          {processando ? "Separando…" : "Confirmar"}
        </BotaoDaJanela>
      </>
    );
    return (
      <JanelaBase titulo="Confirmar separação" subtitulo={`${itensEscolhidos.length} item(ns) → ${mesaDestino}`} onFechar={onFechar} acoes={botoesDeConfirmacao}>
        <AvisoLaranja>
          Mover <strong className="text-[var(--pp-text)]">{itensEscolhidos.length}</strong> produto(s) de{" "}
          <strong className="text-[var(--pp-text)]">{mesaAtual || "—"}</strong> para{" "}
          <strong className="text-[var(--pp-text)]">{mesaDestino}</strong>
          {destinoOcupado ? " (mesa ocupada — os itens entram na conta aberta)." : " (mesa disponível — abre nova conta)."}
        </AvisoLaranja>
        <ul
          className="mt-3 space-y-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2"
        >
          {itensEscolhidos.map((item) => (
            <li key={item.key} className="flex justify-between gap-2 text-xs font-semibold text-[var(--pp-text)]">
              <span className="truncate">{item.quantity}x {item.name}</span>
              <span className="shrink-0 tabular-nums">{formatCurrency(valorDaLinha(item))}</span>
            </li>
          ))}
        </ul>
      </JanelaBase>
    );
  }

  const botoes = (
    <>
      <BotaoDaJanela onClick={onFechar}>Cancelar</BotaoDaJanela>
      <BotaoDaJanela tipo="principal" disabled={processando} onClick={avancar}>Separar ({itensEscolhidos.length})</BotaoDaJanela>
    </>
  );
  return (
    <JanelaBase titulo="Separar itens" subtitulo="Mova produtos para outra mesa" onFechar={onFechar} acoes={botoes}>
      <ul
        className="mb-3 divide-y divide-[var(--pp-border)] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white"
      >
        {itens.map((item) => (
          <li key={item.key}><LinhaDoItemParaSeparar item={item} marcado={chavesMarcadas.includes(item.key)} onAlternar={() => alternarItem(item.key)} /></li>
        ))}
        {itens.length === 0 && <li><MensagemVazia>Nenhum item para separar.</MensagemVazia></li>}
      </ul>
      <p className={CLASSE_ROTULO}>Mesa destino</p>
      <GradeDeMesasDestino
        opcoes={opcoes}
        destino={mesaDestino}
        onEscolher={(mesa) => { setMesaDestino(mesa); setMensagemDeAviso(""); }}
        semMesas="Nenhuma mesa cadastrada."
      />
      {mensagemDeAviso && (
        <p role="alert" className="mt-3 rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-2 text-[11px] font-semibold text-[#012E46]">{mensagemDeAviso}</p>
      )}
    </JanelaBase>
  );
}

// ── Histórico e observações ──────────────────────────────────

const classeDoSeloDePagamento = (pago) => (pago
  ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"
  : "bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]");

function LinhaDoHistorico({ pedido }) {
  const pago = pedido.paymentStatus === "paid";
  const resumoDosItens = (pedido.items || []).map((item) => `${item.quantity}x ${item.name}`).join(" · ");
  return (
    <li
      className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5"
    >
      <div
        className="flex items-center justify-between gap-2"
      >
        <span className="text-xs font-semibold text-[var(--op-nav-accent)]">{rotuloNumeroPedido(pedido)}</span>
        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${classeDoSeloDePagamento(pago)}`}>{pago ? "Pago" : pedido.status || "Aberto"}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-[var(--pp-text)]">{pedido.customer || "Cliente"} · {formatCurrency(orderTotal(pedido))}</p>
      <p className="text-xs text-[var(--pp-text-muted)]">{resumoDosItens || "Sem itens"}</p>
      <p
        className="mt-1 text-[11px] text-[var(--pp-text-muted)]"
      >
        {pedido.createdAtISO ? new Date(pedido.createdAtISO).toLocaleString("pt-BR") : pedido.createdAt || "—"}
      </p>
    </li>
  );
}

/** Histórico de pedidos da mesa (abertos + pagos do dia). */
function JanelaHistoricoMesa({ mesa, pedidos = [], onFechar }) {
  return (
    <JanelaBase titulo="Histórico da mesa" subtitulo={mesa || "—"} onFechar={onFechar}>
      <ul
        className="space-y-2"
      >
        {pedidos.map((pedido) => <LinhaDoHistorico key={pedido.id} pedido={pedido} />)}
        {pedidos.length === 0 && (
          <li className="rounded-xl border border-dashed border-[var(--pp-border)]"><MensagemVazia className="px-3 py-8">Nenhum pedido encontrado para esta mesa hoje.</MensagemVazia></li>
        )}
      </ul>
    </JanelaBase>
  );
}

/** Observações internas da conta (local) + observações dos itens. */
function JanelaObservacoes({ mesa, obsItens = [], valorInicial = "", onSalvar, onFechar }) {
  const [textoDaNota, setTextoDaNota] = useState(valorInicial || "");
  const botoes = (
    <>
      <BotaoDaJanela onClick={onFechar}>Cancelar</BotaoDaJanela>
      <BotaoDaJanela tipo="principal" onClick={() => onSalvar?.(textoDaNota.trim())}>Salvar</BotaoDaJanela>
    </>
  );
  return (
    <JanelaBase titulo="Observações internas" subtitulo={mesa || "—"} onFechar={onFechar} acoes={botoes}>
      {obsItens.length > 0 && (
        <div
          className="mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2"
        >
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Obs. dos itens</p>
          <ul
            className="space-y-1 text-xs font-semibold text-[var(--pp-text-body)]"
          >
            {obsItens.map((observacao, posicao) => <li key={posicao}>• {observacao}</li>)}
          </ul>
        </div>
      )}
      <textarea
        value={textoDaNota}
        onChange={(evento) => setTextoDaNota(evento.target.value)}
        rows={4}
        placeholder="Nota interna da operação (visível só no caixa)…"
        className={`${CLASSE_CAMPO} resize-none py-2.5`}
      />
    </JanelaBase>
  );
}
