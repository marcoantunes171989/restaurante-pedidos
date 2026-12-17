// @vitest-environment jsdom
// Compara as janelas do caixa novas com as antigas (cópia textual no fim deste arquivo).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import * as Novo from "./PdvModais.jsx";
import { digitar } from "../../lib/testing/compararAntigoNovo.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { useState } from "react";
import { BadgeCheck, Search } from "lucide-react";
import ModalCentral from "../../components/ModalCentral.jsx";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import { situacaoComanda } from "../../lib/comandaCadastro";
import { formatCurrency, MESA_STATUS_META, normalizarComanda, numeroMesaDe, orderTotal, produtoPorPeso, rotuloMesa } from "./pdvHelpers";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

const antigo = { ModalIncluirProduto, ModalCliente, ModalTransferirMesa, ModalJuntarMesas, ModalSepararItens, ModalHistoricoMesa, ModalObservacoes };
const produtos = [
  { id: "0401", name: "X-Burger", category: "Lanches", price: 30 }, { id: 2, name: "Suco", price: 8, precoPromocional: 6 },
  { id: 3, name: "Kg", price: 80, operacao: { vendaPorPeso: true } }, { id: 4, name: "Fora", price: 1, active: false }, { id: 5, name: "Sem dia", price: 1, disponivelHoje: false },
];
const mesas = [{ numero: 1 }, { numero: 3 }, { numero: 5 }, { numero: 7, active: false }, { numero: 9 }];
const itens = [{ key: "a-0", name: "Burger", quantity: 2, price: 10 }, { key: "a-1", name: "Suco", quantity: 1, price: 5.5 }, { key: "b-0", name: "Pizza", quantity: 1, price: 40 }];
const candidatas = [{ key: "m5", mesa: "Mesa 05", total: 50, comandas: ["HAM-000001"] }, { key: "m9", mesa: "Mesa 09", total: 20.5, comandas: [] }, { key: "m7", mesa: "Mesa 07", total: 9, bloqueio: "Pagamento parcial" }];
const pedidos = [
  { id: 1, number: 1, customer: "Ana", status: "ready", paymentStatus: "paid", createdAtISO: "2026-12-16T10:00:00Z", items: [{ name: "X", quantity: 2, price: 10 }] },
  { id: 2, number: 2, status: "received", createdAt: "10:00", items: [] },
];

const cenarios = {
  ModalIncluirProduto: [
    { products: produtos }, { products: produtos, exigeComanda: true, prefixoLoja: "HAM", comandasRegistradas: [{ codigo: "HAM-000002", ativo: true }] }, { products: [] },
    { products: produtos, fidelidadeAtiva: true, clienteIdentificado: false }, { products: produtos, tituloPersonalizado: "T", subtituloPersonalizado: "S", processando: true },
    { products: produtos, exigeComanda: true, avisoComandaPersonalizado: "Aviso", comandaInicial: "2" },
  ],
  ModalCliente: [{}, { cliente: "Ana", telefone: "11912345678" }, { salvando: true, cliente: "x" }],
  ModalTransferirMesa: [{ mesaAtual: "Mesa 03", mesas, mesasOcupadas: [5] }, { mesaAtual: "", mesas: [], processando: true }],
  ModalJuntarMesas: [{ mesaAtual: "Mesa 03", comandasAtuais: ["HAM-000009"], totalAtual: 10, candidatas }, { candidatas: [] }, { mesaAtual: "Mesa 03", candidatas, processando: true }],
  ModalSepararItens: [{ itens, mesas, mesaAtual: "Mesa 03", mesasOcupadas: [5] }, { itens: [], mesas: [] }],
  ModalHistoricoMesa: [{ mesa: "Mesa 03", pedidos }, { pedidos: [] }],
  ModalObservacoes: [{ mesa: "Mesa 03", obsItens: ["2x X: sem sal", "Y"], valorInicial: " nota " }, { obsItens: [] }],
};

