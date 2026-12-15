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

function rangePeriodo(id, ini, fim) {
  const [desde, ate] = intervaloPeriodo(id, ini, fim);
  return { desde: desde.toISOString(), ate: ate.toISOString() };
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
  const [buscaDebounced, setBuscaDebounced] = useState("");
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
  const [eventosDetalhe, setEventosDetalhe] = useState([]);
  const [pageStaysDetalhe, setPageStaysDetalhe] = useState([]);
  const [encerrando, setEncerrando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [bloqueando, setBloqueando] = useState(false);
  const [pergunta, setPergunta] = useState(null); // confirmação aberta
  const [agora, setAgora] = useState(Date.now());
  const [contextoIniciadoEm, setContextoIniciadoEm] = useState(Date.now());
  const reloadTimerRef = useRef(null);
  const carregarRef = useRef(async () => {});
  const lojaIdAnteriorRef = useRef(lojaInfo?.id ?? null);

  useEffect(() => {
    const t = setTimeout(() => setBuscaDebounced(busca.trim()), 350);
    return () => clearTimeout(t);
  }, [busca]);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(""), 2000);
    return () => clearTimeout(t);
  }, [aviso]);

  const range = useMemo(() => rangePeriodo(periodo, periodoIni, periodoFim), [periodo, periodoIni, periodoFim]);
  // Sempre a empresa em foco (sidebar). Sem foco = todas as empresas.
  const lojaIdEfetiva = lojaInfo?.id != null ? Number(lojaInfo.id) : null;
  const nomeEmpresaFoco = lojaInfo?.nome || (isSuperAdmin ? "Todas as empresas" : "Empresa");

  // Troca de empresa em foco: limpa detalhe/página e força reload visível.
  useEffect(() => {
    const atual = lojaInfo?.id ?? null;
    if (lojaIdAnteriorRef.current === atual) return;
    lojaIdAnteriorRef.current = atual;
    setContextoIniciadoEm(Date.now());
    setPagina(0);
    setDetalhe(null);
    setEventosDetalhe([]);
    setPageStaysDetalhe([]);
    setAoVivo(false);
    setRows([]);
    setTotal(0);
    setAlertasRecentes([]);
  }, [lojaInfo?.id]);

  const cargaRef = useRef(0);
  const detalheRef = useRef(null);

  const carregar = useCallback(async ({ silencioso = false } = {}) => {
    const carga = ++cargaRef.current;
    const atual = () => carga === cargaRef.current;
    if (!silencioso) {
      setLoading(true);
      setErro("");
    }
    try {
      if (aba === "bloqueados") {
        const { rows: blks, total: tot } = await listarDispositivosBloqueados({
          lojaId: lojaIdEfetiva,
          somenteAtivos: true,
          limit: pageSize,
          offset: pagina * pageSize,
        });
        if (!atual()) return;
        setRows(blks);
        setTotal(tot);
      } else if (aba === "seguranca") {
        const { rows: evs, total: tot } = await listarEventosAcesso({
          tipos: ACCESS_SECURITY_TYPES,
          desde: range.desde,
          ate: range.ate,
          lojaId: lojaIdEfetiva,
          limit: pageSize,
          offset: pagina * pageSize,
        });
        if (!atual()) return;
        setRows(evs);
        setTotal(tot);
      } else if (aba === "permanencia") {
        const { rows: perm, total: tot } = await listarPermanenciaAcesso({
          agrupar: agruparPermanencia,
          desde: range.desde,
          ate: range.ate,
          lojaId: lojaIdEfetiva,
          limit: pageSize,
          offset: pagina * pageSize,
        });
        if (!atual()) return;
        setRows(perm);
        setTotal(tot);
      } else {
        const { rows: sessoes, total: tot } = await listarSessoesAcesso({
          modo: aba === "online" ? "online" : "historico",
          busca: buscaDebounced || null,
          status: statusFiltro || null,
          lojaId: lojaIdEfetiva,
          desde: aba === "historico" ? range.desde : null,
          ate: aba === "historico" ? range.ate : null,
          deviceType: deviceFiltro || null,
          limit: pageSize,
          offset: pagina * pageSize,
        });
        if (!atual()) return;
        setRows(sessoes);
        setTotal(tot);
      }
      const m = await metricasSessoesAcesso({
        desde: range.desde,
        ate: range.ate,
        lojaId: lojaIdEfetiva,
      });
      if (!atual()) return;
      setMetricas(m);

      const desde24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { rows: alertas } = await listarEventosAcesso({
        tipos: ACCESS_ALERT_TYPES,
        desde: desde24h,
        ate: new Date().toISOString(),
        lojaId: lojaIdEfetiva,
        limit: 8,
        offset: 0,
      });
      if (!atual()) return;
      setAlertasRecentes(alertas);
    } catch (e) {
      if (!atual()) return;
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
      if (atual()) setLoading(false);
    }
  }, [
    aba, agruparPermanencia, buscaDebounced, statusFiltro, deviceFiltro,
    lojaIdEfetiva, range.desde, range.ate, pagina, pageSize,
  ]);

  carregarRef.current = carregar;

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    const t = window.setTimeout(() => setPagina(0), 0);
    return () => clearTimeout(t);
  }, [
    aba, agruparPermanencia, buscaDebounced, statusFiltro, deviceFiltro, periodo, lojaIdEfetiva, pageSize,
  ]);

  // Tempo real por empresa: login/logout/heartbeat/bloqueio da loja em foco
  useEffect(() => {
    const stop = escutarControleAcessos(() => {
      setAoVivo(true);
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = setTimeout(() => {
        carregarRef.current({ silencioso: true });
      }, 450);
    }, { lojaId: lojaIdEfetiva });
    return () => {
      stop();
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, [lojaIdEfetiva]);

  async function abrirDetalhe(sessao) {
    detalheRef.current = sessao.id;
    setDetalhe(sessao);
    try {
      const [{ rows: evs }, stays] = await Promise.all([
        listarEventosAcesso({ sessionId: sessao.id, limit: 30 }),
        listarPageStaysSessao(sessao.id, 40).catch(() => []),
      ]);
      if (detalheRef.current !== sessao.id) return;
      setEventosDetalhe(evs);
      setPageStaysDetalhe(stays);
    } catch {
      if (detalheRef.current !== sessao.id) return;
      setEventosDetalhe([]);
      setPageStaysDetalhe([]);
    }
  }

  async function handleEncerrarRemoto() {
    if (!detalhe?.id) return;
    setEncerrando(true);
    try {
      await encerrarSessaoRemota(detalhe.id);
      setAviso("Sessão encerrada. O dispositivo foi desconectado imediatamente.");
      setDetalhe(null);
      setEventosDetalhe([]);
      setPageStaysDetalhe([]);
      await carregar({ silencioso: true });
    } catch (e) {
      const msg = e?.message || String(e);
      if (/function .* does not exist/i.test(msg)) {
        setErro("Para encerrar remotamente, aplique a migration 099 no Supabase.");
      } else {
        setErro(msg || "Não foi possível encerrar a sessão.");
      }
    } finally {
      setEncerrando(false);
    }
  }

  async function handleBloquearDispositivo(motivo) {
    if (!detalhe?.deviceId) {
      setErro("Esta sessão ainda não tem ID de aparelho. Peça um novo login após aplicar a migration 101.");
      return;
    }
    setBloqueando(true);
    try {
      await bloquearDispositivoAcesso({
        deviceId: detalhe.deviceId,
        sessionId: detalhe.id,
        userId: detalhe.userId,
        lojaId: detalhe.lojaId,
        motivo: motivo || "Bloqueado pelo administrador",
        deviceLabel: rotuloDispositivo(detalhe),
        os: detalhe.os,
        browser: detalhe.browser,
        ip: detalhe.ipAddress,
      });
      setAviso("Dispositivo bloqueado. Sessões ativas foram encerradas imediatamente.");
      setDetalhe(null);
      setEventosDetalhe([]);
      setPageStaysDetalhe([]);
      setAba("bloqueados");
      await carregar({ silencioso: true });
    } catch (e) {
      const msg = e?.message || String(e);
      if (/function .* does not exist/i.test(msg)) {
        setErro("Para bloquear dispositivos, aplique a migration 101 no Supabase.");
      } else {
        setErro(msg || "Não foi possível bloquear o dispositivo.");
      }
    } finally {
      setBloqueando(false);
    }
  }

  async function handleDesbloquear(row) {
    if (!row?.id) return;
    setBloqueando(true);
    try {
      await desbloquearDispositivoAcesso(row.id);
      setAviso("Dispositivo desbloqueado.");
      await carregar({ silencioso: true });
    } catch (e) {
      setErro(e?.message || "Falha ao desbloquear.");
    } finally {
      setBloqueando(false);
    }
  }

  async function handleExcluirSessao(sessao, { fecharDrawer = false } = {}) {
    if (!sessao?.id) return;
    setExcluindo(true);
    try {
      await excluirSessaoAcesso(sessao.id);
      setAviso("Registro de sessão excluído.");
      if (fecharDrawer || detalhe?.id === sessao.id) {
        setDetalhe(null);
        setEventosDetalhe([]);
        setPageStaysDetalhe([]);
      }
      await carregar({ silencioso: true });
    } catch (e) {
      const msg = e?.message || String(e);
      if (/function .* does not exist/i.test(msg)) {
        setErro("Para excluir, aplique a migration 100 no Supabase.");
      } else {
        setErro(msg || "Não foi possível excluir.");
      }
    } finally {
      setExcluindo(false);
    }
  }

  async function handleExcluirEvento(ev) {
    if (!ev?.id) return;
    setExcluindo(true);
    try {
      await excluirEventoAcesso(ev.id);
      setAviso("Evento excluído.");
      await carregar({ silencioso: true });
    } catch (e) {
      const msg = e?.message || String(e);
      if (/function .* does not exist/i.test(msg)) {
        setErro("Para excluir eventos, aplique a migration 100 no Supabase.");
      } else {
        setErro(msg || "Não foi possível excluir o evento.");
      }
    } finally {
      setExcluindo(false);
    }
  }

  async function buscarParaExport(limit = 500) {
    if (aba === "seguranca") {
      const { rows: evs } = await listarEventosAcesso({
        tipos: ACCESS_SECURITY_TYPES,
        desde: range.desde,
        ate: range.ate,
        lojaId: lojaIdEfetiva,
        limit,
        offset: 0,
      });
      return evs;
    }
    if (aba === "permanencia") {
      const { rows: perm } = await listarPermanenciaAcesso({
        agrupar: agruparPermanencia,
        desde: range.desde,
        ate: range.ate,
        lojaId: lojaIdEfetiva,
        limit,
        offset: 0,
      });
      return perm;
    }
    const { rows: sessoes } = await listarSessoesAcesso({
      modo: aba === "online" ? "online" : "historico",
      busca: buscaDebounced || null,
      status: statusFiltro || null,
      lojaId: lojaIdEfetiva,
      desde: aba === "historico" ? range.desde : null,
      ate: aba === "historico" ? range.ate : null,
      deviceType: deviceFiltro || null,
      limit,
      offset: 0,
    });
    return sessoes;
  }

  async function handleExportExcel() {
    try {
      if (aba === "permanencia") {
        setAviso("Exportação de permanência: use PDF nesta aba por enquanto.");
        return;
      }
      const dados = await buscarParaExport(500);
      if (aba === "seguranca") exportarEventosExcel(dados);
      else exportarSessoesExcel(dados, { aba });
      setAviso("Exportação Excel (CSV) gerada.");
    } catch (e) {
      setErro(e?.message || "Falha ao exportar.");
    }
  }

  async function handleExportPdf() {
    try {
      const dados = await buscarParaExport(500);
      const empresa = lojaInfo?.nome || "Pedido Prime";
      if (aba === "permanencia") {
        const thead = ["Item", "Tempo", "Visitas", "Usuários", "Detalhe"]
          .map((h) => `<th>${h}</th>`).join("");
        const rowsHtml = dados.map((r) => `<tr>
          <td>${(r.rotulo || "—").replace(/</g, "&lt;")}</td>
          <td>${formatarDuracao(r.tempoMs)}</td>
          <td>${r.visitas}</td>
          <td>${r.usuarios}</td>
          <td>${(r.detalhe || "—").replace(/</g, "&lt;")}</td>
        </tr>`).join("");
        const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Permanência</title>
          <style>@page{size:A4 landscape;margin:12mm}body{font-family:Segoe UI,Arial,sans-serif;color:#012E46}
          table{width:100%;border-collapse:collapse;font-size:11px}th{text-align:left;font-size:9px;color:#6B7280;border-bottom:2px solid #D1D5DB;padding:6px 8px}
          td{padding:7px 8px;border-bottom:1px solid #F3F4F6}</style></head><body>
          <h1>Permanência de acesso — ${empresa.replace(/</g, "&lt;")}</h1>
          <p>Agrupado por ${agruparPermanencia} · ${dados.length} item(ns)</p>
          <table><thead><tr>${thead}</tr></thead><tbody>${rowsHtml}</tbody></table>
          <script>window.onload=function(){window.print();}</${"script"}></body></html>`;
        const w = window.open("", "_blank", "width=1100,height=800");
        if (!w) { setErro("Permita pop-ups para gerar o PDF."); return; }
        w.document.write(html); w.document.close();
        setAviso("Janela de PDF/impressão aberta.");
        return;
      }
      const ok = aba === "seguranca"
        ? exportarEventosPdf(dados, { empresa })
        : exportarSessoesPdf(dados, { aba, empresa });
      if (!ok) setErro("Permita pop-ups para gerar o PDF / impressão.");
      else setAviso("Janela de PDF/impressão aberta.");
    } catch (e) {
      setErro(e?.message || "Falha ao gerar PDF.");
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
    campo: { rotulo: "Motivo (opcional)", inicial: "Bloqueado pelo administrador" },
    onConfirmar: handleBloquearDispositivo,
  });
  const perguntarDesbloquear = (row) => setPergunta({
    titulo: "Desbloquear aparelho?", confirmar: "Desbloquear", perigo: false,
    mensagem: "O login volta a ser permitido neste aparelho.",
    onConfirmar: () => handleDesbloquear(row),
  });
  const perguntarExcluirSessao = (sessao, opcoes) => setPergunta({
    titulo: "Excluir registro?", confirmar: "Excluir",
    mensagem: `Excluir permanentemente o registro de acesso de ${sessao.usuarioNome || "este usuário"}? Essa ação não pode ser desfeita.`,
    onConfirmar: () => handleExcluirSessao(sessao, opcoes),
  });
  const perguntarExcluirEvento = (ev) => setPergunta({
    titulo: "Excluir evento?", confirmar: "Excluir", mensagem: "Excluir este evento de segurança? Essa ação não pode ser desfeita.",
    onConfirmar: () => handleExcluirEvento(ev),
  });
  const fecharDetalhe = () => {
    setDetalhe(null);
    setEventosDetalhe([]);
    setPageStaysDetalhe([]);
  };

  const totalPaginas = Math.max(1, Math.ceil(total / pageSize));

  const abasVisao = [
    { id: "online", label: "Online" },
    { id: "historico", label: "Histórico" },
    { id: "permanencia", label: "Permanência" },
    { id: "bloqueados", label: "Bloqueados" },
    { id: "seguranca", label: "Segurança" },
  ];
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

  const indicadores = [
    ["Online agora", metricas.online],
    ["Sessões hoje", metricas.sessoesHoje],
    ["Tempo médio", formatarDuracao(metricas.tempoMedioSeg, { emSegundos: true })],
    ["Aparelhos", metricas.dispositivos],
    ["Acessos negados", metricas.acessosNegados],
  ];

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

      <section className={CARTAO} aria-label="Indicadores" data-testid="acessos-indicadores">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {indicadores.map(([rotulo, valor]) => (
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
              ? `Sua presença em ${lojaInfo.nome} conta desde ${new Date(contextoIniciadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}; ao trocar de empresa, começa um período novo.`
              : "Sem empresa em foco: sua sessão não fica vinculada a nenhuma empresa.")}
          </p>
        )}
      </section>

      {alertasRecentes.length > 0 && (
        <section className="rounded-2xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-4 py-3" aria-label="Alertas">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#012E46]">Alertas nas últimas 24h: {alertasRecentes.length}</p>
            <button type="button" onClick={() => setAba("seguranca")} className="min-h-11 text-xs font-semibold text-[#012E46] underline underline-offset-2">Ver em Segurança</button>
          </div>
          <ul className="space-y-1">
            {alertasRecentes.slice(0, 3).map((ev) => (
              <li key={ev.id} className="text-[13px] text-[var(--pp-text)]">
                <span className="font-semibold text-[#C81E4A]">{rotuloEventoAcesso(ev.eventType)}</span> · {ev.usuarioNome || "Usuário"} · <span className="text-[var(--pp-text-muted)]">{formatarDataHora(ev.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={CARTAO} aria-label="Acessos">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Visão">
          {abasVisao.map((t) => <FilterChip key={t.id} size="sm" selected={aba === t.id} label={t.label} onClick={() => setAba(t.id)} />)}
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
              <FilterGroup titulo="Status" valor={statusFiltro || "todos"} onChange={(id) => setStatusFiltro(id === "todos" ? "" : id)}
                opcoes={[{ id: "todos", label: "Todos" }, { id: "online", label: "Online" }, { id: "inativo", label: "Inativo" }, { id: "offline", label: "Offline" }, { id: "closed", label: "Encerrada" }]} />
            )}
            {mostraFiltrosSessao && (
              <FilterGroup titulo="Aparelho" valor={deviceFiltro || "todos"} onChange={(id) => setDeviceFiltro(id === "todos" ? "" : id)}
                opcoes={[{ id: "todos", label: "Todos" }, { id: "Desktop", label: "Desktop" }, { id: "Notebook", label: "Notebook" }, { id: "Tablet", label: "Tablet" }, { id: "Smartphone", label: "Smartphone" }]} />
            )}
            {aba === "permanencia" && (
              <FilterGroup titulo="Agrupar permanência" valor={agruparPermanencia} onChange={setAgruparPermanencia}
                opcoes={[{ id: "tela", label: "Por tela" }, { id: "dispositivo", label: "Por aparelho" }, { id: "usuario", label: "Por usuário" }]} />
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
          ) : aba === "bloqueados" ? (
            <ListaBloqueados rows={rows} ocupado={bloqueando} onDesbloquear={perguntarDesbloquear} />
          ) : aba === "seguranca" ? (
            <ListaEventos rows={rows} excluindo={excluindo} onExcluir={perguntarExcluirEvento} />
          ) : aba === "permanencia" ? (
            <ListaPermanencia rows={rows} porUsuario={agruparPermanencia === "usuario"} />
          ) : (
            <ListaSessoes rows={rows} historico={aba === "historico"} agora={agora} excluindo={excluindo} onDetalhe={abrirDetalhe} onExcluir={perguntarExcluirSessao} />
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--pp-text-muted)]">{total} registro(s) · página {pagina + 1} de {totalPaginas}</p>
          <div className="flex gap-2">
            <button type="button" className={BTN_SECUNDARIO} disabled={pagina <= 0} onClick={() => setPagina((p) => Math.max(0, p - 1))}>Anterior</button>
            <button type="button" className={BTN_SECUNDARIO} disabled={pagina + 1 >= totalPaginas} onClick={() => setPagina((p) => p + 1)}>Próxima</button>
          </div>
        </div>
      </section>

      <DetalheSessao
        aberto={!!detalhe}
        sessao={detalhe}
        eventos={eventosDetalhe}
        pageStays={pageStaysDetalhe}
        encerrando={encerrando}
        excluindo={excluindo}
        bloqueando={bloqueando}
        onEncerrar={perguntarEncerrar}
        onBloquear={perguntarBloquear}
        onExcluir={() => perguntarExcluirSessao(detalhe, { fecharDrawer: true })}
        onFechar={fecharDetalhe}
      />
      {pergunta && <Confirmacao {...pergunta} onFechar={() => setPergunta(null)} />}
    </div>
  );
}
