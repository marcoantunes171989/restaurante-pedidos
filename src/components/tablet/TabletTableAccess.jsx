import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, Loader2, CheckCircle2, AlertTriangle, LayoutGrid } from "lucide-react";
import EstablishmentShowcase from "./EstablishmentShowcase";
import TableSelectionCard from "./TableSelectionCard";
import { statusDaMesa } from "./tableStatusConfig";

// ── Constantes ────────────────────────────────────────────────
const FILTROS_DE_MESA = [
  { id: "todas", label: "Todas" },
  { id: "disponiveis", label: "Disponíveis" },
  { id: "ocupadas", label: "Ocupadas" },
  { id: "bloqueadas", label: "Em uso em outro aparelho" },
];
const LIMITE_MESAS_SEM_BUSCA = 8;
const ATRASO_CONFIGURANDO_MS = 450;
const ATRASO_SUCESSO_MS = 550;
const AREA_PADRAO = "Outras mesas";

const CLASSE_ALERTA_ERRO =
  "flex items-center justify-center gap-1.5 rounded-xl bg-[var(--client-error-soft)] px-3 py-2 text-xs font-semibold text-[var(--client-error)]";
const CLASSE_CAMPO_FOCO =
  "outline-none transition focus:border-[var(--client-primary)] focus:ring-[3px] focus:ring-[var(--client-focus-primary)]";

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

// Cada filtro aceita um status de mesa (todas = qualquer).
const STATUS_POR_FILTRO = {
  disponiveis: "available",
  ocupadas: "occupiedOrder",
  bloqueadas: "occupiedDevice",
};
const SEM_ERRO = "";
const passaNoFiltro = (filtro, status) => filtro === "todas" || status === STATUS_POR_FILTRO[filtro];
// "mesa_em_uso" é o pré-check local (mesasComStatus); "mesa_em_uso_outro_dispositivo"
// é a mesma condição detectada no servidor (migration 125: advisory lock +
// checagem de conflito) quando o pré-check local perdeu a corrida.
function mensagemErroMesa(erro) {
  const mensagem = erro?.message || "";
  if (mensagem === "device_loja_conflito") {
    // Migration 125: o aparelho pertence a outra empresa e nunca é "tomado".
    return "Este aparelho já está registrado em outra empresa. Para usá-lo aqui, um administrador precisa remover o aparelho em Controle de Versões › Aparelhos; depois abra o tablet de novo.";
  }
  const mesaTomada = mensagem === "mesa_em_uso" || mensagem === "mesa_em_uso_outro_dispositivo";
  if (mesaTomada) return "Esta mesa acabou de ser vinculada a outro dispositivo. Escolha outra mesa.";
  return "Não foi possível configurar este tablet agora. Tente novamente.";
}

// Agrupa as mesas visíveis por área (localização), na ordem em que aparecem.
function agruparPorArea(visiveis, temAreas) {
  if (!temAreas) return [{ area: null, itens: visiveis }];
  const ordem = [];
  const porArea = {};
  visiveis.forEach((item) => {
    const chave = item.mesa.localizacao || AREA_PADRAO;
    if (!porArea[chave]) {
      porArea[chave] = [];
      ordem.push(chave);
    }
    porArea[chave].push(item);
  });
  return ordem.map((area) => ({ area, itens: porArea[area] }));
}

// ── Peças visuais ─────────────────────────────────────────────
function ConfirmacaoMesaOcupada({ mesa, onVoltar, onContinuar }) {
  const numeroFmt = String(mesa.numero).padStart(2, "0");
  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-[rgba(33,24,20,0.32)] p-4" style={{ backdropFilter: "blur(2px)" }} onClick={onVoltar}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-mesa-ocupada-titulo"
        aria-describedby="confirm-mesa-ocupada-desc"
        className="w-full max-w-sm rounded-3xl border border-[var(--client-border)] bg-[var(--client-surface)] p-5 text-center shadow-[var(--client-shadow-floating)]"
        onClick={(evento) => evento.stopPropagation()}
      >
        <p id="confirm-mesa-ocupada-titulo" className="text-base font-semibold text-[var(--client-text-primary)]">Esta mesa já está em atendimento</p>
        <p id="confirm-mesa-ocupada-desc" className="mt-2 text-sm leading-relaxed text-[var(--client-text-secondary)]">A Mesa Nº {numeroFmt} possui pedidos ou uma conta em andamento. Deseja utilizar este tablet nesta mesma mesa?</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onVoltar} className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface)] text-sm font-semibold text-[var(--client-text-secondary)] transition hover:bg-[var(--client-surface-secondary)]">
            Escolher outra mesa
          </button>
          <button type="button" onClick={onContinuar} className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl btn-laranja bg-[var(--client-primary-hover)] text-sm font-semibold text-[var(--client-info)] transition hover:bg-[var(--client-primary)]">
            Continuar na Mesa Nº {numeroFmt}
          </button>
        </div>
      </div>
    </div>
  );
}