async function roteiro(Comp, props) {
  const chamadas = [];
  const reg = (n) => (...a) => { chamadas.push([n, JSON.stringify(a.map((x) => (x && x.nativeEvent ? "evento" : x)))]); };
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  const comReg = { ...props, onIncluir: reg("incluir"), onPesarProduto: reg("pesar"), onSalvar: reg("salvar"), onConfirmar: reg("confirmar"), onFechar: reg("fechar") };
  const quadros = [];
  const foto = () => quadros.push(document.body.innerHTML);
  await act(async () => { root.render(<Comp {...comReg} />); });
  foto();
  // Digita em todos os campos e clica em todos os botões, na ordem, várias rodadas (as janelas trocam de passo).
  for (let rodada = 0; rodada < 4; rodada++) {
    for (const campo of [...document.body.querySelectorAll("input, textarea")]) {
      for (const v of ["2*0401", "x-b", "11", "HAM-2", "nota livre"]) { await act(async () => { digitar(campo, v); }); foto(); }
    }
    const total = document.body.querySelectorAll("button").length;
    for (let i = 0; i < total; i++) {
      const b = document.body.querySelectorAll("button")[i];
      if (!b) break;
      await act(async () => { if (!b.disabled) b.click(); });
      foto();
    }
  }
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  return { quadros, chamadas };
}

describe("PdvModais: novo × antigo", () => {
  for (const [nome, lista] of Object.entries(cenarios)) {
    it.each(lista.map((p, i) => [i, p]))(`${nome} #%i`, async (_i, props) => {
      const a = await roteiro(antigo[nome], props);
      const n = await roteiro(Novo[nome], props);
      expect(a.quadros.length).toBeGreaterThan(3);
      expect(n.chamadas).toEqual(a.chamadas);
      for (let i = 0; i < a.quadros.length; i++) expect(n.quadros[i], `${nome} quadro ${i}`).toBe(a.quadros[i]);
    });
  }
});

// ---- Cópia textual do código antigo (HEAD antes da reescrita), usada só para comparação ----
// Janelas do caixa: incluir produto, cliente, transferir, juntar e separar mesas, histórico e observações.
// Todas usam a janela central do sistema (components/ModalCentral.jsx): título e ações fixos, só o
// conteúdo rola, tela cheia no celular e Esc fecha a do topo.

const doisDigitos = (n) => String(n).padStart(2, "0");
const soDigitos = (v) => String(v || "").replace(/\D/g, "");
const valorDaLinha = (it) => (Number(it.price) || 0) * (Number(it.quantity) || 0);

// ── Peças comuns ─────────────────────────────────────────────

const ROTULO = "mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CAMPO = "min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm";
const BOTAO = "min-h-11 rounded-xl text-sm font-semibold disabled:opacity-60";
const ESTILO = {
  principal: `btn-laranja ${BOTAO} text-[#012E46]`,
  secundario: `${BOTAO} border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]`,
};

function Botao({ tipo = "secundario", children, ...resto }) {
  return <button type="button" className={ESTILO[tipo]} {...resto}>{children}</button>;
}

function Janela({ titulo, subtitulo, onFechar, tamanho = "md", acoes = null, children }) {
  return (
    <ModalCentral ariaLabel={titulo} titulo={titulo} subtitulo={subtitulo} tamanho={tamanho} camada="z-[120]"
      onFechar={onFechar} rodape={acoes && <div className="grid grid-cols-2 gap-2">{acoes}</div>}>
      <div>{children}</div>
    </ModalCentral>
  );
}

const Vazio = ({ children, className = "" }) => (
  <p className={`py-6 text-center text-sm text-[var(--pp-text-muted)] ${className}`}>{children}</p>
);

const Destaque = ({ children }) => (
  <p className="rounded-xl border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-3 text-sm font-semibold text-[var(--pp-text-body)]">{children}</p>
);

// ── Incluir produto ──────────────────────────────────────────

