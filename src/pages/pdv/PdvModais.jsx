import { useMemo, useState } from "react";
import { BadgeCheck, Minus, Plus, Search, Trash2, X } from "lucide-react";
import { rotuloNumeroPedido } from "../../lib/numeroPedido";
import { formatCurrency, MESA_STATUS_META, normalizarComanda, numeroMesaDe, rotuloMesa } from "./pdvHelpers";
import { situacaoComanda } from "../../lib/comandaCadastro";

/** Modal genérico do PDV. */
function ModalShell({ titulo, subtitulo, onFechar, children, largura = "max-w-lg" }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`flex max-h-[92dvh] w-full ${largura} flex-col overflow-hidden rounded-t-2xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-2xl`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3 sm:px-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--pp-text)] sm:text-base">{titulo}</h2>
            {subtitulo && <p className="mt-0.5 text-sm text-[var(--pp-text-muted)]">{subtitulo}</p>}
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]"
            aria-label="Fechar"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-4">{children}</div>
      </div>
    </div>
  );
}

/**
 * Incluir produtos na conta (ajuste de caixa).
 * Após comprovante: exige comanda do cliente para vincular a nova venda.
 * Com fidelidade ativa e cliente não identificado: pergunta se deseja pontuar.
 */
export function ModalIncluirProduto({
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
  const [comandaConferida, setComandaConferida] = useState(false); // saiu do campo/Enter: já pode mostrar o erro
  const [pendente, setPendente] = useState(null); // produto aguardando decisão de pontuar

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (products || [])
      .filter((p) => p.active !== false && p.disponivelHoje !== false)
      .filter((p) => !q || String(p.name || "").toLowerCase().includes(q) || String(p.category || "").toLowerCase().includes(q))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
  }, [products, busca]);

  const comandaNorm = normalizarComanda(comanda, prefixoLoja, { comandas: comandasRegistradas, lojaId });
  const situacaoCmd = situacaoComanda(comandaNorm, { comandas: comandasRegistradas, lojaId, prefixoLoja });
  const comandaOk = !exigeComanda || situacaoCmd.ok;
  const perguntaPontos = fidelidadeAtiva && !clienteIdentificado;
  const [quantidadePendente, setQuantidadePendente] = useState(1);

  function escolherProduto(p, quantidade = 1) {
    if (exigeComanda && !comandaOk) return;
    if (p?.operacao?.vendaPorPeso === true) {
      if (typeof onPesarProduto === "function") onPesarProduto(p, { comanda: comandaNorm });
      return;
    }
    if (perguntaPontos) {
      setPendente(p);
      setQuantidadePendente(quantidade);
      return;
    }
    onIncluir?.(p, { comanda: comandaNorm, pontuar: false, quantidade });
  }

  /**
   * Campo de produto (seção 3.4 da V3): `QTD*código ou nome` (ex.: "2*0401", "3*Burger")
   * lança a quantidade direto, sem precisar tocar no produto na lista. Só o "código" (id
   * interno do produto) ou o nome exato/parcial — este projeto não tem EAN cadastrado.
   */
  function tentarAtalhoQuantidade(valorDigitado) {
    const m = String(valorDigitado || "").trim().match(/^(\d+)\s*\*\s*(.+)$/);
    if (!m) return false;
    const qtd = Math.max(1, parseInt(m[1], 10) || 1);
    const alvo = m[2].trim().toLowerCase();
    if (!alvo) return false;
    const disponiveis = (products || []).filter((p) => p.active !== false && p.disponivelHoje !== false);
    const achado = disponiveis.find((p) => String(p.id) === alvo || String(p.name || "").toLowerCase() === alvo)
      || disponiveis.find((p) => String(p.name || "").toLowerCase().includes(alvo));
    if (!achado) return false;
    escolherProduto(achado, qtd);
    return true;
  }

  function confirmarComPontuar(querPontuar) {
    if (!pendente) return;
    const p = pendente;
    setPendente(null);
    onIncluir?.(p, { comanda: comandaNorm, pontuar: querPontuar, quantidade: quantidadePendente });
  }

  if (pendente) {
    return (
      <ModalShell titulo="Pontuar nesta compra?" subtitulo={pendente.name} onFechar={onFechar}>
        <p className="rounded-xl border border-[#BFE3CB] bg-[#F2FBF5] px-3 py-3 text-sm font-semibold text-[#1F7A3D]">
          Este produto pontua no programa de fidelidade. Deseja identificar o cliente para acumular pontos?
        </p>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={processando}
            onClick={() => confirmarComPontuar(true)}
            className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
          >
            Sim, identificar
          </button>
          <button
            type="button"
            disabled={processando}
            onClick={() => confirmarComPontuar(false)}
            className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)] disabled:opacity-60"
          >
            Continuar sem pontos
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      titulo={tituloPersonalizado || "Incluir produto"}
      subtitulo={subtituloPersonalizado || (exigeComanda ? "Nova venda vinculada à comanda do cliente" : "Ajuste de conta — sem ticket de cozinha")}
      onFechar={onFechar}
      largura="max-w-xl"
    >
      {exigeComanda && (
        <div className="mb-3 space-y-2">
          <p className="rounded-xl border border-[#F5DFA3] bg-[#FFFBEB] px-3 py-2.5 text-sm font-semibold text-[#012E46]">
            {avisoComandaPersonalizado || "Comprovante já emitido. Informe a comanda do cliente para vincular esta nova venda."}
          </p>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
              Comanda do cliente{prefixoLoja ? ` (${prefixoLoja}-…)` : ""}
            </span>
            <input
              value={comanda}
              onChange={(e) => { setComanda(e.target.value.toUpperCase().replace(/\s+/g, "")); setComandaConferida(false); }}
              onBlur={() => setComandaConferida(true)}
              onKeyDown={(e) => { if (e.key === "Enter") setComandaConferida(true); }}
              aria-invalid={comandaConferida && !!comanda && !situacaoCmd.ok}
              data-testid="modal-comanda-campo"
              placeholder={prefixoLoja ? `Número ou ${prefixoLoja}-000001` : "Número ou CMD-000001"}
              inputMode="text"
              autoFocus
              className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold uppercase tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm"
            />
          </label>
          {comanda && !situacaoCmd.ok && comandaConferida && situacaoCmd.texto && (
            <p className="text-xs font-semibold text-[var(--pp-danger)]" role="alert" data-testid="modal-comanda-erro">{situacaoCmd.texto}</p>
          )}
          {comanda && situacaoCmd.ok && (
            <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F7A3D]" data-testid="modal-comanda-ok">
              <BadgeCheck size={13} aria-hidden="true" /> {comandaNorm}{situacaoCmd.cadastrada ? " · Cadastrada" : ""}
            </p>
          )}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (tentarAtalhoQuantidade(busca)) setBusca("");
        }}
      >
        <label className={`relative mb-1 block ${exigeComanda && !comandaOk ? "pointer-events-none opacity-45" : ""}`}>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto… ou QTD*código (ex.: 2*0401)"
            disabled={exigeComanda && !comandaOk}
            data-testid="campo-produto-busca"
            className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-white py-2 pl-10 pr-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm disabled:cursor-not-allowed"
            autoFocus={!exigeComanda}
          />
        </label>
      </form>
      <p className="mb-3 px-1 text-[10px] text-[var(--pp-text-muted)]">
        Dica: digite <span className="font-mono font-semibold">QTD*código</span> (ex.: 2*{products[0]?.id ?? "0401"}) e Enter para lançar direto.
      </p>
      <ul className={`divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white ${exigeComanda && !comandaOk ? "pointer-events-none opacity-45" : ""}`}>
        {lista.map((p) => {
          const preco = p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={processando || (exigeComanda && !comandaOk)}
                onClick={() => escolherProduto(p)}
                className="flex min-h-14 w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left transition hover:bg-[#FFF7EF] active:bg-[var(--pp-primary-soft)] disabled:cursor-not-allowed"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                  {p.category && <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{p.category}</span>}
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(preco)}</span>
              </button>
            </li>
          );
        })}
        {lista.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-[var(--pp-text-muted)]">
            Nenhum produto encontrado.
          </li>
        )}
      </ul>
    </ModalShell>
  );
}

