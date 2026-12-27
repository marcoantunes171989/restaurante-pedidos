import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Globe, Pencil, RefreshCw, Search, Smartphone, Trash2 } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, PrimeModal, PrimeButton, BotaoIcone } from "../../components/Prime";
import { IconVersoes } from "../../components/PrimeIcons";
import { fetchDispositivos, escutarDispositivos, renomearDispositivo, removerDispositivo } from "../../lib/supabase";
import { tempoRelativo } from "../../lib/tempoRelativo.js";
import { CarregandoTexto } from "../../components/Estados.jsx";

const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const ROTULO = "text-xs font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const CAMPO = "min-h-11 rounded-xl border border-[var(--pp-border)] bg-white text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40";

const POR_PAGINA = 20;
const versaoInstalada = (typeof __APP_VERSION__ !== "undefined") ? __APP_VERSION__ : "local";

function dataHora(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Versão LIBERADA (a publicada) — lida do sw.js, como o aviso de atualização.
function useVersaoLiberada() {
  const [versao, setVersao] = useState(versaoInstalada);
  useEffect(() => {
    let vivo = true;
    fetch("/sw.js", { cache: "no-store" }).then((r) => r.text()).then((t) => {
      const m = t.match(/APP_VERSION\s*=\s*"([^"]+)"/);
      if (vivo && m && m[1] !== "__APP_VERSION__") setVersao(m[1]);
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return versao;
}

function Aparelho({ d, liberada, empresa, onRemover }) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const emDia = d.versao === liberada;
  const Icone = d.standalone ? Smartphone : Globe;

  async function salvar() {
    setSalvando(true); setErro("");
    try { await renomearDispositivo(d.deviceId, nome.trim()); setEditando(false); }
    catch (err) { setErro(err?.message || "Não foi possível salvar o nome agora."); }
    finally { setSalvando(false); }
  }

  return (
    <li data-testid="aparelho-linha" className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true">
          <Icone size={18} />
        </span>
        <div className="min-w-0 flex-1">
          {editando ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input autoFocus aria-label="Nome do aparelho" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Tablet Mesa 1"
                onKeyDown={(e) => { if (e.key === "Enter") salvar(); if (e.key === "Escape") setEditando(false); }}
                className={`${CAMPO} min-w-0 flex-1 px-3`} />
              <div className="flex flex-wrap gap-2">
                <PrimeButton className="flex-1" onClick={salvar} carregando={salvando}>{salvando ? "Salvando…" : "Salvar"}</PrimeButton>
                <PrimeButton variante="ghost" className="flex-1" onClick={() => setEditando(false)} disabled={salvando}>Cancelar</PrimeButton>
              </div>
            </div>
          ) : (
            <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{d.nome || "Aparelho sem nome"}</p>
          )}
          {erro && <p role="alert" className="mt-1 text-xs font-semibold text-[#C81E4A]">{erro}</p>}
          <p className="break-words text-xs text-[var(--pp-text-muted)]">
            {d.userEmail || "Usuário não identificado"} · {d.standalone ? "App instalado" : "Navegador"} · {empresa}
          </p>
          <p className="text-xs text-[var(--pp-text-muted)]">Visto {tempoRelativo(d.ultimaAtividade)} · {dataHora(d.ultimaAtividade)}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2">
        <div className="mr-auto text-left sm:mr-1 sm:text-right">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${emDia ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420]" : "bg-[rgba(243,133,37,0.12)] text-[#012E46]"}`}>
            {emDia ? "Atualizado" : "Desatualizado"}
          </span>
          <p className="mt-0.5 font-mono text-xs text-[var(--pp-text-muted)]">{d.versao || "—"}</p>
        </div>
        <BotaoIcone aria-label={`Renomear ${d.nome || "aparelho sem nome"}`} title="Renomear" disabled={editando}
          onClick={() => { setNome(d.nome || ""); setErro(""); setEditando(true); }}
          >
          <Pencil size={16} aria-hidden="true" />
        </BotaoIcone>
        <BotaoIcone aria-label={`Remover ${d.nome || "aparelho sem nome"}`} title="Remover registro deste aparelho" onClick={() => onRemover(d)}
          perigo>
          <Trash2 size={16} aria-hidden="true" />
        </BotaoIcone>
      </div>
    </li>
  );
}

function ConfirmarRemocao({ aparelho, onFechar }) {
  const [removendo, setRemovendo] = useState(false);
  const [erro, setErro] = useState("");
  async function confirmar() {
    setRemovendo(true); setErro("");
    try { await removerDispositivo(aparelho.deviceId); onFechar(); }
    catch (err) { setErro(err?.message || "Não foi possível remover agora."); setRemovendo(false); }
  }
  return (
    <PrimeModal titulo="Remover aparelho?" maxWidth="max-w-sm" onFechar={removendo ? undefined : onFechar}
      footer={(
        <>
          <PrimeButton variante="ghost" onClick={onFechar} disabled={removendo}>Cancelar</PrimeButton>
          <PrimeButton data-testid="aparelho-remover-confirmar" onClick={confirmar} carregando={removendo}
            variante="danger">
            {removendo ? "Removendo…" : "Remover"}
          </PrimeButton>
        </>
      )}>
      <p className="text-sm leading-6 text-[var(--pp-text-body)]">
        Remover o registro de <b className="text-[var(--pp-text)]">{aparelho.nome || "aparelho sem nome"}</b>? Ele volta a aparecer quando o app for aberto nele.
      </p>
      {erro && <p role="alert" className="mt-3 rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-xs font-semibold text-[#C81E4A]">{erro}</p>}
    </PrimeModal>
  );
}

export default function VersoesAdmin({ lojas = [], lojaFiltro = null }) {
  const [dispositivos, setDispositivos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [remover, setRemover] = useState(null);
  const [pagina, setPagina] = useState(1);
  const liberada = useVersaoLiberada();
  const nomeLoja = (id) => lojas.find((l) => l.id === id)?.nome || "—";

  // Carrega os aparelhos e recarrega de tempos em tempos (a tabela é fechada a clientes; sem Realtime).
  useEffect(() => {
    let vivo = true;
    fetchDispositivos()
      .then((d) => { if (vivo) { setDispositivos(d); setCarregando(false); } })
      .catch(() => { if (vivo) setCarregando(false); });
    const parar = escutarDispositivos((d) => { if (vivo) setDispositivos(d); });
    return () => { vivo = false; parar?.(); };
  }, []);

  async function atualizarAgora() {
    setAtualizando(true);
    try { setDispositivos(await fetchDispositivos()); }
    catch { /* mantém a lista atual; a próxima recarga tenta de novo */ }
    finally { setAtualizando(false); }
  }

  const daLoja = lojaFiltro == null ? dispositivos : dispositivos.filter((d) => d.lojaId === lojaFiltro);
  const atualizados = daLoja.filter((d) => d.versao === liberada).length;
  const filtros = [
    ["todos", "Todos", daLoja.length],
    ["desatualizados", "Desatualizados", daLoja.length - atualizados],
    ["atualizados", "Atualizados", atualizados],
  ];
  const termo = busca.trim().toLowerCase();
  const lista = daLoja
    .filter((d) => filtro === "todos" || (d.versao === liberada) === (filtro === "atualizados"))
    .filter((d) => !termo || `${d.nome || ""} ${d.userEmail || ""} ${nomeLoja(d.lojaId)}`.toLowerCase().includes(termo));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const visiveis = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconVersoes />}
        titulo="Controle de Versões"
        descricao="Veja se cada computador, tablet e celular está na versão publicada."
        acao={(
          <PrimeButton variante="ghost" onClick={atualizarAgora} disabled={atualizando}>
            <RefreshCw size={15} aria-hidden="true" className={atualizando ? "animate-spin" : ""} />Atualizar lista
          </PrimeButton>
        )}
      />

      <section className={`${CARTAO} grid gap-4 sm:grid-cols-3`} data-testid="versoes-resumo">
        <div>
          <p className={ROTULO}>Versão liberada</p>
          <p className="mt-1 font-mono text-xl font-semibold text-[#012E46]">{liberada}</p>
        </div>
        <div>
          <p className={ROTULO}>Aparelhos atualizados</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#012E46]">{atualizados} de {daLoja.length}</p>
        </div>
        <div>
          <p className={ROTULO}>Desatualizados</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${daLoja.length - atualizados ? "text-[#012E46]" : "text-[#012E46]"}`}>{daLoja.length - atualizados}</p>
        </div>
      </section>

      <section className={CARTAO}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar aparelhos">
            {filtros.map(([id, rotulo, total]) => (
              <FilterChip key={id} size="sm" label={`${rotulo} (${total})`} selected={filtro === id} onClick={() => { setFiltro(id); setPagina(1); }} />
            ))}
          </div>
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} aria-label="Buscar aparelho" placeholder="Buscar por nome, e-mail ou empresa"
              className={`${CAMPO} w-full pl-10 pr-3`} />
          </div>
        </div>

        <div className="mt-3">
          {carregando && <CarregandoTexto rotulo="Carregando aparelhos…" />}
          {!carregando && lista.length === 0 && (
            <EmptyState icone={<IconVersoes />}
              titulo={daLoja.length ? "Nenhum aparelho encontrado." : "Nenhum aparelho registrado ainda."}
              dica={daLoja.length ? "Mude o filtro ou a busca." : "Ao abrir o app em um aparelho, ele aparece aqui."} />
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {visiveis.map((d) => <Aparelho key={d.deviceId} d={d} liberada={liberada} empresa={nomeLoja(d.lojaId)} onRemover={setRemover} />)}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <PrimeButton variante="ghost" disabled={atual === 1} onClick={() => setPagina(atual - 1)}>
                <ChevronLeft size={15} aria-hidden="true" />Anterior
              </PrimeButton>
              <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="versoes-pagina">Página {atual} de {paginas} · {lista.length} aparelhos</p>
              <PrimeButton variante="ghost" disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>
                Próxima<ChevronRight size={15} aria-hidden="true" />
              </PrimeButton>
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-[var(--pp-text-muted)]">A versão nova entra no próximo carregamento do app. Dê nome aos aparelhos para achá-los rápido.</p>
      </section>

      {remover && <ConfirmarRemocao aparelho={remover} onFechar={() => setRemover(null)} />}
    </main>
  );
}