function MensagemDeErro({ erro, className = "" }) {
  return (
    <p role="alert" className={`${className} ${CLASSE_ALERTA_ERRO}`.trim()}>
      <AlertTriangle aria-hidden="true" size={14} /> {erro}
    </p>
  );
}

// Sem mesas cadastradas: o operador digita o número da mesa deste tablet.
function EntradaManualDeMesa({ mesaManual, setMesaManual, enviando, sucesso, erro, aoConfirmar }) {
  const invalida = !(Number(mesaManual) > 0);
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--client-text-secondary)]">Nenhuma mesa cadastrada. Informe o número da mesa deste tablet:</p>
      <input
        aria-label="Número da mesa"
        autoFocus
        type="tel"
        inputMode="numeric"
        value={mesaManual}
        disabled={enviando || sucesso}
        onChange={(evento) => setMesaManual(evento.target.value.replace(/\D/g, "").slice(0, 3))}
        onKeyDown={(eventovento) => { if (eventovento.key === "Enter") aoConfirmar(); }}
        placeholder="Nº da mesa"
        className={`w-full rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface)] px-4 py-3 text-center text-lg font-semibold text-[var(--client-text-primary)] ${CLASSE_CAMPO_FOCO} placeholder:font-normal placeholder:text-[var(--client-text-muted)] disabled:opacity-60`}
      />
      {erro && <MensagemDeErro erro={erro} />}
      <button
        onClick={aoConfirmar}
        disabled={invalida || enviando || sucesso}
        type="button"
        aria-busy={enviando}
        className="flex w-full items-center justify-center gap-2 rounded-2xl btn-laranja bg-[var(--client-primary-hover)] py-3.5 text-sm font-semibold text-[var(--client-info)] transition active:scale-95 hover:bg-[var(--client-primary)] disabled:opacity-40"
      >
        {enviando ? <Loader2 aria-hidden="true" size={17} className="animate-spin" /> : null}
        {sucesso ? "Tablet configurado com sucesso" : enviando ? "Configurando tablet…" : "Confirmar mesa"}
      </button>
    </div>
  );
}

function LegendaDosEstados() {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold">
      <span className="flex items-center gap-1.5 text-[var(--client-success)]"><span className="h-2.5 w-2.5 rounded-full bg-[var(--client-success)]" aria-hidden="true" /> Disponível</span>
      <span className="flex items-center gap-1.5 text-[var(--client-warning)]"><span className="h-2.5 w-2.5 rounded-full bg-[var(--client-warning)]" aria-hidden="true" /> Ocupada</span>
      <span className="flex items-center gap-1.5 text-[var(--client-error)]"><span className="h-2.5 w-2.5 rounded-full bg-[var(--client-error)]" aria-hidden="true" /> Em uso em outro dispositivo</span>
      <span className="flex items-center gap-1.5 text-[var(--client-primary-active)]"><span className="h-2.5 w-2.5 rounded-full bg-[var(--client-primary-hover)]" aria-hidden="true" /> Selecionada</span>
    </div>
  );
}