/** Incluir / trocar cliente e telefone no momento da compra. */
export function ModalCliente({ cliente = "", telefone = "", onSalvar, onFechar, salvando }) {
  const [nome, setNome] = useState(cliente || "");
  const [tel, setTel] = useState(telefone || "");

  function formatarTel(v) {
    const d = String(v || "").replace(/\D/g, "").slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  return (
    <ModalShell titulo="Cliente da compra" subtitulo="Inclua ou altere nome e telefone" onFechar={onFechar}>
      <label className="mb-3 block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Nome</span>
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Nome do cliente"
          className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm"
          autoFocus
        />
      </label>
      <label className="mb-4 block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Telefone</span>
        <input
          value={formatarTel(tel)}
          onChange={(e) => setTel(e.target.value.replace(/\D/g, "").slice(0, 11))}
          placeholder="(00) 00000-0000"
          inputMode="tel"
          className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 text-base font-semibold tabular-nums text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
          Cancelar
        </button>
        <button
          type="button"
          disabled={salvando || (!nome.trim() && !tel)}
          onClick={() => onSalvar?.({ customer: nome.trim(), clienteTelefone: tel.replace(/\D/g, "") })}
          className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
        >
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </ModalShell>
  );
}

/** Transferir todos os pedidos da conta para outra mesa. */
export function ModalTransferirMesa({ mesaAtual, mesas = [], mesasOcupadas = [], onConfirmar, onFechar, processando }) {
  const [destino, setDestino] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const opcoes = useMemo(() => {
    const ocup = new Set(mesasOcupadas.map((n) => Number(n)).filter(Boolean));
    const nAtual = numeroMesaDe(mesaAtual);
    return (mesas || [])
      .filter((m) => m.active !== false)
      .map((m) => Number(m.numero))
      .filter((n) => Number.isFinite(n) && n > 0 && n !== nAtual)
      .sort((a, b) => a - b)
      .map((n) => ({ n, ocupada: ocup.has(n), label: rotuloMesa(n) }));
  }, [mesas, mesasOcupadas, mesaAtual]);
  const destinoMeta = opcoes.find((o) => o.label === destino);

  if (confirmar && destino) {
    return (
      <ModalShell titulo="Confirmar transferência" subtitulo={`De ${mesaAtual || "—"} para ${destino}`} onFechar={onFechar}>
        {/* "De X para Y" já está no subtítulo: aqui só o efeito da transferência. */}
        <p className="rounded-lg border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-2 text-[13px] font-semibold text-[var(--pp-text-body)]">
          {destinoMeta?.ocupada ? "A mesa já está ocupada: as contas serão unificadas." : "Toda a conta será movida para a mesa livre."}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
            Voltar
          </button>
          <button
            type="button"
            disabled={processando}
            onClick={() => onConfirmar?.(destino)}
            className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
          >
            {processando ? "Transferindo…" : "Confirmar"}
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell titulo="Transferir mesa" subtitulo={`De ${mesaAtual || "—"} para ${destino || "…"}`} onFechar={onFechar}>
      <LegendaMesas temLivre={opcoes.some((o) => !o.ocupada)} temOcupada={opcoes.some((o) => o.ocupada)} />
      <div className="grid max-h-[50dvh] grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
        {opcoes.map(({ n, ocupada, label }) => {
          const meta = ocupada ? MESA_STATUS_META.ocupada : MESA_STATUS_META.livre;
          const on = destino === label;
          return (
            <button
              key={n}
              type="button"
              onClick={() => setDestino(label)}
              title={ocupada ? "Ocupada" : "Disponível"}
              aria-label={`Mesa ${String(n).padStart(2, "0")} — ${ocupada ? "ocupada" : "disponível"}`}
              className={`min-h-11 rounded-lg border px-1 text-[13px] font-semibold transition ${
                on
                  ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30"
                  : `${meta.border} ${meta.card} ${meta.texto}`
              }`}
            >
              {String(n).padStart(2, "0")}
            </button>
          );
        })}
        {opcoes.length === 0 && (
          <p className="col-span-full py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhuma mesa cadastrada para transferir.</p>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text-body)]">
          Cancelar
        </button>
        <button
          type="button"
          disabled={!destino || processando}
          onClick={() => setConfirmar(true)}
          className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
        >
          Transferir
        </button>
      </div>
    </ModalShell>
  );
}

/** "Mesa 05", "Mesa 05 e Mesa 09", "Mesa 05, Mesa 07 e Mesa 09". */
function listaDeMesas(nomes) {
  if (nomes.length <= 1) return nomes[0] || "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/**
 * Juntar mesas: a conta aberta na tela é a principal (fica) e o operador marca as outras
 * mesas ocupadas que quer trazer para ela. Cada pedido mantém o próprio cliente e a própria
 * comanda — só a mesa muda (mesma escrita da transferência). Mesa com pagamento parcial
 * aparece apagada e não pode ser marcada. Plano: docs/dev/juntar-mesas.md.
 *
 * candidatas: [{ key, mesa, total, comandas, bloqueio }] — `bloqueio` é o motivo (texto) ou null.
 */
export function ModalJuntarMesas({ mesaAtual, comandasAtuais = [], totalAtual = 0, candidatas = [], onConfirmar, onFechar, processando }) {
  const [marcadas, setMarcadas] = useState([]);
  const [confirmar, setConfirmar] = useState(false);
  const escolhidas = candidatas.filter((c) => marcadas.includes(c.key));
  const nomes = escolhidas.map((c) => c.mesa);
  const somaEscolhidas = escolhidas.reduce((s, c) => s + (Number(c.total) || 0), 0);
  const comandaDiferente = escolhidas.find((c) => (c.comandas || []).some((x) => x && !comandasAtuais.includes(x)));
  const primeiroBloqueio = candidatas.find((c) => c.bloqueio);

  function alternar(c) {
    if (c.bloqueio || processando) return;
    setMarcadas((cur) => (cur.includes(c.key) ? cur.filter((k) => k !== c.key) : [...cur, c.key]));
  }

  if (confirmar && escolhidas.length > 0) {
    return (
      <ModalShell titulo="Confirmar" subtitulo={`${listaDeMesas(nomes)} ${nomes.length > 1 ? "passam" : "passa"} para ${mesaAtual || "a mesa"}`} onFechar={onFechar}>
        <p className="rounded-lg border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-2 text-[13px] font-semibold text-[var(--pp-text-body)]">
          As contas viram uma só. Não dá para desfazer; para devolver itens, use Separar itens.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setConfirmar(false)} disabled={processando} className="min-h-11 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)] disabled:opacity-60">
            Voltar
          </button>
          <button
            type="button"
            disabled={processando}
            onClick={() => onConfirmar?.(marcadas)}
            data-testid="juntar-confirmar"
            className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
          >
            {processando ? "Juntando…" : "Confirmar"}
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell titulo="Juntar mesas" subtitulo={`À ${mesaAtual || "mesa"} · traga as ocupadas`} onFechar={onFechar}>
      <LegendaMesas temLivre={false} temOcupada />
      {candidatas.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--pp-text-muted)]">Não há outras mesas ocupadas.</p>
      ) : (
        <div className="grid max-h-[50dvh] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
          {candidatas.map((c) => {
            const on = marcadas.includes(c.key);
            const meta = MESA_STATUS_META.ocupada;
            const n = numeroMesaDe(c.mesa);
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => alternar(c)}
                disabled={!!c.bloqueio}
                aria-pressed={on}
                title={c.bloqueio || undefined}
                aria-label={`${c.mesa} — ${formatCurrency(c.total)}${c.bloqueio ? ` — ${c.bloqueio}` : ""}`}
                className={`min-h-12 rounded-lg border px-1 py-1 text-center transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  on
                    ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30"
                    : `${meta.border} ${meta.card} ${meta.texto}`
                }`}
              >
                <span className="block text-[13px] font-semibold">{n != null ? String(n).padStart(2, "0") : c.mesa}{on ? " ✓" : ""}</span>
                <span className="block text-[11px] font-semibold tabular-nums opacity-80">{formatCurrency(c.total)}</span>
              </button>
            );
          })}
        </div>
      )}
      {escolhidas.length > 0 && (
        <p className="mt-2 text-[13px] font-semibold text-[var(--pp-text-body)]" data-testid="juntar-resumo">
          {escolhidas.length} {escolhidas.length === 1 ? "mesa" : "mesas"} · + {formatCurrency(somaEscolhidas)} → conta fica {formatCurrency((Number(totalAtual) || 0) + somaEscolhidas)}
        </p>
      )}
      {comandaDiferente && (
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{comandaDiferente.mesa} tem outra comanda: ela continua no pedido.</p>
      )}
      {primeiroBloqueio && (
        <p className="mt-1 text-[12px] text-[var(--pp-text-muted)]">{primeiroBloqueio.mesa}: {primeiroBloqueio.bloqueio}</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text-body)]">
          Cancelar
        </button>
        <button
          type="button"
          disabled={escolhidas.length === 0 || processando}
          onClick={() => setConfirmar(true)}
          data-testid="juntar-continuar"
          className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
        >
          {escolhidas.length > 1 ? `Juntar ${escolhidas.length} mesas` : "Juntar"}
        </button>
      </div>
    </ModalShell>
  );
}

