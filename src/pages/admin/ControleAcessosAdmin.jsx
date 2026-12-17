import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, FileText, ShieldCheck } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, FiltersPanel, FilterGroup } from "../../components/Prime";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import DetalheSessao from "../../components/admin/acessos/DetalheSessao.jsx";
import { ListaBloqueados, ListaEventos, ListaPermanencia, ListaSessoes } from "../../components/admin/acessos/ListasAcessos.jsx";
import {
  listarSessoesAcesso,
  listarEventosAcesso,
  metricasSessoesAcesso,
  encerrarSessaoRemota,
  excluirSessaoAcesso,
  excluirEventoAcesso,
  listarPageStaysSessao,
  listarPermanenciaAcesso,
  escutarControleAcessos,
  bloquearDispositivoAcesso,
  desbloquearDispositivoAcesso,
  listarDispositivosBloqueados,
} from "../../lib/accessControl/api.js";
import {
  ACCESS_ALERT_TYPES,
  ACCESS_SECURITY_TYPES,
  rotuloEventoAcesso,
} from "../../lib/accessControl/constants.js";
import { formatarDuracao, formatarDataHora } from "../../lib/accessControl/sessionDuration.js";
import { rotuloDispositivo } from "../../lib/accessControl/deviceInfo.js";
import {
  exportarEventosExcel,
  exportarEventosPdf,
  exportarSessoesExcel,
  exportarSessoesPdf,
} from "../../lib/accessControl/export.js";

const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const CAMPO = "mt-1 min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";

const PAGE_SIZES = [10, 20, 30, 40, 50];
const LIMITE_EXPORTACAO = 500;
const MOTIVO_PADRAO = "Bloqueado pelo administrador";
const SEM_CONTEUDO = { eventos: [], pageStays: [] };

const ABAS = [
  { id: "online", label: "Online" },
  { id: "historico", label: "Histórico" },
  { id: "permanencia", label: "Permanência" },
  { id: "bloqueados", label: "Bloqueados" },
  { id: "seguranca", label: "Segurança" },
];
const OPCOES_STATUS = [
  { id: "todos", label: "Todos" },
  { id: "online", label: "Online" },
  { id: "inativo", label: "Inativo" },
  { id: "offline", label: "Offline" },
  { id: "closed", label: "Encerrada" },
];
const OPCOES_APARELHO = [
  { id: "todos", label: "Todos" },
  { id: "Desktop", label: "Desktop" },
  { id: "Notebook", label: "Notebook" },
  { id: "Tablet", label: "Tablet" },
  { id: "Smartphone", label: "Smartphone" },
];
const OPCOES_AGRUPAMENTO = [
  { id: "tela", label: "Por tela" },
  { id: "dispositivo", label: "Por aparelho" },
  { id: "usuario", label: "Por usuário" },
];

const rangePeriodo = (id, ini, fim) => {
  const [desde, ate] = intervaloPeriodo(id, ini, fim);
  return { desde: desde.toISOString(), ate: ate.toISOString() };
};

// "O banco ainda não tem a função/tabela": vira o texto que manda aplicar a migration certa.
const FALTA_NO_BANCO = /function .* does not exist/i;

// Texto de erro para a tela. Com `semFuncao`, a falta de função no banco diz qual migration aplicar.
function textoDoErro(e, { semFuncao, padrao }) {
  if (!semFuncao) return e?.message || padrao;
  const msg = e?.message || String(e);
  return FALTA_NO_BANCO.test(msg) ? semFuncao : msg || padrao;
}

// Busca uma página da visão escolhida. `janela` = { limit, offset }.
function consultarVisao(aba, f, janela) {
  if (aba === "seguranca") {
    return listarEventosAcesso({ tipos: ACCESS_SECURITY_TYPES, desde: f.desde, ate: f.ate, lojaId: f.lojaId, ...janela });
  }
  if (aba === "permanencia") {
    return listarPermanenciaAcesso({ agrupar: f.agrupar, desde: f.desde, ate: f.ate, lojaId: f.lojaId, ...janela });
  }
  const historico = aba === "historico";
  return listarSessoesAcesso({
    modo: aba === "online" ? "online" : "historico",
    busca: f.busca || null,
    status: f.status || null,
    lojaId: f.lojaId,
    desde: historico ? f.desde : null,
    ate: historico ? f.ate : null,
    deviceType: f.aparelho || null,
    ...janela,
  });
}