function BuscaEFiltros({ busca, setBusca, filtro, setFiltro }) {
  return (
    <div className="mb-4 space-y-2.5">
      <div className="relative">
        <Search aria-hidden="true" size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--client-text-muted)]" />
        <input aria-label="Buscar mesa ou área"
          value={busca}
          onChange={(evento) => setBusca(evento.target.value)}
          placeholder="Buscar mesa ou área..."
          className={`w-full rounded-xl border border-[var(--client-border)] bg-[var(--client-surface)] py-2.5 pl-10 pr-3 text-sm text-[var(--client-text-primary)] ${CLASSE_CAMPO_FOCO} placeholder:text-[var(--client-text-muted)]`}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {FILTROS_DE_MESA.map((f) => {
          const ativo = filtro === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltro(f.id)}
              aria-pressed={ativo}
              className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition ${ativo ? "border-[var(--client-primary)] bg-[var(--client-primary-soft)] text-[var(--client-primary-active)]" : "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] hover:bg-[var(--client-surface-secondary)]"}`}
            >
              {f.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function GradeDeMesas({ grupos, selecionada, aoSelecionar }) {
  return (
    <div className="space-y-5">
      {grupos.map((grupo) => (
        <div key={grupo.area ?? "todas"}>
          {grupo.area && (
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--client-text-muted)]">
              {grupo.area} · {grupo.itens.length} {grupo.itens.length === 1 ? "mesa" : "mesas"}
            </p>
          )}
          <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))" }}>
            {grupo.itens.map(({ mesa, status }) => (
              <TableSelectionCard
                key={mesa.id}
                mesa={mesa}
                status={selecionada?.id === mesa.id && status !== "current" ? "current" : status}
                onSelect={() => aoSelecionar(mesa, status)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function RodapeDeConfirmacao({ selecionada, sucesso, erro, enviando, textoBotao, aoConfirmar }) {
  const classeBotao = sucesso
    ? "bg-[var(--client-success)] text-white"
    : (!selecionada || enviando)
      ? "bg-[var(--client-disabled-background)] text-[var(--client-disabled-text)]"
      : "btn-laranja bg-[var(--client-primary-hover)] text-[var(--client-info)] hover:bg-[var(--client-primary)]";
  return (
    <div className="shrink-0 border-t border-[var(--client-border)] px-5 py-4 sm:px-6" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
      {selecionada && !sucesso && (
        <p className="mb-2 text-center text-xs font-semibold text-[var(--client-text-secondary)]">
          Mesa selecionada: Nº {String(selecionada.numero).padStart(2, "0")}{selecionada.localizacao ? ` · ${selecionada.localizacao}` : ""}
        </p>
      )}
      {erro && <MensagemDeErro erro={erro} className="mb-2" />}
      <button
        type="button"
        onClick={() => aoConfirmar(selecionada)}
        disabled={!selecionada || enviando || sucesso}
        aria-busy={enviando}
        className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition active:scale-[0.98] ${classeBotao}`}
      >
        {enviando && <Loader2 aria-hidden="true" size={17} className="animate-spin" />}
        {sucesso && <CheckCircle2 aria-hidden="true" size={17} />}
        {textoBotao}
      </button>
    </div>
  );
}

/**
 * Tela completa de acesso do tablet: vitrine do estabelecimento + painel de
 * seleção de mesa. Quem chama decide o que é "ocupada por dispositivo"
 * (heartbeat real) e "ocupada por pedido em aberto" (dados reais de
 * `orders`); aqui só se apresenta e coleta a escolha via `onConfirmar`.
 */
