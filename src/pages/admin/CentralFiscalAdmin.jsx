import { AcaoDaLinha, BarraDaLista, CampoBusca, CLASSE_LISTA, FiltroContado, Numeros, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Landmark, Pencil, Plus } from "lucide-react";
import { PageHeader, EmptyState, PrimeButton } from "../../components/Prime";
import ChaveSituacao from "../../components/admin/ChaveSituacao";
import Confirmacao from "../../components/admin/Confirmacao.jsx";
import { CatalogoFiscalModal, FiscalRegraModal, FiscalTemplateModal } from "../../components/admin/central-fiscal/Formularios.jsx";
import { CATALOGOS_FISCAIS, STATUS_REGRA } from "../../lib/centralFiscal.js";
import { formatarDataBR } from "../../lib/formatarDataBR.js";

const POR_PAGINA = 10;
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

const TOM_DO_STATUS = { publicada: "ok", rascunho: "destaque" };

function SeloStatus({ status }) {
  const s = STATUS_REGRA[status] || STATUS_REGRA.rascunho;
  return <span className="font-normal"><Situacao tom={TOM_DO_STATUS[STATUS_REGRA[status] ? status : "rascunho"] || "neutro"}>{s.rot}</Situacao></span>;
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

// Uma lista: título, botão de cadastro, filtros, conteúdo e paginação.
function Painel({ titulo, apoio, novo = null, onNovo, placeholder, lista, total, vazio, children }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-[1_1_12rem]">
          <h2 className="text-lg font-semibold text-[#012E46]">{titulo}</h2>
          <p className="mt-0.5 text-[13px] leading-5 text-[var(--pp-text-muted)]">{apoio}</p>
        </div>
        {novo && <PrimeButton onClick={onNovo}><Plus size={16} aria-hidden="true" />{novo}</PrimeButton>}
      </div>

      <BarraDaLista>
        <FiltroContado rotulo="Situação" valor={lista.situacao} onMudar={lista.filtrar} opcoes={[["todos", "Todos"], ["ativos", "Ativos"], ["inativos", "Inativos"]]} />
        <CampoBusca rotulo="Buscar" placeholder={placeholder} valor={lista.busca} onMudar={lista.buscar} />
      </BarraDaLista>

      <div>
        {lista.filtrados.length === 0
          ? <EmptyState titulo={total === 0 ? vazio.titulo : "Nada encontrado."} dica={total === 0 ? vazio.dica : "Mude a busca ou a situação."} />
          : children}
        {lista.paginas > 1 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <PrimeButton variante="ghost" disabled={lista.atual === 1} onClick={() => lista.irPara(lista.atual - 1)}><ChevronLeft size={15} aria-hidden="true" />Anterior</PrimeButton>
            <p className="text-center text-xs text-[var(--pp-text-muted)]" data-testid="fiscal-pagina">Página {lista.atual} de {lista.paginas} · {lista.filtrados.length} itens</p>
            <PrimeButton variante="ghost" disabled={lista.atual === lista.paginas} onClick={() => lista.irPara(lista.atual + 1)}>Próxima<ChevronRight size={15} aria-hidden="true" /></PrimeButton>
          </div>
        )}
      </div>
    </section>
  );
}

