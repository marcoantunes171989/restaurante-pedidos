import { CircleX, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buscarEmitenteFiscal, resumoTabelasIbpt, importarTabelaIbpt } from "../../../lib/fiscal/fiscalApi";
import { decodificarCsvIbpt, parseCsvIbpt, ufDoNomeArquivo, conferirTabelaIbpt, situacaoTabelaIbpt, UFS_BR } from "../../../lib/fiscal/ibpt";
import { CAMPO_INPUT_CLS as CLASSE_CAMPO,
  CAMPO_LABEL_CLS as CLASSE_ROTULO,
  CAMPO_SELECT_CLS as CLASSE_SELECT, PrimeButton } from "../../Prime";
import { Situacao } from "../../Lista.jsx";
import { CarregandoTexto } from "../../Estados.jsx";
import IbptAutomatico from "./IbptAutomatico.jsx";

// ════════════════════════════════════════════════════════════
//  Aba "Tributos (IBPT)" da Configuração Fiscal (migration 190).
//  Importa o CSV oficial do IBPT da UF, confere antes de gravar e mostra a
//  situação (vigente / vencendo / vencida). A tabela vale para TODAS as lojas
//  da mesma UF. Admin de loja só importa a UF da própria loja; super admin, qualquer UF.
// ════════════════════════════════════════════════════════════