function LegendaMesas({ temLivre = true, temOcupada = true }) {
  // Só mostra o estado que existe na lista (sem "Ocupada" quando nenhuma mesa está ocupada).
  if (!temLivre && !temOcupada) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] font-semibold">
      {temLivre && (
        <span className="inline-flex items-center gap-1.5 text-[#1F7A3D]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2F9E52]" /> Disponível
        </span>
      )}
      {temOcupada && (
        <span className="inline-flex items-center gap-1.5 text-[#012E46]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#F38525]" /> Ocupada
        </span>
      )}
    </div>
  );
}

/**
 * Separar itens: move seleção para outra mesa (conta existente ou nova).
 * Regras: ao menos 1 item; não pode separar todos; destino obrigatório; confirmação.
 */
export function ModalSepararItens({
  itens = [],
  mesas = [],
  mesaAtual,
  mesasOcupadas = [],
  onConfirmar,
  onFechar,
  processando,
}) {
  const [sel, setSel] = useState(() => new Set());
  const [destino, setDestino] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState("");

  const destinos = useMemo(() => {
    const ocup = new Set(mesasOcupadas.map((n) => Number(n)).filter(Boolean));
    const nAtual = numeroMesaDe(mesaAtual);
    return (mesas || [])
      .filter((m) => m.active !== false)
      .map((m) => Number(m.numero))
      .filter((n) => Number.isFinite(n) && n > 0 && n !== nAtual)
      .sort((a, b) => a - b)
      .map((n) => ({ n, ocupada: ocup.has(n), label: rotuloMesa(n) }));
  }, [mesas, mesasOcupadas, mesaAtual]);

  function toggle(key) {
    setAviso("");
    setSel((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const escolhidos = itens.filter((it) => sel.has(it.key));
  const destinoMeta = destinos.find((d) => d.label === destino);

  function tentarAvancar() {
    if (!escolhidos.length) {
      setAviso("Selecione ao menos um produto para separar.");
      return;
    }
    if (escolhidos.length >= itens.length) {
      setAviso("Não é possível separar todos os itens. Use Transferir mesa para mover a conta inteira.");
      return;
    }
    if (!destino) {
      setAviso("Escolha a mesa destino.");
      return;
    }
    setConfirmar(true);
  }

  if (confirmar && destino) {
    return (
      <ModalShell titulo="Confirmar separação" subtitulo={`${escolhidos.length} item(ns) → ${destino}`} onFechar={onFechar}>
        <p className="rounded-xl border border-[#F7D9BB] bg-[#FFF7EF] px-3 py-3 text-sm font-semibold text-[var(--pp-text-body)]">
          Mover <strong className="text-[var(--pp-text)]">{escolhidos.length}</strong> produto(s) de{" "}
          <strong className="text-[var(--pp-text)]">{mesaAtual || "—"}</strong> para{" "}
          <strong className="text-[var(--pp-text)]">{destino}</strong>
          {destinoMeta?.ocupada ? " (mesa ocupada — os itens entram na conta aberta)." : " (mesa disponível — abre nova conta)."}
        </p>
        <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
          {escolhidos.map((it) => (
            <li key={it.key} className="flex justify-between gap-2 text-xs font-semibold text-[var(--pp-text)]">
              <span className="truncate">{it.quantity}x {it.name}</span>
              <span className="shrink-0 tabular-nums">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setConfirmar(false)} className="min-h-11 rounded-2xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text-body)]">
            Voltar
          </button>
          <button
            type="button"
            disabled={processando}
            onClick={() => onConfirmar?.({ destino, itens: escolhidos })}
            className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
          >
            {processando ? "Separando…" : "Confirmar"}
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell titulo="Separar itens" subtitulo="Mova produtos para outra mesa" onFechar={onFechar} largura="max-w-xl">
      <ul className="mb-3 max-h-[32dvh] divide-y divide-[var(--pp-border)] overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-white">
        {itens.map((it) => {
          const on = sel.has(it.key);
          return (
            <li key={it.key}>
              <button
                type="button"
                onClick={() => toggle(it.key)}
                aria-pressed={on}
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition ${
                  on ? "bg-[var(--pp-primary-soft)]" : "bg-white hover:bg-[#FFF7EF]"
                }`}
              >
                <span className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold ${on ? "bg-[var(--pp-primary)] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text)]"}`}>
                  {it.quantity}x
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--pp-text)]">{it.name}</span>
                <span className="text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency((Number(it.price) || 0) * (Number(it.quantity) || 0))}</span>
              </button>
            </li>
          );
        })}
        {itens.length === 0 && <li className="py-6 text-center text-sm text-[var(--pp-text-muted)]">Nenhum item para separar.</li>}
      </ul>

      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Mesa destino</p>
      <LegendaMesas />
      <div className="mb-3 grid max-h-36 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5">
        {destinos.map(({ n, ocupada, label }) => {
          const meta = ocupada ? MESA_STATUS_META.ocupada : MESA_STATUS_META.livre;
          const on = destino === label;
          return (
            <button
              key={label}
              type="button"
              onClick={() => { setDestino(label); setAviso(""); }}
              className={`min-h-12 rounded-xl border px-1 text-xs font-semibold ${
                on
                  ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] ring-2 ring-[var(--pp-primary)]/30"
                  : `${meta.border} ${meta.card} ${meta.texto}`
              }`}
            >
              {String(n).padStart(2, "0")}
              <span className="mt-0.5 block text-[9px] font-semibold opacity-90">{ocupada ? "Ocupada" : "Disponível"}</span>
            </button>
          );
        })}
      </div>

      {aviso && (
        <p className="mb-3 rounded-lg border border-[#F5DFA3] bg-[#FFFBEB] px-2.5 py-2 text-[11px] font-semibold text-[#012E46]">{aviso}</p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-2xl border border-[var(--pp-border)] bg-white text-sm font-semibold text-[var(--pp-text-body)]">
          Cancelar
        </button>
        <button
          type="button"
          disabled={processando}
          onClick={tentarAvancar}
          className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46] disabled:opacity-60"
        >
          Separar ({escolhidos.length})
        </button>
      </div>
    </ModalShell>
  );
}

/** Histórico de pedidos da mesa (abertos + pagos do dia). */
export function ModalHistoricoMesa({ mesa, pedidos = [], onFechar }) {
  return (
    <ModalShell titulo="Histórico da mesa" subtitulo={mesa || "—"} onFechar={onFechar} largura="max-w-xl">
      <ul className="space-y-2">
        {pedidos.map((o) => {
          const tot = (o.items || []).reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0);
          const pago = o.paymentStatus === "paid";
          return (
            <li key={o.id} className="rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--op-nav-accent)]">{rotuloNumeroPedido(o)}</span>
                <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                  pago ? "bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]" : "bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)]"
                }`}>
                  {pago ? "Pago" : o.status || "Aberto"}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-[var(--pp-text)]">{o.customer || "Cliente"} · {formatCurrency(tot)}</p>
              <p className="text-xs text-[var(--pp-text-muted)]">
                {(o.items || []).map((it) => `${it.quantity}x ${it.name}`).join(" · ") || "Sem itens"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">
                {o.createdAtISO ? new Date(o.createdAtISO).toLocaleString("pt-BR") : o.createdAt || "—"}
              </p>
            </li>
          );
        })}
        {pedidos.length === 0 && (
          <li className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-8 text-center text-sm text-[var(--pp-text-muted)]">
            Nenhum pedido encontrado para esta mesa hoje.
          </li>
        )}
      </ul>
    </ModalShell>
  );
}

/** Observações internas da conta (local) + obs. dos itens. */
export function ModalObservacoes({ mesa, obsItens = [], valorInicial = "", onSalvar, onFechar }) {
  const [texto, setTexto] = useState(valorInicial || "");
  return (
    <ModalShell titulo="Observações internas" subtitulo={mesa || "—"} onFechar={onFechar}>
      {obsItens.length > 0 && (
        <div className="mb-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Obs. dos itens</p>
          <ul className="space-y-1 text-xs font-semibold text-[var(--pp-text-body)]">
            {obsItens.map((o, i) => (
              <li key={i}>• {o}</li>
            ))}
          </ul>
        </div>
      )}
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        rows={4}
        placeholder="Nota interna da operação (visível só no caixa)…"
        className="mb-4 w-full resize-none rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-2.5 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)]"
      />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onFechar} className="min-h-11 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]">
          Cancelar
        </button>
        <button type="button" onClick={() => onSalvar?.(texto.trim())} className="btn-laranja min-h-11 rounded-xl text-sm font-semibold text-[#012E46]">
          Salvar
        </button>
      </div>
    </ModalShell>
  );
}

/** Controles de quantidade / remoção — compactos no desktop, confortáveis no toque. */
export function ControlesItem({ quantity, onMenos, onMais, onRemover, desabilitado, semQuantidade = false }) {
  return (
    <div className="mt-1.5 flex items-center gap-1">
      {/* Item pesado na balança: o peso não se altera à mão (só remove e pesa de novo). */}
      {!semQuantidade && (<>
      <button
        type="button"
        disabled={desabilitado}
        onClick={onMenos}
        className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] disabled:opacity-40 lg:h-7 lg:w-7"
        aria-label="Diminuir quantidade"
      >
        <Minus size={13} aria-hidden="true" />
      </button>
      <span className="min-w-5 text-center text-[11px] font-semibold tabular-nums text-[var(--pp-text)]">{quantity}</span>
      <button
        type="button"
        disabled={desabilitado}
        onClick={onMais}
        className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white text-[var(--pp-text)] disabled:opacity-40 lg:h-7 lg:w-7"
        aria-label="Aumentar quantidade"
      >
        <Plus size={13} aria-hidden="true" />
      </button>
      </>)}
      <button
        type="button"
        disabled={desabilitado}
        onClick={onRemover}
        className="ml-auto grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-danger)]/30 bg-[var(--pp-danger-soft)] text-[var(--pp-danger)] disabled:opacity-40 lg:h-7 lg:w-7"
        aria-label="Remover item"
      >
        <Trash2 size={13} aria-hidden="true" />
      </button>
    </div>
  );
}
