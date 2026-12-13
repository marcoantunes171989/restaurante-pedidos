import { useState } from "react";
import { ChevronLeft, ChevronRight, History, Lock, Search, Unlock } from "lucide-react";
import { PageHeader, EmptyState, FilterChip } from "../../components/Prime";
import { IconLicencas } from "../../components/PrimeIcons";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import { formatarDataBR } from "../../lib/formatarDataBR.js";
import { diasAte } from "../../lib/periodos.js";
import { fetchLicencaHistorico } from "../../lib/supabase";

const POR_PAGINA = 20;
const DIAS_AVISO = 7;

const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";
const BTN_PRIMARIO = `${BTN} border-[#012E46] bg-[#012E46] text-white hover:border-[#0B4561] hover:bg-[#0B4561]`;
const BTN_SECUNDARIO = `${BTN} border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]`;
const BTN_PERIGO = `${BTN} border-[rgba(200,30,74,0.3)] bg-white text-[#C81E4A] hover:border-[#C81E4A]`;
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

const SELO = {
  ok: "bg-[#5E8C31]/10 text-[#3F6420]",
  alerta: "bg-[rgba(243,133,37,0.12)] text-[#F38525]",
  erro: "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]",
  neutro: "bg-[#012E46]/[0.07] text-[#012E46]",
};
const Selo = ({ tom = "neutro", children }) => <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${SELO[tom]}`}>{children}</span>;

const ACOES = { suspensa: ["Suspensa", "erro"], liberada: ["Liberada", "ok"], renovada: ["Validade alterada", "neutro"] };

const dataHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
// O motivo das renovações é gravado com a data no formato do banco.
const motivoLegivel = (motivo) => String(motivo).replace(/\d{4}-\d{2}-\d{2}/g, formatarDataBR);

const suspensa = (l) => l.licencaBloqueada === true;
// Dias até vencer; null quando a empresa não tem validade ou já está suspensa.
const diasDe = (l) => (l.licencaValidade && !suspensa(l) ? diasAte(l.licencaValidade) : null);
const vencida = (l) => { const d = diasDe(l); return d !== null && d < 0; };
const vencendo = (l) => { const d = diasDe(l); return d !== null && d >= 0 && d <= DIAS_AVISO; };

const textoVencendo = (dias) => (dias === 0 ? "Vence hoje" : `Vence em ${dias} dia${dias === 1 ? "" : "s"}`);

export default function LicencasAdmin({ lojas = [], usuarios = [], setLicencaEmpresa, setValidadeLicenca }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const [pagina, setPagina] = useState(1);
  const [confirmar, setConfirmar] = useState(null); // { loja, bloquear }
  const [rascunhos, setRascunhos] = useState({}); // loja.id → validade digitada e ainda não salva
  const [salvando, setSalvando] = useState(null);
  const [aberto, setAberto] = useState(null); // loja.id com o histórico visível
  const [historico, setHistorico] = useState({ status: "carregando", itens: [] });

  const qtdUsuarios = (id) => usuarios.filter((u) => u.lojaId === id && !u.superAdmin).length;

  const passa = { todas: () => true, liberadas: (l) => !suspensa(l), suspensas: suspensa, vencendo, vencidas: vencida };
  const filtros = [["todas", "Todas"], ["liberadas", "Liberadas"], ["suspensas", "Suspensas"], ["vencendo", `Vencem em ${DIAS_AVISO} dias`], ["vencidas", "Vencidas"]];

  const termo = busca.trim().toLowerCase();
  const lista = lojas.filter(passa[filtro]).filter((l) => !termo || `${l.nome} ${l.prefixo}`.toLowerCase().includes(termo));
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  const visiveis = lista.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA);

  async function carregarHistorico(id) {
    setHistorico({ status: "carregando", itens: [] });
    try {
      setHistorico({ status: "ok", itens: await fetchLicencaHistorico(id) });
    } catch {
      setHistorico({ status: "erro", itens: [] });
    }
  }

  function alternarHistorico(id) {
    if (aberto === id) { setAberto(null); return; }
    setAberto(id);
    carregarHistorico(id);
  }

  const esquecerRascunho = (id) => setRascunhos((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== String(id))));

  // A data só é gravada no botão: digitar o ano passa por datas incompletas, e cada gravação vai para o histórico.
  async function salvarValidade(id) {
    setSalvando(id);
    try {
      await setValidadeLicenca(id, rascunhos[id]);
      esquecerRascunho(id);
      if (aberto === id) await carregarHistorico(id);
    } finally {
      setSalvando(null);
    }
  }

  async function mudarLicenca({ loja, bloquear }, motivo) {
    await setLicencaEmpresa(loja.id, bloquear, motivo);
    if (aberto === loja.id) await carregarHistorico(loja.id);
  }

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconLicencas />}
        titulo="Licenças de Uso"
        descricao="Validade, liberação e suspensão de acesso de cada empresa. Suspender bloqueia o acesso sem apagar cadastros; a data de validade apenas avisa e não bloqueia sozinha."
      />

      <section className={CARTAO}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar licenças">
          {filtros.map(([id, rotulo]) => (
            <FilterChip key={id} size="sm" label={`${rotulo} (${lojas.filter(passa[id]).length})`} selected={filtro === id} onClick={() => { setFiltro(id); setPagina(1); }} />
          ))}
        </div>
        <div className="relative mt-3">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} aria-label="Buscar empresa" placeholder="Buscar por nome ou prefixo"
            className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
        </div>

        <div className="mt-3">
          {lista.length === 0 && (
            <EmptyState icone={<IconLicencas />} titulo="Nenhuma empresa encontrada." dica="Mude o filtro ou a busca." />
          )}
          {lista.length > 0 && (
            <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
              {visiveis.map((l) => {
                const bloqueada = suspensa(l);
                const dias = diasDe(l);
                const validade = rascunhos[l.id] ?? (l.licencaValidade || "");
                const mudou = validade !== (l.licencaValidade || "");
                const usuariosDaLoja = qtdUsuarios(l.id);
                return (
                  <li key={l.id} data-testid="licenca-item" className="px-3 py-3">
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[var(--pp-text)]">
                          <span className="min-w-0 break-words">{l.nome}</span>
                          <Selo tom={bloqueada ? "erro" : "ok"}>{bloqueada ? "Suspensa" : "Liberada"}</Selo>
                          {vencida(l) && <Selo tom="erro">Vencida</Selo>}
                          {vencendo(l) && <Selo tom="alerta">{textoVencendo(dias)}</Selo>}
                        </p>
                        <p className="break-words text-xs text-[var(--pp-text-muted)]">
                          <span className="font-mono">{l.prefixo}</span> · {usuariosDaLoja} usuário{usuariosDaLoja === 1 ? "" : "s"} · {l.licencaValidade ? `válida até ${formatarDataBR(l.licencaValidade)}` : "sem data de validade"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        <input type="date" value={validade} aria-label={`Validade da licença de ${l.nome}`}
                          onChange={(e) => setRascunhos((r) => ({ ...r, [l.id]: e.target.value }))}
                          className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-2.5 text-xs text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
                        {mudou && (
                          <>
                            <button type="button" className={BTN_PRIMARIO} disabled={salvando === l.id || (validade !== "" && validade < "2000-01-01")} onClick={() => salvarValidade(l.id)}>
                              {validade ? "Salvar data" : "Remover data"}
                            </button>
                            <button type="button" className={BTN_SECUNDARIO} disabled={salvando === l.id} onClick={() => esquecerRascunho(l.id)}>Desfazer</button>
                          </>
                        )}
                        <button type="button" className={bloqueada ? BTN_PRIMARIO : BTN_PERIGO} onClick={() => setConfirmar({ loja: l, bloquear: !bloqueada })}>
                          {bloqueada ? <Unlock size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                          {bloqueada ? "Liberar" : "Suspender"}
                        </button>
                        <button type="button" aria-label={`Histórico de ${l.nome}`} title="Ver histórico" aria-expanded={aberto === l.id} onClick={() => alternarHistorico(l.id)}
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-white text-[#012E46] transition hover:border-[#012E46] ${aberto === l.id ? "border-[#012E46]" : "border-[var(--pp-border)]"}`}>
                          <History size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {aberto === l.id && (
                      <div className="mt-3 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2.5" data-testid="licenca-historico">
                        {historico.status === "carregando" && <p className="text-xs text-[var(--pp-text-muted)]">Carregando histórico…</p>}
                        {historico.status === "erro" && <p className="text-xs text-[#C81E4A]">Não foi possível carregar o histórico agora.</p>}
                        {historico.status === "ok" && historico.itens.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Nenhum registro de licença ainda.</p>}
                        {historico.status === "ok" && historico.itens.length > 0 && (
                          <ul className="space-y-2">
                            {historico.itens.map((h) => {
                              const [rotulo, tom] = ACOES[h.acao] || [h.acao, "neutro"];
                              return (
                                <li key={h.id} className="flex flex-wrap items-center gap-2 text-xs text-[var(--pp-text-body)]">
                                  <Selo tom={tom}>{rotulo}</Selo>
                                  {h.motivo && <span className="break-words">{motivoLegivel(h.motivo)}</span>}
                                  <span className="break-words text-[var(--pp-text-muted)]">· {h.usuarioEmail || "—"} · {dataHora(h.criadoEm)}</span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {paginas > 1 && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === 1} onClick={() => setPagina(atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</button>
              <p className="text-center text-xs text-[var(--pp-text-muted)]">Página {atual} de {paginas} · {lista.length} empresas</p>
              <button type="button" className={BTN_SECUNDARIO} disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></button>
            </div>
          )}
        </div>
      </section>

      {confirmar && (
        <Confirmacao
          titulo={confirmar.bloquear ? "Suspender licença?" : "Liberar licença?"}
          confirmar={confirmar.bloquear ? "Suspender" : "Liberar"}
          perigo={confirmar.bloquear}
          mensagem={confirmar.bloquear
            ? `A empresa "${confirmar.loja.nome}" terá o acesso bloqueado. ${qtdUsuarios(confirmar.loja.id)} usuário(s) não conseguirão entrar.`
            : `A empresa "${confirmar.loja.nome}" terá o acesso liberado. Os usuários voltam a entrar normalmente.`}
          campo={confirmar.bloquear ? { rotulo: "Motivo da suspensão (obrigatório, vai para o histórico)", obrigatorio: true } : null}
          onConfirmar={(motivo) => mudarLicenca(confirmar, motivo)}
          onFechar={() => setConfirmar(null)}
        />
      )}
    </main>
  );
}