const Linhas = ({ children }) => <ul className={CLASSE_LISTA}>{children}</ul>;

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
        vazio={{ titulo: `Nenhum ${cfg.singular} na Central.`, dica: "Nada foi cadastrado neste ambiente ainda." }}>
        {ehSuper && sel.size > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-[#012E46]/[0.06] px-3 py-2" data-testid="fiscal-lote">
            <p className="mr-auto text-xs font-semibold text-[#012E46]">{sel.size} selecionado(s)</p>
            <PrimeButton variante="ghost" onClick={() => emLote("ativar")}>Ativar</PrimeButton>
            <PrimeButton variante="ghost" onClick={() => emLote("inativar")}>Inativar</PrimeButton>
            <PrimeButton variante="danger" onClick={() => setExcluirLote(true)}>Excluir selecionados</PrimeButton>
            <PrimeButton variante="ghost" onClick={() => setSel(new Set())}>Limpar</PrimeButton>
          </div>
        )}
        {ehSuper && (
          <label className="mb-2 flex min-h-11 items-center gap-2 text-xs font-semibold text-[var(--pp-text-muted)]">
            <input type="checkbox" checked={todos} onChange={marcarTodos} className={CAIXA} />Selecionar os desta página
          </label>
        )}
        <Linhas>
          {lista.visiveis.map((x) => (
            <li key={x.id} data-testid="fiscal-linha" className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {ehSuper && <input type="checkbox" aria-label={`Selecionar ${x.codigo}`} checked={sel.has(x.id)} onChange={() => alternar(x.id)} className={CAIXA} />}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{x.codigo}{x.fonte && <span className="text-[13px] font-normal text-[var(--pp-text-muted)]">{x.fonte}</span>}</p>
                  <p className="break-words text-[13px] text-[var(--pp-text-muted)]">{cfg.resumo(x).join(" · ")}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-2">
                {ehSuper ? (
                  <>
                    <div className="mr-auto sm:mr-2"><ChaveSituacao ligada={x.ativo !== false} rotulo={`${cfg.singular} ${x.codigo} ativo`} onAlternar={() => api.editar(x.id, { ativo: x.ativo === false })} /></div>
                    <AcaoDaLinha aria-label={`Editar ${x.codigo}`} onClick={() => setEditando(x)}>Editar</AcaoDaLinha>
                    <AcaoDaLinha perigo aria-label={`Excluir ${x.codigo}`} onClick={() => setExcluir(x)}>Excluir</AcaoDaLinha>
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
        lista={lista} total={regras.length} vazio={{ titulo: "Nenhuma regra fiscal.", dica: "Nada foi cadastrado neste ambiente ainda." }}>
        <Linhas>
          {lista.visiveis.map((r) => {
            const publicada = versaoCom(r.id, "publicada");
            const rascunho = versaoCom(r.id, "rascunho");
            return (
              <li key={r.id} data-testid="fiscal-linha" className="flex flex-col gap-2 px-4 py-2.5 lg:flex-row lg:items-center lg:gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">{r.nome}<SeloStatus status={r.status} /></p>
                  <p className="break-words text-[13px] text-[var(--pp-text-muted)]">
                    {juntar(r.segmento, r.regime, `v${publicada?.versao ?? r.versaoAtual ?? "—"} publicada`, `${versoesDe(r.id).length} versão(ões)`, vigencia(publicada))}
                  </p>
                  {rascunho && <p className="text-xs font-semibold text-[#012E46]">Rascunho v{rascunho.versao} pendente</p>}
                </div>
                {ehSuper && (
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {rascunho ? (
                      <>
                        <PrimeButton variante="ghost" onClick={() => setEditando({ regra: r, versao: rascunho })}><Pencil size={15} aria-hidden="true" />Editar rascunho</PrimeButton>
                        <PrimeButton onClick={() => api?.publicar({ regraId: r.id, versaoId: rascunho.id, versao: rascunho.versao })}><CheckCircle2 size={15} aria-hidden="true" />Publicar v{rascunho.versao}</PrimeButton>
                      </>
                    ) : (
                      <PrimeButton variante="ghost" onClick={() => api?.novaVersao(r.id, publicada || versoesDe(r.id)[0] || {})}><Plus size={15} aria-hidden="true" />Nova versão</PrimeButton>
                    )}
                    <PrimeButton variante="ghost" onClick={() => api.inativar(r.id, r.status !== "inativa")}>{r.status === "inativa" ? "Reativar" : "Inativar"}</PrimeButton>
                    <AcaoDaLinha perigo aria-label={`Excluir ${r.nome}`} onClick={() => setExcluir(r)}>Excluir</AcaoDaLinha>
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
        lista={lista} total={templates.length} vazio={{ titulo: "Nenhum template.", dica: "Nada foi cadastrado neste ambiente ainda." }}>
        <Linhas>
          {lista.visiveis.map((t) => {
            const vinculos = templateRegras.filter((v) => v.templateId === t.id);
            const expandido = aberto === t.id;
            return (
              <li key={t.id} data-testid="fiscal-linha" className="px-4 py-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">{t.nome}{t.uf && <span className="text-[13px] font-normal text-[var(--pp-text-muted)]">{t.uf}</span>}</p>
                    <p className="text-xs text-[var(--pp-text-muted)]">{juntar(t.segmento, t.regime, `${vinculos.length} regra(s)`)}</p>
                  </div>
                  <div className="flex shrink-0 items-center justify-end gap-2">
                    <PrimeButton aria-expanded={expandido} variante="ghost" onClick={() => setAberto(expandido ? null : t.id)}>
                      Regras<ChevronDown size={15} aria-hidden="true" className={expandido ? "rotate-180" : ""} />
                    </PrimeButton>
                    {ehSuper && <AcaoDaLinha aria-label={`Editar ${t.nome}`} onClick={() => setEditando(t)}>Editar</AcaoDaLinha>}
                    {ehSuper && <AcaoDaLinha perigo aria-label={`Excluir ${t.nome}`} onClick={() => setExcluir(t)}>Excluir</AcaoDaLinha>}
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
                          {r.segmento && <span className="text-[13px] font-normal text-[var(--pp-text-muted)]">{r.segmento}</span>}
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
    <section>
      <h2 className="text-lg font-semibold text-[#012E46]">Versões das regras</h2>
      <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">Histórico por regra: situação, vigência e publicação.</p>
      <ul className={`mt-3 ${CLASSE_LISTA}`}>
        {regras.map((r) => {
          const vs = versoes.filter((v) => v.regraId === r.id).sort((a, b) => b.versao - a.versao);
          const expandido = aberto === r.id;
          return (
            <li key={r.id} data-testid="fiscal-linha">
              <button type="button" aria-expanded={expandido} onClick={() => setAberto(expandido ? null : r.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#F7F9FA]">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-[var(--pp-text)]">{r.nome}<SeloStatus status={r.status} /></span>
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

function VisaoGeral({ contagem, totalCst }) {
  return (
    <>
      <div data-testid="fiscal-numeros"><Numeros rotulo="Números da Central Fiscal" itens={[
        { rotulo: "Regras publicadas", valor: contagem.publicadas, apoio: contagem.rascunhos ? `${contagem.rascunhos} em rascunho` : "" },
        { rotulo: "NCM", valor: contagem.ncm }, { rotulo: "CEST", valor: contagem.cest }, { rotulo: "CFOP", valor: contagem.cfop },
        { rotulo: "Códigos CST/CSOSN", valor: totalCst, apoio: "ICMS, PIS e COFINS" },
      ]} /></div>
      <section>
        <h2 className="text-lg font-semibold text-[#012E46]">Como funciona</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--pp-text)]">
          <li>A base é única: configurada uma vez, fica disponível para todas as lojas.</li>
          <li>Cada loja importa uma referência e ganha uma cópia própria, ajustável conforme a orientação contábil.</li>
          <li>O que a loja muda fica só nela: não altera a Central nem outra loja.</li>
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

      <FiltroContado rotulo="Seções da Central Fiscal" valor={aba} onMudar={setAba} opcoes={ABAS.map((t) => [t.id, t.label, quantos[t.id] || null])} />

      {aba === "geral" && <VisaoGeral contagem={contagem} totalCst={totalCst} />}
      {aba === "regras" && <Regras regras={regras} versoes={versoes} api={regrasApi} catalogos={catalogos} ehSuper={ehSuper} />}
      {aba === "templates" && <Templates templates={templates} templateRegras={templateRegras} regras={regras} api={templatesApi} ehSuper={ehSuper} />}
      {aba === "versoes" && <Versoes regras={regras} versoes={versoes} />}
      {catalogos[aba] && api && <Catalogo key={aba} tipo={aba} itens={catalogos[aba]} api={api[aba]} ehSuper={ehSuper} />}
    </main>
  );
}