export default function TabletTableAccess({
  lojaInfo, mesas = [], mesasOcupadasPorDispositivo, mesasComPedidoAberto,
  tableNumber, podeFechar = false, onFechar, onConfirmar,
  produtosDestaque = [], mesaManual = "", setMesaManual,
}) {
  const [selecionada, setSelecionada] = useState(null);
  const [confirmandoOcupada, setConfirmandoOcupada] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const enviandoRef = useRef(false);

  const mesasComStatus = useMemo(() => [...mesas]
    .sort((a, b) => Number(a.numero) - Number(b.numero))
    .map((mesa) => ({
      mesa,
      status: statusDaMesa({
        numero: mesa.numero,
        tableNumberAtual: tableNumber,
        ocupadaPorDispositivo: mesasOcupadasPorDispositivo.has(String(mesa.numero)),
        temPedidoAberto: mesasComPedidoAberto.has(String(mesa.numero)),
      }),
    })), [mesas, tableNumber, mesasOcupadasPorDispositivo, mesasComPedidoAberto]);

  const buscaNormalizada = busca.trim().toLowerCase();
  const passaNaBusca = (mesa) => !buscaNormalizada
    || String(mesa.numero).includes(buscaNormalizada)
    || (mesa.nome || "").toLowerCase().includes(buscaNormalizada)
    || (mesa.localizacao || "").toLowerCase().includes(buscaNormalizada);

  const visiveis = mesasComStatus.filter(({ mesa, status }) => passaNoFiltro(filtro, status) && passaNaBusca(mesa));
  const temAreas = mesas.some((m) => m.localizacao);
  const grupos = useMemo(() => agruparPorArea(visiveis, temAreas), [visiveis, temAreas]);

  function selecionarMesa(mesa, status) {
    setErro("");
    if (status === "occupiedDevice") return; // defensivo: o card já vem desabilitado
    if (status === "occupiedOrder") { setConfirmandoOcupada(mesa); return; }
    setSelecionada(mesa);
  }

  // Revalida em tempo real: se a mesa selecionada (ainda não confirmada) for
  // assumida por outro dispositivo enquanto o usuário decide, avisa e limpa a
  // seleção. `mesas`, `dispositivos` e `orders` já chegam ao vivo pelo
  // realtime existente; não é uma consulta nova.
  useEffect(() => {
    if (!selecionada || enviando || sucesso) return;
    const atual = mesasComStatus.find((item) => item.mesa.id === selecionada.id);
    if (atual && atual.status === "occupiedDevice") {
      queueMicrotask(() => {
        setSelecionada(null);
        setErro("A situação desta mesa foi alterada. Confira as informações antes de continuar.");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesasComStatus]);

  async function confirmar(mesaAlvo) {
    if (!mesaAlvo || enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setErro("");
    await esperar(ATRASO_CONFIGURANDO_MS);
    try {
      // Revalida contra o estado ATUAL (não o do clique): impede conflito entre
      // mesas/dispositivos quando a tela ficou aberta um tempo sem revalidar.
      const atual = mesasComStatus.find((item) => item.mesa.id === mesaAlvo.id);
      if (atual?.status === "occupiedDevice") throw new Error("mesa_em_uso");
      await onConfirmar(mesaAlvo.numero);
      setSucesso(true);
      await esperar(ATRASO_SUCESSO_MS);
    } catch (evento) {
      setSelecionada(null);
      setErro(mensagemErroMesa(evento));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }
  async function confirmarManual() {
    if (!(Number(mesaManual) > 0) || enviandoRef.current) { return; }
    enviandoRef.current = true;
    setErro(SEM_ERRO);
    setEnviando(true);
    try {
      const mesaDigitada = mesaManual;
      await onConfirmar(mesaDigitada);
      setSucesso(true);
      await esperar(ATRASO_SUCESSO_MS);
    } catch (evento) {
      setErro(mensagemErroMesa(evento));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  function confirmarMesaOcupada() {
    const mesa = confirmandoOcupada;
    setConfirmandoOcupada(null);
    setSelecionada(mesa);
    confirmar(mesa);
  }

  const mostrarBuscaFiltro = mesas.length > LIMITE_MESAS_SEM_BUSCA;
  const semMesasCadastradas = mesas.length === 0;
  const semResultado = !semMesasCadastradas && grupos.every((g) => g.itens.length === 0);

  const textoBotao = sucesso ? "Tablet configurado com sucesso"
    : enviando ? "Configurando tablet…"
    : selecionada ? `Usar este tablet na Mesa Nº ${String(selecionada.numero).padStart(2, "0")}`
    : "Selecione uma mesa para continuar";

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-[var(--client-background)] lg:flex-row" style={{ minHeight: "100dvh" }}>
      {/* Vitrine do estabelecimento: ~52% em telas largas, compacta no topo em retrato/celular */}
      <div className="shrink-0 p-3 pb-0 sm:p-4 sm:pb-0 lg:h-full lg:w-[52%] lg:p-5">
        <div className="h-[38dvh] min-h-[200px] lg:h-full">
          <EstablishmentShowcase lojaInfo={lojaInfo} produtosDestaque={produtosDestaque} />
        </div>
      </div>

      {/* Painel de seleção da mesa: ~48% em telas largas */}
      <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-4 lg:h-full lg:w-[48%] lg:p-5">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-[var(--client-border)] bg-[var(--client-surface)] shadow-[var(--client-shadow-md)]">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--client-border)] px-5 py-4 sm:px-6">
            <div className="flex items-start gap-2.5">
              <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--client-primary-soft)] text-[var(--client-primary-active)]"><LayoutGrid size={17} /></span>
              <div>
                <h2 className="text-lg font-semibold leading-tight text-[var(--client-text-primary)]">Selecione a mesa deste tablet</h2>
                <p className="mt-0.5 text-xs leading-5 text-[var(--client-text-secondary)]">Escolha a mesa em que este dispositivo será utilizado neste atendimento.</p>
              </div>
            </div>
            {podeFechar && (
              <button onClick={onFechar} type="button" aria-label="Fechar seleção de mesa" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] transition hover:bg-[var(--client-surface-secondary)]">
                <X aria-hidden="true" size={16} />
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {semMesasCadastradas ? (
              <EntradaManualDeMesa
                mesaManual={mesaManual}
                setMesaManual={setMesaManual}
                enviando={enviando}
                sucesso={sucesso}
                erro={erro}
                aoConfirmar={confirmarManual}
              />
            ) : (
              <>
                <LegendaDosEstados />
                {mostrarBuscaFiltro && <BuscaEFiltros busca={busca} setBusca={setBusca} filtro={filtro} setFiltro={setFiltro} />}
                {semResultado ? (
                  <p className="py-8 text-center text-sm text-[var(--client-text-secondary)]">Nenhuma mesa encontrada para esta busca.</p>
                ) : (
                  <GradeDeMesas grupos={grupos} selecionada={selecionada} aoSelecionar={selecionarMesa} />
                )}
              </>
            )}
          </div>

          {!semMesasCadastradas && (
            <RodapeDeConfirmacao
              selecionada={selecionada}
              sucesso={sucesso}
              erro={erro}
              enviando={enviando}
              textoBotao={textoBotao}
              aoConfirmar={confirmar}
            />
          )}
        </div>
      </div>

      {confirmandoOcupada && (
        <ConfirmacaoMesaOcupada mesa={confirmandoOcupada} onVoltar={() => setConfirmandoOcupada(null)} onContinuar={confirmarMesaOcupada} />
      )}
    </div>
  );
}
