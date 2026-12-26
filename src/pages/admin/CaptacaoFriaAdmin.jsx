import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, SatelliteDish, ShieldCheck, Upload, Users } from "lucide-react";
import { EmptyState, FilterChip, PageHeader, PrimeButton } from "../../components/Prime";
import { AvisoCrm, CRM_CAMPO as campo, CRM_TEXTAREA, Indicador } from "../../components/admin/CrmUi";
import { captacaoFriaApi } from "../../lib/captacaoFriaApi";
import {
  SEGMENTO_POR_ID, STATUS_LEAD, CONFIG_PADRAO, MODELO_PADRAO, MODELO_VARIACAO, sanearConfig, planejarFila, validarModelo,
  renderizarModelo, modeloDoLead, avaliarDisjuntor, indicadores, limiteDoDia, criarRng,
} from "../../lib/captacaoFria";

// Captação ativa por WhatsApp (base pública de CNPJ) — SOMENTE SIMULAÇÃO.
// Nada nesta tela envia mensagem: ela importa, filtra, planeja e acompanha.
// Plano de conformidade: docs/dev/captacao-whatsapp-cnpj.md

const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
const rotuloStatus = Object.fromEntries(STATUS_LEAD.map((s) => [s.id, s.rotulo]));
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const fmtTel = (t) => (t && t.length === 11 ? `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}` : t || "");
const fmtHora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const fmtDia = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;

