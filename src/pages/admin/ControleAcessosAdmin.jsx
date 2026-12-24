import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { FileSpreadsheet, FileText, ShieldCheck } from "lucide-react";
import { PageHeader, EmptyState, FilterChip, FiltersPanel, FilterGroup } from "../../components/Prime";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import DetalheSessao from "../../components/admin/acessos/DetalheSessao.jsx";
import { ListaBloqueados, ListaEventos, ListaPermanencia, ListaSessoes } from "../../components/admin/acessos/ListasAcessos.jsx";
import * as acessosApi from "../../lib/accessControl/api.js";
import { ACCESS_ALERT_TYPES as TIPOS_DE_ALERTA, ACCESS_SECURITY_TYPES as TIPOS_DE_SEGURANCA, rotuloEventoAcesso } from "../../lib/accessControl/constants.js";
import { formatarDuracao, formatarDataHora } from "../../lib/accessControl/sessionDuration.js";
import { rotuloDispositivo } from "../../lib/accessControl/deviceInfo.js";
import * as exportacao from "../../lib/accessControl/export.js";

const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const CAMPO = "mt-1 min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";

const REGISTROS_POR_PAGINA_OPCOES = [10, 20, 30, 40, 50];
const LIMITE_EXPORTACAO = 500;
const MOTIVO_PADRAO = "Bloqueado pelo administrador";
const SEM_CONTEUDO = { eventos: [], pageStays: [] };

const comoOpcoes = (pares) => pares.map(([id, label]) => ({ id, label }));

const ABAS = comoOpcoes([
  ["online", "Online"],
  ["historico", "Histórico"],
  ["permanencia", "Permanência"],
  ["bloqueados", "Bloqueados"],
  ["seguranca", "Segurança"],
]);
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
  const textoBruto = e?.message || String(e);
  if (FALTA_NO_BANCO.test(textoBruto)) return semFuncao;
  return textoBruto || padrao;
}