const disponivel = (p) => p.active !== false && p.disponivelHoje !== false;
const precoDe = (p) => (p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0);
const contem = (texto, termo) => String(texto || "").toLowerCase().includes(termo);

/** "2*0401" ou "3*Burger": quantidade direto pelo código do produto ou pelo nome. */
function lerAtalhoDeQuantidade(digitado, produtos) {
  const partes = /^(\d+)\s*\*\s*(.+)$/.exec(String(digitado || "").trim());
  if (!partes) return null;
  const alvo = partes[2].trim().toLowerCase();
  if (!alvo) return null;
  const produto = produtos.find((p) => String(p.id) === alvo || String(p.name || "").toLowerCase() === alvo)
    || produtos.find((p) => contem(p.name, alvo));
  return produto ? { produto, quantidade: Math.max(1, parseInt(partes[1], 10) || 1) } : null;
}

function CampoDaComanda({ aviso, comanda, onComanda, situacao, codigo, prefixoLoja }) {
  // Só acusa erro depois que o operador saiu do campo ou deu Enter.
  const [conferida, setConferida] = useState(false);
  const digitou = !!comanda;
  return (
    <div className="mb-3 space-y-2">
      <p className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5 text-sm font-semibold text-[#012E46]">{aviso}</p>
      <label className="block">
        <span className={ROTULO}>Comanda do cliente{prefixoLoja ? ` (${prefixoLoja}-…)` : ""}</span>
        <input
          value={comanda}
          onChange={(e) => { onComanda(e.target.value.toUpperCase().replace(/\s+/g, "")); setConferida(false); }}
          onBlur={() => setConferida(true)}
          onKeyDown={(e) => { if (e.key === "Enter") setConferida(true); }}
          aria-invalid={conferida && digitou && !situacao.ok}
          data-testid="modal-comanda-campo"
          placeholder={`Número ou ${prefixoLoja || "CMD"}-000001`}
          inputMode="text"
          autoFocus
          className={`${CAMPO} uppercase tabular-nums`}
        />
      </label>
      {digitou && !situacao.ok && conferida && situacao.texto && (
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
function ModalIncluirProduto({
  products = [],
  onIncluir,
  onFechar,
  exigeComanda = false,
  fidelidadeAtiva = false,
  clienteIdentificado = false,
  prefixoLoja = "",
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
  const [busca, setBusca] = useState("");
  const [comanda, setComanda] = useState(comandaInicial);
  const [aguardandoPontos, setAguardandoPontos] = useState(null); // { produto, quantidade }

  const codigo = normalizarComanda(comanda, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacao = situacaoComanda(codigo, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const travado = exigeComanda && !situacao.ok;
  const apagado = travado ? "pointer-events-none opacity-45" : "";

  const disponiveis = (products || []).filter(disponivel);
  const termo = busca.trim().toLowerCase();
  const lista = disponiveis
    .filter((p) => !termo || contem(p.name, termo) || contem(p.category, termo))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));

  const incluir = (produto, quantidade, pontuar) => onIncluir?.(produto, { comanda: codigo, pontuar, quantidade });

  function escolher(produto, quantidade = 1) {
    if (travado) return;
    if (produtoPorPeso(produto)) onPesarProduto?.(produto, { comanda: codigo });
    else if (fidelidadeAtiva && !clienteIdentificado) setAguardandoPontos({ produto, quantidade });
    else incluir(produto, quantidade, false);
  }

  function enviarBusca(e) {
    e.preventDefault();
    const atalho = lerAtalhoDeQuantidade(busca, disponiveis);
    if (!atalho) return;
    escolher(atalho.produto, atalho.quantidade);
    setBusca("");
  }

  function responderPontos(pontuar) {
    const { produto, quantidade } = aguardandoPontos;
    setAguardandoPontos(null);
    incluir(produto, quantidade, pontuar);
  }

  if (aguardandoPontos) {
    return (
      <Janela titulo="Pontuar nesta compra?" subtitulo={aguardandoPontos.produto.name} onFechar={onFechar}
        acoes={(<>
          <Botao tipo="principal" disabled={processando} onClick={() => responderPontos(true)}>Sim, identificar</Botao>
          <Botao disabled={processando} onClick={() => responderPontos(false)}>Continuar sem pontos</Botao>
        </>)}>
        <p className="rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-3 py-3 text-sm font-semibold text-[#1F7A3D]">
          Este produto pontua no programa de fidelidade. Deseja identificar o cliente para acumular pontos?
        </p>
      </Janela>
    );
  }

  return (
    <Janela
      titulo={tituloPersonalizado || "Incluir produto"}
      subtitulo={subtituloPersonalizado || (exigeComanda ? "Nova venda vinculada à comanda do cliente" : "Ajuste de conta — sem ticket de cozinha")}
      onFechar={onFechar}
    >
      {exigeComanda && (
        <CampoDaComanda
          aviso={avisoComandaPersonalizado || "Comprovante já emitido. Informe a comanda do cliente para vincular esta nova venda."}
          comanda={comanda} onComanda={setComanda} situacao={situacao} codigo={codigo} prefixoLoja={prefixoLoja}
        />
      )}

      <form onSubmit={enviarBusca}>
        <label className={`relative mb-1 block ${apagado}`}>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto… ou QTD*código (ex.: 2*0401)"
            disabled={travado}
            data-testid="campo-produto-busca"
            className={`${CAMPO} bg-white pl-10 disabled:cursor-not-allowed`}
            autoFocus={!exigeComanda}
          />
        </label>
      </form>
      <p className="mb-3 px-1 text-[10px] text-[var(--pp-text-muted)]">
        Dica: digite <span className="font-mono font-semibold">QTD*código</span> (ex.: 2*{products[0]?.id ?? "0401"}) e Enter para lançar direto.
      </p>
      <ul className={`divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white ${apagado}`}>
        {lista.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              disabled={processando || travado}
              onClick={() => escolher(p)}
              className="flex min-h-14 w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left transition hover:bg-[#FFF7EF] active:bg-[var(--pp-primary-soft)] disabled:cursor-not-allowed"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                {p.category && <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{p.category}</span>}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(precoDe(p))}</span>
            </button>
          </li>
        ))}
        {lista.length === 0 && <li><Vazio className="px-3 py-8">Nenhum produto encontrado.</Vazio></li>}
      </ul>
    </Janela>
  );
}

// ── Cliente ──────────────────────────────────────────────────

/** (DD) NNNNN-NNNN conforme os dígitos vão entrando. */
function telefoneFormatado(digitos) {
  const d = soDigitos(digitos).slice(0, 11);
  if (d.length <= 2) return d;
  const resto = d.slice(2);
  const corte = d.length <= 10 ? 4 : 5;
  const numero = d.length <= 7 ? resto : `${resto.slice(0, corte)}-${resto.slice(corte)}`;
  return `(${d.slice(0, 2)}) ${numero}`;
}

/** Incluir ou trocar cliente e telefone no momento da compra. */
function ModalCliente({ cliente = "", telefone = "", onSalvar, onFechar, salvando }) {
  const [nome, setNome] = useState(cliente || "");
  const [tel, setTel] = useState(telefone || "");
  const vazio = !nome.trim() && !tel;
  return (
    <Janela titulo="Cliente da compra" subtitulo="Inclua ou altere nome e telefone" onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" disabled={salvando || vazio}
          onClick={() => onSalvar?.({ customer: nome.trim(), clienteTelefone: soDigitos(tel) })}>
          {salvando ? "Salvando…" : "Salvar"}
        </Botao>
      </>)}>
      <label className="mb-3 block">
        <span className={ROTULO}>Nome</span>
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente" className={CAMPO} autoFocus />
      </label>
      <label className="block">
        <span className={ROTULO}>Telefone</span>
        <input value={telefoneFormatado(tel)} onChange={(e) => setTel(soDigitos(e.target.value).slice(0, 11))}
          placeholder="(00) 00000-0000" inputMode="tel" className={`${CAMPO} tabular-nums`} />
      </label>
    </Janela>
  );
}

// ── Mesas ────────────────────────────────────────────────────

/** Mesas ativas que podem receber (todas menos a atual), com a ocupação de agora. */
function mesasDestino(mesas, mesasOcupadas, mesaAtual) {
  const ocupadas = new Set((mesasOcupadas || []).map(Number).filter(Boolean));
  const atual = numeroMesaDe(mesaAtual);
  return (mesas || [])
    .filter((m) => m.active !== false)
    .map((m) => Number(m.numero))
    .filter((n) => Number.isFinite(n) && n > 0 && n !== atual)
    .sort((a, b) => a - b)
    .map((n) => ({ n, ocupada: ocupadas.has(n), label: rotuloMesa(n) }));
}

const MARCADA = "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30";
const corDaMesa = (marcada, situacao) => {
  const meta = MESA_STATUS_META[situacao];
  return marcada ? MARCADA : `${meta.border} ${meta.card} ${meta.texto}`;
};

/** Legenda só com o que existe na lista (sem "Ocupada" quando nenhuma mesa está ocupada). */
function LegendaMesas({ temLivre, temOcupada }) {
  const itens = [
    temLivre && ["Disponível", "bg-[#2F9E52]", "text-[#1F7A3D]"],
    temOcupada && ["Ocupada", "bg-[#F38525]", "text-[#012E46]"],
  ].filter(Boolean);
  if (!itens.length) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-semibold">
      {itens.map(([texto, ponto, cor]) => (
        <span key={texto} className={`inline-flex items-center gap-1.5 ${cor}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${ponto}`} /> {texto}
        </span>
      ))}
    </div>
  );
}

