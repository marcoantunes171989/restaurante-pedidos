import { useCallback, useEffect, useMemo, useState } from "react";
import { captacaoFriaApi } from "../../lib/captacaoFriaApi";
import {
  SEGMENTO_POR_ID, STATUS_LEAD, CONFIG_PADRAO, MODELO_PADRAO, MODELO_VARIACAO, sanearConfig, planejarFila, validarModelo,
  renderizarModelo, modeloDoLead, avaliarDisjuntor, indicadores, limiteDoDia, criarRng, ENVIO_REAL_LIBERADO,
} from "../../lib/captacaoFria";

// Captação ativa por WhatsApp (base pública de CNPJ) — SOMENTE SIMULAÇÃO.
// Nada nesta tela envia mensagem: ela importa, filtra, planeja e acompanha.
// Plano de conformidade: docs/dev/captacao-whatsapp-cnpj.md

const btnPetroleo = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const campo = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm outline-none focus:border-[#012E46] lg:min-h-[40px]";
const cartao = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
const rotuloStatus = Object.fromEntries(STATUS_LEAD.map((s) => [s.id, s.rotulo]));
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const fmtTel = (t) => (t && t.length === 11 ? `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}` : t || "");
const fmtHora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const fmtDia = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;

function Indicador({ rotulo, valor, sub, destaque }) {
  return (
    <div className={`rounded-2xl border px-3 py-2.5 ${destaque ? "border-[#012E46] bg-[rgba(1,46,70,0.04)]" : "border-[var(--pp-border)] bg-white"}`}>
      <p className="text-[11px] text-[var(--pp-text-muted)]">{rotulo}</p>
      <p className="text-[20px] font-semibold text-[var(--pp-text)]">{valor}</p>
      {sub != null && <p className="text-[11px] text-[var(--pp-text-muted)]">{sub}</p>}
    </div>
  );
}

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
      <main className={`${cartao} mx-auto max-w-xl text-center`} data-testid="captacao-fria">
        <h2 className="text-lg font-semibold text-[var(--pp-text)]">Não foi possível abrir a captação ativa</h2>
        <p role="alert" className="mt-1 text-sm text-[var(--pp-text-muted)]">{erro}</p>
        <button type="button" className={`${btnPetroleo} mt-4`} onClick={carregar}>Tentar de novo</button>
      </main>
    );
  }
  if (!resumo) return <main data-testid="captacao-fria" aria-busy="true"><span className="sr-only">Carregando…</span><div className="h-40 animate-pulse rounded-2xl bg-slate-100" /></main>;

  const segmentos = resumo.por_segmento || [];
  const maxSeg = Math.max(1, ...segmentos.map((s) => s.total));

  return (
    <main className="flex flex-col gap-3" data-testid="captacao-fria">
      <header>
        <h2 className="text-lg font-semibold text-[var(--pp-text)]">Captação ativa por segmento</h2>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Restaurantes e similares da base pública de CNPJ. Importe, filtre por segmento e veja a fila que seria enviada.</p>
      </header>

      <div role="status" data-testid="faixa-simulacao" className="rounded-2xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)] px-4 py-3 text-[13px] text-[var(--pp-text)]">
        <p className="font-semibold">🛡️ Envio DESLIGADO — modo simulação</p>
        <p className="mt-0.5 text-[12.5px] text-[var(--pp-text-body)]">Esta tela não envia nenhuma mensagem. Ligar o envio a terceiros exige autorização explícita depois da revisão do plano de conformidade{ENVIO_REAL_LIBERADO ? "" : " (hoje bloqueado no sistema)"}.</p>
      </div>

      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-[13px] ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>{aviso.texto}</p>}
      {disjuntor.pausar && <p role="alert" className="rounded-xl bg-[rgba(200,30,74,0.08)] px-3 py-2 text-[13px] text-[#C81E4A]">⚠ O disjuntor pausaria o envio: {disjuntor.motivo}</p>}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8" aria-label="Indicadores">
        <Indicador rotulo="Leads na base" valor={ind.total} />
        <Indicador rotulo="Na fila (simulada)" valor={resumo.fila_simulada} />
        <Indicador rotulo="Enviadas" valor={ind.enviadas} />
        <Indicador rotulo="Respostas" valor={ind.respostas} sub={`${ind.taxaResposta}%`} />
        <Indicador rotulo="Interessados" valor={ind.interessados} sub={`${ind.taxaInteresse}%`} />
        <Indicador rotulo="Viraram cliente" valor={ind.convertidos} sub={`${ind.taxaConversao}%`} />
        <Indicador rotulo="Pediram para sair" valor={ind.optouts} sub={`${ind.taxaOptOut}%`} />
        <Indicador rotulo="Lista de bloqueio" valor={resumo.bloqueados} />
      </section>

      <section className={cartao} aria-label="Leads por segmento">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Leads por segmento</h3>
          <label className={`${btnPetroleo} cursor-pointer`}>
            Importar arquivo de leads
            <input type="file" accept="application/json,.json" className="sr-only" onChange={onArquivo} disabled={ocupado} data-testid="importar-arquivo" />
          </label>
        </div>
        {segmentos.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--pp-text-muted)]" data-testid="sem-leads">Nenhum lead ainda. Gere o arquivo com <code>scripts/captacao/importar-cnpj.mjs</code> e importe aqui.</p>
        ) : (
          <table className="mt-3 w-full text-left text-[13px]" data-testid="tabela-segmentos">
            <thead><tr className="text-[11px] text-[var(--pp-text-muted)]"><th className="py-1">Segmento</th><th>Total</th><th className="hidden sm:table-cell">Novos</th><th>Enviados</th><th>Respostas</th><th>Clientes</th><th>Saídas</th></tr></thead>
            <tbody>
              {segmentos.map((s) => (
                <tr key={s.segmento} className="border-t border-[var(--pp-border)]">
                  <td className="py-1.5"><button type="button" className="text-left font-semibold text-[#012E46] underline-offset-2 hover:underline" onClick={() => setFiltro((f) => ({ ...f, segmento: f.segmento === s.segmento ? "" : s.segmento }))}>{SEGMENTO_POR_ID[s.segmento]?.rotulo || s.segmento}</button>
                    <div className="mt-0.5 h-1.5 rounded bg-[rgba(1,46,70,0.08)]"><div className="h-1.5 rounded bg-[#012E46]" style={{ width: `${(s.total / maxSeg) * 100}%` }} /></div></td>
                  <td>{s.total}</td><td className="hidden sm:table-cell">{s.novos}</td><td>{s.enviados}</td><td>{s.respostas}</td><td>{s.convertidos}</td><td>{s.optouts}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
          <button type="button" className={btnPetroleo} disabled={ocupado || plano.itens.length === 0} onClick={gerarFila}>Salvar fila simulada ({plano.itens.length})</button>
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
            <button key={n} type="button" aria-pressed={config.dias_semana.includes(d)} className={`${btnClaro} ${config.dias_semana.includes(d) ? "!bg-[#012E46] !text-white" : ""}`}
              onClick={() => set("dias_semana", config.dias_semana.includes(d) ? config.dias_semana.filter((x) => x !== d) : [...config.dias_semana, d])}>{n}</button>
          ))}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="flex min-h-[44px] items-center gap-2 text-[13px]"><input type="checkbox" checked={config.aquecimento_ativo} onChange={(e) => set("aquecimento_ativo", e.target.checked)} /> Aquecimento gradual (5 → 10 → 15 → 20 por dia, por semana)</label>
          <label className="text-xs text-[var(--pp-text-muted)]">Primeiro dia de envio
            <input className={campo} type="date" value={config.aquecimento_inicio || ""} onChange={(e) => set("aquecimento_inicio", e.target.value)} /></label>
          <p className="self-end text-[12.5px] text-[var(--pp-text-body)]">Teto de hoje: <strong>{limiteDoDia(config, new Date(hoje.getTime() - 3 * 3600_000).toISOString().slice(0, 10))}</strong> mensagens</p>
        </div>
        <div className="mt-3"><button type="button" className={btnPetroleo} disabled={ocupado} onClick={salvarConfig}>Salvar limites</button></div>
      </section>

      <section className={cartao} aria-label="Modelos de mensagem">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Modelos de mensagem</h3>
          <button type="button" className={btnClaro} onClick={() => setRascunho({ id: null, nome: "", texto: MODELO_PADRAO.texto, ativo: true })}>Novo modelo</button>
        </div>
        <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Todo modelo precisa dizer quem somos, usar {"{nome}"}, mostrar como sair (PARAR) e não ter link. Com mais de um modelo ativo, o texto varia entre os leads.</p>
        <ul className="mt-2 space-y-1.5">
          {modelos.length === 0 && <li className="text-sm text-[var(--pp-text-muted)]">Usando os 2 modelos padrão. Crie os seus para editar.</li>}
          {modelos.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-2 rounded-xl bg-[rgba(1,46,70,0.04)] px-3 py-2">
              <div className="min-w-0"><p className="text-[13px] font-semibold">{m.nome} {m.ativo === false && <span className="text-[11px] font-normal text-[var(--pp-text-muted)]">(inativo)</span>}</p><p className="line-clamp-2 text-xs text-[var(--pp-text-muted)]">{m.texto}</p></div>
              <button type="button" className={btnClaro} onClick={() => setRascunho({ ...m })}>Editar</button>
            </li>
          ))}
        </ul>
        {rascunho && (
          <div className="mt-3 space-y-2 rounded-xl border border-[var(--pp-border)] p-3" data-testid="editor-modelo">
            <input className={campo} placeholder="Nome do modelo" value={rascunho.nome} onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
            <textarea className={`${campo} min-h-[140px] py-2`} value={rascunho.texto} onChange={(e) => setRascunho({ ...rascunho, texto: e.target.value })} aria-label="Texto do modelo" />
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={rascunho.ativo !== false} onChange={(e) => setRascunho({ ...rascunho, ativo: e.target.checked })} /> Ativo</label>
            {validacao && !validacao.ok && <ul role="alert" className="list-disc pl-5 text-[12.5px] text-[#C81E4A]">{validacao.erros.map((e) => <li key={e}>{e}</li>)}</ul>}
            <p className="whitespace-pre-line rounded-lg bg-[rgba(1,46,70,0.04)] p-2 text-[12.5px]">{renderizarModelo(rascunho.texto, { nome_fantasia: "Pizzaria do Zé" }, { remetente: config.remetente || "da equipe" })}</p>
            <div className="flex gap-2"><button type="button" className={btnPetroleo} disabled={ocupado || !validacao?.ok || !rascunho.nome.trim()} onClick={salvarModelo}>Salvar modelo</button><button type="button" className={btnClaro} onClick={() => setRascunho(null)}>Cancelar</button></div>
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
              <button type="button" className={btnPetroleo} disabled={ocupado || pipe.pendentes === 0} onClick={enviarPipedrive}>Enviar interessados ao Pipedrive</button>
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-[12.5px] text-[var(--pp-text-body)]">Pipedrive ainda não conectado: falta cadastrar o token da conta no servidor (segredo PIPEDRIVE_API_TOKEN).</p>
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
              <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold">{l.nome_fantasia}</p><p className="text-xs text-[var(--pp-text-muted)]">{SEGMENTO_POR_ID[l.segmento]?.rotulo || l.segmento} · {l.municipio || "—"}/{l.uf} · {fmtTel(l.telefone)}</p></div>
              <span className="rounded-full bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">{rotuloStatus[l.status] || l.status}</span>
              {l.pipedrive_deal_id ? <span className="rounded-full bg-[rgba(94,140,49,0.15)] px-2 py-0.5 text-[11px] font-semibold text-[#3F6420]">no Pipedrive</span> : null}
              <button type="button" className={btnClaro} disabled={ocupado || l.status === "opt_out"} onClick={() => executar(() => api.marcar(lojaId, l.id, "interessado"), "Marcado como interessado.")}>Interessado</button>
              <button type="button" className={btnClaro} disabled={ocupado || l.status === "opt_out"} onClick={() => executar(() => api.bloquear(lojaId, l.telefone, "Bloqueado pela equipe"), "Telefone bloqueado: não será contatado.")}>Bloquear</button>
            </li>
          ))}
        </ul>
      </section>
      <p className="px-1 text-[11px] text-[var(--pp-text-muted)]">Padrão de limites inicial: {CONFIG_PADRAO.limite_diario}/dia, {CONFIG_PADRAO.hora_inicio}–{CONFIG_PADRAO.hora_fim}, dias úteis. Detalhes e riscos em docs/dev/captacao-whatsapp-cnpj.md.</p>
    </main>
  );
}