// Busca uma página da visão escolhida. `janela` = { limit, offset }.
function consultarVisao(aba, f, janela) {
  if (aba === "seguranca") {
    return acessosApi.listarEventosAcesso({ tipos: TIPOS_DE_SEGURANCA, desde: f.desde, ate: f.ate, lojaId: f.lojaId, ...janela });
  }
  if (aba === "permanencia") {
    return acessosApi.listarPermanenciaAcesso({ agrupar: f.agrupar, desde: f.desde, ate: f.ate, lojaId: f.lojaId, ...janela });
  }
  const historico = aba === "historico";
  return acessosApi.listarSessoesAcesso({
    modo: historico || aba !== "online" ? "historico" : "online",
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

const ESTILO_IMPRESSAO_PERMANENCIA = [
  "@page{size:A4 landscape;margin:12mm}",
  "body{font-family: 'Inter', 'Segoe UI', Arial, sans-serif;color:#012E46}",
  "table{width:100%;border-collapse:collapse;font-size:11px}",
  "th{text-align:left;font-size:9px;color:#6B7280;border-bottom:2px solid #D1D5DB;padding:6px 8px}",
  "td{padding:7px 8px;border-bottom:1px solid #F3F4F6}",
].join("");

// Página de impressão da permanência (a exportação de Excel desta visão ainda não existe).
function htmlPermanencia(dados, { empresa, agrupar }) {
  const cabecalho = ["Item", "Tempo", "Visitas", "Usuários", "Detalhe"].map((h) => `<th>${h}</th>`).join("");
  const celulasDe = (r) => [escaparHtml(r.rotulo || "—"), formatarDuracao(r.tempoMs), r.visitas, r.usuarios, escaparHtml(r.detalhe || "—")];
  const linhas = dados.map((r) => `<tr>${celulasDe(r).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Permanência</title>
    <style>${ESTILO_IMPRESSAO_PERMANENCIA}</style></head><body>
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
      <div
        className="flex gap-2"
      >
        <button type="button" className={BTN_SECUNDARIO} disabled={pagina <= 0} onClick={onAnterior}>Anterior</button>
        <button type="button" className={BTN_SECUNDARIO} disabled={pagina + 1 >= totalPaginas} onClick={onProxima}>Próxima</button>
      </div>
    </div>
  );
}

const METRICAS_ZERADAS = { online: 0, sessoesHoje: 0, tempoMedioSeg: 0, dispositivos: 0, acessosNegados: 0 };
const LISTA_VAZIA = { rows: [], total: 0 };
const UM_DIA_MS = 24 * 60 * 60 * 1000;
const AVISO_MS = 2000;
const LIMITE_ALERTAS = 8;
const TITULO_DA_PAGINA = "Controle de Acessos";
const ESPERA_TEMPO_REAL_MS = 450;
// Erros que significam "falta rodar a migration": a tela diz isso em vez da mensagem crua do banco.
const MODULO_INDISPONIVEL = /function .* does not exist|relation .* does not exist|forbidden/i;
const TEXTO_MODULO_INDISPONIVEL = "Módulo ainda não disponível. Aplique as migrations 098–103 no Supabase.";

const CLASSE_ERRO = "mt-3 rounded-xl border border-[rgba(200,30,74,0.25)] bg-[rgba(200,30,74,0.06)] px-4 py-3 text-sm font-semibold text-[#012E46]";
const CLASSE_AVISO = "mt-3 rounded-xl border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.08)] px-4 py-3 text-sm font-semibold text-[#012E46]";

// Alertas do painel: as últimas 24 horas até agora.
function janelaAlertas() {
  const fim = Date.now();
  return { desde: new Date(fim - UM_DIA_MS).toISOString(), ate: new Date(fim).toISOString() };
}

// A visão "Bloqueados" vem de outra consulta; as demais passam por `consultarVisao`.
function consultarPrincipal(aba, f, janela) {
  if (aba === "bloqueados") return acessosApi.listarDispositivosBloqueados({ lojaId: f.lojaId, somenteAtivos: true, ...janela });
  return consultarVisao(aba, f, janela);
}

// Abre a janela de impressão com o HTML pronto; devolve false se o navegador bloqueou o pop-up.
function abrirJanelaDeImpressao(html) {
  const janela = window.open("", "_blank", "width=1100,height=800");
  if (janela) {
    janela.document.write(html);
    janela.document.close();
  }
  return Boolean(janela);
}

// Empresa mostrada no seletor: a do contexto, senão a do foco, senão "todas".
function valorSeletorEmpresa(lojaContexto, lojaInfo) {
  if (lojaContexto != null && lojaContexto !== "") return String(lojaContexto);
  return lojaInfo?.id != null ? String(lojaInfo.id) : "";
}

// Nos filtros de opções, "Todos" fica guardado como "".
const semTodos = (id) => (id === "todos" ? "" : id);

// Mensagem que some sozinha depois de `ms`.
function useAviso(ms) {
  const [aviso, setAviso] = useState(() => "");
  useEffect(function apagarAvisoDepoisDeUmTempo() {
    if (aviso === "") return undefined;
    const temporizador = setTimeout(() => setAviso(""), ms);
    return () => clearTimeout(temporizador);
  }, [aviso, ms]);
  return [aviso, setAviso];
}

async function buscarConteudoDaSessao(sessionId) {
  const [{ rows: eventos }, pageStays] = await Promise.all([
    acessosApi.listarEventosAcesso({ sessionId, limit: 30 }),
    acessosApi.listarPageStaysSessao(sessionId, 40).catch(() => []),
  ]);
  return { eventos, pageStays };
}

// Sessão aberta no painel lateral, com os eventos e a permanência dela.
function useSessaoAberta() {
  const [sessao, setSessao] = useState(null);
  const [conteudo, setConteudo] = useState(SEM_CONTEUDO);
  const ultimaAbertaRef = useRef(null);

  const fechar = useCallback(() => {
    setSessao(null);
    setConteudo(SEM_CONTEUDO);
  }, []);

  const abrir = useCallback(async (nova) => {
    ultimaAbertaRef.current = nova.id;
    setSessao(nova);
    // Se a pessoa já abriu outra sessão enquanto isto carregava, a resposta velha é descartada.
    const resposta = await buscarConteudoDaSessao(nova.id).catch(() => SEM_CONTEUDO);
    if (ultimaAbertaRef.current === nova.id) setConteudo(resposta);
  }, []);

  return { sessao, conteudo, abrir, fechar };
}

// Volta para a primeira página sempre que a `chave` (filtros, visão, empresa) muda.
function usePrimeiraPaginaAoMudar(chave, irParaPrimeira) {
  useEffect(function voltarAoInicio() {
    const agendado = window.setTimeout(irParaPrimeira, 0);
    return () => clearTimeout(agendado);
  }, [chave, irParaPrimeira]);
}

// Tempo real da empresa em foco (login, logout, batimento, bloqueio): agrupa os avisos
// e recarrega pela versão mais nova de `recarregar`, sem reinscrever a escuta.
function useTempoReal(lojaId, recarregar, aoReceber) {
  const recarregarRef = useRef(recarregar);
  const timerRef = useRef(null);

  useEffect(() => { recarregarRef.current = recarregar; }, [recarregar]);

  useEffect(() => {
    const parar = acessosApi.escutarControleAcessos(() => {
      aoReceber();
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => recarregarRef.current({ silencioso: true }), ESPERA_TEMPO_REAL_MS);
    }, { lojaId });
    return () => {
      parar();
      clearTimeout(timerRef.current);
    };
  }, [lojaId, aoReceber]);
}

// Textos das janelas de confirmação de cada ação.
const pergunta = {
  encerrar: (sessao, onConfirmar) => ({
    titulo: "Encerrar sessão?", confirmar: "Encerrar sessão",
    mensagem: `Encerrar remotamente a sessão de ${sessao.usuarioNome || "este usuário"}? O acesso é derrubado na hora.`,
    onConfirmar,
  }),
  bloquear: (sessao, onConfirmar) => ({
    titulo: "Bloquear aparelho?", confirmar: "Bloquear",
    mensagem: `${sessao.usuarioNome || "O usuário"} não conseguirá entrar neste aparelho até ser desbloqueado.`,
    campo: { rotulo: "Motivo (opcional)", inicial: MOTIVO_PADRAO },
    onConfirmar,
  }),
  desbloquear: (onConfirmar) => ({
    titulo: "Desbloquear aparelho?", confirmar: "Desbloquear", perigo: false,
    mensagem: "O login volta a ser permitido neste aparelho.",
    onConfirmar,
  }),
  excluirSessao: (sessao, onConfirmar) => ({
    titulo: "Excluir registro?", confirmar: "Excluir",
    mensagem: `Excluir permanentemente o registro de acesso de ${sessao.usuarioNome || "este usuário"}? Essa ação não pode ser desfeita.`,
    onConfirmar,
  }),
  excluirEvento: (onConfirmar) => ({
    titulo: "Excluir evento?", confirmar: "Excluir",
    mensagem: "Excluir este evento de segurança? Essa ação não pode ser desfeita.",
    onConfirmar,
  }),
};

function BotoesExportar({ onExcel, onPdf }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={BTN_SECUNDARIO} onClick={onExcel}><FileSpreadsheet size={15} aria-hidden="true" />Exportar Excel</button>
      <button type="button" className={BTN_SECUNDARIO} onClick={onPdf}><FileText size={15} aria-hidden="true" />Exportar PDF</button>
    </div>
  );
}

// Período e filtros da visão; Bloqueados não tem nenhum.
function PainelFiltros({ aba, periodo, agruparPermanencia, statusFiltro, deviceFiltro, onStatus, onAparelho, onAgrupar }) {
  const comSessoes = aba === "online" || aba === "historico";
  const comPeriodo = aba !== "bloqueados";
  const permanencia = aba === "permanencia";
  if (!comPeriodo && !comSessoes && !permanencia) return null;

  return (
    <FiltersPanel className={`mt-3 ${comSessoes ? "lg:grid-cols-3" : "sm:grid-cols-1 lg:grid-cols-2"}`}>
      {comPeriodo && (
        <div className="min-w-0">
          <p className={`mb-1.5 ${ROTULO}`}>Período</p>
          <FiltroPeriodo {...periodo} />
        </div>
      )}
      {comSessoes && <FilterGroup titulo="Status" valor={statusFiltro || "todos"} onChange={onStatus} opcoes={OPCOES_STATUS} />}
      {comSessoes && <FilterGroup titulo="Aparelho" valor={deviceFiltro || "todos"} onChange={onAparelho} opcoes={OPCOES_APARELHO} />}
      {permanencia && <FilterGroup titulo="Agrupar permanência" valor={agruparPermanencia} onChange={onAgrupar} opcoes={OPCOES_AGRUPAMENTO} />}
    </FiltersPanel>
  );
}

const CLASSE_DO_CAMPO_BUSCA = "block flex-1 text-xs font-semibold text-[var(--pp-text-muted)] sm:min-w-[14rem]";

function ControlesDaLista({ comBusca, busca, onBusca, isSuperAdmin, empresa, lojas, onEmpresa, pageSize, onPageSize, onLimpar }) {
  return (
    <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      {comBusca && (
        <label className={CLASSE_DO_CAMPO_BUSCA}>
          Buscar usuário
          <input value={busca} onChange={(e) => onBusca(e.target.value)} placeholder="Nome ou e-mail" className={CAMPO} />
        </label>
      )}
      {isSuperAdmin && (
        <label className="block text-xs font-semibold text-[var(--pp-text-muted)]">
          Empresa em foco
          <select name="empresa" value={empresa} className={CAMPO} onChange={(e) => onEmpresa(e.target.value)}>
            <option
              value=""
            >Todas as empresas</option>
            {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
        </label>
      )}
      <label className="block text-xs font-semibold text-[var(--pp-text-muted)]">
        Por página
        <select name="por-pagina" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className={CAMPO}>
          {REGISTROS_POR_PAGINA_OPCOES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <button type="button" className={BTN_SECUNDARIO} onClick={onLimpar}>Limpar filtros</button>
    </div>
  );
}

// Carregando, vazio ou a lista da visão.
function CorpoDaLista({ carregando, vazio, nomeEmpresa, aba, ...lista }) {
  if (carregando) return <p className="py-10 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</p>;
  if (vazio) {
    return (
      <EmptyState
        titulo={`Nenhum acesso encontrado para ${nomeEmpresa}.`}
        dica={aba === "online" ? "Ninguém online agora. Veja o Histórico ou aguarde: a lista atualiza sozinha." : "Ajuste o período ou a busca."}
      />
    );
  }
  return <ListaDaVisao aba={aba} {...lista} />;
}

const SELECAO_INICIAL = {
  aba: "online",
  agrupar: "tela",
  periodo: "hoje",
  ini: "",
  fim: "",
  busca: "",
  status: "",
  aparelho: "",
  pageSize: 10,
};

// Visão e filtros escolhidos na tela. `mudar` aceita só os campos que mudaram.
function useSelecaoAcessos() {
  const [selecao, setSelecao] = useState(SELECAO_INICIAL);
  const mudar = useCallback((parte) => setSelecao((atual) => ({ ...atual, ...parte })), []);
  const limpar = useCallback(
    () => mudar({ busca: "", status: "", aparelho: "", periodo: "hoje", pageSize: SELECAO_INICIAL.pageSize }),
    [mudar],
  );
  return [selecao, mudar, limpar];
}

// Carrega a lista da visão, os indicadores e os alertas. Só a carga mais recente grava na tela;
// `silencioso` (tempo real, depois de ações) não mostra "Carregando…" nem apaga a lista em falha.
// Ao trocar a empresa em foco, descarta os dados da anterior e avisa `aoTrocarEmpresa`.
function useCargaAcessos({ aba, filtros, pagina, pageSize, lojaInfoId, aoTrocarEmpresa }) {
  const [carregando, setCarregando] = useState(() => true);
  const [mensagemErro, setMensagemErro] = useState("");
  const [lista, setLista] = useState(LISTA_VAZIA);
  const [metricas, setMetricas] = useState(METRICAS_ZERADAS);
  const [alertas, setAlertas] = useState([]);
  const cargaRef = useRef(0);
  const lojaAnteriorRef = useRef(lojaInfoId ?? null);

  useEffect(() => {
    const atual = lojaInfoId ?? null;
    if (lojaAnteriorRef.current === atual) return;
    lojaAnteriorRef.current = atual;
    setLista(LISTA_VAZIA);
    setAlertas([]);
    aoTrocarEmpresa();
  }, [lojaInfoId, aoTrocarEmpresa]);

  // Uma carga completa: a lista da visão, depois os indicadores e por fim os alertas das últimas 24h.
  const carregar = useCallback(async (opcoes = {}) => {
    const numeroDaCarga = ++cargaRef.current;
    const ehAMaisRecente = () => numeroDaCarga === cargaRef.current;
    const mostrarProgresso = !(opcoes.silencioso ?? false);
    if (mostrarProgresso) {
      setCarregando(true);
      setMensagemErro("");
    }
    const buscarTudo = async () => {
      const daVisao = await consultarPrincipal(aba, filtros, { limit: pageSize, offset: pagina * pageSize });
      if (!ehAMaisRecente()) return;
      setLista({ rows: daVisao.rows, total: daVisao.total });

      const resumo = await acessosApi.metricasSessoesAcesso({ desde: filtros.desde, ate: filtros.ate, lojaId: filtros.lojaId });
      if (!ehAMaisRecente()) return;
      setMetricas(resumo);

      const { rows: eventosDeAlerta } = await acessosApi.listarEventosAcesso({
        tipos: TIPOS_DE_ALERTA,
        ...janelaAlertas(),
        lojaId: filtros.lojaId,
        offset: 0,
        limit: LIMITE_ALERTAS,
      });
      if (!ehAMaisRecente()) return;
      setAlertas(eventosDeAlerta);
    };
    const tratarFalha = (falha) => {
      if (!ehAMaisRecente()) return;
      const texto = falha?.message || String(falha);
      if (MODULO_INDISPONIVEL.test(texto)) setMensagemErro(TEXTO_MODULO_INDISPONIVEL);
      else if (mostrarProgresso) setMensagemErro(texto || "Falha ao carregar sessões.");
      if (mostrarProgresso) {
        setLista(LISTA_VAZIA);
        setAlertas([]);
      }
    };
    await buscarTudo().catch(tratarFalha).finally(() => {
      if (ehAMaisRecente()) setCarregando(false);
    });
  }, [aba, filtros, pagina, pageSize]);

  // Carregar é buscar dados fora do React: mudou o filtro, a visão ou a página, busca de novo.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carregar liga e desliga o "Carregando…" desta busca
  useEffect(() => { void carregar(); }, [carregar]);

  return { carregando, erro: mensagemErro, setErro: setMensagemErro, lista, metricas, alertas, carregar };
}

// Avisos de sucesso e textos de falha das ações (o que a pessoa lê na tela).
const AVISO_ACAO = {
  encerrada: "Sessão encerrada. O dispositivo foi desconectado imediatamente.",
  bloqueado: "Dispositivo bloqueado. Sessões ativas foram encerradas imediatamente.",
  desbloqueado: "Dispositivo desbloqueado.",
  sessaoExcluida: "Registro de sessão excluído.",
  eventoExcluido: "Evento excluído.",
  permanenciaSoPdf: "Exportação de permanência: use PDF nesta aba por enquanto.",
  csvGerado: "Exportação Excel (CSV) gerada.",
  janelaDeImpressao: "Janela de PDF/impressão aberta.",
};
const ERRO_SEM_APARELHO = "Esta sessão ainda não tem ID de aparelho. Peça um novo login após aplicar a migration 101.";
const ERRO_PERMITIR_POPUP_PERMANENCIA = "Permita pop-ups para gerar o PDF.";
const ERRO_PERMITIR_POPUP = "Permita pop-ups para gerar o PDF / impressão.";

// Ações que mexem no banco (encerrar, bloquear, excluir). Cada uma recarrega a tela em silêncio
// no fim e mostra no `erro` o que deu errado, dizendo qual migration falta quando for o caso.
function useAcoesAcesso({ sessaoAberta, fecharSessao, recarregar, setErro, setAviso, irParaBloqueados }) {
  const [ocupacao, setOcupacao] = useState({ encerrando: false, excluindo: false, bloqueando: false });
  const { encerrando, excluindo, bloqueando } = ocupacao;
  const ligarOcupacao = (chave, ligado) => setOcupacao((atual) => ({ ...atual, [chave]: ligado }));

  // Liga o indicador `chave` enquanto a ação roda; se falhar, mostra o erro traduzido.
  async function rodar(chave, acao, textosDeErro) {
    ligarOcupacao(chave, true);
    await acao()
      .catch((falha) => setErro(textoDoErro(falha, textosDeErro)))
      .finally(() => ligarOcupacao(chave, false));
  }

  async function encerrar() {
    if (!sessaoAberta?.id) return;
    const falhas = { semFuncao: "Para encerrar remotamente, aplique a migration 099 no Supabase.", padrao: "Não foi possível encerrar a sessão." };
    await rodar("encerrando", async () => {
      await acessosApi.encerrarSessaoRemota(sessaoAberta.id);
      setAviso(AVISO_ACAO.encerrada);
      fecharSessao();
      await recarregar();
    }, falhas);
  }

  async function bloquear(motivo) {
    if (!sessaoAberta?.deviceId) return setErro(ERRO_SEM_APARELHO);
    const falhas = { semFuncao: "Para bloquear dispositivos, aplique a migration 101 no Supabase.", padrao: "Não foi possível bloquear o dispositivo." };
    await rodar("bloqueando", async () => {
      const { deviceId, id: sessionId, userId, lojaId, os, browser, ipAddress: ip } = sessaoAberta;
      await acessosApi.bloquearDispositivoAcesso({
        deviceId,
        sessionId,
        userId,
        lojaId,
        motivo: motivo || MOTIVO_PADRAO,
        deviceLabel: rotuloDispositivo(sessaoAberta),
        os,
        browser,
        ip,
      });
      setAviso(AVISO_ACAO.bloqueado);
      fecharSessao();
      irParaBloqueados();
      await recarregar();
    }, falhas);
  }

  async function desbloquear(dispositivo) {
    if (!dispositivo?.id) return;
    await rodar("bloqueando", async () => {
      await acessosApi.desbloquearDispositivoAcesso(dispositivo.id);
      setAviso(AVISO_ACAO.desbloqueado);
      await recarregar();
    }, { padrao: "Falha ao desbloquear." });
  }

  async function excluirSessao(sessao, opcoes = {}) {
    if (!sessao?.id) { return; }
    const falhas = { semFuncao: "Para excluir, aplique a migration 100 no Supabase.", padrao: "Não foi possível excluir." };
    await rodar("excluindo", async () => {
      await acessosApi.excluirSessaoAcesso(sessao.id);
      setAviso(AVISO_ACAO.sessaoExcluida);
      const eraAAberta = sessaoAberta?.id === sessao.id;
      if (opcoes.fecharDrawer || eraAAberta) fecharSessao();
      await recarregar();
    }, falhas);
  }

  async function excluirEvento(evento) {
    if (!evento?.id) return;
    const falhas = { semFuncao: "Para excluir eventos, aplique a migration 100 no Supabase.", padrao: "Não foi possível excluir o evento." };
    await rodar("excluindo", async () => {
      await acessosApi.excluirEventoAcesso(evento.id);
      setAviso(AVISO_ACAO.eventoExcluido);
      await recarregar();
    }, falhas);
  }

  return { encerrando, excluindo, bloqueando, encerrar, bloquear, desbloquear, excluirSessao, excluirEvento };
}

// Exportação da visão atual (Excel/CSV e PDF/impressão), com a mesma consulta da lista, sem paginar.
function useExportacao({ aba, filtros, nomeEmpresa, agrupar, setAviso, setErro }) {
  const buscarDados = async () => {
    const resposta = await consultarVisao(aba, filtros, { limit: LIMITE_EXPORTACAO, offset: 0 });
    return resposta.rows;
  };

  async function exportarExcel() {
    if (aba === "permanencia") return setAviso(AVISO_ACAO.permanenciaSoPdf);
    await buscarDados()
      .then((dados) => {
        if (aba === "seguranca") exportacao.exportarEventosExcel(dados);
        else exportacao.exportarSessoesExcel(dados, { aba });
        setAviso(AVISO_ACAO.csvGerado);
      })
      .catch((falha) => setErro(textoDoErro(falha, { padrao: "Falha ao exportar." })));
  }

  async function exportarPdf() {
    const empresa = nomeEmpresa || "Pedido Prime";
    const imprimir = (dados) => {
      if (aba === "permanencia") return abrirJanelaDeImpressao(htmlPermanencia(dados, { empresa, agrupar }));
      if (aba === "seguranca") return exportacao.exportarEventosPdf(dados, { empresa });
      return exportacao.exportarSessoesPdf(dados, { aba, empresa });
    };
    await buscarDados()
      .then((dados) => {
        if (imprimir(dados)) return setAviso(AVISO_ACAO.janelaDeImpressao);
        setErro(aba === "permanencia" ? ERRO_PERMITIR_POPUP_PERMANENCIA : ERRO_PERMITIR_POPUP);
      })
      .catch((falha) => setErro(textoDoErro(falha, { padrao: "Falha ao gerar PDF." })));
  }

  return { exportarExcel, exportarPdf };
}

// Tela Administração > Controle de Acessos. A empresa vem do foco da barra lateral:
// ao trocá-la, sessões, aparelhos e a escuta em tempo real passam para a nova loja.
export default function ControleAcessosAdmin(propriedades) {
  const { lojaInfo = null, lojas = [], isSuperAdmin = false, lojaContexto = null, onLojaContextoChange = null } = propriedades;
  const [selecao, mudar, limparFiltros] = useSelecaoAcessos();
  const { aba, agrupar, periodo, ini, fim, busca, status, aparelho, pageSize } = selecao;
  const [pagina, setPagina] = useState(() => 0);
  const [aoVivo, setAoVivo] = useState(() => false);
  const [perguntaAberta, setPerguntaAberta] = useState(null); // confirmação aberta
  const [contextoIniciadoEm, setContextoIniciadoEm] = useState(() => Date.now());

  const buscaDebounced = useValorAtrasado(busca, 350).trim();
  const agora = useRelogio(30_000);
  const [aviso, setAviso] = useAviso(AVISO_MS);
  const { sessao: sessaoAberta, conteudo: conteudoDaSessao, abrir: abrirSessao, fechar: fecharSessao } = useSessaoAberta();

  const range = useMemo(() => rangePeriodo(periodo, ini, fim), [periodo, ini, fim]);
  // Sem empresa em foco, valem todas as empresas.
  const lojaIdEfetiva = lojaInfo?.id == null ? null : Number(lojaInfo.id);
  const nomeEmpresaFoco = lojaInfo?.nome || (!isSuperAdmin ? "Empresa" : "Todas as empresas");

  // O que as consultas precisam saber dos filtros da tela.
  const filtros = useMemo(() => ({
    agrupar,
    busca: buscaDebounced,
    status,
    aparelho,
    desde: range.desde,
    ate: range.ate,
    lojaId: lojaIdEfetiva,
  }), [agrupar, buscaDebounced, status, aparelho, lojaIdEfetiva, range.desde, range.ate]);

  // Contexto novo ao trocar a empresa: página, sessão aberta e "ao vivo" voltam ao começo.
  const aoTrocarEmpresa = useCallback(() => {
    fecharSessao();
    setAoVivo(false);
    setPagina(0);
    setContextoIniciadoEm(Date.now());
  }, [fecharSessao]);

  const { carregando, erro, setErro, lista, metricas, alertas, carregar } = useCargaAcessos({
    aba, filtros, pagina, pageSize, lojaInfoId: lojaInfo?.id, aoTrocarEmpresa,
  });

  const irParaPrimeiraPagina = useCallback(() => setPagina(0), []);
  usePrimeiraPaginaAoMudar(
    JSON.stringify([aba, agrupar, buscaDebounced, status, aparelho, periodo, lojaIdEfetiva, pageSize]),
    irParaPrimeiraPagina,
  );

  const marcarAoVivo = useCallback(() => setAoVivo(true), []);
  useTempoReal(lojaIdEfetiva, carregar, marcarAoVivo);

  const acoes = useAcoesAcesso({
    sessaoAberta,
    fecharSessao,
    recarregar: () => carregar({ silencioso: true }),
    setErro,
    setAviso,
    irParaBloqueados: () => mudar({ aba: "bloqueados" }),
  });
  const { exportarExcel, exportarPdf } = useExportacao({
    aba, filtros, nomeEmpresa: lojaInfo?.nome, agrupar, setAviso, setErro,
  });

  const perguntar = setPerguntaAberta;
  const trocarEmpresa = (valor) => {
    if (typeof onLojaContextoChange === "function") onLojaContextoChange(valor ? Number(valor) : null);
  };
  const totalPaginas = Math.max(1, Math.ceil(lista.total / pageSize));
  const cabecalhoDaPagina = {
    icone: <ShieldCheck />,
    titulo: TITULO_DA_PAGINA,
    descricao: `Sessões e aparelhos de ${nomeEmpresaFoco}, atualizados em tempo real.`,
    acao: <BotoesExportar onExcel={exportarExcel} onPdf={exportarPdf} />,
  };

  return (
    <div className="mx-auto max-w-7xl space-y-3 px-1 pb-8">
      <PageHeader {...cabecalhoDaPagina} />

      <Indicadores metricas={metricas} aoVivo={aoVivo} isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} contextoIniciadoEm={contextoIniciadoEm} />

      <AlertasRecentes alertas={alertas} onVerSeguranca={() => mudar({ aba: "seguranca" })} />

      <section className={CARTAO} aria-label="Acessos">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Visão">
          {ABAS.map((t) => <FilterChip key={t.id} size="sm" selected={aba === t.id} label={t.label} onClick={() => mudar({ aba: t.id })} />)}
        </div>

        <PainelFiltros
          aba={aba}
          periodo={{ valor: periodo, onMudar: (valor) => mudar({ periodo: valor }), ini, fim, onIni: (valor) => mudar({ ini: valor }), onFim: (valor) => mudar({ fim: valor }) }}
          agruparPermanencia={agrupar}
          statusFiltro={status}
          deviceFiltro={aparelho}
          onStatus={(id) => mudar({ status: semTodos(id) })}
          onAparelho={(id) => mudar({ aparelho: semTodos(id) })}
          onAgrupar={(valor) => mudar({ agrupar: valor })}
        />

        <ControlesDaLista
          comBusca={aba === "online" || aba === "historico"}
          busca={busca}
          onBusca={(valor) => mudar({ busca: valor })}
          isSuperAdmin={isSuperAdmin}
          empresa={valorSeletorEmpresa(lojaContexto, lojaInfo)}
          lojas={lojas}
          onEmpresa={trocarEmpresa}
          pageSize={pageSize}
          onPageSize={(n) => mudar({ pageSize: n })}
          onLimpar={limparFiltros}
        />

        {erro && <p role="alert" className={CLASSE_ERRO}>{erro}</p>}
        {aviso && <p role="status" className={CLASSE_AVISO}>{aviso}</p>}

        <div className="mt-3">
          <CorpoDaLista
            carregando={carregando}
            vazio={lista.rows.length === 0}
            nomeEmpresa={nomeEmpresaFoco}
            aba={aba}
            rows={lista.rows}
            agruparPermanencia={agrupar}
            agora={agora}
            bloqueando={acoes.bloqueando}
            excluindo={acoes.excluindo}
            onDesbloquear={(dispositivo) => perguntar(pergunta.desbloquear(() => acoes.desbloquear(dispositivo)))}
            onExcluirEvento={(evento) => perguntar(pergunta.excluirEvento(() => acoes.excluirEvento(evento)))}
            onDetalhe={abrirSessao}
            onExcluirSessao={(sessao, opcoes) => perguntar(pergunta.excluirSessao(sessao, () => acoes.excluirSessao(sessao, opcoes)))}
          />
        </div>

        <Paginacao
          total={lista.total}
          pagina={pagina}
          totalPaginas={totalPaginas}
          onAnterior={() => setPagina((p) => Math.max(0, p - 1))}
          onProxima={() => setPagina((p) => p + 1)}
        />
      </section>

      <DetalheSessao
        aberto={sessaoAberta !== null}
        sessao={sessaoAberta}
        eventos={conteudoDaSessao.eventos}
        pageStays={conteudoDaSessao.pageStays}
        encerrando={acoes.encerrando}
        excluindo={acoes.excluindo}
        bloqueando={acoes.bloqueando}
        onEncerrar={() => perguntar(pergunta.encerrar(sessaoAberta, acoes.encerrar))}
        onBloquear={() => perguntar(pergunta.bloquear(sessaoAberta, acoes.bloquear))}
        onExcluir={() => perguntar(pergunta.excluirSessao(sessaoAberta, () => acoes.excluirSessao(sessaoAberta, { fecharDrawer: true })))}
        onFechar={fecharSessao}
      />
      {perguntaAberta && <Confirmacao {...perguntaAberta} onFechar={() => setPerguntaAberta(null)} />}
    </div>
  );
}