function GradeDeDestino({ opcoes, destino, onEscolher, semMesas }) {
  return (
    <>
      <LegendaMesas temLivre={opcoes.some((o) => !o.ocupada)} temOcupada={opcoes.some((o) => o.ocupada)} />
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
        {opcoes.map(({ n, ocupada, label }) => (
          <button
            key={n}
            type="button"
            onClick={() => onEscolher(label)}
            aria-pressed={destino === label}
            title={ocupada ? "Ocupada" : "Disponível"}
            aria-label={`Mesa ${doisDigitos(n)} — ${ocupada ? "ocupada" : "disponível"}`}
            className={`min-h-12 rounded-lg border px-1 text-[13px] font-semibold transition ${corDaMesa(destino === label, ocupada ? "ocupada" : "livre")}`}
          >
            {doisDigitos(n)}
            <span className="mt-0.5 block text-[9px] font-semibold opacity-90">{ocupada ? "Ocupada" : "Disponível"}</span>
          </button>
        ))}
        {opcoes.length === 0 && <Vazio className="col-span-full">{semMesas}</Vazio>}
      </div>
    </>
  );
}

/** Transferir todos os pedidos da conta para outra mesa. */
function ModalTransferirMesa({ mesaAtual, mesas = [], mesasOcupadas = [], onConfirmar, onFechar, processando }) {
  const [destino, setDestino] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const opcoes = mesasDestino(mesas, mesasOcupadas, mesaAtual);
  const ocupada = opcoes.find((o) => o.label === destino)?.ocupada;

  if (confirmando) {
    return (
      <Janela titulo="Confirmar transferência" subtitulo={`De ${mesaAtual || "—"} para ${destino}`} onFechar={onFechar}
        acoes={(<>
          <Botao onClick={() => setConfirmando(false)}>Voltar</Botao>
          <Botao tipo="principal" disabled={processando} onClick={() => onConfirmar?.(destino)}>
            {processando ? "Transferindo…" : "Confirmar"}
          </Botao>
        </>)}>
        {/* "De X para Y" já está no subtítulo: aqui só o efeito. */}
        <Destaque>{ocupada ? "A mesa já está ocupada: as contas serão unificadas." : "Toda a conta será movida para a mesa livre."}</Destaque>
      </Janela>
    );
  }

  return (
    <Janela titulo="Transferir mesa" subtitulo={`De ${mesaAtual || "—"} para ${destino || "…"}`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" disabled={!destino || processando} onClick={() => setConfirmando(true)}>Transferir</Botao>
      </>)}>
      <GradeDeDestino opcoes={opcoes} destino={destino} onEscolher={setDestino} semMesas="Nenhuma mesa cadastrada para transferir." />
    </Janela>
  );
}

