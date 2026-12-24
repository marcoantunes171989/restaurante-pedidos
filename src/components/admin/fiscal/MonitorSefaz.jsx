import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, HelpCircle, RefreshCw, Siren, Wrench, History, BellRing } from "lucide-react";
import { buscarEmitenteFiscal } from "../../../lib/fiscal/fiscalApi";
import { DOCUMENTOS, UFS_SEFAZ } from "../../../lib/fiscal/sefazMapa";
import {
  STATUS, ROTULO_FONTE, chamarMonitor, linhasPorUf, linhasPorAutorizador, resumo, orientacao, nomeAutorizador,
} from "../../../lib/fiscal/monitorSefaz";
import GraficoHorasSefaz from "./GraficoHorasSefaz";
import AoVivoSefaz from "./AoVivoSefaz";
import AvisoSefazWhatsapp from "./AvisoSefazWhatsapp";

// ════════════════════════════════════════════════════════════
//  Monitor SEFAZ: status de NFC-e, NF-e e CT-e nas 27 UFs, com contingência.
//  Só leitura (a única escolha é a do certificado, pelo administrador geral).
//  Atualiza sozinho a cada 1 min enquanto a aba está visível.
// ════════════════════════════════════════════════════════════

const ATUALIZA_MS = 60 * 1000;

const TOM = {
  operando: { Icone: CheckCircle2, texto: "text-[#1F7A3D]", caixa: "border-[#1F7A3D]/30 bg-[#EAF6EE]", ponto: "bg-[#1F7A3D]" },
  instavel: { Icone: AlertTriangle, texto: "text-[#8A5300]", caixa: "border-[#F2C36B] bg-[#FEF3E2]", ponto: "bg-[#E59A0B]" },
  indisponivel: { Icone: XCircle, texto: "text-[#C81E4A]", caixa: "border-[#C81E4A]/40 bg-[#FDECEF]", ponto: "bg-[#C81E4A]" },
  sem_dados: { Icone: HelpCircle, texto: "text-[var(--pp-text-muted)]", caixa: "border-[var(--pp-border)] bg-white", ponto: "bg-[#9AA5AD]" },
};
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white";

const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");
const diaHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const nomeDoc = (id) => DOCUMENTOS.find((d) => d.id === id)?.nome || id;

