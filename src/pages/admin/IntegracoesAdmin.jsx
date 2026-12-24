// ════════════════════════════════════════════════════════════
//  Integrações (/admin/integracoes) — só o administrador geral.
//  Consumo por empresa, custo estimado da IA, alertas e controle de acesso
//  (liga/desliga e limite mensal). Dados: app_integracoes_painel (342).
// ════════════════════════════════════════════════════════════
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, Download, Plug, RefreshCw, SlidersHorizontal } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { PageHeader, EmptyState, PrimeModal } from "../../components/Prime.jsx";
import ChaveSituacao from "../../components/admin/ChaveSituacao.jsx";
import { intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";
import { buscarCotacaoDolar, cotacaoPrecisaAtualizar } from "../../lib/cotacao.js";
import {
  SERVICOS, csvDoPainel, dataIso, fmtBrl, fmtNumero, fmtUsd, montarPainel, serieDiaria,
} from "../../lib/integracoes.js";

const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:bg-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const CAMPO = "min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] font-semibold text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const TITULO = "text-base font-semibold tracking-tight text-[#012E46]";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";

const TOM = { ok: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]", atencao: "bg-[#FEF0E4] text-[#8A4B10]", neutro: "bg-[#EEF1F4] text-[#475467]" };
const NIVEL = {
  critico: { rotulo: "Crítico", cls: "bg-[#FDECEF] text-[#C81E4A]" },
  atencao: { rotulo: "Atenção", cls: "bg-[#FEF0E4] text-[#8A4B10]" },
  info: { rotulo: "Aviso", cls: "bg-[#EEF1F4] text-[#475467]" },
};
const COR_LIMITE = { ok: "#012E46", atencao: "#F38525", estourado: "#C81E4A" };

const Selo = ({ tom = "neutro", children }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TOM[tom]}`}>{children}</span>;

function intervalo(periodo, ini, fim) {
  const [a, b] = intervaloPeriodo(periodo, ini, fim);
  // A função do banco aceita até um ano por consulta.
  const minimo = new Date(b.getFullYear(), b.getMonth(), b.getDate() - 365);
  return { de: dataIso(a < minimo ? minimo : a), ate: dataIso(b) };
}

function mensagemErro(error) {
  if (error?.code === "PGRST202" || error?.code === "42883") return "O banco deste ambiente ainda não tem o painel de integrações (migration 342).";
  if (error?.code === "42501") return "Somente o administrador geral pode ver as integrações.";
  return error?.message || "Não foi possível carregar as integrações.";
}

function Indicador({ rotulo, valor, detalhe }) {
  return (
    <div className={`${CARTAO} pp-cartao-valor`}>
      <p className={ROTULO}>{rotulo}</p>
      <p className="pp-valor-cartao mt-1 text-[20px] font-semibold text-[#012E46]">{valor}</p>
      {detalhe && <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">{detalhe}</p>}
    </div>
  );
}

function GraficoDiario({ usos, de, ate }) {
  const [servico, setServico] = useState("whatsapp");
  const serie = serieDiaria(usos, servico, de, ate);
  const pico = Math.max(...serie.map((d) => d.valor), 1);
  const temDados = serie.some((d) => d.valor > 0);
  return (
    <section className={CARTAO}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 className={TITULO}>Consumo por dia</h2>
        <select aria-label="Integração do gráfico" value={servico} onChange={(e) => setServico(e.target.value)} className={`${CAMPO} sm:w-64`}>
          {SERVICOS.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      </div>
      {!temDados && <p className="mt-3 text-sm text-[var(--pp-text-muted)]">Sem consumo desta integração no período.</p>}
      {temDados && (
        <>
          <div className="mt-4 flex h-32 items-end gap-px sm:gap-1">
            {serie.map((d) => (
              <div key={d.dia} className="flex h-full min-w-0 flex-1 items-end" title={`${d.dia.split("-").reverse().join("/")}: ${fmtNumero(d.valor)}`}>
                <div className="w-full rounded-t" style={{ height: d.valor ? `${Math.max(3, (d.valor / pico) * 100)}%` : "0", background: d.valor === pico ? "var(--pp-destaque)" : "#012E46" }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-[var(--pp-text-muted)]">
            <span>{serie[0].dia.split("-").reverse().join("/")}</span>
            <span>maior dia: {fmtNumero(pico)}</span>
            <span>{serie[serie.length - 1].dia.split("-").reverse().join("/")}</span>
          </div>
        </>
      )}
    </section>
  );
}

function ServicoDaLoja({ loja, servico, onSalvar }) {
  const c = servico.controle;
  const [liberado, setLiberado] = useState(servico.liberado);
  const [limite, setLimite] = useState(c?.limite_mensal == null ? "" : String(c.limite_mensal));
  const [bloquear, setBloquear] = useState(!!c?.bloquear_no_limite);
  const [salvando, setSalvando] = useState(false);
  const mudou = liberado !== servico.liberado || limite !== (c?.limite_mensal == null ? "" : String(c.limite_mensal)) || bloquear !== !!c?.bloquear_no_limite;

  async function salvar() {
    setSalvando(true);
    await onSalvar({
      p_loja_id: loja.id, p_servico: servico.id, p_liberado: liberado,
      p_limite_mensal: limite === "" ? null : Number(limite),
      p_bloquear_no_limite: limite !== "" && bloquear, p_observacao: c?.observacao ?? null,
    });
    setSalvando(false);
  }

  return (
    <li className="rounded-2xl border border-[var(--pp-border)] p-3" data-testid={`integracao-${servico.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#012E46]">{servico.nome}</p>
          <p className="text-xs text-[var(--pp-text-muted)]">{servico.fornecedor}</p>
        </div>
        <div className="flex items-center gap-2">
          {!servico.liberado && <Selo tom="atencao">Bloqueado</Selo>}
          {servico.situacao && <Selo tom={servico.situacao.tom}>{servico.situacao.texto}</Selo>}
        </div>
      </div>
      <p className="mt-2 text-xs text-[var(--pp-text-body)]">
        <b className="font-semibold text-[#012E46]">{fmtNumero(servico.uso)}</b> {servico.unidade} no período
        {servico.falhas > 0 && <span className="text-[#C81E4A]"> · {fmtNumero(servico.falhas)} com falha</span>}
        {" · "}<b className="font-semibold text-[#012E46]">{fmtNumero(servico.usadoMes)}</b> neste mês
      </p>
      {servico.limite && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF1F4]" role="meter" aria-label={`Uso do limite de ${servico.nome}`} aria-valuenow={Math.round(servico.limite.fracao * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, servico.limite.fracao * 100)}%`, background: COR_LIMITE[servico.limite.nivel] }} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {servico.controlavel && (
          <ChaveSituacao ligada={liberado} rotulo={`Liberar ${servico.nome}`} onAlternar={() => setLiberado((v) => !v)} />
        )}
        <label className="block w-40">
          <span className={ROTULO}>Limite por mês</span>
          <input type="number" min="0" step="1" inputMode="numeric" placeholder="Sem limite" value={limite}
            onChange={(e) => setLimite(e.target.value.replace(/\D/g, ""))} className={`${CAMPO} mt-1`} aria-label={`Limite mensal de ${servico.nome}`} />
        </label>
        {servico.controlavel && (
          <label className="flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)]">
            <input type="checkbox" checked={bloquear} disabled={limite === ""} onChange={(e) => setBloquear(e.target.checked)} />
            Bloquear ao atingir
          </label>
        )}
        <button type="button" onClick={salvar} disabled={!mudou || salvando} className={`${BTN_PRIMARIO} ml-auto`}>{salvando ? "Salvando…" : "Salvar"}</button>
      </div>
      {!servico.controlavel && <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Somente acompanhamento: o limite gera alerta, sem bloquear a operação.</p>}
    </li>
  );
}

