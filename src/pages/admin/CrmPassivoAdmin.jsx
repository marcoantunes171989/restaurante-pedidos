import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { whatsappAutomaticoApi, formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import {
  STATUS, STATUS_POR_ID, MOTIVOS, MOTIVO_POR_ID, SLA_OPCOES, PERIODOS, intervaloDoPeriodo, enriquecer, filaAtendimento, resumoPassivo,
  filtrarPassivo, formatarDuracao, tomEspera,
} from "../../lib/crmPassivo";
import { textoForaHorario, estaAberto, MENSAGEM_PADRAO } from "../../lib/horarioAtendimento";
import NotasInternas from "../../components/admin/NotasInternas";
import { NOTAS, ATRASOS, estrelas, previaPesquisa, resumoPesquisas, tomMedia, MENSAGEM_PADRAO as PESQUISA_PADRAO } from "../../lib/pesquisaSatisfacao";

// ════════════════════════════════════════════════════════════
//  CRM passivo (CRM → aba "Passivo"): controle do atendimento interno.
//  O cliente procura a loja; aqui a loja acompanha a QUALIDADE do atendimento:
//  fila de quem espera resposta, tempo de resposta × meta, robô × equipe,
//  motivo dos contatos e desempenho por atendente.
//  Leitura: RPC app_crm_passivo_conversas (migration 312). Escrita: Edge Function.
// ════════════════════════════════════════════════════════════

const btnPetroleo = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#023a58] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const btnClaro = "inline-flex min-h-[44px] lg:min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2 text-[12.5px] font-semibold text-[var(--pp-text-body)] shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition hover:bg-[rgba(1,46,70,0.04)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";
const campo = "min-h-[44px] w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm outline-none focus:border-[#012E46] lg:min-h-[40px]";
const rotuloSecao = "text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
const pct = (n) => (n == null ? "—" : `${Math.round(n * 100)}%`);
import IndicadoresIa from "./IndicadoresIa";
import { resumoIa } from "../../lib/iaIndicadores";
const nomeDe = (c) => c.nome_preferido || c.nome || formatarNumeroWhats(c.telefone) || "Cliente";
const TOM_ESPERA = { ok: "text-[#3F6420]", atencao: "text-[#8A4A10]", critico: "text-[#C81E4A]" };
const hora = (iso) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

function Indicador({ rotulo, valor, detalhe, tom = "neutro", ativo = false, onClick }) {
  const cores = { neutro: "border-[var(--pp-border)] bg-white", alerta: "border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.07)]", verde: "border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.06)]", critico: "border-[rgba(200,30,74,0.35)] bg-[rgba(200,30,74,0.05)]" }[tom];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button", onClick, "aria-pressed": ativo } : {})}
      className={`min-h-[44px] min-w-[9.5rem] shrink-0 rounded-2xl border px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(1,46,70,0.05)] transition sm:min-w-0 ${cores} ${onClick ? "hover:shadow-[0_2px_10px_-4px_rgba(1,46,70,0.25)]" : ""} ${ativo ? "ring-2 ring-[#012E46]/70" : ""}`}>
      <span className="block text-[11px] font-semibold leading-tight text-[var(--pp-text-muted)]">{rotulo}</span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[20px] font-semibold leading-none tabular-nums text-[var(--pp-text)]">{valor}</span>
        {detalhe && <span className="text-[11px] font-medium text-[var(--pp-text-muted)]">{detalhe}</span>}
      </span>
    </Tag>
  );
}

