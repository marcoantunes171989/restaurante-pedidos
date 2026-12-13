import { useCallback, useEffect, useRef, useState } from "react";
import { Database, Pause, Play } from "lucide-react";
import { PageHeader } from "../../components/Prime";
import { supabase } from "../../lib/supabase.js";

// ════════════════════════════════════════════════════════════
//  Monitoramento do Banco (/admin/monitoramento-banco) — só super admin.
//  Acompanha ao vivo (a cada 2s, só com a aba visível) conexões, tamanho,
//  tabelas, tempo ligado e usuários online do banco — SÓ do ambiente onde a
//  tela está sendo usada (HML mostra HML, PROD mostra PROD; mais simples e
//  mais seguro que um ambiente ler o outro, sem chave cruzada).
//
//  Sem CPU/memória: o Postgres não expõe isso por SQL comum, e a versão
//  real da Supabase para isso exigiria uma credencial de acesso total ao
//  banco — este projeto optou por não usar isso aqui.
// ════════════════════════════════════════════════════════════

const INTERVALO_MS = 2000;
const HISTORICO_MAX = 90; // 3 min de histórico a cada 2s
const USO_ALTO = 80; // % das conexões a partir do qual a tela avisa
const ERROS = {
  METRICS_NOT_CONFIGURED: "Variáveis do servidor não configuradas neste site.",
  METRICAS_INDISPONIVEIS: "Não foi possível consultar agora.",
};
const NOME_AMBIENTE = { homologacao: "Homologação", producao: "Produção" };

const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";