/** "Mesa 05", "Mesa 05 e Mesa 09", "Mesa 05, Mesa 07 e Mesa 09". */
function listaDeMesas(nomes) {
  if (nomes.length <= 1) return nomes[0] || "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

function CartaoParaJuntar({ conta, marcada, onAlternar }) {
  const n = numeroMesaDe(conta.mesa);
  return (
    <button
      type="button"
      onClick={onAlternar}
      disabled={!!conta.bloqueio}
      aria-pressed={marcada}
      title={conta.bloqueio || undefined}
      aria-label={`${conta.mesa} — ${formatCurrency(conta.total)}${conta.bloqueio ? ` — ${conta.bloqueio}` : ""}`}
      className={`min-h-12 rounded-lg border px-1 py-1 text-center transition disabled:cursor-not-allowed disabled:opacity-45 ${corDaMesa(marcada, "ocupada")}`}
    >
      <span className="block text-[13px] font-semibold">{n != null ? doisDigitos(n) : conta.mesa}{marcada ? " ✓" : ""}</span>
      <span className="block text-[11px] font-semibold tabular-nums opacity-80">{formatCurrency(conta.total)}</span>
    </button>
  );
}

/**
 * Juntar mesas: a conta aberta na tela é a principal (fica) e o operador marca as outras
 * mesas ocupadas que quer trazer para ela. Cada pedido mantém o próprio cliente e a própria
 * comanda — só a mesa muda (mesma escrita da transferência). Mesa com pagamento parcial
 * aparece apagada e não pode ser marcada. Plano: docs/dev/juntar-mesas.md.
 *
 * candidatas: [{ key, mesa, total, comandas, bloqueio }] — `bloqueio` é o motivo (texto) ou null.
 */
function ModalJuntarMesas({ mesaAtual, comandasAtuais = [], totalAtual = 0, candidatas = [], onConfirmar, onFechar, processando }) {
  const [marcadas, setMarcadas] = useState([]);
  const [confirmando, setConfirmando] = useState(false);
  const escolhidas = candidatas.filter((c) => marcadas.includes(c.key));
  const nomes = escolhidas.map((c) => c.mesa);
  const soma = escolhidas.reduce((s, c) => s + (Number(c.total) || 0), 0);
  const outraComanda = escolhidas.find((c) => (c.comandas || []).some((x) => x && !comandasAtuais.includes(x)));
  const bloqueada = candidatas.find((c) => c.bloqueio);

  function alternar(conta) {
    if (conta.bloqueio || processando) return;
    setMarcadas((cur) => (cur.includes(conta.key) ? cur.filter((k) => k !== conta.key) : [...cur, conta.key]));
  }

  if (confirmando && escolhidas.length > 0) {
    return (
      <Janela titulo="Confirmar" subtitulo={`${listaDeMesas(nomes)} ${nomes.length > 1 ? "passam" : "passa"} para ${mesaAtual || "a mesa"}`} onFechar={onFechar}
        acoes={(<>
          <Botao disabled={processando} onClick={() => setConfirmando(false)}>Voltar</Botao>
          <Botao tipo="principal" disabled={processando} data-testid="juntar-confirmar" onClick={() => onConfirmar?.(marcadas)}>
            {processando ? "Juntando…" : "Confirmar"}
          </Botao>
        </>)}>
        <Destaque>As contas viram uma só. Não dá para desfazer; para devolver itens, use Separar itens.</Destaque>
      </Janela>
    );
  }

  return (
    <Janela titulo="Juntar mesas" subtitulo={`À ${mesaAtual || "mesa"} · traga as ocupadas`} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" disabled={escolhidas.length === 0 || processando} data-testid="juntar-continuar" onClick={() => setConfirmando(true)}>
          {escolhidas.length > 1 ? `Juntar ${escolhidas.length} mesas` : "Juntar"}
        </Botao>
      </>)}>
      <LegendaMesas temOcupada />
      {candidatas.length === 0 ? <Vazio>Não há outras mesas ocupadas.</Vazio> : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
          {candidatas.map((c) => <CartaoParaJuntar key={c.key} conta={c} marcada={marcadas.includes(c.key)} onAlternar={() => alternar(c)} />)}
        </div>
      )}
      {escolhidas.length > 0 && (
        <p className="mt-2 text-[13px] font-semibold text-[var(--pp-text-body)]" data-testid="juntar-resumo">
          {escolhidas.length} {escolhidas.length === 1 ? "mesa" : "mesas"} · + {formatCurrency(soma)} → conta fica {formatCurrency((Number(totalAtual) || 0) + soma)}
        </p>
      )}
      {outraComanda && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{outraComanda.mesa} tem outra comanda: ela continua no pedido.</p>}
      {bloqueada && <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{bloqueada.mesa}: {bloqueada.bloqueio}</p>}
    </Janela>
  );
}