const ESTADO = { vigente: ["Vigente", "ok"], vencendo: ["Vencendo", "destaque"], vencida: ["Vencida", "erro"], sem_data: ["Sem vigência", "neutro"] };
const pct = (v) => `${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function Selo({ meta }) {
  const s = situacaoTabelaIbpt(meta);
  const [texto, tom] = ESTADO[s.estado] || ESTADO.sem_data;
  const extra = s.estado === "vencendo" ? ` · ${s.dias} dia(s)` : s.estado === "vencida" ? ` · há ${Math.abs(s.dias)} dia(s)` : "";
  return <Situacao tom={tom}>{texto}{extra}</Situacao>;
}

export default function TabelaIbptConfig({ supabase, lojaInfo }) {
  const lojaId = lojaInfo?.id ?? null;
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [resumo, setResumo] = useState({ ufLoja: "", ehSuper: false, tabelas: [] });
  const [ufEmitente, setUfEmitente] = useState("");
  const [arquivo, setArquivo] = useState(null); // { nome, tabela, ufSugerida }
  const [uf, setUf] = useState("");
  const [lendo, setLendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [conectada, setConectada] = useState(false); // loja ligada à API: a tabela do estado vira só reserva
  const [auto, setAuto] = useState(null); // tabela que o sistema busca sozinho (413); nulo em "Não" ou com token próprio
  const toleradaAte = auto?.toleradaAte || ""; // vencida, ainda usada até esta data (418)

  // A busca roda só depois do primeiro await e respeita a tela ter sido fechada.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [r, e] = await Promise.all([resumoTabelasIbpt(supabase, lojaId), buscarEmitenteFiscal(supabase, lojaId)]);
        if (!vivo) return;
        setResumo(r); setUfEmitente(e?.uf || r.ufLoja || ""); setErro("");
      } catch (ex) {
        if (vivo) setErro(ex?.message || "Não foi possível carregar a situação da tabela IBPT.");
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => { vivo = false; };
  }, [supabase, lojaId, recarga]);

  const ufLoja = resumo.ufLoja || ufEmitente;
  const existente = resumo.tabelas.find((t) => t.uf === uf) || null;
  const conferencia = useMemo(
    () => (arquivo ? conferirTabelaIbpt({ tabela: arquivo.tabela, uf, ufLoja, existente, ehSuper: resumo.ehSuper }) : null),
    [arquivo, uf, ufLoja, existente, resumo.ehSuper],
  );

  async function escolherArquivo(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    setMsg(null);
    if (!f) return;
    setLendo(true);
    try {
      const texto = decodificarCsvIbpt(new Uint8Array(await f.arrayBuffer()));
      const sugerida = ufDoNomeArquivo(f.name);
      const tabela = parseCsvIbpt(texto, sugerida);
      setArquivo({ nome: f.name, tabela, ufSugerida: sugerida });
      setUf(sugerida || (resumo.ehSuper ? "" : ufLoja));
    } catch (ex) {
      setArquivo(null);
      setMsg({ tipo: "erro", texto: ex?.message || "Não foi possível ler o arquivo." });
    } finally { setLendo(false); }
  }

  async function importar() {
    if (!conferencia?.ok || enviando) return;
    setEnviando(true); setMsg(null);
    try {
      const r = await importarTabelaIbpt(supabase, lojaId, arquivo.tabela, uf);
      setMsg({ tipo: "ok", texto: `Tabela IBPT de ${r.uf} importada: versão ${r.versao}, ${Number(r.qtdNcm).toLocaleString("pt-BR")} NCMs.` });
      setArquivo(null); setUf("");
      setRecarga((n) => n + 1);
    } catch (ex) { setMsg({ tipo: "erro", texto: ex?.message || "Não foi possível importar a tabela." }); }
    finally { setEnviando(false); }
  }

  const mostradas = resumo.ehSuper ? resumo.tabelas : resumo.tabelas.filter((t) => t.uf === ufLoja);
  const semTabelaDaLoja = !!ufLoja && !resumo.tabelas.some((t) => t.uf === ufLoja);
  const linhaAuto = auto?.versao ? auto : null;
  // Com a automática na tela, a importada já vencida da mesma UF não vale para a nota: sai da lista.
  const importadas = linhaAuto
    ? mostradas.filter((t) => t.uf !== linhaAuto.uf || situacaoTabelaIbpt({ vigenciaFim: t.vigenciaFim }).estado !== "vencida")
    : mostradas;

  return (
    <div className="max-w-5xl space-y-6">
      <IbptAutomatico key={lojaId} supabase={supabase} lojaId={lojaId} aoMudar={(ligada, automatica) => { setConectada(ligada); setAuto(automatica); }} />
      <section aria-label="Tabela do estado">
        <h2 className="text-lg font-semibold text-[#012E46]">Tabela do estado</h2>
        <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">
          {conectada
            ? linhaAuto ? "O sistema busca e atualiza esta tabela sozinho, todo dia." : "Tabela do estado: usada só se a atualização automática não tiver a alíquota de algum produto da venda."
            : toleradaAte
            ? `A nota continua mostrando o valor aproximado dos tributos com a tabela automática até ${toleradaAte}. Você não precisa fazer nada: o sistema troca sozinho quando a nova tabela sair.`
            : <>A Lei 12.741/2012 exige informar ao consumidor o valor aproximado dos tributos. Esta tabela vale para <b>todas as lojas do mesmo estado</b> e tem prazo de validade: vencida, a nota sai <b>sem</b> o valor.</>}
        </p>
        {carregando && <CarregandoTexto className="mt-3" />}
        {erro && <p role="alert" className="mt-3 text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>}
        {!carregando && !erro && !conectada && !toleradaAte && semTabelaDaLoja && (
          <p role="alert" className="mt-3 rounded-xl bg-[#FEF3E2] px-3 py-2 text-xs font-semibold text-[#012E46]">
            Não há tabela IBPT para {ufLoja}: as notas estão saindo sem o valor aproximado dos tributos.
          </p>
        )}
        {!carregando && !erro && (linhaAuto || importadas.length > 0) && (
          <div className="mt-3 overflow-x-auto">
            <table className="pp-tabela">
              <thead><tr>
                <th>UF</th><th>Versão</th><th>Vigência</th><th>NCMs</th><th>Situação</th><th>Atualizada em</th>
              </tr></thead>
              <tbody>
                {linhaAuto && (
                  <tr data-testid="ibpt-linha-automatica">
                    <td className="font-semibold">{linhaAuto.uf}</td>
                    <td>{linhaAuto.versao} · automática</td>
                    <td>até {linhaAuto.vigenciaFim}</td>
                    <td>{linhaAuto.emUso ? `${linhaAuto.emUso - (linhaAuto.faltando?.length || 0)} de ${linhaAuto.emUso} em uso` : "—"}</td>
                    <td><Situacao tom={linhaAuto.vencida ? (toleradaAte ? "destaque" : "erro") : "ok"}>{!linhaAuto.vencida ? "Vigente" : toleradaAte ? `Em uso até ${toleradaAte}` : "Vencida"}</Situacao></td>
                    <td>{linhaAuto.atualizadoEm ? new Date(linhaAuto.atualizadoEm).toLocaleDateString("pt-BR") : "—"}</td>
                  </tr>
                )}
                {importadas.map((t) => (
                  <tr key={t.uf}>
                    <td className="font-semibold">{t.uf}</td>
                    <td>{t.versao}{t.chave ? ` · ${t.chave}` : ""}</td>
                    <td>{t.vigenciaInicio || "—"} a {t.vigenciaFim || "—"}</td>
                    <td>{Number(t.qtdNcm).toLocaleString("pt-BR")}</td>
                    <td><Selo meta={{ vigenciaFim: t.vigenciaFim }} /></td>
                    <td>{t.importadoEm ? new Date(t.importadoEm).toLocaleDateString("pt-BR") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Importar tabela">
        <h2 className="text-lg font-semibold text-[#012E46]">Importar tabela do estado (opcional)</h2>
        <p className="mt-1 text-[13px] text-[var(--pp-text-muted)]">
          Baixe o CSV da UF no portal do IBPT (“De Olho no Imposto”) e selecione abaixo. Você poderá conferir tudo antes de gravar.
          {!resumo.ehSuper && ufLoja ? ` Você pode importar a tabela de ${ufLoja} (UF da sua loja).` : ""}
        </p>
        <div className="mt-3">
          <label className={CLASSE_ROTULO} htmlFor="ibpt-arquivo">Arquivo CSV do IBPT</label>
          <input id="ibpt-arquivo" type="file" accept=".csv,text/csv" onChange={escolherArquivo} disabled={lendo || enviando} className={CLASSE_CAMPO} />
          {lendo && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Lendo o arquivo…</p>}
        </div>

        {arquivo && conferencia && (
          <div className="mt-4 space-y-3" aria-live="polite">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={CLASSE_ROTULO} htmlFor="ibpt-uf">UF da tabela</label>
                <select id="ibpt-uf" value={uf} onChange={(e) => setUf(e.target.value)} className={CLASSE_SELECT}>
                  <option value="">Escolha…</option>
                  {UFS_BR.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <p className="mt-1 text-xs text-[var(--pp-text-muted)]">
                  {arquivo.ufSugerida ? `Sugerida pelo nome do arquivo (${arquivo.nome}). ` : "O arquivo não indica a UF. "}Confira: a UF errada gera valores errados.
                </p>
              </div>
              <div className="sm:col-span-2 rounded-xl bg-[#F8FAFC] p-3 text-xs">
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <span className="text-[var(--pp-text-muted)]">Versão</span><b>{conferencia.resumo.versao || "—"} · {conferencia.resumo.chave || "—"}</b>
                  <span className="text-[var(--pp-text-muted)]">Fonte</span><b>{conferencia.resumo.fonte || "—"}</b>
                  <span className="text-[var(--pp-text-muted)]">Vigência</span><b>{conferencia.resumo.vigenciaInicio || "—"} a {conferencia.resumo.vigenciaFim || "—"} <Selo meta={{ vigenciaFim: conferencia.resumo.vigenciaFim }} /></b>
                  <span className="text-[var(--pp-text-muted)]">NCMs lidos</span><b>{conferencia.resumo.qtdNcm.toLocaleString("pt-BR")}</b>
                </div>
              </div>
            </div>

            {conferencia.resumo.exemplos.length > 0 && (
              <div className="overflow-x-auto">
                <p className="mb-1 text-xs font-semibold uppercase text-[var(--pp-text-muted)]">Exemplos de alíquotas (federal nacional · estadual · municipal)</p>
                <table className="pp-tabela">
                  <tbody>
                    {conferencia.resumo.exemplos.map((x) => (
                      <tr key={x.ncm}>
                        <td className="font-mono">{x.ncm}</td><td>{pct(x.nf)}</td><td>{pct(x.est)}</td><td>{pct(x.mun)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {conferencia.bloqueios.length > 0 && (
              <ul role="alert" className="space-y-1 rounded-xl bg-[#FDE8EE] p-3 text-xs font-semibold text-[var(--pp-danger)]">
                {conferencia.bloqueios.map((b) => <li key={b}><CircleX className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{b}</li>)}
              </ul>
            )}
            {conferencia.avisos.length > 0 && (
              <ul className="space-y-1 rounded-xl bg-[#FEF3E2] p-3 text-xs font-semibold text-[#012E46]">
                {conferencia.avisos.map((a) => <li key={a}><TriangleAlert className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />{a}</li>)}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <PrimeButton onClick={importar} disabled={!conferencia.ok} carregando={enviando}>
                {enviando ? "Importando…" : `Importar tabela de ${uf || "…"}`}
              </PrimeButton>
              <PrimeButton variante="ghost" onClick={() => { setArquivo(null); setUf(""); setMsg(null); }} disabled={enviando}>
                Cancelar
              </PrimeButton>
            </div>
          </div>
        )}
        {msg && <p role="status" className={`mt-3 text-xs font-semibold ${msg.tipo === "erro" ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]"}`}>{msg.texto}</p>}
      </section>
    </div>
  );
}