function SeloStatus({ status }) {
  const s = STATUS_POR_ID[status] || STATUS[0];
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${s.cor}`}>{s.rotulo}</span>;
}

function Barra({ rotulo, n, max }) {
  return (
    <li className="flex items-center gap-2 text-xs">
      <span className="w-28 shrink-0 truncate text-[var(--pp-text-body)]">{rotulo}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-[rgba(1,46,70,0.08)]" aria-hidden="true"><span className="block h-full rounded-full bg-[#012E46]" style={{ width: `${max ? Math.max(n ? 5 : 0, (n / max) * 100) : 0}%` }} /></span>
      <span className="w-6 shrink-0 text-right font-semibold tabular-nums text-[var(--pp-text)]">{n}</span>
    </li>
  );
}

const DIAS_PAINEL = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"]];
const FAIXA_PADRAO = ["11:00", "23:00"];

// Horário de atendimento (migration 313): fora dele o cliente recebe UM aviso automático e o CRM marca a conversa.
function PainelHorario({ horario, onSalvar, onFechar }) {
  const [ativo, setAtivo] = useState(Boolean(horario.ativo));
  const [semana, setSemana] = useState(() => ({ ...(horario.semana || {}) }));
  const [mensagem, setMensagem] = useState(horario.mensagem || "");
  const [ocupado, setOcupado] = useState(false);
  const faixa = (d) => (Array.isArray(semana[String(d)]) && semana[String(d)][0]) || null;
  const aberto = (d) => Boolean(faixa(d));
  const definir = (d, f) => setSemana((w) => { const n = { ...w }; if (f) n[String(d)] = [f]; else delete n[String(d)]; return n; });
  const copiarSegunda = () => { const f = faixa(1); if (!f) return; setSemana((w) => ({ ...w, ...Object.fromEntries([2, 3, 4, 5].map((d) => [String(d), [f]])) })); };
  // A prévia mostra o aviso num momento em que a loja está FECHADA (o próximo, a partir de agora).
  const previa = useMemo(() => {
    let t = new Date();
    for (let i = 0; i < 7 * 48 && estaAberto(semana, t); i += 1) t = new Date(t.getTime() + 30 * 60000);
    return textoForaHorario("Maria", { semana, mensagem }, t);
  }, [semana, mensagem]);
  const semNenhumDia = DIAS_PAINEL.every(([d]) => !aberto(d));
  async function salvar() { setOcupado(true); try { await onSalvar({ ativo, semana, mensagem }); } finally { setOcupado(false); } }
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-4" aria-label="Horário de atendimento" data-testid="painel-horario">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--pp-text)]">Horário de atendimento</p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--pp-text-muted)]">Fora do horário o cliente recebe uma mensagem automática (no máximo 1 a cada 6 h) e o robô não responde. O CRM marca o que chegou fora do expediente.</p>
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-xs font-semibold text-[var(--pp-text-body)]">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-5 w-5" /> Controlar horário
        </label>
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
            {DIAS_PAINEL.map(([d, nome]) => (
              <li key={d} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                <label className="flex min-h-[44px] w-28 items-center gap-2 text-xs font-semibold text-[var(--pp-text-body)] lg:min-h-[36px]">
                  <input type="checkbox" checked={aberto(d)} onChange={(e) => definir(d, e.target.checked ? FAIXA_PADRAO : null)} className="h-5 w-5" aria-label={`${nome} aberto`} /> {nome}
                </label>
                {aberto(d) ? (
                  <span className="flex items-center gap-1.5 text-xs text-[var(--pp-text-muted)]">
                    <input type="time" value={faixa(d)[0]} onChange={(e) => e.target.value && definir(d, [e.target.value, faixa(d)[1]])} aria-label={`${nome}: abre`} className={`${campo} w-[7.5rem]`} />
                    às
                    <input type="time" value={faixa(d)[1]} onChange={(e) => e.target.value && definir(d, [faixa(d)[0], e.target.value])} aria-label={`${nome}: fecha`} className={`${campo} w-[7.5rem]`} />
                  </span>
                ) : <span className="text-xs text-[var(--pp-text-muted)]">Fechado</span>}
              </li>
            ))}
          </ul>
          <button type="button" className={`${btnClaro} mt-2`} disabled={!aberto(1)} onClick={copiarSegunda}>Copiar segunda para terça a sexta</button>
          {ativo && semNenhumDia && <p className="mt-2 rounded-xl bg-[rgba(243,133,37,0.1)] px-3 py-2 text-xs font-semibold text-[#8A4A10]">Nenhum dia aberto: sem horário definido a loja é tratada como sempre aberta.</p>}
        </div>
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Mensagem fora do horário
            <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value.slice(0, 1500))} rows={5} aria-label="Mensagem fora do horário" placeholder={MENSAGEM_PADRAO}
              className="mt-1 w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm leading-5 outline-none focus:border-[#012E46]" />
          </label>
          <p className="text-[10.5px] leading-4 text-[var(--pp-text-muted)]">Marcadores: {"{nome}"} · {"{abre}"} (quando abre) · {"{horarios}"} (resumo da semana). Vazio = texto padrão.</p>
          <div className="rounded-xl bg-[rgba(1,46,70,0.05)] p-3">
            <p className={rotuloSecao}>Como o cliente vê</p>
            <p className="mt-1 whitespace-pre-line text-xs leading-5 text-[var(--pp-text-body)]" data-testid="previa-fora-horario">{previa}</p>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnPetroleo} disabled={ocupado} onClick={salvar}>{ocupado ? "Salvando…" : "Salvar horário"}</button>
        <button type="button" className={btnClaro} onClick={onFechar}>Fechar</button>
      </div>
    </section>
  );
}

// Pesquisa de satisfação (migration 314): nota de 1 a 5 pelo WhatsApp depois do pedido entregue.
function PainelPesquisa({ pesquisa, nomeLoja, onSalvar, onFechar }) {
  const [ativa, setAtiva] = useState(Boolean(pesquisa.ativa));
  const [atraso, setAtraso] = useState(pesquisa.atraso_min || 30);
  const [mensagem, setMensagem] = useState(pesquisa.mensagem || "");
  const [link, setLink] = useState(pesquisa.link || "");
  const [ocupado, setOcupado] = useState(false);
  const linkInvalido = link.trim() !== "" && !/^https:\/\/\S+$/i.test(link.trim());
  async function salvar() { setOcupado(true); try { await onSalvar({ ativa, atraso_min: atraso, mensagem, link: link.trim() }); } finally { setOcupado(false); } }
  return (
    <section className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-4" aria-label="Pesquisa de satisfação" data-testid="painel-pesquisa">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--pp-text)]">Pesquisa de satisfação</p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--pp-text-muted)]">Depois do aviso de pedido entregue, o cliente recebe uma mensagem pedindo nota de 1 a 5. Uma pergunta por pedido, nunca para quem pediu para parar. Nota baixa chama a equipe.</p>
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-xs font-semibold text-[var(--pp-text-body)]">
          <input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} className="h-5 w-5" /> Perguntar após a entrega
        </label>
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Enviar depois de
            <select value={atraso} onChange={(e) => setAtraso(Number(e.target.value))} aria-label="Enviar depois de" className={`${campo} mt-1`}>
              {ATRASOS.map((m) => <option key={m} value={m}>{m} minutos da entrega</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Link de avaliação pública (opcional)
            <input value={link} onChange={(e) => setLink(e.target.value.slice(0, 500))} placeholder="https://g.page/r/..." aria-label="Link de avaliação" className={`${campo} mt-1`} inputMode="url" />
          </label>
          {linkInvalido
            ? <p role="alert" className="text-[11px] font-semibold text-[#C81E4A]">O link precisa começar com https://</p>
            : <p className="text-[10.5px] leading-4 text-[var(--pp-text-muted)]">Quem dá nota 5 recebe este link (ex.: avaliação no Google). Vazio = não envia link.</p>}
          <p className="rounded-xl bg-[rgba(1,46,70,0.05)] px-3 py-2 text-[11px] leading-5 text-[var(--pp-text-body)]">Usa o aviso de “pedido entregue”: os <b>avisos de status</b> precisam estar ligados em WhatsApp → Configurações.</p>
        </div>
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Mensagem da pesquisa
            <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value.slice(0, 1000))} rows={4} aria-label="Mensagem da pesquisa" placeholder={PESQUISA_PADRAO}
              className="mt-1 w-full rounded-2xl border border-[var(--pp-border)] px-3 py-2.5 text-sm leading-5 outline-none focus:border-[#012E46]" />
          </label>
          <p className="text-[10.5px] leading-4 text-[var(--pp-text-muted)]">Marcadores: {"{nome}"} · {"{pedido}"} · {"{loja}"}. Vazio = texto padrão.</p>
          <div className="rounded-xl bg-[rgba(1,46,70,0.05)] p-3">
            <p className={rotuloSecao}>Como o cliente vê</p>
            <p className="mt-1 whitespace-pre-line text-xs leading-5 text-[var(--pp-text-body)]" data-testid="previa-pesquisa">{previaPesquisa({ modelo: mensagem, loja: nomeLoja || "sua loja" })}</p>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btnPetroleo} disabled={ocupado || linkInvalido} onClick={salvar}>{ocupado ? "Salvando…" : "Salvar pesquisa"}</button>
        <button type="button" className={btnClaro} onClick={onFechar}>Fechar</button>
      </div>
    </section>
  );
}

// Resultados: nota média, % satisfeitos, taxa de resposta, distribuição e avaliações recentes.
function SecaoSatisfacao({ linhas, onAbrirAtendimento }) {
  const r = useMemo(() => resumoPesquisas(linhas), [linhas]);
  const maxNota = Math.max(0, ...Object.values(r.distribuicao));
  const tom = tomMedia(r.media);
  return (
    <section className="space-y-3" aria-label="Satisfação dos clientes" data-testid="secao-satisfacao">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--pp-text)]">Satisfação dos clientes</h3>
          <p className="text-xs text-[var(--pp-text-muted)]">Notas dadas pelo WhatsApp depois da entrega, no período escolhido.</p>
        </div>
      </div>
      {r.enviadas === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--pp-border)] p-6 text-center text-xs leading-5 text-[var(--pp-text-muted)]">Nenhuma pesquisa enviada neste período. Ligue a pesquisa em “⭐ Pesquisa” para começar a medir.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Indicador rotulo="Nota média" valor={r.media == null ? "—" : r.media.toFixed(1).replace(".", ",")} detalhe={r.media == null ? "" : estrelas(Math.round(r.media))} tom={tom} />
            <Indicador rotulo="Clientes satisfeitos (4 e 5)" valor={pct(r.satisfacao)} tom={r.satisfacao == null ? "neutro" : r.satisfacao >= 0.8 ? "verde" : "alerta"} />
            <Indicador rotulo="Respostas" valor={r.respondidas} detalhe={`de ${r.enviadas} · ${pct(r.taxaResposta)}`} />
            <Indicador rotulo="Notas baixas (1 a 3)" valor={r.insatisfeitos} tom={r.insatisfeitos ? "alerta" : "verde"} />
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,320px)_1fr]">
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 sm:p-4">
              <p className={rotuloSecao}>Distribuição das notas</p>
              <ul className="mt-2 space-y-1.5">
                {NOTAS.map((n) => <Barra key={n} rotulo={`${n} ${estrelas(n)}`} n={r.distribuicao[n]} max={maxNota} />)}
              </ul>
            </div>
            <div className="rounded-2xl border border-[var(--pp-border)] bg-white">
              <p className={`${rotuloSecao} px-3 pt-3 sm:px-4 sm:pt-4`}>Avaliações recentes</p>
              {r.recentes.length === 0
                ? <p className="p-4 text-xs text-[var(--pp-text-muted)]">Ainda sem respostas.</p>
                : (
                  <ul className="mt-2 max-h-72 divide-y divide-[var(--pp-border)] overflow-y-auto" aria-label="Avaliações recentes">
                    {r.recentes.slice(0, 30).map((p) => (
                      <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5 sm:px-4">
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className={`text-sm font-semibold ${p.nota <= 3 ? "text-[#C81E4A]" : "text-[#3F6420]"}`} aria-label={`Nota ${p.nota}`}>{estrelas(p.nota)}</span>
                            <span className="truncate text-xs font-semibold text-[var(--pp-text)]">{p.cliente || formatarNumeroWhats(`55${p.telefone}`)}</span>
                            <span className="text-[11px] text-[var(--pp-text-muted)]">pedido {p.pedido_id}</span>
                          </span>
                          {p.comentario && <span className="mt-0.5 block break-words text-xs leading-5 text-[var(--pp-text-body)]">“{p.comentario}”</span>}
                          {p.nota <= 3 && !p.comentario && <span className="mt-0.5 block text-[11px] text-[var(--pp-text-muted)]">Sem comentário ainda.</span>}
                        </span>
                        <span className="shrink-0 text-right text-[11px] text-[var(--pp-text-muted)]">
                          {p.respondida_em ? new Date(p.respondida_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : ""}
                          {p.nota <= 3 && onAbrirAtendimento && <button type="button" onClick={onAbrirAtendimento} className="mt-1 block min-h-[32px] font-semibold text-[#012E46] underline">Atender</button>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function PainelConversa({ c, slaMin, nomeUsuario, onAlterar, onFechar, onAbrirAtendimento, ocupado, lojaId, api }) {
  const [resp, setResp] = useState(c.responsavel_nome || "");
  return (
    <div className="space-y-4 p-4" data-testid="passivo-painel">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(c)}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{formatarNumeroWhats(c.telefone)}</p>
        </div>
        <button type="button" className={`${btnClaro} xl:hidden`} onClick={onFechar} aria-label="Fechar">✕</button>
      </div>

      <div className="rounded-2xl border border-[var(--pp-border)] p-3 text-xs leading-5 text-[var(--pp-text-body)]">
        <p className="line-clamp-3 break-words">{c.ultima_direcao === "saida" ? "Loja: " : "Cliente: "}{c.ultima_previa || "—"}</p>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-[var(--pp-text-muted)]">
          <div><dt>1ª resposta</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.m.primeira != null ? `${formatarDuracao(c.m.primeira)}${c.m.primeira <= slaMin ? " ✓" : " ✗"}` : "sem resposta"}</dd></div>
          <div><dt>Resposta da equipe</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{formatarDuracao(c.m.humana)}</dd></div>
          <div><dt>Mensagens do cliente</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.entradas}</dd></div>
          <div><dt>Quem atendeu</dt><dd className="text-xs font-semibold text-[var(--pp-text)]">{c.m.humanoNaConversa ? "Equipe" : c.m.robo ? "Robô/IA" : "—"}</dd></div>
        </dl>
        {c.m.esperando && <p className={`mt-2 text-xs font-semibold ${TOM_ESPERA[tomEspera(c.m.espera, slaMin)]}`}>⏱ Cliente esperando há {formatarDuracao(c.m.espera)} (meta: {slaMin} min)</p>}
      </div>

      <section className="space-y-3" aria-label="Controle do atendimento">
        <p className={rotuloSecao}>Controle</p>
        <div>
          <p className="mb-1 text-xs font-semibold text-[var(--pp-text-body)]">Status</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--pp-border)] p-0.5" role="group" aria-label="Status do atendimento">
            {STATUS.map((s) => (
              <button key={s.id} type="button" disabled={ocupado} aria-pressed={c.m.status === s.id}
                onClick={() => onAlterar(c, { status_atendimento: s.id, ...(s.id === "em_atendimento" && !c.responsavel_nome && nomeUsuario ? { responsavel_nome: nomeUsuario } : {}) })}
                className={`min-h-[44px] rounded-lg px-1 text-[11.5px] font-semibold transition lg:min-h-[36px] ${c.m.status === s.id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}>{s.rotulo}</button>
            ))}
          </div>
        </div>
        <label className="block text-xs font-semibold text-[var(--pp-text-body)]">Motivo do contato
          <select value={c.motivo || ""} disabled={ocupado} onChange={(e) => onAlterar(c, { motivo: e.target.value || null })} className={`${campo} mt-1`}>
            <option value="">Não classificado</option>
            {MOTIVOS.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}
          </select>
        </label>
        <div>
          <label className="block text-xs font-semibold text-[var(--pp-text-body)]" htmlFor="passivo-resp">Responsável</label>
          <div className="mt-1 flex flex-wrap gap-2">
            <input id="passivo-resp" value={resp} onChange={(e) => setResp(e.target.value.slice(0, 60))} placeholder="Quem está cuidando" className={`${campo} min-w-0 flex-1`} />
            <button type="button" className={btnClaro} disabled={ocupado || resp.trim() === (c.responsavel_nome || "")} onClick={() => onAlterar(c, { responsavel_nome: resp })}>Salvar</button>
          </div>
          {nomeUsuario && c.responsavel_nome !== nomeUsuario && (
            <button type="button" className={`${btnClaro} mt-2`} disabled={ocupado} onClick={() => { setResp(nomeUsuario); onAlterar(c, { responsavel_nome: nomeUsuario, ...(c.m.status === "aberta" ? { status_atendimento: "em_atendimento" } : {}) }); }}>Assumir esta conversa ({nomeUsuario})</button>
          )}
        </div>
      </section>

      <NotasInternas key={c.conversa_id} lojaId={lojaId} conversaId={c.conversa_id} api={api} nomeUsuario={nomeUsuario} />

      <div className="flex flex-wrap gap-2">
        {onAbrirAtendimento && <button type="button" className={btnPetroleo} onClick={onAbrirAtendimento}>Abrir no atendimento</button>}
        {c.m.status !== "resolvida" && <button type="button" className={btnClaro} disabled={ocupado} onClick={() => onAlterar(c, { status_atendimento: "resolvida" })}>✓ Marcar como resolvida</button>}
      </div>
    </div>
  );
}

