import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Database, RefreshCw, Users } from "lucide-react";
import { PageHeader, PrimeButton } from "../../components/Prime";
import { supabase } from "../../lib/supabase.js";

// ════════════════════════════════════════════════════════════
//  Monitoramento do Banco (/admin/monitoramento-banco) — só super admin.
//  Acompanha em tempo real (polling a cada 2s) o tamanho, conexões, número
//  de tabelas, uptime e usuários online do banco — SÓ do ambiente onde a
//  tela está sendo usada (HML mostra HML, PROD mostra PROD; mais simples
//  e mais seguro que um ambiente ler o outro, sem chave cruzada). Traz um
//  gráfico de linha de conexões ativas com horário real embaixo (pra
//  cruzar com o horário do dia e enxergar gargalo) e um resumo mín/média/
//  máx da janela visível.
//
//  Sem CPU/memória: o Postgres não expõe isso por SQL comum, e a versão
//  real da Supabase para isso exigiria uma credencial de acesso total ao
//  banco — este projeto optou por não usar isso aqui. Os números abaixo
//  são reais, de carga (conexões, tamanho, tabelas, uptime, online).
// ════════════════════════════════════════════════════════════

const INTERVALO_MS = 2000;
const HISTORICO_MAX = 90; // 3 min de histórico a cada 2s
const ERROS = {
  METRICS_NOT_CONFIGURED: "Variáveis do servidor não configuradas neste site.",
  METRICAS_INDISPONIVEIS: "Não foi possível consultar agora.",
};
const NOME_AMBIENTE = { homologacao: "Homologação", producao: "Produção" };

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

