import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, EmptyState, PrimeButton } from "../../components/Prime";
import { IconLicencas } from "../../components/PrimeIcons";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import { formatarDataBR } from "../../lib/formatarDataBR.js";
import { diasAte } from "../../lib/periodos.js";
import { fetchLicencaHistorico } from "../../lib/supabase";
import { CarregandoTexto } from "../../components/Estados.jsx";

const POR_PAGINA = 20;
const DIAS_AVISO = 7;

const TOM = { ok: "ok", alerta: "destaque", erro: "erro", neutro: "acao" };
const Selo = ({ tom = "neutro", children }) => <span className="font-normal"><Situacao tom={TOM[tom]}>{children}</Situacao></span>;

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

      <BarraDaLista>
        <FiltroContado rotulo="Filtrar licenças" valor={filtro} onMudar={(id) => { setFiltro(id); setPagina(1); }} opcoes={filtros.map(([id, rotulo]) => [id, rotulo, lojas.filter(passa[id]).length])} />
        <CampoBusca rotulo="Buscar empresa" placeholder="Nome ou prefixo" valor={busca} onMudar={(v) => { setBusca(v); setPagina(1); }} />
      </BarraDaLista>
        <div>
          {lista.length === 0 && (
            <EmptyState icone={<IconLicencas />} titulo="Nenhuma empresa encontrada." dica="Mude o filtro ou a busca." />
          )}
          {lista.length > 0 && (
            <ul className={CLASSE_LISTA}>
              {visiveis.map((l) => {
                const bloqueada = suspensa(l);
                const dias = diasDe(l);
                const validade = rascunhos[l.id] ?? (l.licencaValidade || "");
                const mudou = validade !== (l.licencaValidade || "");
                const usuariosDaLoja = qtdUsuarios(l.id);
                return (
                  <li key={l.id} data-testid="licenca-item" className="px-4 py-2.5">
                    <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">
                          <span className="min-w-0 break-words">{l.nome}</span>
                          <Selo tom={bloqueada ? "erro" : "ok"}>{bloqueada ? "Suspensa" : "Liberada"}</Selo>
                          {vencida(l) && <Selo tom="erro">Vencida</Selo>}
                          {vencendo(l) && <Selo tom="alerta">{textoVencendo(dias)}</Selo>}
                        </p>
                        <p className="break-words text-[13px] text-[var(--pp-text-muted)]">
                          <span className="font-mono">{l.prefixo}</span> · {usuariosDaLoja} usuário{usuariosDaLoja === 1 ? "" : "s"} · {l.licencaValidade ? `válida até ${formatarDataBR(l.licencaValidade)}` : "sem data de validade"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        <input type="date" value={validade} aria-label={`Validade da licença de ${l.nome}`}
                          onChange={(e) => setRascunhos((r) => ({ ...r, [l.id]: e.target.value }))}
                          className="min-h-11 rounded-xl border border-[var(--pp-border)] bg-white px-2.5 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
                        {mudou && (
                          <>
                            <PrimeButton  disabled={salvando === l.id || (validade !== "" && validade < "2000-01-01")} onClick={() => salvarValidade(l.id)}>
                              {validade ? "Salvar data" : "Remover data"}
                            </PrimeButton>
                            <PrimeButton variante="ghost" disabled={salvando === l.id} onClick={() => esquecerRascunho(l.id)}>Desfazer</PrimeButton>
                          </>
                        )}
                        <AcaoDaLinha perigo={!bloqueada} onClick={() => setConfirmar({ loja: l, bloquear: !bloqueada })}>{bloqueada ? "Liberar" : "Suspender"}</AcaoDaLinha>
                        <AcaoDaLinha aria-label={`Histórico de ${l.nome}`} aria-expanded={aberto === l.id} onClick={() => alternarHistorico(l.id)}>Histórico</AcaoDaLinha>
                      </div>
                    </div>
                    {aberto === l.id && (
                      <div className="mt-2 border-t border-[var(--pp-border)] pt-3" data-testid="licenca-historico">
                        {historico.status === "carregando" && <CarregandoTexto rotulo="Carregando histórico…" />}
                        {historico.status === "erro" && <p className="text-xs text-[var(--pp-danger)]">Não foi possível carregar o histórico agora.</p>}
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
              <PrimeButton variante="ghost" disabled={atual === 1} onClick={() => setPagina(atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</PrimeButton>
              <p className="text-center text-xs text-[var(--pp-text-muted)]">Página {atual} de {paginas} · {lista.length} empresas</p>
              <PrimeButton variante="ghost" disabled={atual === paginas} onClick={() => setPagina(atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></PrimeButton>
            </div>
          )}
        </div>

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