const escaparHtml = (texto) => texto.replace(/</g, "&lt;");

// Página de impressão da permanência (a exportação de Excel desta visão ainda não existe).
function htmlPermanencia(dados, { empresa, agrupar }) {
  const cabecalho = ["Item", "Tempo", "Visitas", "Usuários", "Detalhe"].map((h) => `<th>${h}</th>`).join("");
  const linhas = dados.map((r) => `<tr>
    <td>${escaparHtml(r.rotulo || "—")}</td>
    <td>${formatarDuracao(r.tempoMs)}</td>
    <td>${r.visitas}</td>
    <td>${r.usuarios}</td>
    <td>${escaparHtml(r.detalhe || "—")}</td>
  </tr>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Permanência</title>
    <style>@page{size:A4 landscape;margin:12mm}body{font-family:Segoe UI,Arial,sans-serif;color:#012E46}
    table{width:100%;border-collapse:collapse;font-size:11px}th{text-align:left;font-size:9px;color:#6B7280;border-bottom:2px solid #D1D5DB;padding:6px 8px}
    td{padding:7px 8px;border-bottom:1px solid #F3F4F6}</style></head><body>
    <h1>Permanência de acesso — ${escaparHtml(empresa)}</h1>
    <p>Agrupado por ${agrupar} · ${dados.length} item(ns)</p>
    <table><thead><tr>${cabecalho}</tr></thead><tbody>${linhas}</tbody></table>
    <script>window.onload=function(){window.print();}</${"script"}></body></html>`;
}

// Aguarda `ms` sem mudar o valor devolvido; zera o relógio a cada novo valor.
function useValorAtrasado(valor, ms) {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}

// "Agora" que anda sozinho, para os tempos relativos das listas.
function useRelogio(ms) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return agora;
}