// ── Separar itens ────────────────────────────────────────────

function oQueFalta(escolhidos, total, destino) {
  if (!escolhidos) return "Selecione ao menos um produto para separar.";
  if (escolhidos >= total) return "Não é possível separar todos os itens. Use Transferir mesa para mover a conta inteira.";
  if (!destino) return "Escolha a mesa destino.";
  return "";
}

function LinhaDeItem({ item, marcado, onAlternar }) {
  return (
    <button type="button" onClick={onAlternar} aria-pressed={marcado}
      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${marcado ? "bg-[var(--pp-primary-soft)]" : "bg-white hover:bg-[#FFF7EF]"}`}>
      <span className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold ${marcado ? "bg-[var(--pp-primary)] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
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
function ModalSepararItens({ itens = [], mesas = [], mesaAtual, mesasOcupadas = [], onConfirmar, onFechar, processando }) {
  const [marcados, setMarcados] = useState([]);
  const [destino, setDestino] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState("");
  const opcoes = mesasDestino(mesas, mesasOcupadas, mesaAtual);
  const escolhidos = itens.filter((it) => marcados.includes(it.key));

  function alternar(key) {
    setAviso("");
    setMarcados((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  }

  function avancar() {
    const falta = oQueFalta(escolhidos.length, itens.length, destino);
    setAviso(falta);
    if (!falta) setConfirmando(true);
  }

  if (confirmando) {
    const ocupada = opcoes.find((o) => o.label === destino)?.ocupada;
    return (
      <Janela titulo="Confirmar separação" subtitulo={`${escolhidos.length} item(ns) → ${destino}`} onFechar={onFechar}
        acoes={(<>
          <Botao onClick={() => setConfirmando(false)}>Voltar</Botao>
          <Botao tipo="principal" disabled={processando} onClick={() => onConfirmar?.({ destino, itens: escolhidos })}>
            {processando ? "Separando…" : "Confirmar"}
          </Botao>
        </>)}>
        <Destaque>
          Mover <strong className="text-[var(--pp-text)]">{escolhidos.length}</strong> produto(s) de{" "}
          <strong className="text-[var(--pp-text)]">{mesaAtual || "—"}</strong> para{" "}
          <strong className="text-[var(--pp-text)]">{destino}</strong>
          {ocupada ? " (mesa ocupada — os itens entram na conta aberta)." : " (mesa disponível — abre nova conta)."}
        </Destaque>
        <ul className="mt-3 space-y-1 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
          {escolhidos.map((it) => (
            <li key={it.key} className="flex justify-between gap-2 text-xs font-semibold text-[var(--pp-text)]">
              <span className="truncate">{it.quantity}x {it.name}</span>
              <span className="shrink-0 tabular-nums">{formatCurrency(valorDaLinha(it))}</span>
            </li>
          ))}
        </ul>
      </Janela>
    );
  }

  return (
    <Janela titulo="Separar itens" subtitulo="Mova produtos para outra mesa" onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" disabled={processando} onClick={avancar}>Separar ({escolhidos.length})</Botao>
      </>)}>
      <ul className="mb-3 divide-y divide-[var(--pp-border)] overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
        {itens.map((it) => (
          <li key={it.key}><LinhaDeItem item={it} marcado={marcados.includes(it.key)} onAlternar={() => alternar(it.key)} /></li>
        ))}
        {itens.length === 0 && <li><Vazio>Nenhum item para separar.</Vazio></li>}
      </ul>
      <p className={ROTULO}>Mesa destino</p>
      <GradeDeDestino opcoes={opcoes} destino={destino} onEscolher={(m) => { setDestino(m); setAviso(""); }} semMesas="Nenhuma mesa cadastrada." />
      {aviso && (
        <p role="alert" className="mt-3 rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-2 text-[11px] font-semibold text-[#012E46]">{aviso}</p>
      )}
    </Janela>
  );
}

// ── Histórico e observações ──────────────────────────────────

const selo = (pago) => (pago
  ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]"
  : "bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]");

function PedidoDoHistorico({ pedido }) {
  const pago = pedido.paymentStatus === "paid";
  const itens = (pedido.items || []).map((it) => `${it.quantity}x ${it.name}`).join(" · ");
  return (
    <li className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--op-nav-accent)]">{rotuloNumeroPedido(pedido)}</span>
        <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${selo(pago)}`}>{pago ? "Pago" : pedido.status || "Aberto"}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-[var(--pp-text)]">{pedido.customer || "Cliente"} · {formatCurrency(orderTotal(pedido))}</p>
      <p className="text-xs text-[var(--pp-text-muted)]">{itens || "Sem itens"}</p>
      <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">
        {pedido.createdAtISO ? new Date(pedido.createdAtISO).toLocaleString("pt-BR") : pedido.createdAt || "—"}
      </p>
    </li>
  );
}