function formatarBytes(bytes) {
  if (bytes == null) return "—";
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatarUptime(segundos) {
  if (segundos == null) return "—";
  const dias = Math.floor(segundos / 86400);
  const horas = Math.floor((segundos % 86400) / 3600);
  const minutos = Math.floor((segundos % 3600) / 60);
  if (dias > 0) return `${dias}d ${horas}h`;
  if (horas > 0) return `${horas}h ${minutos}min`;
  return `${minutos}min`;
}

function formatarHora(data) {
  return data ? data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—";
}

function Metrica({ rotulo, valor, detalhe = null, alerta = false }) {
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="metrica">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${alerta ? "text-[#C81E4A]" : "text-[var(--pp-text)]"}`}>{valor}</p>
      {detalhe && <p className="text-[11px] text-[var(--pp-text-muted)]">{detalhe}</p>}
    </div>
  );
}

// Gráfico de linha simples (SVG, sem dependência nova). `pontos` é um
// array de { valor, hora: Date } — valor null vira buraco na linha, nunca
// um valor inventado.
function GraficoLinha({ pontos, max, cor }) {
  const largura = 300;
  const altura = 64;
  const valores = pontos.map((p) => p.valor).filter((v) => v != null);
  const topo = Math.max(max || 1, ...(valores.length ? valores : [1]));

  const segmentos = [];
  let atual = [];
  pontos.forEach((p, i) => {
    const x = (i / Math.max(1, pontos.length - 1)) * largura;
    if (p.valor == null) {
      if (atual.length) segmentos.push(atual);
      atual = [];
      return;
    }
    const y = altura - (p.valor / topo) * (altura - 4) - 2;
    atual.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });
  if (atual.length) segmentos.push(atual);

  return (
    <div>
      <svg viewBox={`0 0 ${largura} ${altura}`} className="h-28 w-full" preserveAspectRatio="none" role="img" aria-label="Conexões ativas na janela visível, com horário real">
        <line x1="0" y1={altura - 1} x2={largura} y2={altura - 1} stroke="var(--pp-border)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {segmentos.map((seg, i) => (
          <polyline key={i} points={seg.join(" ")} fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-[var(--pp-text-muted)]">
        <span>{formatarHora(pontos[0]?.hora)}</span>
        <span>{formatarHora(pontos[Math.floor(pontos.length / 2)]?.hora)}</span>
        <span>{formatarHora(pontos[pontos.length - 1]?.hora)}</span>
      </div>
    </div>
  );
}

function resumo(pontos) {
  const valores = pontos.map((p) => p.valor).filter((v) => v != null);
  if (valores.length === 0) return null;
  const media = valores.reduce((s, v) => s + v, 0) / valores.length;
  return `Mín ${Math.min(...valores)} · Média ${media.toFixed(1)} · Máx ${Math.max(...valores)}`;
}

export default function MonitoramentoBancoAdmin() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  const [historico, setHistorico] = useState([]);
  const [pausado, setPausado] = useState(false);
  const montadoRef = useRef(true);
  const consultandoRef = useRef(false);

  const carregar = useCallback(async () => {
    // Resposta lenta não empilha consultas: a próxima só sai quando esta voltar.
    if (consultandoRef.current) return;
    consultandoRef.current = true;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) { if (montadoRef.current) setErro("Sessão indisponível. Faça login novamente."); return; }
      const response = await fetch("/api/ambientes?resource=database", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (!montadoRef.current) return;
      if (!response.ok || !body?.ok) { setErro("Não foi possível carregar os dados agora."); return; }
      setDados(body.data);
      setErro(null);
      const agora = new Date();
      setAtualizadoEm(agora);
      setHistorico((atual) => {
        const valor = body.data?.ok ? (body.data.conexoesAtivas ?? null) : null;
        // Depois de uma pausa ou falha a linha fica interrompida, sem ligar os dois lados.
        const ultimo = atual[atual.length - 1];
        const buraco = ultimo && agora - ultimo.hora > 3 * INTERVALO_MS ? [{ valor: null, hora: ultimo.hora }] : [];
        return [...atual, ...buraco, { valor, hora: agora }].slice(-HISTORICO_MAX);
      });
    } catch {
      if (montadoRef.current) setErro("Não foi possível carregar os dados agora.");
    } finally {
      consultandoRef.current = false;
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    return () => { montadoRef.current = false; };
  }, []);

  useEffect(() => {
    if (pausado) return;
    const seVisivel = () => { if (!document.hidden) carregar(); };
    const t0 = setTimeout(seVisivel, 0);
    const iv = setInterval(seVisivel, INTERVALO_MS);
    document.addEventListener("visibilitychange", seVisivel);
    return () => { clearTimeout(t0); clearInterval(iv); document.removeEventListener("visibilitychange", seVisivel); };
  }, [pausado, carregar]);

  const nomeAmbiente = dados?.ambiente ? NOME_AMBIENTE[dados.ambiente] || dados.ambiente : "Este ambiente";
  const cor = dados?.ambiente === "producao" ? "#012E46" : "#F38525";
  const uso = dados?.conexoesMax > 0 && dados?.conexoesAtivas != null ? Math.round((dados.conexoesAtivas / dados.conexoesMax) * 100) : null;
  const [situacao, tomSituacao] = pausado ? ["Pausado", "bg-[#012E46]/[0.07] text-[#012E46]"]
    : erro || (dados && !dados.ok) ? ["Sem atualização", "bg-[rgba(200,30,74,0.1)] text-[#C81E4A]"]
    : ["Ao vivo", "bg-[#5E8C31]/10 text-[#3F6420]"];

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<Database />}
        titulo="Monitoramento do Banco"
        descricao="Conexões, tamanho e usuários online do banco deste site. Homologação mostra só homologação; produção, só produção."
        acao={(
          <button type="button" className={BTN_SECUNDARIO} onClick={() => setPausado((p) => !p)}>
            {pausado ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            {pausado ? "Retomar" : "Pausar"}
          </button>
        )}
      />

      {erro && (
        <div role="alert" className="rounded-2xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-4 py-2.5 text-[13px] font-semibold text-[#C81E4A]">
          {erro}
        </div>
      )}

      {!dados ? (
        !erro && <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>
      ) : !dados.ok ? (
        <div className="rounded-2xl border border-[rgba(200,30,74,0.3)] bg-[rgba(200,30,74,0.08)] px-4 py-3 text-sm font-semibold text-[#C81E4A]">
          {ERROS[dados.error] || ERROS.METRICAS_INDISPONIVEIS}
        </div>
      ) : (
        <section className={CARTAO}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-base font-semibold text-[var(--pp-text)]">
              {nomeAmbiente}
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tomSituacao}`} data-testid="situacao">{situacao}</span>
            </p>
            <p className="text-xs tabular-nums text-[var(--pp-text-muted)]">Atualizado às {formatarHora(atualizadoEm)}</p>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Metrica rotulo="Usuários online" valor={dados.usuariosOnline ?? "—"} />
            <Metrica rotulo="Conexões" valor={`${dados.conexoesAtivas ?? "—"} / ${dados.conexoesMax ?? "—"}`}
              alerta={uso !== null && uso >= USO_ALTO} detalhe={uso === null ? null : `${uso}% em uso`} />
            <Metrica rotulo="Tamanho" valor={formatarBytes(dados.tamanhoBytes)} />
            <Metrica rotulo="Tabelas" valor={dados.tabelas ?? "—"} />
            <Metrica rotulo="Ligado há" valor={formatarUptime(dados.uptimeSegundos)} />
          </div>

          <div className="mt-4">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--pp-text-muted)]">
              <span className="font-semibold text-[var(--pp-text)]">Conexões nos últimos minutos</span>
              <span className="tabular-nums">{resumo(historico)}</span>
            </div>
            <GraficoLinha pontos={historico} max={dados.conexoesMax || 1} cor={cor} />
          </div>

          <p className="mt-3 text-[11px] text-[var(--pp-text-muted)]">
            Consulta a cada 2 segundos, só com esta aba aberta. CPU e memória não aparecem porque o banco não informa isso por consulta comum.
          </p>
        </section>
      )}
    </main>
  );
}
