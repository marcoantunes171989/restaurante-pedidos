import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, Situacao } from "../../components/Lista.jsx";
import { useMemo, useState } from "react";
import { ChevronRight, Copy, Download, RefreshCw, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { PageHeader, EmptyState, CampoPeriodo, CAMPO_SELECT_CLS, PrimeButton } from "../../components/Prime";
import ModalCentral from "../../components/ModalCentral.jsx";
import { Dado } from "../../components/graficos/Graficos.jsx";
import { AUDIT_RISCO, RISCO_PESO, fmtDataHora, mapearEvento } from "../../lib/auditoria.js";
import { celulaCsv } from "../../lib/celulaCsv.js";

const CARTAO = "rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5";
const ROTULO = "text-[13px] text-[var(--pp-text-muted)]";

const ORDENS = {
  recentes: { rotulo: "Mais recentes", valor: (e) => new Date(e.quandoISO).getTime(), dir: -1 },
  antigos: { rotulo: "Mais antigos", valor: (e) => new Date(e.quandoISO).getTime(), dir: 1 },
  risco: { rotulo: "Maior risco", valor: (e) => RISCO_PESO[e.risco], dir: -1 },
  acao: { rotulo: "Ação (A–Z)", valor: (e) => e.acao, dir: 1 },
  usuario: { rotulo: "Usuário (A–Z)", valor: (e) => e.usuarioNome, dir: 1 },
  entidade: { rotulo: "Entidade (A–Z)", valor: (e) => e.entidade, dir: 1 },
};
const SEM_FILTRO = { busca: "", acao: "todas", entidade: "todas", usuario: "todos", risco: "todos", ini: "", fim: "" };

const conta = (lista) => ({
  total: lista.length,
  logins: lista.filter((e) => e.acaoKey === "login" || /login/.test(e.acao.toLowerCase())).length,
  criticas: lista.filter((e) => e.risco === "critico").length,
  usuarios: new Set(lista.map((e) => e.usuarioNome)).size,
  suspeitas: lista.filter((e) => /tentativa|suspeit|falha|negad/.test(`${e.acao} ${e.resumo}`.toLowerCase())).length,
});
const variacao = (atual, antes) => (antes > 0 ? Math.round(((atual - antes) / antes) * 100) : (atual > 0 ? 100 : 0));

const TOM_DO_RISCO = { critico: "erro", alto: "erro", medio: "destaque", baixo: "ok" };

function Risco({ risco }) {
  return <Situacao tom={TOM_DO_RISCO[risco] || "destaque"}>{(AUDIT_RISCO[risco] || AUDIT_RISCO.medio).label}</Situacao>;
}

// Número do resumo; `ruim` diz se subir é má notícia (define a cor da variação).
function Indicador({ rotulo, valor, delta = null, ruim = false, apoio = "" }) {
  const subiu = delta != null && delta >= 0;
  const cor = delta === 0 ? "text-[var(--pp-text-muted)]" : subiu === ruim ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]";
  return (
    <div className="min-w-0">
      <p className={ROTULO}>{rotulo}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-[#012E46] [overflow-wrap:anywhere]">{valor}</p>
      {delta != null && <p className={`text-[13px] font-semibold ${cor}`} title="Em relação ao período anterior">{delta === 0 ? "Igual" : `${subiu ? "+" : "−"}${Math.abs(delta)}%`}</p>}
      {apoio && <p className="text-xs text-[var(--pp-text-muted)]">{apoio}</p>}
    </div>
  );
}

export default function AuditoriaAdmin({ logs = [], lojas = [], onAtualizar = null, onMarcarAnalisado = null }) {
  const [filtros, setFiltros] = useState(SEM_FILTRO);
  const [ordem, setOrdem] = useState("recentes");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const [selId, setSelId] = useState(null);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const [erroMarcar, setErroMarcar] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [analisadosLocais, setAnalisadosLocais] = useState(() => new Set());
  const [ultimaAtt, setUltimaAtt] = useState(() => new Date());
  // "Agora" capturado junto com a última atualização: define a janela do "período anterior".
  const agora = ultimaAtt.getTime();

  const mudar = (campo) => (valor) => { setFiltros((f) => ({ ...f, [campo]: valor })); setPagina(1); };
  const filtrosAtivos = Object.keys(SEM_FILTRO).filter((c) => c !== "busca" && filtros[c] !== SEM_FILTRO[c]).length;
  const doEvento = (campo) => (e) => mudar(campo)(e.target.value);

  // Base: só dados reais do banco — nunca fabrica eventos aqui (trilha inventada enganaria quem analisa segurança).
  const eventos = useMemo(() => (logs || []).map((l) => mapearEvento(l, lojas))
    .map((e) => (analisadosLocais.has(e.id) ? { ...e, analisado: true, statusAnalise: "Analisado" } : e)), [logs, lojas, analisadosLocais]);

  const opcoes = (campo) => [...new Set(eventos.map((e) => e[campo]).filter(Boolean))].sort();

  // Todos os filtros menos o período (usado para comparar com o período anterior).
  const semPeriodo = useMemo(() => {
    const termo = filtros.busca.trim().toLowerCase();
    return eventos.filter((e) => (filtros.acao === "todas" || e.acao === filtros.acao)
      && (filtros.entidade === "todas" || e.entidade === filtros.entidade)
      && (filtros.usuario === "todos" || e.usuarioNome === filtros.usuario)
      && (filtros.risco === "todos" || e.risco === filtros.risco)
      && (!termo || `${e.usuarioNome} ${e.usuarioEmail} ${e.acao} ${e.entidadeLabel} ${e.ip} ${e.dispositivo} ${e.resumo} ${e.origem}`.toLowerCase().includes(termo)));
  }, [eventos, filtros]);

  const filtrados = useMemo(() => semPeriodo.filter((e) => {
    const t = new Date(e.quandoISO);
    return !(filtros.ini && t < new Date(`${filtros.ini}T00:00:00`)) && !(filtros.fim && t > new Date(`${filtros.fim}T23:59:59`));
  }), [semPeriodo, filtros.ini, filtros.fim]);

  const ordenados = useMemo(() => {
    const { valor, dir } = ORDENS[ordem];
    return [...filtrados].sort((a, b) => (valor(a) < valor(b) ? -dir : valor(a) > valor(b) ? dir : 0));
  }, [filtrados, ordem]);

  const kpis = useMemo(() => {
    const fimJanela = filtros.fim ? new Date(`${filtros.fim}T23:59:59`).getTime() : agora;
    const iniJanela = filtros.ini ? new Date(`${filtros.ini}T00:00:00`).getTime() : fimJanela - 15 * 864e5;
    const duracao = Math.max(1, fimJanela - iniJanela);
    const entre = (a, b) => semPeriodo.filter((e) => { const t = new Date(e.quandoISO).getTime(); return t >= a && t <= b; });
    const atual = conta(entre(iniJanela, fimJanela));
    const antes = conta(entre(iniJanela - duracao, iniJanela));
    return { ...conta(filtrados), antes, atual };
  }, [semPeriodo, filtrados, filtros.ini, filtros.fim, agora]);
  const delta = (campo) => variacao(kpis.atual[campo], kpis.antes[campo]);

  const totalPaginas = Math.max(1, Math.ceil(ordenados.length / porPagina));
  const atual = Math.min(pagina, totalPaginas);
  const visiveis = ordenados.slice((atual - 1) * porPagina, atual * porPagina);
  const primeiro = ordenados.length ? (atual - 1) * porPagina + 1 : 0;
  const ultimo = Math.min(atual * porPagina, ordenados.length);
  const selecionado = selId != null ? eventos.find((e) => e.id === selId) || null : null;

  async function atualizar() {
    if (!onAtualizar) { setUltimaAtt(new Date()); return; }
    setAtualizando(true); setErro(false);
    try { await onAtualizar(); setUltimaAtt(new Date()); }
    catch { setErro(true); }
    finally { setAtualizando(false); }
  }
  async function marcar(e) {
    setMarcando(true); setErroMarcar(false);
    try {
      if (onMarcarAnalisado) await onMarcarAnalisado(e.id);
      setAnalisadosLocais((s) => new Set(s).add(e.id));
    } catch { setErroMarcar(true); }
    setMarcando(false);
  }
  async function copiar(e) {
    const texto = [
      `Código: ${e.codigo}`, `Data/Hora: ${fmtDataHora(e.quandoISO)}`, `Risco: ${AUDIT_RISCO[e.risco]?.label}`,
      `Usuário: ${e.usuarioNome} (${e.perfil})`, `Ação: ${e.acao}`, `Entidade: ${e.entidadeLabel}`,
      `Dados: ${e.resumo}`, `Origem: ${e.origem}`, `IP: ${e.ip}`, `Dispositivo: ${e.dispositivo}`, `Navegador: ${e.navegador}`,
    ].join("\n");
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1500); } catch { /* sem permissão */ }
  }
  function exportar() {
    const cols = ["Código", "Risco", "Ação", "Usuário", "Perfil", "E-mail", "Entidade", "Dados", "Origem", "IP", "Dispositivo", "Navegador", "Quando", "Status"];
    const linhas = ordenados.map((e) => [e.codigo, AUDIT_RISCO[e.risco]?.label, e.acao, e.usuarioNome, e.perfil, e.usuarioEmail, e.entidadeLabel, e.resumo, e.origem, e.ip, e.dispositivo, e.navegador, fmtDataHora(e.quandoISO), e.statusAnalise]);
    const csv = [cols, ...linhas].map((r) => r.map(celulaCsv).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url; a.download = `auditoria_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const seletor = (rotulo, campo, todos, lista) => (
    <select aria-label={rotulo} value={filtros[campo]} onChange={doEvento(campo)} className={CAMPO_SELECT_CLS}>
      <option value={campo === "usuario" || campo === "risco" ? "todos" : "todas"}>{todos}</option>
      {lista.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
    </select>
  );
  const pares = (lista) => lista.map((v) => [v, v]);

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<ShieldCheck />}
        titulo="Auditoria Gerencial"
        descricaoVisivel
        descricao={`Acessos e alterações críticas. Atualizado em ${fmtDataHora(ultimaAtt.toISOString())}.`}
        acao={(
          <div className="flex flex-wrap gap-2">
            <PrimeButton variante="ghost" onClick={atualizar} disabled={atualizando}>
              <RefreshCw size={15} aria-hidden="true" className={atualizando ? "animate-spin" : ""} />Atualizar
            </PrimeButton>
            <PrimeButton variante="ghost" onClick={exportar}><Download size={15} aria-hidden="true" />Exportar CSV</PrimeButton>
          </div>
        )}
      />

      <section className={CARTAO} data-testid="auditoria-numeros">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
          <Indicador rotulo="Eventos" valor={kpis.total} />
          <Indicador rotulo="Logins" valor={kpis.logins} delta={delta("logins")} />
          <Indicador rotulo="Ações críticas" valor={kpis.criticas} delta={delta("criticas")} ruim />
          <Indicador rotulo="Usuários" valor={kpis.usuarios} delta={delta("usuarios")} />
          <Indicador rotulo="Tentativas suspeitas" valor={kpis.suspeitas} delta={delta("suspeitas")} ruim />
        </div>
      </section>

      <section className="space-y-3" aria-label="Eventos">
        <BarraDaLista>
          <CampoBusca rotulo="Buscar evento" placeholder="Usuário, ação, entidade, IP ou dado alterado" valor={filtros.busca} onMudar={mudar("busca")} />
          <select aria-label="Ordenar por" value={ordem} onChange={(e) => { setOrdem(e.target.value); setPagina(1); }} className={`${CAMPO_SELECT_CLS} sm:!w-auto`}>
            {Object.entries(ORDENS).map(([id, o]) => <option key={id} value={id}>{o.rotulo}</option>)}
          </select>
          <PrimeButton variante="ghost" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos((v) => !v)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filtros{filtrosAtivos > 0 && ` (${filtrosAtivos})`}
          </PrimeButton>
        </BarraDaLista>
        {filtrosAbertos && (
          <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {seletor("Ação", "acao", "Todas as ações", pares(opcoes("acao")))}
              {seletor("Entidade", "entidade", "Todas as entidades", pares(opcoes("entidade")))}
              {seletor("Usuário", "usuario", "Todos os usuários", pares(opcoes("usuarioNome")))}
              {seletor("Risco", "risco", "Todos os riscos", Object.entries(AUDIT_RISCO).map(([k, v]) => [k, v.label]))}
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <CampoPeriodo className="contents" ini={filtros.ini} fim={filtros.fim} onIniChange={mudar("ini")} onFimChange={mudar("fim")} rotuloIni="Data inicial" rotuloFim="Data final" />
              <AcaoDaLinha onClick={() => { setFiltros(SEM_FILTRO); setPagina(1); }}>Limpar filtros</AcaoDaLinha>
            </div>
          </div>
        )}

        <div>
          {erro ? (
            <div role="alert" className="py-8 text-center">
              <p className="text-sm font-semibold text-[var(--pp-danger)]">Não foi possível carregar os registros de auditoria.</p>
              <PrimeButton variante="ghost" className="mt-3" onClick={atualizar}>Tentar novamente</PrimeButton>
            </div>
          ) : atualizando ? (
            <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Atualizando…</p>
          ) : ordenados.length === 0 ? (
            eventos.length === 0
              ? <EmptyState icone={<ShieldCheck />} titulo="Nenhum evento registrado ainda." dica="Quando alguém entrar ou alterar um cadastro, o evento aparece aqui." />
              : <EmptyState icone={<ShieldCheck />} titulo="Nenhum registro para esses filtros." dica="Ajuste o período ou limpe a busca." />
          ) : (
            <>
              <ul className={CLASSE_LISTA}>
                {visiveis.map((e) => (
                  <li key={e.id} data-testid="evento-linha">
                    <button type="button" onClick={() => setSelId(e.id)} className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-[#F7F9FA]`}>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">{e.acao}<Risco risco={e.risco} />{e.analisado && <span className="text-xs font-semibold text-[var(--pp-success)]">Analisado</span>}</span>
                        <span className="block break-words text-[13px] text-[var(--pp-text-muted)]">{[e.usuarioNome, e.perfil, e.entidadeLabel, fmtDataHora(e.quandoISO)].filter((v) => v && v !== "—").join(" · ")}</span>
                        {e.resumo !== "—" && <span className="line-clamp-2 break-words text-[13px] text-[var(--pp-text-body)]">{e.resumo}</span>}
                        <span className="block break-words text-[13px] text-[var(--pp-text-muted)]">{[e.origem, e.ip, e.dispositivo].filter((v) => v && v !== "—").join(" · ")}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--pp-text-muted)]" data-testid="auditoria-pagina">{primeiro}–{ultimo} de {ordenados.length} eventos</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Eventos por página" value={porPagina} onChange={(e) => { setPorPagina(Number(e.target.value)); setPagina(1); }} className={`${CAMPO_SELECT_CLS} !w-auto`}>
                    {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} por página</option>)}
                  </select>
                  <PrimeButton variante="ghost" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>Anterior</PrimeButton>
                  <PrimeButton variante="ghost" disabled={atual>= totalPaginas} onClick={() => setPagina(atual + 1)}>Próxima</PrimeButton>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {selecionado && (
        <ModalCentral ariaLabel="Detalhes da Auditoria" titulo="Detalhes do evento" badges={<Risco risco={selecionado.risco} />}
          subtitulo={fmtDataHora(selecionado.quandoISO)} onFechar={() => { setSelId(null); setErroMarcar(false); }}
          rodape={(
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
              {erroMarcar && <p role="alert" className="text-xs font-semibold text-[var(--pp-danger)] sm:mr-auto">Não foi possível salvar agora.</p>}
              <PrimeButton variante="ghost" onClick={() => copiar(selecionado)}><Copy size={15} aria-hidden="true" />{copiado ? "Copiado!" : "Copiar registro"}</PrimeButton>
              <PrimeButton onClick={() => marcar(selecionado)} disabled={selecionado.analisado || marcando}>
                {selecionado.analisado ? "Analisado" : marcando ? "Salvando…" : "Marcar como analisado"}
              </PrimeButton>
            </div>
          )}>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Código do evento", selecionado.codigo], ["Data e hora", fmtDataHora(selecionado.quandoISO)], ["Usuário responsável", selecionado.usuarioNome],
              ["Perfil", selecionado.perfil], ["Ação", selecionado.acao], ["Entidade", selecionado.entidadeLabel], ["IP", selecionado.ip],
              ["Dispositivo", selecionado.dispositivo], ["Navegador", selecionado.navegador], ["Origem", selecionado.origem],
              ["Status da análise", selecionado.analisado ? "Analisado" : "Pendente"],
            ].map(([rotulo, valor]) => <Dado key={rotulo} rotulo={rotulo}>{valor || "—"}</Dado>)}
          </dl>
          <dl className="grid gap-3 lg:grid-cols-2">
            {[["Dados anteriores", selecionado.dadosAnteriores], ["Dados novos", selecionado.dadosNovos]].map(([rotulo, dados]) => (
              <div key={rotulo} className="rounded-xl border border-[var(--pp-border)] p-3">
                <dt className={ROTULO}>{rotulo}</dt>
                <dd className="mt-1 space-y-1 text-sm text-[var(--pp-text)] [overflow-wrap:anywhere]">
                  {dados ? Object.entries(dados).map(([k, v]) => <p key={k}><span className="text-[var(--pp-text-muted)]">{k}:</span> {String(v)}</p>) : "—"}
                </dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border border-[var(--pp-border)] p-3">
            <p className={ROTULO}>Resumo</p>
            <p className="mt-1 text-sm text-[var(--pp-text)] [overflow-wrap:anywhere]">{selecionado.resumo || "—"}</p>
          </div>
        </ModalCentral>
      )}
    </main>
  );
}