/** Histórico de pedidos da mesa (abertos + pagos do dia). */
function ModalHistoricoMesa({ mesa, pedidos = [], onFechar }) {
  return (
    <Janela titulo="Histórico da mesa" subtitulo={mesa || "—"} onFechar={onFechar}>
      <ul className="space-y-2">
        {pedidos.map((o) => <PedidoDoHistorico key={o.id} pedido={o} />)}
        {pedidos.length === 0 && (
          <li className="rounded-xl border border-dashed border-[var(--pp-border)]"><Vazio className="px-3 py-8">Nenhum pedido encontrado para esta mesa hoje.</Vazio></li>
        )}
      </ul>
    </Janela>
  );
}

/** Observações internas da conta (local) + observações dos itens. */
function ModalObservacoes({ mesa, obsItens = [], valorInicial = "", onSalvar, onFechar }) {
  const [texto, setTexto] = useState(valorInicial || "");
  return (
    <Janela titulo="Observações internas" subtitulo={mesa || "—"} onFechar={onFechar}
      acoes={(<>
        <Botao onClick={onFechar}>Cancelar</Botao>
        <Botao tipo="principal" onClick={() => onSalvar?.(texto.trim())}>Salvar</Botao>
      </>)}>
      {obsItens.length > 0 && (
        <div className="mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Obs. dos itens</p>
          <ul className="space-y-1 text-xs font-semibold text-[var(--pp-text-body)]">
            {obsItens.map((o, i) => <li key={i}>• {o}</li>)}
          </ul>
        </div>
      )}
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={4}
        placeholder="Nota interna da operação (visível só no caixa)…"
        className={`${CAMPO} resize-none py-2.5`}
      />
    </Janela>
  );
}
