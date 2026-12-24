import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Landmark, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { PageHeader, EmptyState, FilterChip } from "../../components/Prime";
import ChaveSituacao from "../../components/admin/ChaveSituacao";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import { CatalogoFiscalModal, FiscalRegraModal, FiscalTemplateModal } from "../../components/admin/central-fiscal/Formularios.jsx";
import { CATALOGOS_FISCAIS, STATUS_REGRA } from "../../lib/centralFiscal.js";
import { formatarDataBR } from "../../lib/formatarDataBR.js";

const POR_PAGINA = 10;
const BTN_PRIMARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#012E46] bg-[#012E46] px-4 text-[13px] font-semibold text-white transition hover:border-[#0B4561] hover:bg-[#0B4561]";
const BTN_SECUNDARIO = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-4 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46] disabled:cursor-not-allowed disabled:opacity-40";
const BTN_ICONE = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition";
const CARTAO = "rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5";
const ROTULO = "text-[11px] font-semibold uppercase tracking-wider text-[var(--pp-text-muted)]";
const PILULA = "rounded-full bg-[#012E46]/[0.07] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]";
const CAIXA = "h-4 w-4 shrink-0 accent-[#012E46]";

const ABAS = [
  { id: "geral", label: "Visão geral" },
  { id: "regras", label: "Regras fiscais" },
  { id: "templates", label: "Templates" },
  { id: "versoes", label: "Versões" },
  { id: "ncm", label: "NCM" },
  { id: "cest", label: "CEST" },
  { id: "cfop", label: "CFOP" },
  { id: "cstIcms", label: "CST ICMS" },
  { id: "csosn", label: "CSOSN" },
  { id: "cstPis", label: "CST PIS" },
  { id: "cstCofins", label: "CST COFINS" },
];

function SeloStatus({ status }) {
  const s = STATUS_REGRA[status] || STATUS_REGRA.rascunho;
  return <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.rot}</span>;
}

const vigencia = (v) => (v?.vigenciaInicio ? `vigência ${formatarDataBR(v.vigenciaInicio)}${v.vigenciaFim ? ` a ${formatarDataBR(v.vigenciaFim)}` : ""}` : "");
const juntar = (...partes) => partes.filter(Boolean).join(" · ");

// Busca, situação e página de uma lista fiscal.
function useLista(itens, textoDe) {
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const filtrados = itens.filter((x) => textoDe(x).toLowerCase().includes(busca.trim().toLowerCase())
    && (situacao === "todos" || (situacao === "ativos" ? x.ativo !== false : x.ativo === false)));
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas);
  return {
    busca, situacao, filtrados, paginas, atual,
    visiveis: filtrados.slice((atual - 1) * POR_PAGINA, atual * POR_PAGINA),
    buscar: (v) => { setBusca(v); setPagina(1); },
    filtrar: (v) => { setSituacao(v); setPagina(1); },
    irPara: setPagina,
  };
}