export default function CrmPassivoAdmin({ lojaId, api = whatsappAutomaticoApi, nomeUsuario = "", nomeLoja = "", onAbrirAtendimento, agora, intervaloMs = 60000 }) {
  const [periodo, setPeriodo] = useState("7d");
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [sla, setSla] = useState(10);
  const [numeroProprio, setNumeroProprio] = useState("");
  const [horario, setHorario] = useState(null); // { ativo, semana, mensagem } — null = sem a migration 313
  const [horarioAberto, setHorarioAberto] = useState(false);
  const [pesquisa, setPesquisa] = useState(null); // { ativa, atraso_min, mensagem, link } — null = sem a migration 314
  const [pesquisaAberta, setPesquisaAberta] = useState(false);
  const [avaliacoes, setAvaliacoes] = useState([]);
  const [ia, setIa] = useState(null); // indicadores do atendente virtual (migration 320); null = sem a migration
  const [aba, setAba] = useState("aguardando");
  const [busca, setBusca] = useState("");
  const [selId, setSelId] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [tentativa, setTentativa] = useState(0);
  const [relogio, setRelogio] = useState(() => agora || new Date());
  const vivo = useRef(true);

  const carregar = useCallback(() => {
    const { desde, ate } = intervaloDoPeriodo(periodo, agora || new Date());
    Promise.resolve(api.pesquisas?.(lojaId, { desde })).then((l) => { if (vivo.current && Array.isArray(l)) setAvaliacoes(l); }).catch(() => {});
    Promise.resolve(api.iaIndicadores?.(lojaId, { desde, ate })).then((d) => { if (vivo.current) setIa(resumoIa(d)); }).catch(() => {});
    return Promise.resolve(api.crmPassivo(lojaId, { desde, ate }))
      .then((lista) => { if (vivo.current) { setDados(lista); setErro(""); setRelogio(agora || new Date()); } })
      .catch((e) => { if (vivo.current) setErro(e?.message || "Não foi possível carregar o atendimento."); });
  }, [api, lojaId, periodo, agora]);

  useEffect(() => {
    vivo.current = true;
    carregar();
    Promise.resolve(api.crmPassivoSla?.(lojaId)).then((r) => { if (vivo.current && r) { setSla(r.sla || 10); setNumeroProprio(r.numero || ""); setHorario(r.horario || null); setPesquisa(r.pesquisa || null); } }).catch(() => {});
    // Atualiza sozinho (só com a aba visível): a fila muda toda hora.
    const t = intervaloMs > 0 ? setInterval(() => { if (document.visibilityState !== "hidden") carregar(); }, intervaloMs) : null;
    return () => { vivo.current = false; if (t) clearInterval(t); };
  }, [api, lojaId, carregar, tentativa, intervaloMs]);

  const linhas = useMemo(() => {
    const proprio = String(numeroProprio || "").replace(/\D/g, "");
    return enriquecer((dados || []).filter((c) => !proprio || String(c.telefone || "").replace(/\D/g, "") !== proprio), relogio, horario);
  }, [dados, numeroProprio, relogio, horario]);
  const resumo = useMemo(() => resumoPassivo(linhas, { slaMin: sla }), [linhas, sla]);
  const fila = useMemo(() => filaAtendimento(linhas), [linhas]);
  const contagem = useMemo(() => ({
    todas: linhas.length, aguardando: resumo.aguardando, equipe: linhas.filter((c) => c.precisa_equipe && c.m.status !== "resolvida").length,
    em_atendimento: resumo.emAtendimento, resolvida: resumo.resolvidas,
  }), [linhas, resumo]);
  const lista = useMemo(() => {
    const base = filtrarPassivo(linhas, { aba, busca });
    return aba === "aguardando" || aba === "equipe" ? base.sort((a, b) => (b.m.espera ?? -1) - (a.m.espera ?? -1)) : base;
  }, [linhas, aba, busca]);
  const sel = linhas.find((c) => c.conversa_id === selId) || null;

  async function alterar(c, campos) {
    setOcupado(true); setAviso(null);
    try {
      await api.passivoSalvar(lojaId, { conversa_id: c.conversa_id, ...campos });
      setDados((ds) => (ds || []).map((d) => (d.conversa_id === c.conversa_id ? { ...d, ...campos, ...(campos.status_atendimento === "resolvida" ? { precisa_equipe: false } : {}) } : d)));
      setAviso({ tipo: "ok", texto: "Atendimento atualizado." });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar." }); }
    finally { setOcupado(false); }
  }
  async function salvarHorario(novo) {
    setAviso(null);
    try {
      await api.passivoSalvar(lojaId, { horario: novo });
      setHorario(novo); setAviso({ tipo: "ok", texto: novo.ativo ? "Horário de atendimento salvo e ligado." : "Horário salvo (controle desligado)." });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar o horário." }); }
  }
  async function salvarPesquisa(novo) {
    setAviso(null);
    try {
      await api.pesquisaSalvar(lojaId, novo);
      setPesquisa({ ativa: novo.ativa, atraso_min: novo.atraso_min, mensagem: novo.mensagem, link: novo.link });
      setAviso({ tipo: "ok", texto: novo.ativa ? "Pesquisa de satisfação salva e ligada." : "Pesquisa salva (desligada)." });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar a pesquisa." }); }
  }
  async function salvarSla(v) {
    const anterior = sla;
    setSla(v); setAviso(null);
    try { await api.passivoSalvar(lojaId, { sla_resposta_min: v }); }
    catch (e) { setSla(anterior); setAviso({ tipo: "erro", texto: e.message || "Não foi possível salvar a meta." }); }
  }

  if (!lojaId) return null;
  if (erro && !dados) {
    return (
      <main className="mx-auto max-w-xl rounded-[2rem] border border-[rgba(200,30,74,0.25)] bg-white p-6 text-center sm:p-8" data-testid="crm-passivo">
        <p className="text-4xl" aria-hidden="true">📡</p>
        <h2 className="mt-2 text-lg font-semibold text-[var(--pp-text)]">Não foi possível abrir o CRM passivo</h2>
        <p role="alert" className="mt-1 text-sm leading-6 text-[var(--pp-text-muted)]">{erro}</p>
        <button type="button" className={`${btnPetroleo} mt-4`} onClick={() => { setErro(""); setTentativa((n) => n + 1); }}>Tentar de novo</button>
      </main>
    );
  }
  if (!dados) {
    return (
      <main className="flex flex-col gap-3" data-testid="crm-passivo" aria-busy="true">
        <span className="sr-only">Carregando atendimento…</span>
        <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-100" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}</div>
        <div className="h-[40vh] animate-pulse rounded-[1.5rem] bg-slate-100" />
      </main>
    );
  }

  const ABAS = [
    { id: "aguardando", rotulo: "Aguardando resposta" }, { id: "equipe", rotulo: "Precisam da equipe" }, { id: "em_atendimento", rotulo: "Em atendimento" },
    { id: "resolvida", rotulo: "Resolvidas" }, { id: "todas", rotulo: "Todas" },
  ];
  const maxMotivo = Math.max(0, ...Object.values(resumo.porMotivo), resumo.semMotivo);
  const maxHora = Math.max(0, ...resumo.porHora);
  const dentroPct = resumo.dentroDoSla;
  return (
    <main className="flex flex-col gap-3" data-testid="crm-passivo">
      <header className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--pp-text)]">CRM passivo · atendimento</h2>
            <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Quem procurou a loja, quanto esperou e como o atendimento está indo.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--pp-border)] bg-white p-0.5" role="group" aria-label="Período">
              {PERIODOS.map((p) => (
                <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}
                  className={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-[12px] font-semibold transition lg:min-h-[36px] ${periodo === p.id ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.05)]"}`}>{p.rotulo}</button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[var(--pp-text-body)]">Meta de resposta
              <select value={sla} onChange={(e) => salvarSla(Number(e.target.value))} aria-label="Meta de resposta" className={`${campo} w-auto`}>
                {SLA_OPCOES.map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
            {horario && <button type="button" className={btnClaro} aria-expanded={horarioAberto} onClick={() => setHorarioAberto((v) => !v)}>🕒 Horário{horario.ativo ? " · ligado" : ""}</button>}
            {pesquisa && <button type="button" className={btnClaro} aria-expanded={pesquisaAberta} onClick={() => setPesquisaAberta((v) => !v)}>⭐ Pesquisa{pesquisa.ativa ? " · ligada" : ""}</button>}
            <button type="button" className={btnClaro} onClick={() => { carregar(); }} aria-label="Atualizar">↻ Atualizar</button>
          </div>
        </div>

        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6" aria-label="Resumo do atendimento">
          <Indicador rotulo="Conversas no período" valor={resumo.total} detalhe={resumo.foraHorario ? `${resumo.foraHorario} fora do horário` : ""} ativo={aba === "todas"} onClick={() => setAba("todas")} />
          <Indicador rotulo="Aguardando resposta" valor={resumo.aguardando} detalhe={resumo.foraDoSla ? `${resumo.foraDoSla} fora da meta` : ""} tom={resumo.foraDoSla ? "critico" : resumo.aguardando ? "alerta" : "verde"} ativo={aba === "aguardando"} onClick={() => setAba("aguardando")} />
          <Indicador rotulo="1ª resposta (mediana)" valor={formatarDuracao(resumo.medianaPrimeiraResposta)} detalhe={dentroPct == null ? "" : `${pct(dentroPct)} na meta`} tom={dentroPct == null ? "neutro" : dentroPct >= 0.8 ? "verde" : "alerta"} />
          <Indicador rotulo="Resposta da equipe (mediana)" valor={formatarDuracao(resumo.medianaRespostaHumana)} />
          <Indicador rotulo="Robô/IA resolveu sozinho" valor={pct(resumo.roboPct)} detalhe={`${resumo.roboResolveu} conversa(s)`} />
          <Indicador rotulo="Equipe atendeu" valor={pct(resumo.equipePct)} detalhe={`${resumo.equipeAtendeu} conversa(s)`} />
        </div>
        <IndicadoresIa r={ia} />
      </header>

      {horarioAberto && horario && <PainelHorario key={JSON.stringify(horario)} horario={horario} onSalvar={salvarHorario} onFechar={() => setHorarioAberto(false)} />}

      {pesquisaAberta && pesquisa && <PainelPesquisa key={JSON.stringify(pesquisa)} pesquisa={pesquisa} nomeLoja={nomeLoja} onSalvar={salvarPesquisa} onFechar={() => setPesquisaAberta(false)} />}

      {aviso && <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-xs font-semibold ${aviso.tipo === "erro" ? "bg-[rgba(200,30,74,0.08)] text-[#C81E4A]" : "bg-[rgba(94,140,49,0.12)] text-[#3F6420]"}`}>{aviso.tipo === "erro" ? "⚠ " : "✓ "}{aviso.texto}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label="Filtrar conversas">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center rounded-full px-3 text-[11.5px] font-semibold transition lg:min-h-[32px] ${aba === a.id ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>
              {a.rotulo} ({contagem[a.id]})
            </button>
          ))}
        </div>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, telefone ou responsável" aria-label="Buscar conversa" type="search" className={`${campo} sm:ml-auto sm:max-w-xs`} />
      </div>

      <div className="grid min-h-[300px] grid-cols-1 overflow-hidden rounded-[1.5rem] border border-[var(--pp-border)] bg-white xl:grid-cols-[1fr_380px]">
        <ul className="max-h-[60vh] divide-y divide-[var(--pp-border)] overflow-y-auto overscroll-contain xl:max-h-[65vh]" aria-label="Conversas">
          {lista.length === 0 && (
            <li className="p-8 text-center">
              <p className="text-3xl" aria-hidden="true">{aba === "aguardando" && linhas.length ? "🎉" : "💬"}</p>
              <p className="mt-2 text-sm font-semibold text-[var(--pp-text)]">{aba === "aguardando" && linhas.length ? "Ninguém esperando resposta" : "Nenhuma conversa aqui"}</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-[var(--pp-text-muted)]">{linhas.length ? "Troque o filtro ou o período para ver outras conversas." : "Quando clientes falarem com o WhatsApp da loja, o atendimento aparece aqui."}</p>
            </li>
          )}
          {lista.map((c) => (
            <li key={c.conversa_id}>
              <button type="button" onClick={() => setSelId(c.conversa_id)} aria-current={c.conversa_id === selId ? "true" : undefined}
                className={`flex min-h-[44px] w-full items-start justify-between gap-3 px-3 py-3 text-left transition hover:bg-[rgba(1,46,70,0.03)] ${c.conversa_id === selId ? "bg-[rgba(1,46,70,0.06)]" : ""}`}>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-[var(--pp-text)]">{nomeDe(c)}</span>
                    <SeloStatus status={c.m.status} />
                    {c.motivo && <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--pp-text-body)]">{MOTIVO_POR_ID[c.motivo]?.rotulo}</span>}
                    {c.m.foraHorario && <span className="rounded-full bg-[rgba(59,91,122,0.12)] px-2 py-0.5 text-[10.5px] font-semibold text-[#3B5B7A]">🌙 Fora do horário</span>}
                    {c.precisa_equipe && c.m.status !== "resolvida" && <span className="rounded-full bg-[rgba(243,133,37,0.15)] px-2 py-0.5 text-[10.5px] font-semibold text-[#8A4A10]">⚠ Equipe</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[var(--pp-text-muted)]">{c.ultima_direcao === "saida" ? "Loja: " : ""}{c.ultima_previa || "—"}</span>
                  <span className="mt-0.5 block text-[11px] text-[var(--pp-text-muted)]">
                    {formatarNumeroWhats(c.telefone)} · {c.m.humanoNaConversa ? "👤 Equipe" : c.m.robo ? "🤖 Robô/IA" : "sem resposta"}{c.responsavel_nome ? ` · resp.: ${c.responsavel_nome}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {c.m.esperando
                    ? <span className={`block text-xs font-semibold tabular-nums ${TOM_ESPERA[tomEspera(c.m.espera, sla)]}`}>⏱ {formatarDuracao(c.m.espera)}</span>
                    : <span className="block text-[11px] text-[var(--pp-text-muted)]">{hora(c.ultima_msg_em)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <aside className="hidden max-h-[65vh] overflow-y-auto border-l border-[var(--pp-border)] xl:block" aria-label="Conversa selecionada">
          {sel
            ? <PainelConversa key={sel.conversa_id} c={sel} slaMin={sla} nomeUsuario={nomeUsuario} onAlterar={alterar} onFechar={() => setSelId(null)} onAbrirAtendimento={onAbrirAtendimento} ocupado={ocupado} lojaId={lojaId} api={api} />
            : <p className="p-6 text-center text-xs text-[var(--pp-text-muted)]">Escolha uma conversa para definir status, motivo e responsável.</p>}
        </aside>
      </div>

      <section className="grid gap-3 lg:grid-cols-3" aria-label="Análise do atendimento">
        <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 sm:p-4">
          <p className={rotuloSecao}>Por motivo</p>
          <ul className="mt-2 space-y-1.5">
            {MOTIVOS.map((m) => <Barra key={m.id} rotulo={m.rotulo} n={resumo.porMotivo[m.id]} max={maxMotivo} />)}
            <Barra rotulo="Não classificado" n={resumo.semMotivo} max={maxMotivo} />
          </ul>
        </div>
        <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 sm:p-4">
          <p className={rotuloSecao}>Por atendente</p>
          {resumo.porAtendente.length === 0
            ? <p className="mt-2 text-xs leading-5 text-[var(--pp-text-muted)]">Defina o responsável nas conversas para ver o desempenho de cada pessoa.</p>
            : (
              <table className="mt-2 w-full text-left text-xs">
                <thead><tr className="text-[10.5px] text-[var(--pp-text-muted)]"><th className="pb-1 font-semibold">Atendente</th><th className="pb-1 text-right font-semibold">Conv.</th><th className="pb-1 text-right font-semibold">Resolv.</th><th className="pb-1 text-right font-semibold">Resposta</th></tr></thead>
                <tbody>{resumo.porAtendente.map((a) => (
                  <tr key={a.nome} className="border-t border-[var(--pp-border)]"><td className="max-w-[7rem] truncate py-1.5 font-semibold text-[var(--pp-text)]">{a.nome}</td><td className="py-1.5 text-right tabular-nums">{a.conversas}</td><td className="py-1.5 text-right tabular-nums">{a.resolvidas}</td><td className="py-1.5 text-right tabular-nums">{formatarDuracao(a.tempoMediano)}</td></tr>
                ))}</tbody>
              </table>
            )}
        </div>
        <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-3 sm:p-4">
          <p className={rotuloSecao}>Horário dos contatos{resumo.horaDePico != null ? ` · pico às ${String(resumo.horaDePico).padStart(2, "0")}h` : ""}</p>
          <div className="mt-3 flex h-24 items-end gap-0.5" role="img" aria-label="Contatos por hora do dia">
            {resumo.porHora.map((n, h) => (
              <span key={h} title={`${String(h).padStart(2, "0")}h: ${n}`} className={`flex-1 rounded-t ${h === resumo.horaDePico ? "bg-[#F38525]" : "bg-[#012E46]"}`} style={{ height: `${maxHora ? Math.max(n ? 6 : 2, (n / maxHora) * 100) : 2}%`, opacity: n ? 1 : 0.15 }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-[var(--pp-text-muted)]"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
        </div>
      </section>
      {pesquisa && <SecaoSatisfacao linhas={avaliacoes} onAbrirAtendimento={onAbrirAtendimento} />}
      {fila.length > 0 && <p className="text-[11px] text-[var(--pp-text-muted)]">Dica: responda primeiro quem espera há mais tempo — a lista “Aguardando resposta” já está nessa ordem.</p>}

      {sel && (
        <div className="fixed inset-0 z-[80] flex justify-end xl:hidden" role="dialog" aria-modal="true" aria-label="Conversa">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Fechar" onClick={() => setSelId(null)} />
          <div className="relative h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
            <PainelConversa key={sel.conversa_id} c={sel} slaMin={sla} nomeUsuario={nomeUsuario} onAlterar={alterar} onFechar={() => setSelId(null)} onAbrirAtendimento={onAbrirAtendimento} ocupado={ocupado} lojaId={lojaId} api={api} />
          </div>
        </div>
      )}
    </main>
  );
}