function Barra({ valor, max, tom = "azul" }) {
  const pct = max > 0 ? Math.min(100, Math.round((valor / max) * 100)) : 0;
  const cores = { azul: "bg-[#012E46]", laranja: "bg-[#F38525]" };
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F3F4F6]">
      <div className={`h-full rounded-full ${cores[tom]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Metrica({ rotulo, valor }) {
  return (
    <div className="rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] p-3">
      <p className="text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">{rotulo}</p>
      <p className="mt-1 text-lg font-black text-[#111111]">{valor}</p>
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

  const primeira = pontos.find((p) => p.hora)?.hora || null;
  const ultima = [...pontos].reverse().find((p) => p.hora)?.hora || null;
  const meio = pontos[Math.floor(pontos.length / 2)]?.hora || null;

  return (
    <div>
      <svg viewBox={`0 0 ${largura} ${altura}`} className="h-16 w-full" preserveAspectRatio="none" role="img" aria-label="Conexões ativas na janela visível, com horário real">
        {segmentos.map((seg, i) => (
          <polyline key={i} points={seg.join(" ")} fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </svg>
      <div className="mt-0.5 flex justify-between text-[10px] text-[#9CA3AF]">
        <span>{formatarHora(primeira)}</span>
        <span>{formatarHora(meio)}</span>
        <span>{formatarHora(ultima)}</span>
      </div>
    </div>
  );
}

function ResumoJanela({ pontos }) {
  const valores = pontos.map((p) => p.valor).filter((v) => v != null);
  if (valores.length === 0) return null;
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const media = valores.reduce((s, v) => s + v, 0) / valores.length;
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div>
        <p className="text-[10px] uppercase tracking-wide text-[#6B7280]">Mín</p>
        <p className="text-sm font-bold text-[#111111]">{min}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wide text-[#6B7280]">Média</p>
        <p className="text-sm font-bold text-[#111111]">{media.toFixed(1)}</p>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wide text-[#6B7280]">Máx</p>
        <p className="text-sm font-bold text-[#111111]">{max}</p>
      </div>
    </div>
  );
}

export default function MonitoramentoBancoAdmin() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [atualizadoEm, setAtualizadoEm] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [historico, setHistorico] = useState([]);
  const montadoRef = useRef(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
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
        const lista = [...atual, { valor, hora: agora }];
        return lista.length > HISTORICO_MAX ? lista.slice(lista.length - HISTORICO_MAX) : lista;
      });
    } catch {
      if (montadoRef.current) setErro("Não foi possível carregar os dados agora.");
    } finally {
      if (montadoRef.current) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    const t0 = setTimeout(carregar, 0);
    const iv = setInterval(carregar, INTERVALO_MS);
    return () => { montadoRef.current = false; clearTimeout(t0); clearInterval(iv); };
  }, [carregar]);

  const nomeAmbiente = dados?.ambiente ? NOME_AMBIENTE[dados.ambiente] || dados.ambiente : "Este ambiente";
  const cor = dados?.ambiente === "producao" ? "#012E46" : "#F38525";
  const tomBarra = dados?.ambiente === "producao" ? "azul" : "laranja";

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-1 pb-8">
      <PageHeader
        icone={<Database className="h-5 w-5" />}
        titulo="Monitoramento do Banco"
        descricao={`Conexões, tamanho, tabelas e usuários online de ${nomeAmbiente}, ao vivo a cada 2 segundos.`}
        indicadores={[
          { rotulo: atualizadoEm ? `Atualizado às ${formatarHora(atualizadoEm)}` : "Carregando…", valor: "●", tom: "neutro" },
        ]}
        acao={(
          <PrimeButton variante="ghost" onClick={carregar} disabled={carregando}>
            <RefreshCw className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`} /> Atualizar
          </PrimeButton>
        )}
      />

      {erro && (
        <div role="alert" className="rounded-2xl border border-[#F3C1CE] bg-[#FDF0F3] px-4 py-2.5 text-[12px] font-semibold text-[#9F1239]">
          {erro}
        </div>
      )}

      <p className="text-[11px] text-[#6B7280]">
        Cada ambiente mostra só os próprios dados (HML mostra HML, PROD mostra PROD) — mais simples e mais
        seguro que um ambiente ler o outro. Sem CPU/memória: o Postgres não expõe isso por SQL comum.
      </p>

      {!dados ? (
        <p className="text-sm text-[#6B7280]">Carregando…</p>
      ) : !dados.ok ? (
        <div className="rounded-2xl border border-[#F3C1CE] bg-[#FDF0F3] px-4 py-3 text-sm font-semibold text-[#9F1239]">
          {ERROS[dados.error] || ERROS.METRICAS_INDISPONIVEIS}
        </div>
      ) : (
        <article className="flex flex-col gap-4 rounded-2xl border border-[#D1D5DB] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${dados.ambiente === "producao" ? "bg-[#012E46] text-white" : "bg-[#F38525]/10 text-[#F38525]"}`}>
                <Database className="h-4 w-4" />
              </span>
              <p className="text-sm font-bold uppercase tracking-wider text-[#6B7280]">{nomeAmbiente}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#B8DFC4] bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-bold text-[#166534]">
              <Activity className="h-3 w-3" /> ao vivo · 2s
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] p-3">
            <Users className="h-4 w-4 text-[#6B7280]" />
            <p className="text-sm text-[#6B7280]">Usuários online agora</p>
            <p className="ml-auto text-xl font-black text-[#111111]">{dados.usuariosOnline ?? "—"}</p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-[#6B7280]">
              <span>Conexões (janela visível: {historico.length * (INTERVALO_MS / 1000)}s)</span>
              <span className="font-semibold text-[#111111]">{dados.conexoesAtivas ?? "—"} / {dados.conexoesMax ?? "—"}</span>
            </div>
            <GraficoLinha pontos={historico} max={dados.conexoesMax || 1} cor={cor} />
            <div className="mt-2">
              <Barra valor={dados.conexoesAtivas || 0} max={dados.conexoesMax || 1} tom={tomBarra} />
            </div>
            <div className="mt-3">
              <ResumoJanela pontos={historico} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Metrica rotulo="Tamanho" valor={formatarBytes(dados.tamanhoBytes)} />
            <Metrica rotulo="Tabelas" valor={dados.tabelas ?? "—"} />
            <Metrica rotulo="Uptime" valor={formatarUptime(dados.uptimeSegundos)} />
            <Metrica rotulo="Medido às" valor={dados.medidoEm ? formatarHora(new Date(dados.medidoEm)) : "—"} />
          </div>
        </article>
      )}
    </div>
  );
}