export default function CaptacaoFriaAdmin({ lojaId, api = captacaoFriaApi, agora }) {
  const [resumo, setResumo] = useState(null);
  const [leads, setLeads] = useState([]);
  const [config, setConfig] = useState(sanearConfig());
  const [modelos, setModelos] = useState([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState({ segmento: "", status: "", busca: "" });
  const [rascunho, setRascunho] = useState(null);
  const [pipe, setPipe] = useState(null); // { configurado, enviados, pendentes } — null = função ainda não publicada

  const [tentativa, setTentativa] = useState(0);
  const carregar = useCallback(() => setTentativa((n) => n + 1), []);
  useEffect(() => {
    let vivo = true;
    Promise.all([api.resumo(lojaId), api.listar(lojaId, filtro), api.configLer(lojaId)])
      .then(([r, l, c]) => {
        Promise.resolve(api.pipedriveStatus?.(lojaId)).then((p) => { if (vivo) setPipe(p || null); }).catch(() => { if (vivo) setPipe(null); });
        if (!vivo) return;
        setResumo(r); setLeads(l || []);
        setConfig(sanearConfig(c?.config || {}));
        setModelos(c?.modelos || []);
        setErro("");
      })
      .catch((e) => { if (vivo) setErro(e?.message || "Não foi possível carregar a captação."); });
    return () => { vivo = false; };
  }, [api, lojaId, filtro, tentativa]);

  const executar = async (fn, ok) => {
    setOcupado(true); setAviso(null);
    try { const r = await fn(); setAviso({ tipo: "ok", texto: typeof ok === "function" ? ok(r) : ok }); carregar(); }
    catch (e) { setAviso({ tipo: "erro", texto: e?.message || "Não foi possível concluir." }); }
    finally { setOcupado(false); }
  };

  const ind = useMemo(() => indicadores(resumo?.por_status), [resumo]);
  const disjuntor = useMemo(() => avaliarDisjuntor({ enviadas: ind.enviadas, optouts: ind.optouts }), [ind]);
  const modelosAtivos = useMemo(() => modelos.filter((m) => m.ativo !== false), [modelos]);
  const hoje = useMemo(() => agora || new Date(), [agora]);

  // Simulação: quem entraria na fila (só leads "novo", respeitando bloqueio, limite, janela e aquecimento).
  const novos = useMemo(() => leads.filter((l) => l.status === "novo"), [leads]);
  const plano = useMemo(() => planejarFila({ leads: novos, config, agora: hoje, dias: 5, rng: criarRng(11) }), [novos, config, hoje]);
  const modeloEfetivo = modelosAtivos.length ? modelosAtivos : [{ id: null, ...MODELO_PADRAO }, { id: null, ...MODELO_VARIACAO }];
  const textoDe = (l) => renderizarModelo((modeloDoLead(modeloEfetivo, l) || MODELO_PADRAO).texto, l, { remetente: config.remetente || "da equipe" });
  const exemplo = plano.itens[0];

  const onArquivo = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = "";
    if (!f) return;
    await executar(async () => {
      const doc = JSON.parse(await f.text());
      if (doc?.origem !== "cnpj_rfb" || !Array.isArray(doc.leads)) throw new Error("Arquivo inválido: use o arquivo gerado por scripts/captacao/importar-cnpj.mjs.");
      return api.importar(lojaId, doc);
    }, (r) => `Importação concluída: ${r.inseridos} novos, ${r.duplicados} já existiam, ${r.bloqueados} bloqueados, ${r.invalidos} inválidos.`);
  };

  const salvarConfig = () => executar(() => api.configSalvar(lojaId, sanearConfig(config)), "Limites salvos. O envio continua desligado.");
  const gerarFila = () => executar(() => api.gerarFilaSimulada(lojaId, plano.itens.map((i) => ({
    lead_id: i.lead.id, modelo_id: modeloDoLead(modeloEfetivo, i.lead)?.id ?? null, agendado_para: i.agendado_para, texto: textoDe(i.lead),
  }))), (r) => `Fila simulada salva (${r.simulados} itens). Nada foi enviado.`);

  const validacao = rascunho ? validarModelo(rascunho.texto) : null;
  const enviarPipedrive = () => executar(() => api.pipedriveSincronizar(lojaId), (r) => `Pipedrive: ${r.enviados} lead(s) enviado(s)${r.jaExistiam ? `, ${r.jaExistiam} já existiam lá` : ""}${r.falhas?.length ? `, ${r.falhas.length} com erro` : ""}${r.interrompido ? ". Limite do Pipedrive atingido: tente de novo mais tarde." : "."}`);
  const salvarModelo = () => executar(async () => { await api.modeloSalvar(lojaId, rascunho); setRascunho(null); }, "Modelo salvo.");
  const set = (k, v) => setConfig((c) => ({ ...c, [k]: v }));

  if (erro && !resumo) {
    return (
      <main data-testid="captacao-fria">
        <EmptyState icone={<SatelliteDish />} titulo="Não foi possível abrir a captação ativa" dica={<span role="alert">{erro}</span>}
          acao={<PrimeButton onClick={carregar}>Tentar de novo</PrimeButton>} />
      </main>
    );
  }
  if (!resumo) return <main data-testid="captacao-fria" aria-busy="true"><span className="sr-only">Carregando…</span><div className="h-40 animate-pulse rounded-2xl bg-slate-100" /></main>;

  const segmentos = resumo.por_segmento || [];
  const maxSeg = Math.max(1, ...segmentos.map((s) => s.total));

  return (
    <main className="flex flex-col gap-3" data-testid="captacao-fria">
      <PageHeader icone={<Users />} titulo="Captação ativa por segmento" descricao="Restaurantes e similares da base pública de CNPJ. Importe, filtre por segmento e veja a fila que seria enviada." />

      <div role="status" data-testid="faixa-simulacao" className="rounded-2xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)] px-4 py-3 text-[13px] text-[var(--pp-text)]">
        <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />Envio DESLIGADO nesta tela — a fila abaixo é simulação</p>
        <p className="mt-0.5 text-[13px] text-[var(--pp-text-body)]">Para falar com estes contatos, use <strong>Sincronizar captação</strong> no Funil de vendas ou no Agente de vendas. O envio é feito pelo agente, só com o 1º contato ligado na configuração dele.</p>
      </div>

      <AvisoCrm aviso={aviso} />
      {disjuntor.pausar && <p role="alert" className="rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-[13px] text-[#C81E4A]"><AlertTriangle className="mr-1 inline h-4 w-4" aria-hidden="true" />O disjuntor pausaria o envio: {disjuntor.motivo}</p>}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8" aria-label="Indicadores">
        <Indicador naGrade rotulo="Leads na base" valor={ind.total} />
        <Indicador naGrade rotulo="Na fila (simulada)" valor={resumo.fila_simulada} />
        <Indicador naGrade rotulo="Enviadas" valor={ind.enviadas} />
        <Indicador naGrade rotulo="Respostas" valor={ind.respostas} detalhe={`${ind.taxaResposta}%`} />
        <Indicador naGrade rotulo="Interessados" valor={ind.interessados} detalhe={`${ind.taxaInteresse}%`} />
        <Indicador naGrade rotulo="Viraram cliente" valor={ind.convertidos} detalhe={`${ind.taxaConversao}%`} />
        <Indicador naGrade rotulo="Pediram para sair" valor={ind.optouts} detalhe={`${ind.taxaOptOut}%`} />
        <Indicador naGrade rotulo="Lista de bloqueio" valor={resumo.bloqueados} />
      </section>

      <section className={cartao} aria-label="Leads por segmento">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Leads por segmento</h3>
          <label className="pp-fill-petroleo inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition hover:opacity-90">
            <Upload className="h-4 w-4" aria-hidden="true" />Importar arquivo de leads
            <input type="file" accept="application/json,.json" className="sr-only" onChange={onArquivo} disabled={ocupado} data-testid="importar-arquivo" />
          </label>
        </div>
        {segmentos.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--pp-text-muted)]" data-testid="sem-leads">Nenhum lead ainda. Gere o arquivo com <code>scripts/captacao/importar-cnpj.mjs</code> e importe aqui.</p>
        ) : (
          <>
          <ul className="mt-3 space-y-2 sm:hidden" aria-label="Segmentos">
            {segmentos.map((s) => (
              <li key={s.segmento} className="rounded-xl border border-[var(--pp-border)] p-3">
                <button type="button" aria-pressed={filtro.segmento === s.segmento} className="min-h-[44px] w-full text-left text-[13px] font-semibold text-[#012E46]" onClick={() => setFiltro((f) => ({ ...f, segmento: f.segmento === s.segmento ? "" : s.segmento }))}>
                  {SEGMENTO_POR_ID[s.segmento]?.rotulo || s.segmento}
                  <span className="mt-1.5 block h-1.5 rounded bg-[rgba(1,46,70,0.08)]" aria-hidden="true"><span className="block h-1.5 rounded bg-[#012E46]" style={{ width: `${(s.total / maxSeg) * 100}%` }} /></span>
                </button>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-[var(--pp-text-muted)]">
                  {[["Total", s.total], ["Novos", s.novos], ["Enviados", s.enviados], ["Respostas", s.respostas], ["Clientes", s.convertidos], ["Saídas", s.optouts]].map(([rotulo, n]) => (
                    <div key={rotulo}><dt>{rotulo}</dt><dd className="text-[13px] font-semibold tabular-nums text-[var(--pp-text)]">{n}</dd></div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <table className="mt-3 hidden w-full text-left text-[13px] sm:table" data-testid="tabela-segmentos">
            <thead><tr className="text-[11px] text-[var(--pp-text-muted)]"><th className="py-1">Segmento</th><th>Total</th><th>Novos</th><th>Enviados</th><th>Respostas</th><th>Clientes</th><th>Saídas</th></tr></thead>
            <tbody>
              {segmentos.map((s) => (
                <tr key={s.segmento} className="border-t border-[var(--pp-border)]">
                  <td className="py-1.5"><button type="button" className="text-left font-semibold text-[#012E46] underline-offset-2 hover:underline" onClick={() => setFiltro((f) => ({ ...f, segmento: f.segmento === s.segmento ? "" : s.segmento }))}>{SEGMENTO_POR_ID[s.segmento]?.rotulo || s.segmento}</button>
                    <div className="mt-0.5 h-1.5 rounded bg-[rgba(1,46,70,0.08)]"><div className="h-1.5 rounded bg-[#012E46]" style={{ width: `${(s.total / maxSeg) * 100}%` }} /></div></td>
                  <td>{s.total}</td><td>{s.novos}</td><td>{s.enviados}</td><td>{s.respostas}</td><td>{s.convertidos}</td><td>{s.optouts}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </section>

      <section className={cartao} aria-label="Simulação da fila" data-testid="simulacao">
        <h3 className="text-sm font-semibold text-[var(--pp-text)]">Simulação: o que sairia nos próximos dias úteis</h3>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Considera limite diário, aquecimento do número, horário comercial, intervalo entre mensagens e lista de bloqueio. {novos.length} leads novos{filtro.segmento ? ` em ${SEGMENTO_POR_ID[filtro.segmento]?.rotulo || filtro.segmento}` : ""}.</p>
        {plano.porDia.length === 0 ? <p className="mt-2 text-sm text-[var(--pp-text-muted)]">Nada a simular: não há leads novos.</p> : (
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-5">
            {plano.porDia.map((d) => (
              <li key={d.dia} className="rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2 text-[13px]"><span className="font-semibold">{fmtDia(d.dia)}</span> · {d.planejados}/{d.limite} mensagens</li>
            ))}
          </ul>
        )}
        {exemplo && (
          <div className="mt-3 rounded-xl border border-dashed border-[var(--pp-border)] p-3" data-testid="exemplo-mensagem">
            <p className="text-[11px] text-[var(--pp-text-muted)]">Exemplo — para {exemplo.lead.nome_fantasia} ({fmtTel(exemplo.lead.telefone)}), às {fmtHora(exemplo.agendado_para)}:</p>
            <p className="mt-1 whitespace-pre-line text-[13px]">{textoDe(exemplo.lead)}</p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <PrimeButton disabled={ocupado || plano.itens.length === 0} onClick={gerarFila}>Salvar fila simulada ({plano.itens.length})</PrimeButton>
        </div>
      </section>

      <section className={cartao} aria-label="Limites e horários">
        <h3 className="text-sm font-semibold text-[var(--pp-text)]">Limites de proteção do número</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-[var(--pp-text-muted)]">Limite por dia (máx. 50)
            <input className={campo} type="number" min={1} max={50} value={config.limite_diario} onChange={(e) => set("limite_diario", e.target.value)} /></label>
          <label className="text-xs text-[var(--pp-text-muted)]">Intervalo mínimo (seg)
            <input className={campo} type="number" min={45} value={config.intervalo_min_seg} onChange={(e) => set("intervalo_min_seg", e.target.value)} /></label>
          <label className="text-xs text-[var(--pp-text-muted)]">Intervalo máximo (seg)
            <input className={campo} type="number" min={60} value={config.intervalo_max_seg} onChange={(e) => set("intervalo_max_seg", e.target.value)} /></label>
          <label className="text-xs text-[var(--pp-text-muted)]">Início do horário
            <input className={campo} type="time" value={config.hora_inicio} onChange={(e) => set("hora_inicio", e.target.value)} /></label>
          <label className="text-xs text-[var(--pp-text-muted)]">Fim do horário
            <input className={campo} type="time" value={config.hora_fim} onChange={(e) => set("hora_fim", e.target.value)} /></label>
          <label className="text-xs text-[var(--pp-text-muted)]">Nome de quem assina a mensagem
            <input className={campo} value={config.remetente || ""} maxLength={60} placeholder="ex.: Marco" onChange={(e) => set("remetente", e.target.value)} /></label>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Dias da semana">
          {DIAS.map((n, d) => (
            <FilterChip key={n} size="sm" selected={config.dias_semana.includes(d)} label={n}
              onClick={() => set("dias_semana", config.dias_semana.includes(d) ? config.dias_semana.filter((x) => x !== d) : [...config.dias_semana, d])} />
          ))}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="flex min-h-[44px] items-center gap-2 text-[13px]"><input type="checkbox" checked={config.aquecimento_ativo} onChange={(e) => set("aquecimento_ativo", e.target.checked)} /> Aquecimento gradual (5 → 10 → 15 → 20 por dia, por semana)</label>
          <label className="text-xs text-[var(--pp-text-muted)]">Primeiro dia de envio
            <input className={campo} type="date" value={config.aquecimento_inicio || ""} onChange={(e) => set("aquecimento_inicio", e.target.value)} /></label>
          <p className="self-end text-[13px] text-[var(--pp-text-body)]">Teto de hoje: <strong>{limiteDoDia(config, new Date(hoje.getTime() - 3 * 3600_000).toISOString().slice(0, 10))}</strong> mensagens</p>
        </div>
        <div className="mt-3"><PrimeButton disabled={ocupado} onClick={salvarConfig}>Salvar limites</PrimeButton></div>
      </section>

      <section className={cartao} aria-label="Modelos de mensagem">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Modelos de mensagem</h3>
          <PrimeButton variante="ghost" onClick={() => setRascunho({ id: null, nome: "", texto: MODELO_PADRAO.texto, ativo: true })}>Novo modelo</PrimeButton>
        </div>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Todo modelo precisa dizer quem somos, usar {"{nome}"}, mostrar como sair (PARAR) e não ter link. Com mais de um modelo ativo, o texto varia entre os leads.</p>
        <ul className="mt-2 space-y-1.5">
          {modelos.length === 0 && <li className="text-sm text-[var(--pp-text-muted)]">Usando os 2 modelos padrão. Crie os seus para editar.</li>}
          {modelos.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-2 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2">
              <div className="min-w-0"><p className="text-[13px] font-semibold">{m.nome} {m.ativo === false && <span className="text-[11px] font-normal text-[var(--pp-text-muted)]">(inativo)</span>}</p><p className="line-clamp-2 text-xs text-[var(--pp-text-muted)]">{m.texto}</p></div>
              <PrimeButton variante="ghost" onClick={() => setRascunho({ ...m })}>Editar</PrimeButton>
            </li>
          ))}
        </ul>
        {rascunho && (
          <div className="mt-3 space-y-2 rounded-xl border border-[var(--pp-border)] p-3" data-testid="editor-modelo">
            <input aria-label="Nome do modelo" className={campo} placeholder="Nome do modelo" value={rascunho.nome} onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
            <textarea className={`${CRM_TEXTAREA} min-h-[140px]`} value={rascunho.texto} onChange={(e) => setRascunho({ ...rascunho, texto: e.target.value })} aria-label="Texto do modelo" />
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={rascunho.ativo !== false} onChange={(e) => setRascunho({ ...rascunho, ativo: e.target.checked })} /> Ativo</label>
            {validacao && !validacao.ok && <ul role="alert" className="list-disc pl-5 text-[13px] text-[#C81E4A]">{validacao.erros.map((e) => <li key={e}>{e}</li>)}</ul>}
            <p className="whitespace-pre-line rounded-lg bg-[rgba(1,46,70,0.04)] p-2 text-[13px]">{renderizarModelo(rascunho.texto, { nome_fantasia: "Pizzaria do Zé" }, { remetente: config.remetente || "da equipe" })}</p>
            <div className="flex gap-2"><PrimeButton disabled={ocupado || !validacao?.ok || !rascunho.nome.trim()} onClick={salvarModelo}>Salvar modelo</PrimeButton><PrimeButton variante="ghost" onClick={() => setRascunho(null)}>Cancelar</PrimeButton></div>
          </div>
        )}
      </section>

      {pipe && (
        <section className={cartao} aria-label="Pipedrive" data-testid="pipedrive">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Pipedrive (CRM de vendas)</h3>
          <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Só leads que já responderam (interessado/respondeu) vão para o Pipedrive, nunca a lista fria inteira. Negócio ganho ou perdido volta para cá.</p>
          {pipe.configurado ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-[13px]">{pipe.enviados} enviado(s) · {pipe.pendentes} aguardando envio</p>
              <PrimeButton disabled={ocupado || pipe.pendentes === 0} onClick={enviarPipedrive}>Enviar interessados ao Pipedrive</PrimeButton>
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-[13px] text-[var(--pp-text-body)]">Pipedrive ainda não conectado: falta cadastrar o token da conta no servidor (segredo PIPEDRIVE_API_TOKEN).</p>
          )}
        </section>
      )}

      <section className={cartao} aria-label="Lista de leads">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-sm font-semibold text-[var(--pp-text)]">Leads</h3>
          <select className={`${campo} !w-auto`} aria-label="Segmento" value={filtro.segmento} onChange={(e) => setFiltro({ ...filtro, segmento: e.target.value })}>
            <option value="">Todos os segmentos</option>{segmentos.map((s) => <option key={s.segmento} value={s.segmento}>{SEGMENTO_POR_ID[s.segmento]?.rotulo || s.segmento}</option>)}
          </select>
          <select className={`${campo} !w-auto`} aria-label="Situação" value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}>
            <option value="">Todas as situações</option>{STATUS_LEAD.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
          </select>
          <input className={`${campo} !w-auto`} placeholder="Buscar nome ou cidade" aria-label="Buscar" value={filtro.busca} onChange={(e) => setFiltro({ ...filtro, busca: e.target.value })} />
        </div>
        <ul className="mt-2 divide-y divide-[var(--pp-border)]">
          {leads.length === 0 && <li className="py-3 text-sm text-[var(--pp-text-muted)]">Nenhum lead neste filtro.</li>}
          {leads.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 py-2" data-testid="lead">
              <div className="min-w-0 flex-[1_1_12rem]"><p className="pp-cabe text-[13px] font-semibold">{l.nome_fantasia}</p><p className="text-xs text-[var(--pp-text-muted)]">{SEGMENTO_POR_ID[l.segmento]?.rotulo || l.segmento} · {l.municipio || "—"}/{l.uf} · {fmtTel(l.telefone)}</p></div>
              <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">{rotuloStatus[l.status] || l.status}</span>
              {l.pipedrive_deal_id ? <span className="rounded-full bg-[rgba(94,140,49,0.15)] px-2 py-0.5 text-[11px] font-semibold text-[#3F6420]">no Pipedrive</span> : null}
              <PrimeButton variante="ghost" disabled={ocupado || l.status === "opt_out"} onClick={() => executar(() => api.marcar(lojaId, l.id, "interessado"), "Marcado como interessado.")}>Interessado</PrimeButton>
              <PrimeButton variante="ghost" disabled={ocupado || l.status === "opt_out"} onClick={() => executar(() => api.bloquear(lojaId, l.telefone, "Bloqueado pela equipe"), "Telefone bloqueado: não será contatado.")}>Bloquear</PrimeButton>
            </li>
          ))}
        </ul>
      </section>
      <p className="px-1 text-[11px] text-[var(--pp-text-muted)]">Padrão de limites inicial: {CONFIG_PADRAO.limite_diario}/dia, {CONFIG_PADRAO.hora_inicio}–{CONFIG_PADRAO.hora_fim}, dias úteis. Detalhes e riscos em docs/dev/captacao-whatsapp-cnpj.md.</p>
    </main>
  );
}