function DetalheDaLoja({ loja, cotacao, historico, onSalvar, onFechar }) {
  const meuHistorico = historico.filter((h) => h.loja_id === loja.id).slice(0, 8);
  return (
    <PrimeModal titulo={loja.nome} subtitulo="Consumo, situação e controle de cada integração" onFechar={onFechar} maxWidth="max-w-3xl">
      {loja.tokens.length > 0 && (
        <div className="mb-4 rounded-2xl bg-[#F4F7F8] p-3">
          <p className={ROTULO}>Custo de IA no período</p>
          <p className="mt-1 text-[20px] font-semibold text-[#012E46]">{fmtUsd(loja.custo)}{cotacao ? ` · ${fmtBrl(loja.custo * cotacao)}` : ""}</p>
          <ul className="mt-2 space-y-1">
            {loja.tokens.map((t) => (
              <li key={`${t.servico}-${t.modelo}`} className="text-xs text-[var(--pp-text-body)]">
                {SERVICOS.find((s) => s.id === t.servico)?.nome || t.servico} · {t.modelo}: {fmtNumero(t.chamadas)} chamada(s), {fmtNumero(Number(t.entrada) + Number(t.cache_leitura) + Number(t.cache_escrita))} tokens de entrada, {fmtNumero(t.saida)} de saída — {t.custo == null ? "sem preço cadastrado" : fmtUsd(t.custo)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {loja.pix && <p className="mb-3 text-xs text-[var(--pp-text-body)]">Pix no período: {fmtNumero(loja.pix.pagas)} de {fmtNumero(loja.pix.cobrancas)} cobranças pagas · {fmtBrl(loja.pix.valor_pago)}</p>}
      {loja.id == null ? (
        <ul className="space-y-2">
          {loja.servicos.filter((s) => s.uso || s.falhas).map((s) => <li key={s.id} className="text-sm text-[var(--pp-text-body)]">{s.nome}: {fmtNumero(s.uso)} {s.unidade}</li>)}
        </ul>
      ) : (
        <ul className="space-y-3">
          {loja.servicos.map((s) => <ServicoDaLoja key={`${s.id}-${s.controle?.atualizado_em || ""}`} loja={loja} servico={s} onSalvar={onSalvar} />)}
        </ul>
      )}
      {meuHistorico.length > 0 && (
        <div className="mt-4">
          <p className={ROTULO}>Últimas alterações</p>
          <ul className="mt-1 space-y-1">
            {meuHistorico.map((h) => (
              <li key={h.id} className="text-xs text-[var(--pp-text-muted)]">
                {new Date(h.em).toLocaleString("pt-BR")} · {SERVICOS.find((s) => s.id === h.servico)?.nome || h.servico}: {h.liberado ? "liberado" : "bloqueado"}
                {h.limite_mensal != null ? `, limite ${fmtNumero(h.limite_mensal)}${h.bloquear_no_limite ? " com bloqueio" : ""}` : ", sem limite"} · {h.usuario || "—"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </PrimeModal>
  );
}

function Precos({ precos, onSalvar, onFechar }) {
  const [linhas, setLinhas] = useState(() => precos.filter((p) => p.chave !== "usd_brl").map((p) => ({ ...p })));
  const [cambio, setCambio] = useState(precos.find((p) => p.chave === "usd_brl")?.entrada ?? "");
  const [salvando, setSalvando] = useState(false);
  const atualizadoEm = precos.find((p) => p.chave === "usd_brl")?.atualizado_em;
  const quando = atualizadoEm ? new Date(atualizadoEm) : null;
  const valor = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));

  async function salvar() {
    setSalvando(true);
    const todas = [...linhas, { chave: "usd_brl", entrada: cambio }];
    const ok = await onSalvar(todas.map((l) => ({
      p_chave: l.chave, p_entrada: valor(l.entrada), p_saida: valor(l.saida),
      p_cache_leitura: valor(l.cache_leitura), p_cache_escrita: valor(l.cache_escrita),
    })));
    setSalvando(false);
    if (ok) onFechar();
  }

  const mudar = (i, campo, v) => setLinhas((atual) => atual.map((l, n) => (n === i ? { ...l, [campo]: v } : l)));
  return (
    <PrimeModal titulo="Preços para o custo estimado" subtitulo="US$ por 1 milhão de tokens" onFechar={onFechar} maxWidth="max-w-2xl"
      footer={<button type="button" onClick={salvar} disabled={salvando} className={BTN_PRIMARIO}>{salvando ? "Salvando…" : "Salvar preços"}</button>}>
      <label className="mb-4 block w-56">
        <span className={ROTULO}>Cotação do dólar (R$)</span>
        <input inputMode="decimal" value={cambio} onChange={(e) => setCambio(e.target.value)} placeholder="Ex.: 5,40" className={`${CAMPO} mt-1`} />
      </label>
      <p className="-mt-2 mb-4 text-[12px] text-[var(--pp-text-muted)]">
        {quando
          ? `Atualizada sozinha pelo Banco Central em ${quando.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. Se você digitar outro valor, ele vale até a próxima atualização automática (12 h).`
          : "Será preenchida sozinha pelo Banco Central ao abrir esta tela."}
      </p>
      {linhas.map((l, i) => (
        <fieldset key={l.chave} className="mb-3 rounded-2xl border border-[var(--pp-border)] p-3">
          <legend className="px-1 text-xs font-semibold text-[#012E46]">{l.chave}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["entrada", "Entrada"], ["saida", "Saída"], ["cache_leitura", "Cache lido"], ["cache_escrita", "Cache gravado"]].map(([campo, rotulo]) => (
              <label key={campo} className="block">
                <span className={ROTULO}>{rotulo}</span>
                <input inputMode="decimal" value={l[campo] ?? ""} onChange={(e) => mudar(i, campo, e.target.value)} className={`${CAMPO} mt-1`} aria-label={`${l.chave} ${rotulo}`} />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </PrimeModal>
  );
}

export default function IntegracoesAdmin({ cliente = supabase }) {
  const [periodo, setPeriodo] = useState("mes");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [aberta, setAberta] = useState(undefined);
  const [precos, setPrecos] = useState(false);
  const [busca, setBusca] = useState("");

  const { de, ate } = intervalo(periodo, ini, fim);

  const buscarDados = useCallback(() => cliente.rpc("app_integracoes_painel", { p_de: de, p_ate: ate }), [cliente, de, ate]);
  const aplicar = useCallback(({ data, error }) => {
    setCarregando(false);
    if (error) { setErro(mensagemErro(error)); return; }
    setErro("");
    setDados(data);
  }, []);

  useEffect(() => {
    let atual = true; // troca rápida de período: só vale a última resposta
    buscarDados().then((r) => { if (atual) aplicar(r); });
    return () => { atual = false; };
  }, [buscarDados, aplicar]);

  async function carregar() {
    setCarregando(true);
    aplicar(await buscarDados());
  }

  // Cotação do dólar sozinha: busca no Banco Central quando falta ou passou de 12 h,
  // grava (só o administrador geral chega aqui) e recarrega. Uma tentativa por abertura.
  const tentouCotacao = useRef(false);
  useEffect(() => {
    if (!dados || tentouCotacao.current || !cotacaoPrecisaAtualizar(dados.precos || [])) return;
    tentouCotacao.current = true;
    (async () => {
      const c = await buscarCotacaoDolar();
      if (!c) return;
      const { error } = await cliente.rpc("app_integracao_preco_salvar", { p_chave: "usd_brl", p_entrada: c.valor });
      if (!error) carregar();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, cliente]);

  const painel = useMemo(() => montarPainel(dados || {}), [dados]);
  const lojas = painel.lojas.filter((l) => String(l.nome).toLowerCase().includes(busca.trim().toLowerCase()));
  const lojaAberta = aberta === undefined ? null : painel.lojas.find((l) => l.id === aberta);

  async function salvarControle(args) {
    const { error } = await cliente.rpc("app_integracao_controle_salvar", args);
    if (error) { setErro(mensagemErro(error)); return false; }
    await carregar();
    return true;
  }
  async function salvarPrecos(lista) {
    for (const args of lista) {
      const { error } = await cliente.rpc("app_integracao_preco_salvar", args);
      if (error) { setErro(mensagemErro(error)); return false; }
    }
    await carregar();
    return true;
  }
  function exportar() {
    // Marca de UTF-8 (código 65279) para o Excel abrir os acentos certos.
    const marca = String.fromCharCode(65279);
    const url = URL.createObjectURL(new Blob([marca, csvDoPainel(painel)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `integracoes_${de}_a_${ate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const { totais, cotacao, alertas } = painel;
  const uso = (l, id) => l.servicos.find((s) => s.id === id)?.uso || 0;
  const colunas = [
    ["WhatsApp env./rec.", (l) => `${fmtNumero(uso(l, "whatsapp"))} / ${fmtNumero(l.recebidas)}`],
    ["IA", (l) => fmtNumero(uso(l, "ia_whatsapp") + uso(l, "copiloto"))],
    ["Áudios", (l) => fmtNumero(uso(l, "transcricao"))],
    ["Notas", (l) => fmtNumero(uso(l, "fiscal"))],
    ["Pix", (l) => fmtNumero(uso(l, "pix"))],
    ["Notificações", (l) => fmtNumero(uso(l, "push"))],
    ["Custo IA", (l) => (l.custo ? fmtUsd(l.custo) : "—")],
  ];
  const alertasDaLoja = (l) => alertas.filter((a) => a.lojaId === l.id && a.nivel !== "info").length;

  return (
    <div className="space-y-4">
      <PageHeader icone={<Plug />} titulo="Integrações" descricao="Consumo, custo e controle de acesso das integrações de cada empresa."
        acao={(
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={carregar} disabled={carregando} className={BTN_SECUNDARIO}><RefreshCw className="h-4 w-4" aria-hidden="true" />Atualizar</button>
            <button type="button" onClick={() => setPrecos(true)} disabled={!dados} className={BTN_SECUNDARIO}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Preços</button>
            <button type="button" onClick={exportar} disabled={!dados} className={BTN_PRIMARIO}><Download className="h-4 w-4" aria-hidden="true" />Exportar</button>
          </div>
        )} />

      <div className="flex justify-end"><FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} className="w-full lg:w-auto" /></div>

      {erro && <p role="alert" className="rounded-2xl bg-[#FDECEF] px-4 py-3 text-sm font-semibold text-[#C81E4A]">{erro}</p>}
      {carregando && !dados && !erro && <p className="text-sm text-[var(--pp-text-muted)]">Carregando…</p>}

      {dados && (
        <>
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:max-xl:grid-cols-3 xl:grid-cols-5">
            <Indicador rotulo="Custo de IA" valor={fmtUsd(totais.custo)} detalhe={cotacao ? fmtBrl(totais.custo * cotacao) : "Informe a cotação em Preços"} />
            <Indicador rotulo="WhatsApp enviadas" valor={fmtNumero(totais.whatsapp)} />
            <Indicador rotulo="Uso de IA" valor={fmtNumero(totais.ia)} detalhe="respostas e chamadas" />
            <Indicador rotulo="Notas fiscais" valor={fmtNumero(totais.fiscal)} />
            <Indicador rotulo="Pix recebido" valor={fmtBrl(totais.pixPago)} detalhe="pelo WhatsApp" />
          </div>

          <p className="text-xs text-[var(--pp-text-muted)]">
            {dados.medindo_desde
              ? `Tokens, custo, áudios e Copiloto são medidos desde ${new Date(dados.medindo_desde).toLocaleDateString("pt-BR")}. Os demais números vêm de todo o histórico.`
              : "Tokens, custo, áudios e Copiloto ainda não têm medição neste ambiente: começam a aparecer na primeira chamada depois de publicar o servidor. Os demais números vêm do histórico."}
            {totais.semPreco.length > 0 && ` Sem preço cadastrado: ${totais.semPreco.join(", ")}.`}
          </p>

          {alertas.length > 0 && (
            <section className={CARTAO} aria-label="Alertas">
              <h2 className={`${TITULO} flex items-center gap-2`}><AlertTriangle className="h-4 w-4" aria-hidden="true" />Alertas ({alertas.length})</h2>
              <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
                {alertas.map((a, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => setAberta(a.lojaId)} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2 text-left hover:bg-[#F4F7F8]">
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${NIVEL[a.nivel].cls}`}>{NIVEL[a.nivel].rotulo}</span>
                      <span className="min-w-0 text-[13px] text-[var(--pp-text-body)]"><b className="font-semibold text-[#012E46]">{a.loja}</b> — {a.texto}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={CARTAO}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className={TITULO}>Por empresa</h2>
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa" aria-label="Buscar empresa" className={`${CAMPO} sm:w-64`} />
            </div>
            {lojas.length === 0 && <div className="mt-3"><EmptyState titulo="Nenhuma empresa encontrada." dica="Ajuste a busca." /></div>}

            {lojas.length > 0 && (
              <div className="mt-3 hidden overflow-x-auto xl:block">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--pp-border)]">
                      <th className={`${ROTULO} py-2 text-left`}>Empresa</th>
                      {colunas.map(([nome]) => <th key={nome} className={`${ROTULO} px-2 py-2 text-right`}>{nome}</th>)}
                      <th className={`${ROTULO} py-2 text-right`}>Alertas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lojas.map((l) => (
                      <tr key={l.id ?? "plataforma"} className="cursor-pointer border-b border-[var(--pp-border)] hover:bg-[#F4F7F8]" onClick={() => setAberta(l.id)}>
                        <td className="py-3">
                          <button type="button" className="text-left font-semibold text-[#012E46]" onClick={(e) => { e.stopPropagation(); setAberta(l.id); }}>{l.nome}</button>
                          {l.ativo === false && <span className="ml-2"><Selo>Inativa</Selo></span>}
                        </td>
                        {colunas.map(([nome, valor]) => <td key={nome} className="px-2 py-3 text-right tabular-nums text-[var(--pp-text-body)]">{valor(l)}</td>)}
                        <td className="py-3 text-right">{alertasDaLoja(l) > 0 ? <Selo tom="atencao">{alertasDaLoja(l)}</Selo> : <span className="text-[var(--pp-text-muted)]">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <ul className="mt-3 space-y-2 xl:hidden">
              {lojas.map((l) => (
                <li key={l.id ?? "plataforma"}>
                  <button type="button" onClick={() => setAberta(l.id)} className="w-full rounded-2xl border border-[var(--pp-border)] p-3 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#012E46]">{l.nome}</span>
                      <span className="flex items-center gap-2">{alertasDaLoja(l) > 0 && <Selo tom="atencao">{alertasDaLoja(l)} alerta(s)</Selo>}<ChevronRight className="h-4 w-4 text-[#667085]" aria-hidden="true" /></span>
                    </span>
                    <span className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4">
                      {colunas.map(([nome, valor]) => (
                        <span key={nome} className="text-xs text-[var(--pp-text-muted)]">{nome}: <b className="font-semibold text-[#012E46]">{valor(l)}</b></span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <GraficoDiario usos={dados.usos || []} de={de} ate={ate} />
        </>
      )}

      {lojaAberta && <DetalheDaLoja loja={lojaAberta} cotacao={cotacao} historico={dados?.historico || []} onSalvar={salvarControle} onFechar={() => setAberta(undefined)} />}
      {precos && <Precos precos={dados?.precos || []} onSalvar={salvarPrecos} onFechar={() => setPrecos(false)} />}
    </div>
  );
}