function Indicadores({ metricas, aoVivo, isSuperAdmin, lojaInfo, contextoIniciadoEm }) {
  const valores = [
    ["Online agora", metricas.online],
    ["Sessões hoje", metricas.sessoesHoje],
    ["Tempo médio", formatarDuracao(metricas.tempoMedioSeg, { emSegundos: true })],
    ["Aparelhos", metricas.dispositivos],
    ["Acessos negados", metricas.acessosNegados],
  ];
  const desde = new Date(contextoIniciadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className={CARTAO} aria-label="Indicadores" data-testid="acessos-indicadores">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {valores.map(([rotulo, valor]) => (
          <div key={rotulo} className="min-w-0">
            <p className={ROTULO}>{rotulo}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-[#012E46]">{valor}</p>
          </div>
        ))}
      </div>
      {(isSuperAdmin || aoVivo) && (
        <p className="mt-3 border-t border-[var(--pp-border)] pt-3 text-xs text-[var(--pp-text-muted)]">
          {aoVivo && <span className="mr-2 font-semibold text-[#3F6420]">● Ao vivo</span>}
          {isSuperAdmin && (lojaInfo
            ? `Sua presença em ${lojaInfo.nome} conta desde ${desde}; ao trocar de empresa, começa um período novo.`
            : "Sem empresa em foco: sua sessão não fica vinculada a nenhuma empresa.")}
        </p>
      )}
    </section>
  );
}

function AlertasRecentes({ alertas, onVerSeguranca }) {
  if (alertas.length === 0) return null;
  return (
    <section className="rounded-2xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-4 py-3" aria-label="Alertas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[#012E46]">Alertas nas últimas 24h: {alertas.length}</p>
        <button type="button" onClick={onVerSeguranca} className="min-h-11 text-xs font-semibold text-[#012E46] underline underline-offset-2">Ver em Segurança</button>
      </div>
      <ul className="space-y-1">
        {alertas.slice(0, 3).map((ev) => (
          <li key={ev.id} className="text-[13px] text-[var(--pp-text)]">
            <span className="font-semibold text-[#C81E4A]">{rotuloEventoAcesso(ev.eventType)}</span> · {ev.usuarioNome || "Usuário"} · <span className="text-[var(--pp-text-muted)]">{formatarDataHora(ev.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Lista da visão escolhida; Online e Histórico usam a das sessões.
function ListaDaVisao({ aba, rows, agruparPermanencia, agora, bloqueando, excluindo, onDesbloquear, onExcluirEvento, onDetalhe, onExcluirSessao }) {
  switch (aba) {
    case "bloqueados":
      return <ListaBloqueados rows={rows} ocupado={bloqueando} onDesbloquear={onDesbloquear} />;
    case "seguranca":
      return <ListaEventos rows={rows} excluindo={excluindo} onExcluir={onExcluirEvento} />;
    case "permanencia":
      return <ListaPermanencia rows={rows} porUsuario={agruparPermanencia === "usuario"} />;
    default:
      return <ListaSessoes rows={rows} historico={aba === "historico"} agora={agora} excluindo={excluindo} onDetalhe={onDetalhe} onExcluir={onExcluirSessao} />;
  }
}

function Paginacao({ total, pagina, totalPaginas, onAnterior, onProxima }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-[var(--pp-text-muted)]">{total} registro(s) · página {pagina + 1} de {totalPaginas}</p>
      <div className="flex gap-2">
        <button type="button" className={BTN_SECUNDARIO} disabled={pagina <= 0} onClick={onAnterior}>Anterior</button>
        <button type="button" className={BTN_SECUNDARIO} disabled={pagina + 1 >= totalPaginas} onClick={onProxima}>Próxima</button>
      </div>
    </div>
  );
}

/**
 * Administração → Controle de Acessos
 * Fonte da verdade da loja: "Empresa em foco" (sidebar). Trocar a empresa
 * recarrega sessões/usuários/dispositivos e reinscreve o realtime da loja.
 */
export default function ControleAcessosAdmin({
  lojaInfo = null,
  lojas = [],
  isSuperAdmin = false,
  lojaContexto = null,
  onLojaContextoChange = null,
}) {
  const [aba, setAba] = useState("online");
  const [agruparPermanencia, setAgruparPermanencia] = useState("tela");
  const [periodo, setPeriodo] = useState("hoje");
  const [periodoIni, setPeriodoIni] = useState("");
  const [periodoFim, setPeriodoFim] = useState("");
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");
  const [deviceFiltro, setDeviceFiltro] = useState("");
  const [pagina, setPagina] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [aoVivo, setAoVivo] = useState(false);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [metricas, setMetricas] = useState({
    online: 0, sessoesHoje: 0, tempoMedioSeg: 0, dispositivos: 0, acessosNegados: 0,
  });
  const [alertasRecentes, setAlertasRecentes] = useState([]);
  const [detalhe, setDetalhe] = useState(null);
  const [conteudoDetalhe, setConteudoDetalhe] = useState(SEM_CONTEUDO); // eventos e permanência da sessão aberta
  const [encerrando, setEncerrando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [bloqueando, setBloqueando] = useState(false);
  const [pergunta, setPergunta] = useState(null); // confirmação aberta
  const [contextoIniciadoEm, setContextoIniciadoEm] = useState(() => Date.now());
  const reloadTimerRef = useRef(null);
  const carregarRef = useRef(async () => {});
  const lojaIdAnteriorRef = useRef(lojaInfo?.id ?? null);
  const cargaRef = useRef(0);
  const detalheRef = useRef(null);

  const buscaDebounced = useValorAtrasado(busca, 350).trim();
  const agora = useRelogio(30_000);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(""), 2000);
    return () => clearTimeout(t);
  }, [aviso]);

  const range = useMemo(() => rangePeriodo(periodo, periodoIni, periodoFim), [periodo, periodoIni, periodoFim]);
  // Sempre a empresa em foco (sidebar). Sem foco = todas as empresas.
  const lojaIdEfetiva = lojaInfo?.id != null ? Number(lojaInfo.id) : null;
  const nomeEmpresaFoco = lojaInfo?.nome || (isSuperAdmin ? "Todas as empresas" : "Empresa");

  // O que as consultas precisam saber dos filtros da tela.
  const filtros = useMemo(() => ({
    agrupar: agruparPermanencia,
    busca: buscaDebounced,
    status: statusFiltro,
    aparelho: deviceFiltro,
    lojaId: lojaIdEfetiva,
    desde: range.desde,
    ate: range.ate,
  }), [agruparPermanencia, buscaDebounced, statusFiltro, deviceFiltro, lojaIdEfetiva, range.desde, range.ate]);

  const limparDetalhe = useCallback(() => {
    setDetalhe(null);
    setConteudoDetalhe(SEM_CONTEUDO);
  }, []);

  // Troca de empresa em foco: limpa detalhe/página e força reload visível.
  useEffect(() => {
    const atual = lojaInfo?.id ?? null;
    if (lojaIdAnteriorRef.current === atual) return;
    lojaIdAnteriorRef.current = atual;
    setContextoIniciadoEm(Date.now());
    setPagina(0);
    limparDetalhe();
    setAoVivo(false);
    setRows([]);
    setTotal(0);
    setAlertasRecentes([]);
  }, [lojaInfo?.id, limparDetalhe]);

  const carregar = useCallback(async ({ silencioso = false } = {}) => {
    const carga = ++cargaRef.current;
    const vigente = () => carga === cargaRef.current; // uma consulta mais nova já tomou o lugar desta?
    if (!silencioso) {
      setLoading(true);
      setErro("");
    }
    try {
      const janela = { limit: pageSize, offset: pagina * pageSize };
      const principal = aba === "bloqueados"
        ? await listarDispositivosBloqueados({ lojaId: filtros.lojaId, somenteAtivos: true, ...janela })
        : await consultarVisao(aba, filtros, janela);
      if (!vigente()) return;
      setRows(principal.rows);
      setTotal(principal.total);

      const indicadores = await metricasSessoesAcesso({ desde: filtros.desde, ate: filtros.ate, lojaId: filtros.lojaId });
      if (!vigente()) return;
      setMetricas(indicadores);

      const { rows: alertas } = await listarEventosAcesso({
        tipos: ACCESS_ALERT_TYPES,
        desde: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        ate: new Date().toISOString(),
        lojaId: filtros.lojaId,
        limit: 8,
        offset: 0,
      });
      if (!vigente()) return;
      setAlertasRecentes(alertas);
    } catch (e) {
      if (!vigente()) return;
      const msg = e?.message || String(e);
      if (/function .* does not exist|relation .* does not exist|forbidden/i.test(msg)) {
        setErro("Módulo ainda não disponível. Aplique as migrations 098–103 no Supabase.");
      } else if (!silencioso) {
        setErro(msg || "Falha ao carregar sessões.");
      }
      if (!silencioso) {
        setRows([]);
        setTotal(0);
        setAlertasRecentes([]);
      }
    } finally {
      if (vigente()) setLoading(false);
    }
  }, [aba, filtros, pagina, pageSize]);

  // O tempo real recarrega pela versão mais nova de carregar, sem reinscrever a escuta.
  useEffect(() => { carregarRef.current = carregar; }, [carregar]);

  // Carregar é buscar dados fora do React: mudou o filtro, a visão ou a página, busca de novo.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carregar liga e desliga o "Carregando…" desta busca
  useEffect(() => { carregar(); }, [carregar]);
  // Mudou o filtro, a visão ou a empresa: volta para a primeira página.
  useEffect(() => {
    const t = window.setTimeout(() => setPagina(0), 0);
    return () => clearTimeout(t);
  }, [
    aba, agruparPermanencia, buscaDebounced, statusFiltro, deviceFiltro, periodo, lojaIdEfetiva, pageSize,
  ]);

  // Tempo real por empresa: login/logout/heartbeat/bloqueio da loja em foco
  useEffect(() => {
    const parar = escutarControleAcessos(() => {
      setAoVivo(true);
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = setTimeout(() => {
        carregarRef.current({ silencioso: true });
      }, 450);
    }, { lojaId: lojaIdEfetiva });
    return () => {
      parar();
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, [lojaIdEfetiva]);

  async function abrirDetalhe(sessao) {
    detalheRef.current = sessao.id;
    setDetalhe(sessao);
    // Se a pessoa já abriu outra sessão enquanto isto carregava, a resposta velha é descartada.
    const aindaAberta = () => detalheRef.current === sessao.id;
    try {
      const [{ rows: eventos }, pageStays] = await Promise.all([
        listarEventosAcesso({ sessionId: sessao.id, limit: 30 }),
        listarPageStaysSessao(sessao.id, 40).catch(() => []),
      ]);
      if (aindaAberta()) setConteudoDetalhe({ eventos, pageStays });
    } catch {
      if (aindaAberta()) setConteudoDetalhe(SEM_CONTEUDO);
    }
  }

  // Roda uma ação que mexe no banco: marca `ocupar` enquanto dura e mostra o erro, se houver.
  async function executar(ocupar, acao, erros) {
    ocupar(true);
    try {
      await acao();
    } catch (e) {
      setErro(textoDoErro(e, erros));
    } finally {
      ocupar(false);
    }
  }

  async function handleEncerrarRemoto() {
    if (!detalhe?.id) return;
    await executar(setEncerrando, async () => {
      await encerrarSessaoRemota(detalhe.id);
      setAviso("Sessão encerrada. O dispositivo foi desconectado imediatamente.");
      limparDetalhe();
      await carregar({ silencioso: true });
    }, { semFuncao: "Para encerrar remotamente, aplique a migration 099 no Supabase.", padrao: "Não foi possível encerrar a sessão." });
  }

  async function handleBloquearDispositivo(motivo) {
    if (!detalhe?.deviceId) {
      setErro("Esta sessão ainda não tem ID de aparelho. Peça um novo login após aplicar a migration 101.");
      return;
    }
    await executar(setBloqueando, async () => {
      await bloquearDispositivoAcesso({
        deviceId: detalhe.deviceId,
        sessionId: detalhe.id,
        userId: detalhe.userId,
        lojaId: detalhe.lojaId,
        motivo: motivo || MOTIVO_PADRAO,
        deviceLabel: rotuloDispositivo(detalhe),
        os: detalhe.os,
        browser: detalhe.browser,
        ip: detalhe.ipAddress,
      });
      setAviso("Dispositivo bloqueado. Sessões ativas foram encerradas imediatamente.");
      limparDetalhe();
      setAba("bloqueados");
      await carregar({ silencioso: true });
    }, { semFuncao: "Para bloquear dispositivos, aplique a migration 101 no Supabase.", padrao: "Não foi possível bloquear o dispositivo." });
  }

  async function handleDesbloquear(dispositivo) {
    if (!dispositivo?.id) return;
    await executar(setBloqueando, async () => {
      await desbloquearDispositivoAcesso(dispositivo.id);
      setAviso("Dispositivo desbloqueado.");
      await carregar({ silencioso: true });
    }, { padrao: "Falha ao desbloquear." });
  }

  async function handleExcluirSessao(sessao, { fecharDrawer = false } = {}) {
    if (!sessao?.id) return;
    await executar(setExcluindo, async () => {
      await excluirSessaoAcesso(sessao.id);
      setAviso("Registro de sessão excluído.");
      if (fecharDrawer || detalhe?.id === sessao.id) limparDetalhe();
      await carregar({ silencioso: true });
    }, { semFuncao: "Para excluir, aplique a migration 100 no Supabase.", padrao: "Não foi possível excluir." });
  }

  async function handleExcluirEvento(evento) {
    if (!evento?.id) return;
    await executar(setExcluindo, async () => {
      await excluirEventoAcesso(evento.id);
      setAviso("Evento excluído.");
      await carregar({ silencioso: true });
    }, { semFuncao: "Para excluir eventos, aplique a migration 100 no Supabase.", padrao: "Não foi possível excluir o evento." });
  }

  // Mesma consulta da visão atual, sem paginar (até o limite da exportação).
  async function buscarParaExport() {
    const { rows: dados } = await consultarVisao(aba, filtros, { limit: LIMITE_EXPORTACAO, offset: 0 });
    return dados;
  }

  async function handleExportExcel() {
    try {
      if (aba === "permanencia") {
        setAviso("Exportação de permanência: use PDF nesta aba por enquanto.");
        return;
      }
      const dados = await buscarParaExport();
      if (aba === "seguranca") exportarEventosExcel(dados);
      else exportarSessoesExcel(dados, { aba });
      setAviso("Exportação Excel (CSV) gerada.");
    } catch (e) {
      setErro(textoDoErro(e, { padrao: "Falha ao exportar." }));
    }
  }

  async function handleExportPdf() {
    try {
      const dados = await buscarParaExport();
      const empresa = lojaInfo?.nome || "Pedido Prime";
      let abriu;
      if (aba === "permanencia") {
        const html = htmlPermanencia(dados, { empresa, agrupar: agruparPermanencia });
        const janela = window.open("", "_blank", "width=1100,height=800");
        abriu = Boolean(janela);
        if (janela) { janela.document.write(html); janela.document.close(); }
        else setErro("Permita pop-ups para gerar o PDF.");
      } else {
        abriu = aba === "seguranca"
          ? exportarEventosPdf(dados, { empresa })
          : exportarSessoesPdf(dados, { aba, empresa });
        if (!abriu) setErro("Permita pop-ups para gerar o PDF / impressão.");
      }
      if (abriu) setAviso("Janela de PDF/impressão aberta.");
    } catch (e) {
      setErro(textoDoErro(e, { padrao: "Falha ao gerar PDF." }));
    }
  }

  const perguntarEncerrar = () => setPergunta({
    titulo: "Encerrar sessão?", confirmar: "Encerrar sessão",
    mensagem: `Encerrar remotamente a sessão de ${detalhe.usuarioNome || "este usuário"}? O acesso é derrubado na hora.`,
    onConfirmar: handleEncerrarRemoto,
  });
  const perguntarBloquear = () => setPergunta({
    titulo: "Bloquear aparelho?", confirmar: "Bloquear",
    mensagem: `${detalhe.usuarioNome || "O usuário"} não conseguirá entrar neste aparelho até ser desbloqueado.`,
    campo: { rotulo: "Motivo (opcional)", inicial: MOTIVO_PADRAO },
    onConfirmar: handleBloquearDispositivo,
  });
  const perguntarDesbloquear = (dispositivo) => setPergunta({
    titulo: "Desbloquear aparelho?", confirmar: "Desbloquear", perigo: false,
    mensagem: "O login volta a ser permitido neste aparelho.",
    onConfirmar: () => handleDesbloquear(dispositivo),
  });
  const perguntarExcluirSessao = (sessao, opcoes) => setPergunta({
    titulo: "Excluir registro?", confirmar: "Excluir",
    mensagem: `Excluir permanentemente o registro de acesso de ${sessao.usuarioNome || "este usuário"}? Essa ação não pode ser desfeita.`,
    onConfirmar: () => handleExcluirSessao(sessao, opcoes),
  });
  const perguntarExcluirEvento = (evento) => setPergunta({
    titulo: "Excluir evento?", confirmar: "Excluir", mensagem: "Excluir este evento de segurança? Essa ação não pode ser desfeita.",
    onConfirmar: () => handleExcluirEvento(evento),
  });

  const totalPaginas = Math.max(1, Math.ceil(total / pageSize));

  const mostraFiltrosSessao = aba === "online" || aba === "historico";
  const mostraPeriodo = aba !== "bloqueados";
  const mostraBusca = mostraFiltrosSessao;

  const limparFiltros = () => {
    setBusca("");
    setStatusFiltro("");
    setDeviceFiltro("");
    setPeriodo("hoje");
    setPageSize(10);
  };

  const valorEstabelecimento = lojaContexto != null && lojaContexto !== ""
    ? String(lojaContexto)
    : (lojaInfo?.id != null ? String(lojaInfo.id) : "");

  return (
    <div className="mx-auto max-w-7xl space-y-3 px-1 pb-8">
      <PageHeader
        icone={<ShieldCheck />}
        titulo="Controle de Acessos"
        descricao={`Sessões e aparelhos de ${nomeEmpresaFoco}, atualizados em tempo real.`}
        acao={(
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_SECUNDARIO} onClick={handleExportExcel}><FileSpreadsheet size={15} aria-hidden="true" />Exportar Excel</button>
            <button type="button" className={BTN_SECUNDARIO} onClick={handleExportPdf}><FileText size={15} aria-hidden="true" />Exportar PDF</button>
          </div>
        )}
      />

      <Indicadores metricas={metricas} aoVivo={aoVivo} isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} contextoIniciadoEm={contextoIniciadoEm} />

      <AlertasRecentes alertas={alertasRecentes} onVerSeguranca={() => setAba("seguranca")} />

      <section className={CARTAO} aria-label="Acessos">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Visão">
          {ABAS.map((t) => <FilterChip key={t.id} size="sm" selected={aba === t.id} label={t.label} onClick={() => setAba(t.id)} />)}
        </div>

        {(mostraPeriodo || mostraFiltrosSessao || aba === "permanencia") && (
          <FiltersPanel className={`mt-3 ${mostraFiltrosSessao ? "lg:grid-cols-3" : "sm:grid-cols-1 lg:grid-cols-2"}`}>
            {mostraPeriodo && (
              <div className="min-w-0">
                <p className={`mb-1.5 ${ROTULO}`}>Período</p>
                <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={periodoIni} fim={periodoFim} onIni={setPeriodoIni} onFim={setPeriodoFim} />
              </div>
            )}
            {mostraFiltrosSessao && (
              <FilterGroup titulo="Status" valor={statusFiltro || "todos"} onChange={(id) => setStatusFiltro(id === "todos" ? "" : id)} opcoes={OPCOES_STATUS} />
            )}
            {mostraFiltrosSessao && (
              <FilterGroup titulo="Aparelho" valor={deviceFiltro || "todos"} onChange={(id) => setDeviceFiltro(id === "todos" ? "" : id)} opcoes={OPCOES_APARELHO} />
            )}
            {aba === "permanencia" && (
              <FilterGroup titulo="Agrupar permanência" valor={agruparPermanencia} onChange={setAgruparPermanencia} opcoes={OPCOES_AGRUPAMENTO} />
            )}
          </FiltersPanel>
        )}

        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          {mostraBusca && (
            <label className="block flex-1 text-xs font-semibold text-[var(--pp-text-muted)] sm:min-w-[14rem]">
              Buscar usuário
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou e-mail" className={CAMPO} />
            </label>
          )}
          {isSuperAdmin && (
            <label className="block text-xs font-semibold text-[var(--pp-text-muted)]">
              Empresa em foco
              <select name="empresa" value={valorEstabelecimento} className={CAMPO}
                onChange={(e) => { if (typeof onLojaContextoChange === "function") onLojaContextoChange(e.target.value ? Number(e.target.value) : null); }}>
                <option value="">Todas as empresas</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </label>
          )}
          <label className="block text-xs font-semibold text-[var(--pp-text-muted)]">
            Por página
            <select name="por-pagina" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className={CAMPO}>
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button type="button" className={BTN_SECUNDARIO} onClick={limparFiltros}>Limpar filtros</button>
        </div>

        {erro && <p role="alert" className="mt-3 rounded-xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-4 py-3 text-sm font-semibold text-[#012E46]">{erro}</p>}
        {aviso && <p role="status" className="mt-3 rounded-xl border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.08)] px-4 py-3 text-sm font-semibold text-[#012E46]">{aviso}</p>}

        <div className="mt-3">
          {loading ? (
            <p className="py-10 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</p>
          ) : rows.length === 0 ? (
            <EmptyState
              titulo={`Nenhum acesso encontrado para ${nomeEmpresaFoco}.`}
              dica={aba === "online" ? "Ninguém online agora. Veja o Histórico ou aguarde: a lista atualiza sozinha." : "Ajuste o período ou a busca."}
            />
          ) : (
            <ListaDaVisao
              aba={aba}
              rows={rows}
              agruparPermanencia={agruparPermanencia}
              agora={agora}
              bloqueando={bloqueando}
              excluindo={excluindo}
              onDesbloquear={perguntarDesbloquear}
              onExcluirEvento={perguntarExcluirEvento}
              onDetalhe={abrirDetalhe}
              onExcluirSessao={perguntarExcluirSessao}
            />
          )}
        </div>

        <Paginacao
          total={total}
          pagina={pagina}
          totalPaginas={totalPaginas}
          onAnterior={() => setPagina((p) => Math.max(0, p - 1))}
          onProxima={() => setPagina((p) => p + 1)}
        />
      </section>

      <DetalheSessao
        aberto={!!detalhe}
        sessao={detalhe}
        eventos={conteudoDetalhe.eventos}
        pageStays={conteudoDetalhe.pageStays}
        encerrando={encerrando}
        excluindo={excluindo}
        bloqueando={bloqueando}
        onEncerrar={perguntarEncerrar}
        onBloquear={perguntarBloquear}
        onExcluir={() => perguntarExcluirSessao(detalhe, { fecharDrawer: true })}
        onFechar={limparDetalhe}
      />
      {pergunta && <Confirmacao {...pergunta} onFechar={() => setPergunta(null)} />}
    </div>
  );
}