// Cartão de uma lista: título, botão de cadastro, filtros, conteúdo e paginação.
function Painel({ titulo, apoio, novo = null, onNovo, placeholder, lista, total, vazio, children }) {
  return (
    <section className={CARTAO}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-[1_1_12rem]">
          <h2 className="text-base font-semibold tracking-tight text-[#012E46]">{titulo}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-[var(--pp-text-muted)]">{apoio}</p>
        </div>
        {novo && <button type="button" className={BTN_PRIMARIO} onClick={onNovo}><Plus size={16} aria-hidden="true" />{novo}</button>}
      </div>

      <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Situação">
          {[["todos", "Todos"], ["ativos", "Ativos"], ["inativos", "Inativos"]].map(([id, rotulo]) => (
            <FilterChip key={id} size="sm" label={rotulo} selected={lista.situacao === id} onClick={() => lista.filtrar(id)} />
          ))}
        </div>
        <div className="relative flex-1">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
          <input value={lista.busca} onChange={(e) => lista.buscar(e.target.value)} aria-label="Buscar" placeholder={placeholder}
            className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" />
        </div>
      </div>

      <div className="mt-3">
        {lista.filtrados.length === 0
          ? <EmptyState titulo={total === 0 ? vazio.titulo : "Nada encontrado."} dica={total === 0 ? vazio.dica : "Mude a busca ou a situação."} />
          : children}
        {lista.paginas > 1 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <button type="button" className={BTN_SECUNDARIO} disabled={lista.atual === 1} onClick={() => lista.irPara(lista.atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</button>
            <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="fiscal-pagina">Página {lista.atual} de {lista.paginas} · {lista.filtrados.length} itens</p>
            <button type="button" className={BTN_SECUNDARIO} disabled={lista.atual === lista.paginas} onClick={() => lista.irPara(lista.atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></button>
          </div>
        )}
      </div>
    </section>
  );
}

const Linhas = ({ children }) => <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">{children}</ul>;

function Catalogo({ tipo, itens, api, ehSuper }) {
  const cfg = CATALOGOS_FISCAIS[tipo];
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [excluir, setExcluir] = useState(null);
  const [excluirLote, setExcluirLote] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const lista = useLista(itens, (x) => `${x.codigo} ${x.descricao || ""} ${x.fonte || ""}`);

  const alternar = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const ids = lista.visiveis.map((x) => x.id);
  const todos = ids.length > 0 && ids.every((id) => sel.has(id));
  const marcarTodos = () => setSel((s) => { const n = new Set(s); ids.forEach((id) => (todos ? n.delete(id) : n.add(id))); return n; });
  const emLote = async (acao) => {
    for (const id of sel) { if (acao === "excluir") await api.remover(id); else await api.editar(id, { ativo: acao === "ativar" }); }
    setSel(new Set());
  };

  return (
    <>
      <Painel titulo={cfg.titulo} apoio={cfg.sub} novo={ehSuper ? `Cadastrar ${cfg.singular}` : null} onNovo={() => setCriando(true)}
        placeholder={cfg.buscaPh} lista={lista} total={itens.length}
        vazio={{ titulo: `Nenhum ${cfg.singular} na Central.`, dica: "Requer a migration 085 aplicada no banco." }}>
        {ehSuper && sel.size > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-[#012E46]/[0.06] px-3 py-2" data-testid="fiscal-lote">
            <p className="mr-auto text-xs font-semibold text-[#012E46]">{sel.size} selecionado(s)</p>
            <button type="button" className={BTN_SECUNDARIO} onClick={() => emLote("ativar")}>Ativar</button>
            <button type="button" className={BTN_SECUNDARIO} onClick={() => emLote("inativar")}>Inativar</button>
            <button type="button" className={`${BTN_SECUNDARIO} !text-[#C81E4A]`} onClick={() => setExcluirLote(true)}>Excluir selecionados</button>
            <button type="button" className={BTN_SECUNDARIO} onClick={() => setSel(new Set())}>Limpar</button>
          </div>
        )}
        {ehSuper && (
          <label className="mb-2 flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)]">
            <input type="checkbox" checked={todos} onChange={marcarTodos} className={CAIXA} />Selecionar os desta página
          </label>
        )}
        <Linhas>
          {lista.visiveis.map((x) => (
            <li key={x.id} data-testid="fiscal-linha" className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {ehSuper && <input type="checkbox" aria-label={`Selecionar ${x.codigo}`} checked={sel.has(x.id)} onChange={() => alternar(x.id)} className={CAIXA} />}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{x.codigo}{x.fonte && <span className={PILULA}>{x.fonte}</span>}</p>
                  <p className="break-words text-xs text-[var(--pp-text-muted)]">{cfg.resumo(x).join(" · ")}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2">
                {ehSuper ? (
                  <>
                    <div className="mr-auto sm:mr-2"><ChaveSituacao ligada={x.ativo !== false} rotulo={`${cfg.singular} ${x.codigo} ativo`} onAlternar={() => api.editar(x.id, { ativo: x.ativo === false })} /></div>
                    <button type="button" aria-label={`Editar ${x.codigo}`} title="Editar" onClick={() => setEditando(x)} className={`${BTN_ICONE} text-[#012E46] hover:border-[#012E46]`}><Pencil size={16} aria-hidden="true" /></button>
                    <button type="button" aria-label={`Excluir ${x.codigo}`} title="Excluir" onClick={() => setExcluir(x)} className={`${BTN_ICONE} text-[#C81E4A] hover:border-[#C81E4A]`}><Trash2 size={16} aria-hidden="true" /></button>
                  </>
                ) : <span className="text-xs font-semibold text-[var(--pp-text-muted)]">{x.ativo !== false ? "Ativo" : "Inativo"}</span>}
              </div>
            </li>
          ))}
        </Linhas>
      </Painel>

      {criando && <CatalogoFiscalModal tipo={tipo} item={null} api={api} onFechar={() => setCriando(false)} />}
      {editando && <CatalogoFiscalModal tipo={tipo} item={editando} api={api} onFechar={() => setEditando(null)} />}
      {excluir && (
        <Confirmacao titulo={`Excluir ${cfg.singular}?`} confirmar="Excluir"
          mensagem={`Excluir "${excluir.codigo}" da Central Fiscal? As lojas que já importaram mantêm a cópia local. Se preferir, apenas inative.`}
          onConfirmar={() => api.remover(excluir.id)} onFechar={() => setExcluir(null)} />
      )}
      {excluirLote && (
        <Confirmacao titulo="Excluir selecionados?" confirmar="Excluir"
          mensagem={`Excluir ${sel.size} item(ns) de ${cfg.titulo} da Central Fiscal? Essa ação não pode ser desfeita.`}
          onConfirmar={() => emLote("excluir")} onFechar={() => setExcluirLote(false)} />
      )}
    </>
  );
}

function Regras({ regras, versoes, api, catalogos, ehSuper }) {
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [excluir, setExcluir] = useState(null);
  const lista = useLista(regras, (r) => `${r.nome} ${r.segmento || ""} ${r.regime || ""}`);
  const versoesDe = (id) => versoes.filter((v) => v.regraId === id).sort((a, b) => b.versao - a.versao);
  const versaoCom = (id, status) => versoesDe(id).find((v) => v.status === status) || null;

  return (
    <>
      <Painel titulo="Regras fiscais" apoio="Tributação por operação, com versão, vigência e situação. Publicar cria histórico e nunca sobrescreve."
        novo={ehSuper ? "Nova regra fiscal" : null} onNovo={() => setCriando(true)} placeholder="Buscar por nome, segmento ou regime"
        lista={lista} total={regras.length} vazio={{ titulo: "Nenhuma regra fiscal.", dica: "Requer a migration 086 aplicada no banco." }}>
        <Linhas>
          {lista.visiveis.map((r) => {
            const publicada = versaoCom(r.id, "publicada");
            const rascunho = versaoCom(r.id, "rascunho");
            return (
              <li key={r.id} data-testid="fiscal-linha" className="flex flex-col gap-2 px-3 py-3 lg:flex-row lg:items-center lg:gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--pp-text)]">{r.nome}<SeloStatus status={r.status} /></p>
                  <p className="break-words text-xs text-[var(--pp-text-muted)]">
                    {juntar(r.segmento, r.regime, `v${publicada?.versao ?? r.versaoAtual ?? "—"} publicada`, `${versoesDe(r.id).length} versão(ões)`, vigencia(publicada))}
                  </p>
                  {rascunho && <p className="text-xs font-semibold text-[#F38525]">Rascunho v{rascunho.versao} pendente</p>}
                </div>
                {ehSuper && (
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {rascunho ? (
                      <>
                        <button type="button" className={BTN_SECUNDARIO} onClick={() => setEditando({ regra: r, versao: rascunho })}><Pencil size={15} aria-hidden="true" />Editar rascunho</button>
                        <button type="button" className={BTN_PRIMARIO} onClick={() => api?.publicar({ regraId: r.id, versaoId: rascunho.id, versao: rascunho.versao })}><CheckCircle2 size={15} aria-hidden="true" />Publicar v{rascunho.versao}</button>
                      </>
                    ) : (
                      <button type="button" className={BTN_SECUNDARIO} onClick={() => api?.novaVersao(r.id, publicada || versoesDe(r.id)[0] || {})}><Plus size={15} aria-hidden="true" />Nova versão</button>
                    )}
                    <button type="button" className={BTN_SECUNDARIO} onClick={() => api.inativar(r.id, r.status !== "inativa")}>{r.status === "inativa" ? "Reativar" : "Inativar"}</button>
                    <button type="button" aria-label={`Excluir ${r.nome}`} title="Excluir" onClick={() => setExcluir(r)} className={`${BTN_ICONE} text-[#C81E4A] hover:border-[#C81E4A]`}><Trash2 size={16} aria-hidden="true" /></button>
                  </div>
                )}
              </li>
            );
          })}
        </Linhas>
      </Painel>

      {criando && <FiscalRegraModal regra={null} versao={null} api={api} catalogos={catalogos} onFechar={() => setCriando(false)} />}
      {editando && <FiscalRegraModal regra={editando.regra} versao={editando.versao} api={api} catalogos={catalogos} onFechar={() => setEditando(null)} />}
      {excluir && (
        <Confirmacao titulo="Excluir regra fiscal?" confirmar="Excluir"
          mensagem={`Excluir "${excluir.nome}" e todas as versões? As lojas que já importaram mantêm a cópia local. Se preferir, apenas inative.`}
          onConfirmar={() => api.remover(excluir.id)} onFechar={() => setExcluir(null)} />
      )}
    </>
  );
}

function Templates({ templates, templateRegras, regras, api, ehSuper }) {
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [excluir, setExcluir] = useState(null);
  const [aberto, setAberto] = useState(null);
  const lista = useLista(templates, (t) => `${t.nome} ${t.segmento || ""} ${t.regime || ""} ${t.uf || ""}`);
  const publicadas = regras.filter((r) => r.status === "publicada");

  return (
    <>
      <Painel titulo="Templates por segmento" apoio="Regras publicadas agrupadas por segmento, UF e regime. A loja recebe como sugestão, nunca como enquadramento automático."
        novo={ehSuper ? "Novo template" : null} onNovo={() => setCriando(true)} placeholder="Buscar por nome, segmento ou UF"
        lista={lista} total={templates.length} vazio={{ titulo: "Nenhum template.", dica: "Requer a migration 104 aplicada no banco." }}>
        <Linhas>
          {lista.visiveis.map((t) => {
            const vinculos = templateRegras.filter((v) => v.templateId === t.id);
            const expandido = aberto === t.id;
            return (
              <li key={t.id} data-testid="fiscal-linha" className="px-3 py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--pp-text)]">{t.nome}{t.uf && <span className={PILULA}>{t.uf}</span>}</p>
                    <p className="text-xs text-[var(--pp-text-muted)]">{juntar(t.segmento, t.regime, `${vinculos.length} regra(s)`)}</p>
                  </div>
                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <button type="button" aria-expanded={expandido} className={BTN_SECUNDARIO} onClick={() => setAberto(expandido ? null : t.id)}>
                      Regras<ChevronDown size={15} aria-hidden="true" className={expandido ? "rotate-180" : ""} />
                    </button>
                    {ehSuper && <button type="button" aria-label={`Editar ${t.nome}`} title="Editar" onClick={() => setEditando(t)} className={`${BTN_ICONE} text-[#012E46] hover:border-[#012E46]`}><Pencil size={16} aria-hidden="true" /></button>}
                    {ehSuper && <button type="button" aria-label={`Excluir ${t.nome}`} title="Excluir" onClick={() => setExcluir(t)} className={`${BTN_ICONE} text-[#C81E4A] hover:border-[#C81E4A]`}><Trash2 size={16} aria-hidden="true" /></button>}
                  </div>
                </div>
                {expandido && (
                  <div className="mt-2 space-y-1.5">
                    {publicadas.length === 0 && <p className="text-xs text-[var(--pp-text-muted)]">Publique regras fiscais para anexá-las a este template.</p>}
                    {publicadas.map((r) => {
                      const vinculo = vinculos.find((v) => v.regraId === r.id);
                      return (
                        <label key={r.id} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#F7F9FA] px-3 text-[13px] font-semibold text-[var(--pp-text)]">
                          <input type="checkbox" disabled={!ehSuper} checked={!!vinculo} onChange={() => (vinculo ? api.desanexarRegra(vinculo.id) : api.anexarRegra(t.id, r.id))} className={CAIXA} />
                          <span className="min-w-0 flex-1">{r.nome}</span>
                          {r.segmento && <span className={PILULA}>{r.segmento}</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </Linhas>
      </Painel>

      {criando && <FiscalTemplateModal template={null} api={api} onFechar={() => setCriando(false)} />}
      {editando && <FiscalTemplateModal template={editando} api={api} onFechar={() => setEditando(null)} />}
      {excluir && (
        <Confirmacao titulo="Excluir template?" confirmar="Excluir"
          mensagem={`Excluir "${excluir.nome}"? Os vínculos com regras são removidos; as regras continuam.`}
          onConfirmar={() => api.remover(excluir.id)} onFechar={() => setExcluir(null)} />
      )}
    </>
  );
}

function Versoes({ regras, versoes }) {
  const [aberto, setAberto] = useState(null);
  if (regras.length === 0) return <EmptyState titulo="Sem versões." dica="Crie regras fiscais para acompanhar o histórico aqui." />;
  return (
    <section className={CARTAO}>
      <h2 className="text-base font-semibold tracking-tight text-[#012E46]">Versões das regras</h2>
      <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">Histórico por regra: situação, vigência e publicação.</p>
      <ul className="mt-3 divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
        {regras.map((r) => {
          const vs = versoes.filter((v) => v.regraId === r.id).sort((a, b) => b.versao - a.versao);
          const expandido = aberto === r.id;
          return (
            <li key={r.id} data-testid="fiscal-linha">
              <button type="button" aria-expanded={expandido} onClick={() => setAberto(expandido ? null : r.id)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-[#F7F9FA]">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--pp-text)]">{r.nome}<SeloStatus status={r.status} /></span>
                  <span className="block text-xs text-[var(--pp-text-muted)]">{vs.length} versão(ões)</span>
                </span>
                <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-[var(--pp-text-muted)] ${expandido ? "rotate-180" : ""}`} />
              </button>
              {expandido && (
                <ul className="space-y-1.5 px-3 pb-3">
                  {vs.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F7F9FA] px-3 py-2 text-xs text-[var(--pp-text-body)]">
                      <span className="font-semibold text-[var(--pp-text)]">v{v.versao}</span>
                      <SeloStatus status={v.status} />
                      <span className="break-words">{juntar(
                        [v.tipoOperacao, v.modeloDocumento].filter(Boolean).join(" / "),
                        (v.cstIcms || v.csosn) ? `ICMS ${v.cstIcms || v.csosn} ${Number(v.icmsAliquota || 0).toFixed(2)}%` : "",
                        vigencia(v), v.publicadoEmISO ? `publicada em ${new Date(v.publicadoEmISO).toLocaleDateString("pt-BR")}` : "", v.fonte,
                      )}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function VisaoGeral({ contagem, totalCst, onIr }) {
  const numeros = [
    ["regras", "Regras fiscais", contagem.regras, `${contagem.publicadas} publicadas · ${contagem.rascunhos} rascunhos`],
    ["ncm", "NCM", contagem.ncm, "cadastrados"],
    ["cest", "CEST", contagem.cest, "cadastrados"],
    ["cfop", "CFOP", contagem.cfop, "cadastrados"],
    ["cstIcms", "Códigos CST/CSOSN", totalCst, "ICMS, PIS e COFINS"],
  ];
  return (
    <>
      <section className={CARTAO} data-testid="fiscal-numeros">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {numeros.map(([aba, rotulo, valor, apoio]) => (
            <button key={aba} type="button" onClick={() => onIr(aba)} className="rounded-xl p-2 text-left transition hover:bg-[#F7F9FA]">
              <span className={`block ${ROTULO}`}>{rotulo}</span>
              <span className="mt-1 block text-xl font-semibold tabular-nums text-[#012E46]">{valor}</span>
              <span className="block text-[11px] text-[var(--pp-text-muted)]">{apoio}</span>
            </button>
          ))}
        </div>
      </section>
      <section className={CARTAO}>
        <h2 className="text-base font-semibold tracking-tight text-[#012E46]">Como a Central Fiscal funciona</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-[var(--pp-text-body)] marker:text-[#F38525]">
          <li>A base é global: configurada uma vez, fica disponível para todas as lojas.</li>
          <li>Cada loja importa uma referência e ganha uma cópia própria, ajustável conforme a orientação contábil.</li>
          <li>Alterações da loja são locais e nunca mudam a Central nem outra loja.</li>
          <li>O caminho é: Central Fiscal, regra, versão, importação, configuração da loja, produtos e nota.</li>
        </ul>
      </section>
    </>
  );
}

// Tela principal da Central Fiscal Prime (super administrador): visão geral, regras, templates, versões e catálogos.
export default function CentralFiscalAdmin({ dados = null, api = null, regras = [], versoes = [], regrasApi = null, templates = [], templateRegras = [], templatesApi = null, ehSuper = false }) {
  const [aba, setAba] = useState("geral");
  const d = dados || {};
  const catalogos = { ncm: d.ncm || [], cest: d.cest || [], cfop: d.cfop || [], cstIcms: d.cstIcms || [], csosn: d.csosn || [], cstPis: d.cstPis || [], cstCofins: d.cstCofins || [] };
  const totalCst = catalogos.cstIcms.length + catalogos.csosn.length + catalogos.cstPis.length + catalogos.cstCofins.length;
  const contagem = {
    ncm: catalogos.ncm.length, cest: catalogos.cest.length, cfop: catalogos.cfop.length, regras: regras.length,
    publicadas: regras.filter((r) => r.status === "publicada").length,
    rascunhos: regras.filter((r) => r.status === "rascunho").length,
  };
  const quantos = { regras: regras.length, templates: templates.length, ...Object.fromEntries(Object.entries(catalogos).map(([k, v]) => [k, v.length])) };

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<Landmark />}
        titulo="Central Fiscal Prime"
        descricao={ehSuper
          ? "Biblioteca fiscal global, independente das lojas. As lojas consultam e importam; alterações locais não voltam para cá."
          : "Modo consulta: só o super administrador cria, edita ou remove itens da Central Fiscal."}
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Seções da Central Fiscal">
        {ABAS.map((t) => (
          <FilterChip key={t.id} size="sm" selected={aba === t.id} onClick={() => setAba(t.id)}
            label={quantos[t.id] ? `${t.label} (${quantos[t.id]})` : t.label} />
        ))}
      </div>

      {aba === "geral" && <VisaoGeral contagem={contagem} totalCst={totalCst} onIr={setAba} />}
      {aba === "regras" && <Regras regras={regras} versoes={versoes} api={regrasApi} catalogos={catalogos} ehSuper={ehSuper} />}
      {aba === "templates" && <Templates templates={templates} templateRegras={templateRegras} regras={regras} api={templatesApi} ehSuper={ehSuper} />}
      {aba === "versoes" && <Versoes regras={regras} versoes={versoes} />}
      {catalogos[aba] && api && <Catalogo key={aba} tipo={aba} itens={catalogos[aba]} api={api[aba]} ehSuper={ehSuper} />}
    </main>
  );
}