function Selo({ status }) {
  const t = TOM[status];
  return (
    <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${t.texto}`}>
      <t.Icone size={14} aria-hidden="true" />{STATUS[status].rotulo}
    </span>
  );
}

/**
 * @param {{ supabase:object, lojaInfo?:object, lojas?:Array, isSuperAdmin?:boolean,
 *           buscar?:(corpo:object)=>Promise<object> }} p
 */
export default function MonitorSefaz({ supabase, lojaInfo, lojas = [], isSuperAdmin = false, buscar = null, avisoApi = null }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(true);
  const [documento, setDocumento] = useState("nfce");
  const [soProblemas, setSoProblemas] = useState(false);
  const [ufAberta, setUfAberta] = useState(null);
  const [emitenteUf, setEmitenteUf] = useState({ lojaId: null, uf: "" });
  const [agora, setAgora] = useState(() => Date.now());
  const [recebidoEm, setRecebidoEm] = useState(null);
  const emAndamento = useRef(false);

  const chamar = useMemo(() => buscar || ((corpo) => chamarMonitor(supabase, corpo)), [buscar, supabase]);

  const carregar = useCallback(async (corpo = { acao: "sefaz_monitor" }) => {
    if (emAndamento.current) return;
    emAndamento.current = true;
    const pedido = chamar(corpo);
    await Promise.resolve();
    setOcupado(true);
    const r = await pedido;
    if (r?.ok) { setDados(r); setErro(r.aviso || ""); setRecebidoEm(Date.now()); } else setErro(r?.erro || "Não foi possível ler o monitor.");
    setAgora(Date.now());
    setOcupado(false);
    emAndamento.current = false;
  }, [chamar]);

  useEffect(() => {
    const primeira = setTimeout(() => carregar(), 0);
    const t = setInterval(() => {
      setAgora(Date.now());
      if (document.visibilityState === "visible") carregar();
    }, ATUALIZA_MS);
    const aoVoltar = () => { if (document.visibilityState === "visible") carregar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { clearTimeout(primeira); clearInterval(t); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [carregar]);

  useEffect(() => {
    let vivo = true;
    if (lojaInfo?.id == null) return undefined;
    buscarEmitenteFiscal(supabase, lojaInfo.id)
      .then((e) => { if (vivo) setEmitenteUf({ lojaId: lojaInfo.id, uf: String(e?.uf || "").toUpperCase() }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [supabase, lojaInfo?.id]);

  // Só vale a UF lida para a empresa que está em foco agora.
  const ufLoja = lojaInfo?.id != null && emitenteUf.lojaId === lojaInfo.id ? emitenteUf.uf : "";

  // O gráfico já abre no estado da loja; tocar em outro estado troca.
  const ufGrafico = ufAberta || (UFS_SEFAZ.includes(ufLoja) ? ufLoja : "SP");

  const porDocumento = useMemo(
    () => Object.fromEntries(DOCUMENTOS.map((d) => [d.id, linhasPorUf(dados, d.id, agora)])),
    [dados, agora],
  );
  const linhas = porDocumento[documento];
  const totais = resumo(linhas);
  const autorizadores = useMemo(() => linhasPorAutorizador(dados, documento, agora), [dados, documento, agora]);
  const visiveis = soProblemas ? linhas.filter((l) => l.status !== "operando" || l.contingencia) : linhas;
  const aberta = linhas.find((l) => l.uf === ufAberta) || null;

  if (!dados) {
    return (
      <div className={`${CARTAO} p-4`} data-testid="monitor-sefaz">
        <p className={`text-[13px] ${erro ? "font-semibold text-[#C81E4A]" : "text-[var(--pp-text-muted)]"}`}>{erro || "Consultando as SEFAZ…"}</p>
        {erro && <button type="button" onClick={() => carregar()} className="mt-2 min-h-9 rounded-xl bg-[#012E46] px-3 text-[13px] font-semibold text-white">Tentar de novo</button>}
      </div>
    );
  }

  const { coleta, contingencia, historico } = dados;
  const falhas = Object.values(coleta.fontes || {}).filter((f) => f && !f.ok).length;
  const semCertificado = coleta.lojaCertificadoId == null;

  return (
    <div className="space-y-3" data-testid="monitor-sefaz">
      {ufLoja && porDocumento.nfce.some((l) => l.uf === ufLoja) && (
        <section className={`${CARTAO} p-4`} data-testid="monitor-minha-uf" aria-label={`Sua loja, ${ufLoja}`}>
          <p className="flex items-center gap-2 text-[15px] font-semibold text-[#012E46]"><BellRing size={16} aria-hidden="true" />Sua loja — {ufLoja}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {DOCUMENTOS.map((d) => {
              const l = porDocumento[d.id].find((x) => x.uf === ufLoja);
              return (
                <div key={d.id} className={`rounded-xl border px-3 py-2 ${TOM[l.status].caixa}`} data-testid={`minha-${d.id}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--pp-text)]">{d.nome}</span>
                    <Selo status={l.status} />
                  </div>
                  <p className="mt-1 text-[12px] text-[var(--pp-text)]">{orientacao(d.id, l)}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {avisoApi && lojaInfo?.id != null && <AvisoSefazWhatsapp key={lojaInfo.id} lojaId={lojaInfo.id} api={avisoApi} />}

      {contingencia.ativa.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#C81E4A]/40 bg-[#FDECEF] px-4 py-3 text-[#C81E4A]" role="alert" data-testid="monitor-contingencia-ativa">
          <Siren size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-[13px] font-semibold">Contingência ativa (NF-e)</p>
            {contingencia.ativa.map((c, i) => <p key={i} className="text-[12px]">{c.texto}</p>)}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Documento fiscal">
          {DOCUMENTOS.map((d) => {
            const t = resumo(porDocumento[d.id]);
            const problemas = t.indisponivel + t.instavel;
            const ativo = documento === d.id;
            return (
              <button key={d.id} type="button" role="tab" aria-selected={ativo} onClick={() => setDocumento(d.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 text-[13px] font-semibold ${ativo ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[#012E46]"}`}>
                {d.nome}
                {problemas > 0 && (
                  <span className="min-w-5 rounded-full bg-[#C81E4A] px-1.5 text-center text-[11px] font-semibold text-white"
                    title={`${problemas} estado(s) instável ou indisponível`} data-testid={`balao-${d.id}`}>{problemas}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AoVivoSefaz ultimaLeitura={coleta.publicaEm} recebidoEm={recebidoEm} intervaloMs={ATUALIZA_MS} />
          <button type="button" disabled={ocupado} onClick={() => carregar({ acao: "sefaz_monitor", forcar: true })}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#012E46] px-3 text-[13px] font-semibold text-white disabled:opacity-60">
            <RefreshCw size={14} className={ocupado ? "animate-spin" : ""} aria-hidden="true" />Atualizar
          </button>
        </div>
      </div>

      {(erro || falhas > 0 || coleta.diretaErro) && (
        <p className="rounded-xl border border-[#F2C36B] bg-[#FEF3E2] px-3 py-2 text-[12px] font-semibold text-[#8A5300]" data-testid="monitor-aviso">
          {erro || coleta.diretaErro || `${falhas} fonte(s) oficial(is) não responderam agora; o último dado continua visível por até 15 minutos.`}
        </p>
      )}

      <div className={`grid grid-cols-2 gap-px overflow-hidden bg-[var(--pp-border)] sm:grid-cols-4 ${CARTAO}`} data-testid="monitor-totais">
        {["operando", "instavel", "indisponivel", "sem_dados"].map((s) => (
          <div key={s} className="bg-white px-3 py-3 sm:px-4">
            <p className={`text-[20px] font-semibold leading-tight ${totais[s] && s !== "operando" ? TOM[s].texto : "text-[var(--pp-text)]"}`}>{totais[s]}</p>
            <p className="text-[12px] text-[var(--pp-text-muted)]">UFs · {STATUS[s].rotulo.toLowerCase()}</p>
          </div>
        ))}
      </div>

      <section className={`${CARTAO} p-4`} aria-label={`${nomeDoc(documento)} por estado`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-[#012E46]">{nomeDoc(documento)} por estado</p>
          <label className="inline-flex min-h-9 items-center gap-2 text-[12px] font-semibold text-[#012E46]">
            <input type="checkbox" checked={soProblemas} onChange={(e) => setSoProblemas(e.target.checked)} className="h-4 w-4 accent-[#012E46]" />
            Só quem precisa de atenção
          </label>
        </div>
        {visiveis.length === 0 && <p className="mt-2 text-[13px] text-[#1F7A3D]">Todos os estados operando.</p>}
        <ul className="mt-2 grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 xl:grid-cols-9">
          {visiveis.map((l) => (
            <li key={l.uf}>
              <button type="button" onClick={() => setUfAberta(ufAberta === l.uf ? null : l.uf)} aria-expanded={ufAberta === l.uf} data-testid={`uf-${l.uf}`}
                aria-label={`${l.uf}: ${STATUS[l.status].rotulo}${l.contingencia ? ", em contingência" : ""}`}
                className={`w-full rounded-xl border px-2.5 py-2 text-left ${TOM[l.status].caixa} ${ufAberta === l.uf ? "ring-2 ring-[#012E46]" : ""}`}>
                <span className="flex items-center justify-between gap-1">
                  <span className="text-[15px] font-semibold text-[var(--pp-text)]">{l.uf}</span>
                  {l.contingencia ? <Siren size={14} className="text-[#C81E4A]" aria-hidden="true" /> : <span className={`h-2.5 w-2.5 rounded-full ${TOM[l.status].ponto}`} aria-hidden="true" />}
                </span>
                <span className={`block pp-cabe text-[11px] font-semibold ${TOM[l.status].texto}`}>{STATUS[l.status].rotulo}</span>
              </button>
            </li>
          ))}
        </ul>
        {aberta && (
          <div className={`mt-3 rounded-xl border px-3 py-2.5 ${TOM[aberta.status].caixa}`} data-testid="monitor-detalhe">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[var(--pp-text)]">{aberta.uf} · atendido por {nomeAutorizador(aberta.autorizador)}</p>
              <Selo status={aberta.status} />
            </div>
            <p className="mt-1 text-[13px] text-[var(--pp-text)]">{orientacao(documento, aberta)}</p>
            {aberta.motivo && <p className="mt-1 text-[12px] text-[var(--pp-text)]">{aberta.motivo}</p>}
            {aberta.contingencia && <p className="mt-1 text-[12px] font-semibold text-[#C81E4A]">{aberta.contingencia.texto}</p>}
            {aberta.agendada && <p className="mt-1 text-[12px] font-semibold text-[#8A5300]">Contingência agendada: {aberta.agendada.texto}</p>}
            <p className="mt-1 text-[11px] text-[var(--pp-text-muted)]">
              {aberta.fonte ? `${ROTULO_FONTE[aberta.fonte]} · lido às ${hora(aberta.coletadoEm)}${aberta.desde ? ` · nesta situação desde ${diaHora(aberta.desde)}` : ""}` : "Ainda não há leitura desta SEFAZ."}
            </p>
          </div>
        )}
        {documento === "nfce" && semCertificado && (
          <p className="mt-3 text-[12px] text-[var(--pp-text-muted)]" data-testid="monitor-sem-certificado">
            SP, MG, PR, MS, MT, AM e GO não têm página pública de NFC-e: aparecem como “Sem dados” até o administrador geral escolher um certificado A1 para a consulta direta.
          </p>
        )}
      </section>

      {ufGrafico && (
        <section className={`${CARTAO} p-4`} aria-label="Gráfico das últimas 24 horas">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-semibold text-[#012E46]">Últimas 24 horas</p>
            <label className="flex items-center gap-2 text-[12px] font-semibold text-[#012E46]">
              Estado
              <select value={ufGrafico} onChange={(e) => setUfAberta(e.target.value)} data-testid="grafico-uf"
                className="min-h-9 rounded-xl border border-[var(--pp-border)] bg-white px-2 text-[13px] text-[var(--pp-text)]">
                {UFS_SEFAZ.map((u) => <option key={u} value={u}>{u}{u === ufLoja ? " (sua loja)" : ""}</option>)}
              </select>
            </label>
          </div>
          <GraficoHorasSefaz key={ufGrafico} uf={ufGrafico} chamar={chamar} atualizadoEm={dados.agora} />
        </section>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className={`${CARTAO} p-4`} aria-label="Autorizadores" data-testid="monitor-autorizadores">
          <p className="text-[15px] font-semibold text-[#012E46]">Quem autoriza a {nomeDoc(documento)}</p>
          <ul className="mt-2 divide-y divide-[var(--pp-border)]">
            {autorizadores.map((a) => (
              <li key={a.autorizador} className="flex items-center justify-between gap-3 py-1.5">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--pp-text)]">{nomeAutorizador(a.autorizador)}</p>
                  <p className="pp-cabe text-[11px] text-[var(--pp-text-muted)]">{a.autorizador.startsWith("SVC-") ? "Contingência da NF-e" : a.ufs.join(", ")}</p>
                </div>
                <Selo status={a.status} />
              </li>
            ))}
          </ul>
        </section>

        <div className="min-w-0 space-y-3">
          <section className={`${CARTAO} p-4`} aria-label="Avisos" data-testid="monitor-avisos">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-[#012E46]"><Wrench size={15} aria-hidden="true" />Avisos programados</p>
            {contingencia.agendada.map((c, i) => <p key={i} className="mt-1.5 text-[12px] text-[#8A5300]">Contingência agendada: {c.texto}</p>)}
            <p className="mt-1.5 text-[12px] text-[var(--pp-text)]">SVRS: {coleta.manutencao || "sem leitura do aviso de manutenção."}</p>
            <p className="mt-1.5 text-[11px] text-[var(--pp-text-muted)]">
              Contingência SVC-AN lida às {hora(contingencia.svcAnEm)} · SVC-RS {contingencia.svcRsEm ? `consultada às ${hora(contingencia.svcRsEm)}` : "sem consulta (precisa do certificado)"}.
            </p>
          </section>
          <section className={`${CARTAO} p-4`} aria-label="Histórico" data-testid="monitor-historico">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-[#012E46]"><History size={15} aria-hidden="true" />Mudanças nas últimas 24 h</p>
            {historico.length === 0 && <p className="mt-1.5 text-[12px] text-[var(--pp-text-muted)]">Nenhuma mudança registrada.</p>}
            <ul className="mt-1.5 max-h-64 space-y-1 overflow-y-auto">
              {historico.map((h, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="pp-cabe text-[var(--pp-text)]">{diaHora(h.em)} · {nomeDoc(h.modelo)} · {nomeAutorizador(h.autorizador)}</span>
                  <Selo status={h.status} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {isSuperAdmin && (
        <section className={`${CARTAO} p-4`} aria-label="Consulta direta" data-testid="monitor-certificado">
          <label className="block text-[13px] font-semibold text-[#012E46]" htmlFor="monitor-loja-cert">Certificado usado na consulta direta (administrador geral)</label>
          <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">
            O A1 desta empresa passa a consultar, a cada 5 minutos, só o “status do serviço” nas SEFAZ sem página pública. Nada é emitido. Peça a autorização do dono do certificado.
          </p>
          <select id="monitor-loja-cert" value={coleta.lojaCertificadoId ?? ""} disabled={ocupado}
            onChange={(e) => carregar({ acao: "sefaz_monitor_config", lojaId: e.target.value ? Number(e.target.value) : null })}
            className="mt-2 min-h-10 w-full max-w-md rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)]">
            <option value="">Nenhum (só páginas públicas)</option>
            {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
        </section>
      )}

      <p className="text-[11px] text-[var(--pp-text-muted)]">
        Fontes oficiais: portais nacionais da NF-e e do CT-e, portal DF-e da SVRS e consulta de status da própria SEFAZ. É um indicativo: a resposta da nota é o que vale.
      </p>
    </div>
  );
}
